import crypto from "node:crypto";
import {
  AcademicSession,
  AuditEvent,
  LessonMaterial,
  LessonPlan,
  Room,
  Section,
  StaffIdentity,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
  Subject,
  TeacherAssignment,
  TimetableEntry,
  TimetableSubstitution,
} from "../models/index.js";
import { nextId, withMongoTransaction } from "../config/db.js";
import { downloadObject, uploadObject } from "../integrations/storage.js";
import { AppError } from "../middleware/requestContext.js";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertNonEmpty(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} is required.`, [
      { field, message: "Must be a non-empty string." },
    ]);
  }
  return value;
}

function assertTime(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!TIME_RE.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "Must be HH:MM (24-hour)." },
    ]);
  }
  return value;
}

function assertDate(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!ISO_DATE_RE.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "Must be YYYY-MM-DD." },
    ]);
  }
  return value;
}

export async function listAdminTimetable(req, res) {
  const filter = { schoolId: req.actor.schoolId, isActive: true };
  if (req.query?.academicSessionId) filter.sessionId = String(req.query.academicSessionId).trim();
  if (req.query?.sectionId) filter.sectionId = String(req.query.sectionId).trim();
  if (req.query?.staffIdentityId) filter.staffIdentityId = String(req.query.staffIdentityId).trim();

  const entries = await TimetableEntry.find(filter)
    .sort({ dayOfWeek: 1, startsAt: 1, id: 1 })
    .lean();
  res.json({ entries });
}

export async function saveAdminTimetableEntry(req, res) {
  const schoolId = req.actor.schoolId;
  const entryId = req.params?.entryId ? String(req.params.entryId).trim() : null;
  const payload = req.body ?? {};
  const sessionId = assertNonEmpty(
    String(payload.academicSessionId ?? payload.sessionId ?? ""),
    "academicSessionId",
  );
  const classId = assertNonEmpty(String(payload.classId ?? ""), "classId");
  const sectionId = assertNonEmpty(String(payload.sectionId ?? ""), "sectionId");
  const subjectId = assertNonEmpty(String(payload.subjectId ?? ""), "subjectId");
  const staffIdentityId = assertNonEmpty(String(payload.staffIdentityId ?? ""), "staffIdentityId");
  const roomId = payload.roomId ? String(payload.roomId).trim() : null;
  const dayOfWeek = Number(payload.dayOfWeek);
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
    throw new AppError(400, "VALIDATION_ERROR", "dayOfWeek must be 1..7.");
  }
  const startsAt = assertTime(payload.startsAt, "startsAt");
  const endsAt = assertTime(payload.endsAt, "endsAt");
  if (endsAt <= startsAt) {
    throw new AppError(400, "VALIDATION_ERROR", "endsAt must be after startsAt.");
  }

  const entry = await withMongoTransaction(async (session) => {
    // Write-lock shared scheduling resources inside transaction so concurrent conflicting bookings serialize.
    const acadSession = await AcademicSession.findOne({ id: sessionId, schoolId }, null, {
      session,
    }).lean();
    if (!acadSession) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");

    const sec = await Section.findOneAndUpdate(
      { id: sectionId, schoolId, academicSessionId: sessionId, classId },
      { $inc: { bookingLockVersion: 1 } },
      { session, returnDocument: "after" },
    ).lean();
    if (!sec) throw new AppError(404, "SECTION_NOT_FOUND", "Section not found.");

    const staff = await StaffIdentity.findOneAndUpdate(
      { id: staffIdentityId, schoolId, isActive: true },
      { $inc: { bookingLockVersion: 1 } },
      { session, returnDocument: "after" },
    ).lean();
    if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Active staff identity not found.");

    const subj = await Subject.findOne({ id: subjectId, schoolId }, null, { session }).lean();
    if (!subj) throw new AppError(404, "SUBJECT_NOT_FOUND", "Subject not found.");

    if (roomId) {
      const room = await Room.findOneAndUpdate(
        { id: roomId, schoolId },
        { $inc: { bookingLockVersion: 1 } },
        { session, returnDocument: "after" },
      ).lean();
      if (!room) throw new AppError(404, "ROOM_NOT_FOUND", "Room not found.");
    }

    const overlapBase = {
      schoolId,
      sessionId,
      dayOfWeek,
      isActive: true,
      startsAt: { $lt: endsAt },
      endsAt: { $gt: startsAt },
      ...(entryId ? { id: { $ne: entryId } } : {}),
    };

    const sectionConflict = await TimetableEntry.findOne({ ...overlapBase, sectionId }, null, {
      session,
    }).lean();
    if (sectionConflict) {
      throw new AppError(
        409,
        "SECTION_BOOKING_CONFLICT",
        "Section already has a class in this time slot.",
      );
    }

    const teacherConflict = await TimetableEntry.findOne(
      { ...overlapBase, staffIdentityId },
      null,
      { session },
    ).lean();
    if (teacherConflict) {
      throw new AppError(
        409,
        "TEACHER_BOOKING_CONFLICT",
        "Teacher is already booked in this time slot.",
      );
    }

    if (roomId) {
      const roomConflict = await TimetableEntry.findOne({ ...overlapBase, roomId }, null, {
        session,
      }).lean();
      if (roomConflict) {
        throw new AppError(
          409,
          "ROOM_BOOKING_CONFLICT",
          "Room is already booked in this time slot.",
        );
      }
    }

    const now = new Date();
    let doc;
    if (entryId) {
      doc = await TimetableEntry.findOneAndUpdate(
        { id: entryId, schoolId },
        {
          $set: {
            sessionId,
            classId,
            sectionId,
            subjectId,
            staffIdentityId,
            roomId,
            dayOfWeek,
            startsAt,
            endsAt,
            updatedAt: now,
          },
        },
        { session, returnDocument: "after" },
      ).lean();
      if (!doc) throw new AppError(404, "ENTRY_NOT_FOUND", "Timetable entry not found.");
    } else {
      const id = await nextId("timetable_entries", session);
      const [created] = await TimetableEntry.create(
        [
          {
            id,
            schoolId,
            sessionId,
            classId,
            sectionId,
            subjectId,
            staffIdentityId,
            roomId,
            dayOfWeek,
            startsAt,
            endsAt,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session },
      );
      doc = created.toObject();
    }

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "timetable.entry_saved",
          targetType: "timetable_entry",
          targetId: doc.id,
          metadata: { sectionId, staffIdentityId, roomId, dayOfWeek, startsAt, endsAt },
          createdAt: now,
        },
      ],
      { session },
    );

    return doc;
  });

  res.status(entryId ? 200 : 201).json({ entry });
}

export async function removeAdminTimetableEntry(req, res) {
  const entryId = assertNonEmpty(String(req.params?.entryId ?? ""), "entryId");
  const entry = await TimetableEntry.findOneAndUpdate(
    { id: entryId, schoolId: req.actor.schoolId, isActive: true },
    { $set: { isActive: false, updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!entry) throw new AppError(404, "ENTRY_NOT_FOUND", "Timetable entry not found.");
  res.json({ entry });
}

export async function listAdminSubstitutions(req, res) {
  const filter = { schoolId: req.actor.schoolId, revokedAt: null };
  if (req.query?.academicSessionId) filter.sessionId = String(req.query.academicSessionId).trim();
  const substitutions = await TimetableSubstitution.find(filter)
    .sort({ substitutionDate: -1, id: -1 })
    .lean();
  res.json({ substitutions });
}

export async function createAdminSubstitution(req, res) {
  const schoolId = req.actor.schoolId;
  const timetableEntryId = assertNonEmpty(
    String(req.body?.timetableEntryId ?? ""),
    "timetableEntryId",
  );
  const substituteStaffIdentityId = assertNonEmpty(
    String(req.body?.substituteStaffIdentityId ?? ""),
    "substituteStaffIdentityId",
  );
  const substitutionDate = assertDate(req.body?.date ?? req.body?.substitutionDate, "date");

  const substitution = await withMongoTransaction(async (session) => {
    const entry = await TimetableEntry.findOneAndUpdate(
      { id: timetableEntryId, schoolId, isActive: true },
      { $inc: { bookingLockVersion: 1 } },
      { session, returnDocument: "after" },
    ).lean();
    if (!entry) throw new AppError(404, "ENTRY_NOT_FOUND", "Timetable entry not found.");

    const subStaff = await StaffIdentity.findOneAndUpdate(
      { id: substituteStaffIdentityId, schoolId, isActive: true },
      { $inc: { bookingLockVersion: 1 } },
      { session, returnDocument: "after" },
    ).lean();
    if (!subStaff) throw new AppError(404, "STAFF_NOT_FOUND", "Substitute teacher not found.");

    const startsAt = req.body?.startsAt
      ? assertTime(req.body.startsAt, "startsAt")
      : entry.startsAt;
    const endsAt = req.body?.endsAt ? assertTime(req.body.endsAt, "endsAt") : entry.endsAt;

    // Check if substitute already has another substitution on that date & time
    const subConflict = await TimetableSubstitution.findOne(
      {
        schoolId,
        sessionId: entry.sessionId,
        substituteStaffIdentityId,
        substitutionDate,
        revokedAt: null,
        startsAt: { $lt: endsAt },
        endsAt: { $gt: startsAt },
      },
      null,
      { session },
    ).lean();
    if (subConflict) {
      throw new AppError(
        409,
        "TEACHER_BOOKING_CONFLICT",
        "Substitute teacher already has a substitution in this time slot.",
      );
    }

    // Check if substitute has a regular timetable entry on that weekday
    const weekday = new Date(`${substitutionDate}T00:00:00Z`).getUTCDay() || 7;
    const regularConflict = await TimetableEntry.findOne(
      {
        schoolId,
        sessionId: entry.sessionId,
        staffIdentityId: substituteStaffIdentityId,
        dayOfWeek: weekday,
        isActive: true,
        startsAt: { $lt: endsAt },
        endsAt: { $gt: startsAt },
      },
      null,
      { session },
    ).lean();
    if (regularConflict) {
      throw new AppError(
        409,
        "TEACHER_BOOKING_CONFLICT",
        "Substitute teacher has a regular class in this time slot.",
      );
    }

    const id = await nextId("timetable_substitutions", session);
    const now = new Date();
    const [created] = await TimetableSubstitution.create(
      [
        {
          id,
          schoolId,
          sessionId: entry.sessionId,
          timetableEntryId: entry.id,
          originalStaffIdentityId: entry.staffIdentityId,
          substituteStaffIdentityId,
          substitutionDate,
          startsAt,
          endsAt,
          createdBy: req.actor.appUserId,
          createdAt: now,
        },
      ],
      { session },
    );

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "timetable.substitution_created",
          targetType: "timetable_substitution",
          targetId: id,
          metadata: { timetableEntryId: entry.id, substituteStaffIdentityId, substitutionDate },
          createdAt: now,
        },
      ],
      { session },
    );

    return created.toObject();
  });

  res.status(201).json({ substitution });
}

export async function revokeAdminSubstitution(req, res) {
  const substitutionId = assertNonEmpty(String(req.params?.substitutionId ?? ""), "substitutionId");
  const substitution = await TimetableSubstitution.findOneAndUpdate(
    { id: substitutionId, schoolId: req.actor.schoolId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedBy: req.actor.appUserId } },
    { returnDocument: "after" },
  ).lean();
  if (!substitution) throw new AppError(404, "SUBSTITUTION_NOT_FOUND", "Substitution not found.");
  res.json({ substitution });
}

export async function listTeacherTimetable(req, res) {
  const schoolId = req.actor.schoolId;
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) return res.json({ entries: [], substitutions: [] });

  const filter = { schoolId, staffIdentityId: staff.id, isActive: true };
  if (req.query?.academicSessionId) filter.sessionId = String(req.query.academicSessionId).trim();
  const entries = await TimetableEntry.find(filter).sort({ dayOfWeek: 1, startsAt: 1 }).lean();

  const subFilter = { schoolId, substituteStaffIdentityId: staff.id, revokedAt: null };
  if (req.query?.date) subFilter.substitutionDate = assertDate(req.query.date, "date");
  const substitutions = await TimetableSubstitution.find(subFilter)
    .sort({ substitutionDate: 1 })
    .lean();

  res.json({ entries, substitutions });
}

export async function listTeacherLessonPlans(req, res) {
  const schoolId = req.actor.schoolId;
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) return res.json({ plans: [] });

  const filter = { schoolId, staffIdentityId: staff.id };
  if (req.query?.date) filter.lessonDate = assertDate(req.query.date, "date");
  const plans = await LessonPlan.find(filter).sort({ lessonDate: -1, id: -1 }).lean();
  res.json({ plans });
}

export async function saveTeacherLessonPlan(req, res) {
  const schoolId = req.actor.schoolId;
  const planId = req.params?.planId ? String(req.params.planId).trim() : null;
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "No active staff identity.");

  const sessionId = assertNonEmpty(
    String(req.body?.sessionId ?? req.body?.academicSessionId ?? ""),
    "sessionId",
  );
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  const subjectId = assertNonEmpty(String(req.body?.subjectId ?? ""), "subjectId");
  const title = assertNonEmpty(req.body?.title, "title");
  const lessonDate = assertDate(req.body?.lessonDate ?? req.body?.date, "lessonDate");

  const assignment = await TeacherAssignment.findOne({
    schoolId,
    staffIdentityId: staff.id,
    academicSessionId: sessionId,
    classId,
    sectionId,
    isActive: true,
  }).lean();
  if (!assignment) {
    throw new AppError(
      403,
      "TEACHER_ASSIGNMENT_REQUIRED",
      "Teacher is not assigned to this section.",
    );
  }

  const now = new Date();
  if (planId) {
    const filter = { id: planId, schoolId, staffIdentityId: staff.id };
    if (req.body?.expectedVersion !== undefined) {
      filter.version = Number(req.body.expectedVersion);
    }
    const updated = await LessonPlan.findOneAndUpdate(
      filter,
      {
        $set: {
          title,
          summary: typeof req.body?.summary === "string" ? req.body.summary : "",
          lessonDate,
          updatedAt: now,
        },
        $inc: { version: 1 },
      },
      { returnDocument: "after" },
    ).lean();
    if (!updated)
      throw new AppError(409, "STALE_VERSION", "Lesson plan not found or version conflict.");
    return res.json({ plan: updated });
  }

  const id = await nextId("lesson_plans");
  const plan = await LessonPlan.create({
    id,
    schoolId,
    sessionId,
    classId,
    sectionId,
    subjectId,
    staffIdentityId: staff.id,
    title,
    summary: typeof req.body?.summary === "string" ? req.body.summary : "",
    lessonDate,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  res.status(201).json({ plan: plan.toObject() });
}

export async function uploadTeacherLessonMaterial(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(
    String(req.body?.sessionId ?? req.body?.academicSessionId ?? ""),
    "sessionId",
  );
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const sectionId = req.body?.sectionId ? String(req.body.sectionId).trim() : null;
  const subjectId = req.body?.subjectId ? String(req.body.subjectId).trim() : null;
  const title = assertNonEmpty(req.body?.title, "title");
  const fileName = assertNonEmpty(req.body?.fileName ?? `${title}.pdf`, "fileName");
  const contentType = req.body?.contentType ? String(req.body.contentType) : "application/pdf";
  const isPublished = req.body?.isPublished !== false;

  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "No active staff identity.");

  const assignFilter = {
    schoolId,
    staffIdentityId: staff.id,
    academicSessionId: sessionId,
    classId,
    isActive: true,
    ...(sectionId ? { sectionId } : {}),
  };
  const assignment = await TeacherAssignment.findOne(assignFilter).lean();
  if (!assignment) {
    throw new AppError(
      403,
      "TEACHER_ASSIGNMENT_REQUIRED",
      "Teacher is not assigned to this class/section.",
    );
  }

  const id = await nextId("lesson_materials");
  const objectKey = `schools/${schoolId}/materials/${id}-${crypto.randomUUID()}.pdf`;
  const bytes = Buffer.from(
    typeof req.body?.contentBase64 === "string"
      ? req.body.contentBase64
      : (req.body?.content ?? "PDF"),
    typeof req.body?.contentBase64 === "string" ? "base64" : "utf8",
  );

  await uploadObject(objectKey, bytes, { contentType });

  const material = await LessonMaterial.create({
    id,
    schoolId,
    sessionId,
    classId,
    sectionId,
    subjectId,
    lessonPlanId: req.body?.lessonPlanId ? String(req.body.lessonPlanId) : null,
    title,
    objectKey,
    fileName,
    contentType,
    sizeBytes: bytes.length,
    uploadedBy: req.actor.appUserId,
    isPublished,
    createdAt: new Date(),
  });

  res.status(201).json({ material: material.toObject() });
}

async function resolveStudentPlacementForIdentity(subject) {
  const access = await StudentAccess.findOne({
    authSubject: subject,
    activatedAt: { $ne: null },
    revokedAt: null,
  }).lean();
  if (!access) return null;

  const enrolment = await StudentEnrolment.findOne({
    schoolId: access.schoolId,
    studentId: access.studentId,
    status: "active",
  })
    .sort({ enrolledAt: -1 })
    .lean();
  if (!enrolment) return null;

  const placement = await StudentPlacement.findOne({
    schoolId: access.schoolId,
    enrolmentId: enrolment.id,
    endsBefore: null,
  })
    .sort({ startsOn: -1, id: -1 })
    .lean();
  if (!placement) return null;

  return { access, enrolment, placement };
}

export async function listStudentLessonMaterials(req, res) {
  const subject = req.identity?.subject ?? req.actor?.authSubject;
  const resolved = await resolveStudentPlacementForIdentity(subject);
  if (!resolved) {
    throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "Activated student placement is required.");
  }

  const materials = await LessonMaterial.find({
    schoolId: resolved.access.schoolId,
    sessionId: resolved.placement.sessionId,
    classId: resolved.placement.classId,
    isPublished: true,
    $or: [{ sectionId: null }, { sectionId: resolved.placement.sectionId }],
  })
    .sort({ createdAt: -1, id: -1 })
    .lean();

  res.json({ materials });
}

export async function downloadLessonMaterial(req, res) {
  const materialId = assertNonEmpty(String(req.params?.materialId ?? ""), "materialId");
  const material = await LessonMaterial.findOne({ id: materialId }).lean();
  if (!material) throw new AppError(404, "MATERIAL_NOT_FOUND", "Lesson material not found.");

  if (req.actor) {
    if (req.actor.schoolId !== material.schoolId) {
      throw new AppError(403, "FORBIDDEN", "Cross-school access denied.");
    }
  } else {
    const resolved = await resolveStudentPlacementForIdentity(req.identity?.subject);
    const eligible =
      resolved &&
      resolved.access.schoolId === material.schoolId &&
      resolved.placement.sessionId === material.sessionId &&
      resolved.placement.classId === material.classId &&
      material.isPublished &&
      (material.sectionId === null || material.sectionId === resolved.placement.sectionId);
    if (!eligible) {
      throw new AppError(
        403,
        "MATERIAL_FORBIDDEN",
        "You are not eligible to access this material.",
      );
    }
  }

  const { bytes } = await downloadObject(material.objectKey);
  res.setHeader("Content-Type", material.contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${material.fileName}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(bytes);
}

export async function listStudentTimetable(req, res) {
  const subject = req.identity?.subject ?? req.actor?.authSubject;
  const resolved = await resolveStudentPlacementForIdentity(subject);
  if (!resolved) return res.json({ entries: [] });
  const entries = await TimetableEntry.find({
    schoolId: resolved.access.schoolId,
    sessionId: resolved.placement.sessionId,
    sectionId: resolved.placement.sectionId,
    isActive: true,
  })
    .sort({ dayOfWeek: 1, startsAt: 1 })
    .lean();
  res.json({ entries });
}

export async function listTeacherLessonPlanHistory(req, res) {
  const planId = assertNonEmpty(String(req.params?.planId ?? ""), "planId");
  const plan = await LessonPlan.findOne({ id: planId, schoolId: req.actor.schoolId }).lean();
  res.json({ history: plan ? [plan] : [] });
}

export async function listTeacherLessonMaterials(req, res) {
  const filter = { schoolId: req.actor.schoolId };
  if (req.params?.planId) filter.lessonPlanId = String(req.params.planId).trim();
  const materials = await LessonMaterial.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ materials });
}

export async function listAdminSyllabi(req, res) {
  const syllabi = await LessonMaterial.find({
    schoolId: req.actor.schoolId,
    lessonPlanId: null,
  })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ syllabi });
}

export async function setAdminSyllabusActive(req, res) {
  const syllabusId = assertNonEmpty(String(req.params?.syllabusId ?? ""), "syllabusId");
  const syllabus = await LessonMaterial.findOneAndUpdate(
    { id: syllabusId, schoolId: req.actor.schoolId },
    { $set: { isPublished: Boolean(req.body?.isActive) } },
    { returnDocument: "after" },
  ).lean();
  if (!syllabus) throw new AppError(404, "SYLLABUS_NOT_FOUND", "Syllabus not found.");
  res.json({ syllabus });
}

export async function listTeacherSyllabi(req, res) {
  const syllabi = await LessonMaterial.find({
    schoolId: req.actor.schoolId,
    uploadedBy: req.actor.appUserId,
    lessonPlanId: null,
  })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ syllabi });
}

export async function listTeacherSyllabusHistory(req, res) {
  const syllabi = await LessonMaterial.find({
    schoolId: req.actor.schoolId,
    uploadedBy: req.actor.appUserId,
    lessonPlanId: null,
  })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ history: syllabi });
}

export async function uploadTeacherSyllabus(req, res) {
  const assignmentId = assertNonEmpty(String(req.params?.teacherAssignmentId ?? ""), "teacherAssignmentId");
  const assignment = await TeacherAssignment.findOne({
    id: assignmentId,
    schoolId: req.actor.schoolId,
    isActive: true,
  }).lean();
  if (!assignment) throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "Teacher assignment not found.");
  req.body = {
    ...(req.body ?? {}),
    sessionId: assignment.academicSessionId,
    classId: assignment.classId,
    sectionId: assignment.sectionId,
    subjectId: assignment.subjectId,
    title: req.body?.title ?? `Syllabus ${assignment.subjectId ?? assignment.id}`,
  };
  return uploadTeacherLessonMaterial(req, res);
}

export async function listStudentSyllabi(req, res) {
  const subject = req.identity?.subject ?? req.actor?.authSubject;
  const resolved = await resolveStudentPlacementForIdentity(subject);
  if (!resolved) return res.json({ syllabi: [] });
  const syllabi = await LessonMaterial.find({
    schoolId: resolved.access.schoolId,
    sessionId: resolved.placement.sessionId,
    classId: resolved.placement.classId,
    lessonPlanId: null,
    isPublished: true,
  })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ syllabi });
}
