import crypto from "node:crypto";
import {
  AcademicSession,
  AttendanceDraft,
  AttendanceMark,
  AttendanceMarkHistory,
  AttendanceOperation,
  AuditEvent,
  FeeObligation,
  FeePayment,
  ClassRegister,
  GuardianLink,
  AppUser,
  RoleGrant,
  School,
  StaffIdentity,
  Student,
  StudentAccess,
  StudentEnrolment,
  SchoolClass,
  Section,
  StudentPlacement,
  TeacherAssignment,
  TeacherAttendancePermission,
  LeaveRequest,
} from "../models/index.js";
import { getSchoolAuthorizationPolicy } from "../policy/schoolAuthorizationPolicy.js";
import { assertScope } from "../policy/authorize.js";
import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import config from "../config/config.js";
import { resolvePortalStudentScope } from "../utils/portalScope.js";
import { assertSchoolWorkingDay } from "../utils/schoolCalendar.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const VALID_MARKS = new Set(["present", "absent", "late", "excused"]);
const schoolDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function schoolToday() {
  return schoolDateFormatter.format(new Date());
}

async function findActiveTeacherPermission({ schoolId, section, schoolDate }, session = null) {
  return TeacherAttendancePermission.findOne(
    {
      schoolId,
      sessionId: section.academicSessionId,
      classId: section.classId,
      sectionId: section.id,
      schoolDate,
      revokedAt: null,
    },
    null,
    session ? { session } : undefined,
  ).lean();
}

function assertNonEmpty(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} is required.`, [
      { field, message: "Must be a non-empty string." },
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

function assertMonth(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!MONTH_RE.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "Must be YYYY-MM." },
    ]);
  }
  return value;
}

function normalizeRecords(records) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "records must be a non-empty array.");
  }
  return records.map((r, index) => {
    const rawMark = r?.mark ?? r?.status;
    const mark = typeof rawMark === "string" ? rawMark.trim() : "";
    if (!VALID_MARKS.has(mark)) {
      throw new AppError(400, "VALIDATION_ERROR", `Invalid mark at records[${index}].`, [
        { field: `records[${index}].mark`, message: "Must be present, absent, late, or excused." },
      ]);
    }
    return {
      placementId: r?.placementId ? String(r.placementId).trim() : null,
      enrolmentId: r?.enrolmentId ? String(r.enrolmentId).trim() : null,
      studentId: r?.studentId ? String(r.studentId).trim() : null,
      mark,
      note: typeof r?.note === "string" ? r.note.trim() : "",
    };
  });
}

function hashPayload(payload) {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

async function resolveSectionContext({ schoolId, sectionId, academicSessionId }, session = null) {
  const filter = { id: sectionId, schoolId };
  if (academicSessionId) filter.academicSessionId = academicSessionId;
  const sec = await Section.findOne(filter, null, session ? { session } : undefined).lean();
  if (!sec) {
    throw new AppError(404, "SECTION_NOT_FOUND", "Section not found.");
  }
  return sec;
}

async function assertTeacherAssigned({ schoolId, appUserId, section, schoolDate }, session = null) {
  const staff = await StaffIdentity.findOne(
    { schoolId, appUserId, isActive: true },
    null,
    session ? { session } : undefined,
  ).lean();
  if (!staff) {
    throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "No active staff identity for teacher.");
  }

  const assignment = await TeacherAssignment.findOne(
    {
      schoolId,
      staffIdentityId: staff.id,
      academicSessionId: section.academicSessionId,
      classId: section.classId,
      sectionId: section.id,
      isActive: true,
      $and: [
        { $or: [{ startsOn: null }, { startsOn: { $lte: schoolDate } }] },
        { $or: [{ endsOn: null }, { endsOn: { $gte: schoolDate } }] },
      ],
    },
    null,
    session ? { session } : undefined,
  ).lean();

  if (!assignment) {
    throw new AppError(
      403,
      "TEACHER_ASSIGNMENT_REQUIRED",
      "You are not assigned to this section on the requested date.",
    );
  }

  return staff;
}

async function loadDatedPlacementsWithStudents({ schoolId, section, schoolDate }, session = null) {
  const placements = await StudentPlacement.find(
    {
      schoolId,
      sessionId: section.academicSessionId,
      classId: section.classId,
      sectionId: section.id,
      startsOn: { $lte: schoolDate },
      $or: [{ endsBefore: null }, { endsBefore: { $gt: schoolDate } }],
    },
    null,
    session ? { session } : undefined,
  )
    .sort({ id: 1 })
    .lean();

  if (placements.length === 0) return [];

  const enrolmentIds = placements.map((p) => p.enrolmentId);
  const enrolments = await StudentEnrolment.find(
    { schoolId, id: { $in: enrolmentIds } },
    null,
    session ? { session } : undefined,
  ).lean();
  const enrolmentMap = new Map(enrolments.map((e) => [e.id, e]));

  const studentIds = [...new Set(enrolments.map((e) => e.studentId))];
  const students = await Student.find(
    { schoolId, id: { $in: studentIds } },
    {
      _id: 0,
      id: 1,
      admissionNumber: 1,
      fullName: 1,
      dateOfBirth: 1,
      gender: 1,
    },
    session ? { session } : undefined,
  ).lean();
  const studentMap = new Map(students.map((s) => [s.id, s]));

  return placements
    .map((p) => {
      const enr = enrolmentMap.get(p.enrolmentId);
      const stu = enr ? studentMap.get(enr.studentId) : null;
      if (!enr || !stu) return null;
      return {
        placementId: p.id,
        enrolmentId: enr.id,
        studentId: stu.id,
        admissionNumber: stu.admissionNumber,
        fullName: stu.fullName,
        startsOn: p.startsOn,
        endsBefore: p.endsBefore,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

function matchRecordToRoster(roster, record) {
  if (record.placementId) {
    return roster.find((r) => r.placementId === record.placementId) ?? null;
  }
  if (record.enrolmentId) {
    return roster.find((r) => r.enrolmentId === record.enrolmentId) ?? null;
  }
  if (record.studentId) {
    return roster.find((r) => r.studentId === record.studentId) ?? null;
  }
  return null;
}

export function attachApprovedLeaveToRoster(roster, leaveRows) {
  const leaveByStudent = new Map(
    leaveRows.map((leave) => [leave.studentId, {
      id: leave.id,
      startDate: leave.startDate,
      endDate: leave.endDate,
      leaveType: leave.leaveType,
      reason: leave.reason,
    }]),
  );

  return roster.map((student) => ({
    ...student,
    approvedLeave: leaveByStudent.get(student.studentId) ?? null,
  }));
}

async function buildRegisterPayload({ schoolId, section, schoolDate, authorUserId = null }) {
  const roster = await loadDatedPlacementsWithStudents({ schoolId, section, schoolDate });
  const approvedLeaves = roster.length
    ? await LeaveRequest.find({
        schoolId,
        studentId: { $in: roster.map((student) => student.studentId) },
        status: "approved",
        startDate: { $lte: schoolDate },
        endDate: { $gte: schoolDate },
      }).select("id studentId startDate endDate leaveType reason").lean()
    : [];
  const rosterWithLeave = attachApprovedLeaveToRoster(roster, approvedLeaves);
  const register = await ClassRegister.findOne({
    schoolId,
    sessionId: section.academicSessionId,
    classId: section.classId,
    sectionId: section.id,
    schoolDate,
  }).lean();

  const marks = register
    ? await AttendanceMark.find({ schoolId, registerId: register.id }).lean()
    : [];
  const markByPlacement = new Map(marks.map((m) => [m.placementId, m]));

  const draft = authorUserId
    ? await AttendanceDraft.findOne({
        schoolId,
        sessionId: section.academicSessionId,
        sectionId: section.id,
        schoolDate,
        authorUserId,
      }).lean()
    : null;

  return {
    section,
    schoolDate,
    register: register ?? null,
    records: marks.map((m) => ({ ...m, status: m.mark })),
    students: rosterWithLeave.map((r) => {
      const m = markByPlacement.get(r.placementId);
      return {
        ...r,
        mark: m?.mark ?? null,
        status: m?.mark ?? null,
        note: m?.note ?? "",
        markId: m?.id ?? null,
        markedBy: m?.markedBy ?? null,
        updatedBy: m?.updatedBy ?? null,
      };
    }),
    draft: draft ?? null,
  };
}

export async function getTeacherAttendanceRegister(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertNonEmpty(String(req.query?.sectionId ?? ""), "sectionId");
  const academicSessionId = req.query?.academicSessionId
    ? String(req.query.academicSessionId).trim()
    : undefined;
  const schoolDate = req.query?.date
    ? assertDate(req.query.date, "date")
    : schoolToday();
  const today = schoolToday();
  if (schoolDate > today) {
    throw new AppError(400, "FUTURE_DATE_NOT_ALLOWED", "Attendance cannot be marked or viewed for future dates.");
  }

  const section = await resolveSectionContext({ schoolId, sectionId, academicSessionId });
  await assertSchoolWorkingDay({ schoolId, sessionId: section.academicSessionId, date: schoolDate });
  await assertTeacherAssigned({ schoolId, appUserId: req.actor.appUserId, section, schoolDate });

  const [payload, permission] = await Promise.all([
    buildRegisterPayload({
      schoolId,
      section,
      schoolDate,
      authorUserId: req.actor.appUserId,
    }),
    findActiveTeacherPermission({ schoolId, section, schoolDate }),
  ]);
  const canEdit = payload.register
    ? Boolean(permission)
    : schoolDate === today || Boolean(permission);
  res.json({ ...payload, today, permission: permission ?? null, canEdit });
}

export async function saveTeacherDraft(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  const academicSessionId = req.body?.academicSessionId
    ? String(req.body.academicSessionId).trim()
    : undefined;
  const today = schoolToday();
  const schoolDate = req.body?.date
    ? assertDate(req.body.date, "date")
    : today;
  if (schoolDate > today) {
    throw new AppError(400, "FUTURE_DATE_NOT_ALLOWED", "Attendance cannot be marked for future dates.");
  }
  const rawEntries = req.body?.entries;
  const isMapInput =
    rawEntries && typeof rawEntries === "object" && !Array.isArray(rawEntries);
  const entries = normalizeRecords(
    isMapInput
      ? Object.entries(rawEntries).map(([enrolmentId, val]) => ({
          enrolmentId,
          mark: typeof val === "string" ? val : val ? "present" : "absent",
        }))
      : rawEntries,
  );

  const section = await resolveSectionContext({ schoolId, sectionId, academicSessionId });
  await assertSchoolWorkingDay({ schoolId, sessionId: section.academicSessionId, date: schoolDate });
  await assertTeacherAssigned({ schoolId, appUserId: req.actor.appUserId, section, schoolDate });

  const [existingRegister, permission] = await Promise.all([
    ClassRegister.findOne({
      schoolId,
      sessionId: section.academicSessionId,
      classId: section.classId,
      sectionId: section.id,
      schoolDate,
    }).lean(),
    findActiveTeacherPermission({ schoolId, section, schoolDate }),
  ]);
  if (existingRegister && !permission) {
    throw new AppError(403, "EDIT_PERMISSION_REQUIRED", "Attendance is already submitted. Admin permission is required to edit.");
  }
  if (!existingRegister && schoolDate < today && !permission) {
    throw new AppError(403, "PAST_DATE_PERMISSION_REQUIRED", "Admin permission is required to mark past-date attendance.");
  }

  const roster = await loadDatedPlacementsWithStudents({ schoolId, section, schoolDate });
  const normalizedEntries = entries.map((entry) => {
    const matched = matchRecordToRoster(roster, entry);
    if (!matched) {
      throw new AppError(
        400,
        "UNRELATED_ENROLMENT",
        "Draft contains a student or enrolment not placed in this section on the given date.",
      );
    }
    return {
      placementId: matched.placementId,
      enrolmentId: matched.enrolmentId,
      studentId: matched.studentId,
      mark: entry.mark,
      note: entry.note,
    };
  });

  const existing = await AttendanceDraft.findOne({
    schoolId,
    sessionId: section.academicSessionId,
    sectionId: section.id,
    schoolDate,
    authorUserId: req.actor.appUserId,
  }).lean();
  const draftId = existing ? existing.id : await nextId("attendance_drafts");

  const draft = await AttendanceDraft.findOneAndUpdate(
    {
      schoolId,
      sessionId: section.academicSessionId,
      sectionId: section.id,
      schoolDate,
      authorUserId: req.actor.appUserId,
    },
    {
      $setOnInsert: { id: draftId, classId: section.classId },
      $set: { entries: normalizedEntries, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();

  res.json({ draft });
}

async function submitRegisterInternal({
  schoolId,
  actorUserId,
  sectionId,
  academicSessionId,
  schoolDate,
  rawRecords,
  expectedRevision,
  operationKey,
  requireTeacherAssignment,
}) {
  const records = normalizeRecords(rawRecords);
  const requestHash = hashPayload({
    sectionId,
    academicSessionId: academicSessionId ?? null,
    schoolDate,
    expectedRevision: expectedRevision ?? null,
    records,
  });

  if (operationKey) {
    const existingOp = await AttendanceOperation.findOne({ schoolId, operationKey }).lean();
    if (existingOp) {
      if (existingOp.requestHash !== requestHash) {
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Operation key already used with a different attendance payload.",
        );
      }
      return { ...existingOp.responseBody, deduplicated: true };
    }
  }

  const result = await withMongoTransaction(async (session) => {
    if (operationKey) {
      const existingOpInTx = await AttendanceOperation.findOne({ schoolId, operationKey }, null, {
        session,
      }).lean();
      if (existingOpInTx) {
        if (existingOpInTx.requestHash !== requestHash) {
          throw new AppError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Operation key already used with a different attendance payload.",
          );
        }
        return { ...existingOpInTx.responseBody, deduplicated: true };
      }
    }

    const section = await resolveSectionContext(
      { schoolId, sectionId, academicSessionId },
      session,
    );
    await assertSchoolWorkingDay({ schoolId, sessionId: section.academicSessionId, date: schoolDate }, { session });
    if (requireTeacherAssignment) {
      await assertTeacherAssigned(
        { schoolId, appUserId: actorUserId, section, schoolDate },
        session,
      );
    }

    const roster = await loadDatedPlacementsWithStudents(
      { schoolId, section, schoolDate },
      session,
    );
    const resolvedRecords = records.map((rec) => {
      const matched = matchRecordToRoster(roster, rec);
      if (!matched) {
        throw new AppError(
          400,
          "UNRELATED_ENROLMENT",
          "Attendance payload includes an unrelated student or enrolment for this section and date.",
        );
      }
      return { ...matched, mark: rec.mark, note: rec.note };
    });

    let register = await ClassRegister.findOne(
      {
        schoolId,
        sessionId: section.academicSessionId,
        classId: section.classId,
        sectionId: section.id,
        schoolDate,
      },
      null,
      { session },
    );

    const currentRevision = register ? register.revision : 0;
    if (expectedRevision !== undefined && expectedRevision !== null) {
      const expectedNum = Number(expectedRevision);
      if (!Number.isInteger(expectedNum) || expectedNum !== currentRevision) {
        throw new AppError(
          409,
          "STALE_REVISION",
          `Register revision mismatch: expected ${expectedRevision}, current is ${currentRevision}.`,
        );
      }
    }

    if (requireTeacherAssignment) {
      const today = schoolToday();
      if (schoolDate > today) {
        throw new AppError(400, "FUTURE_DATE_NOT_ALLOWED", "Attendance cannot be marked for future dates.");
      }
      const permission = await findActiveTeacherPermission({ schoolId, section, schoolDate }, session);
      if (register && !permission) {
        throw new AppError(403, "EDIT_PERMISSION_REQUIRED", "Attendance is already submitted. Admin permission is required to edit.");
      }
      if (!register && schoolDate < today && !permission) {
        throw new AppError(403, "PAST_DATE_PERMISSION_REQUIRED", "Admin permission is required to mark past-date attendance.");
      }
    }

    const now = new Date();
    if (!register) {
      const regId = await nextId("class_registers", session);
      const [createdReg] = await ClassRegister.create(
        [
          {
            id: regId,
            schoolId,
            sessionId: section.academicSessionId,
            classId: section.classId,
            sectionId: section.id,
            schoolDate,
            revision: 1,
            submittedBy: actorUserId,
            submittedAt: now,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session },
      );
      register = createdReg;
    } else {
      register.revision += 1;
      register.submittedBy = register.submittedBy ?? actorUserId;
      register.submittedAt = register.submittedAt ?? now;
      register.updatedAt = now;
      await register.save({ session });
    }

    const savedMarks = [];
    for (const item of resolvedRecords) {
      const existingMark = await AttendanceMark.findOne(
        { schoolId, registerId: register.id, placementId: item.placementId },
        null,
        { session },
      );

      let markDoc;
      if (!existingMark) {
        const markId = await nextId("attendance_marks", session);
        const [createdMark] = await AttendanceMark.create(
          [
            {
              id: markId,
              schoolId,
              registerId: register.id,
              sessionId: section.academicSessionId,
              classId: section.classId,
              sectionId: section.id,
              schoolDate,
              placementId: item.placementId,
              enrolmentId: item.enrolmentId,
              studentId: item.studentId,
              mark: item.mark,
              note: item.note,
              markedBy: actorUserId,
              markedAt: now,
              updatedBy: actorUserId,
              updatedAt: now,
            },
          ],
          { session },
        );
        markDoc = createdMark;

        const histId = await nextId("attendance_mark_history", session);
        await AttendanceMarkHistory.create(
          [
            {
              id: histId,
              schoolId,
              registerId: register.id,
              markId: createdMark.id,
              placementId: item.placementId,
              studentId: item.studentId,
              schoolDate,
              previousMark: null,
              nextMark: item.mark,
              previousAuthorId: null,
              changedBy: actorUserId,
              reason: "initial_submit",
              operationType: "submit",
              createdAt: now,
            },
          ],
          { session },
        );
      } else {
        const previousMark = existingMark.mark;
        const previousAuthorId = existingMark.updatedBy ?? existingMark.markedBy;
        existingMark.mark = item.mark;
        existingMark.note = item.note;
        existingMark.updatedBy = actorUserId;
        existingMark.updatedAt = now;
        await existingMark.save({ session });
        markDoc = existingMark;

        const histId = await nextId("attendance_mark_history", session);
        await AttendanceMarkHistory.create(
          [
            {
              id: histId,
              schoolId,
              registerId: register.id,
              markId: existingMark.id,
              placementId: item.placementId,
              studentId: item.studentId,
              schoolDate,
              previousMark,
              nextMark: item.mark,
              previousAuthorId,
              changedBy: actorUserId,
              reason: "resubmit",
              operationType: "submit",
              createdAt: now,
            },
          ],
          { session },
        );
      }
      savedMarks.push(markDoc.toObject());
    }

    await AttendanceDraft.deleteMany(
      {
        schoolId,
        sessionId: section.academicSessionId,
        sectionId: section.id,
        schoolDate,
        authorUserId: actorUserId,
      },
      { session },
    );

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId,
          action: "attendance.register_submitted",
          targetType: "class_register",
          targetId: register.id,
          metadata: {
            sectionId: section.id,
            schoolDate,
            revision: register.revision,
            markCount: savedMarks.length,
          },
          createdAt: now,
        },
      ],
      { session },
    );

    const responseBody = {
      register: register.toObject(),
      marks: savedMarks,
      deduplicated: false,
    };

    if (operationKey) {
      await AttendanceOperation.create(
        [
          {
            schoolId,
            operationKey,
            requestHash,
            registerId: register.id,
            revision: register.revision,
            responseBody,
            createdAt: now,
          },
        ],
        { session },
      );
    }

    return responseBody;
  });

  return result;
}

export async function submitTeacherAttendance(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  const academicSessionId = req.body?.academicSessionId
    ? String(req.body.academicSessionId).trim()
    : undefined;
  const schoolDate = req.body?.date
    ? assertDate(req.body.date, "date")
    : new Date().toISOString().slice(0, 10);
  const operationKey = req.body?.operationKey
    ? String(req.body.operationKey).trim()
    : req.headers["idempotency-key"]
      ? String(req.headers["idempotency-key"]).trim()
      : null;

  const result = await submitRegisterInternal({
    schoolId,
    actorUserId: req.actor.appUserId,
    sectionId,
    academicSessionId,
    schoolDate,
    rawRecords: req.body?.records,
    expectedRevision: req.body?.expectedRevision,
    operationKey,
    requireTeacherAssignment: true,
  });

  res.status(200).json(result);
}

export async function getAdminAttendanceRegister(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertNonEmpty(String(req.query?.sectionId ?? ""), "sectionId");
  const academicSessionId = req.query?.academicSessionId
    ? String(req.query.academicSessionId).trim()
    : undefined;
  const schoolDate = req.query?.date
    ? assertDate(req.query.date, "date")
    : new Date().toISOString().slice(0, 10);

  const section = await resolveSectionContext({ schoolId, sectionId, academicSessionId });
  await assertSchoolWorkingDay({ schoolId, sessionId: section.academicSessionId, date: schoolDate });
  const payload = await buildRegisterPayload({ schoolId, section, schoolDate });
  const history = payload.register?.id
    ? await AttendanceMarkHistory.find({ schoolId, registerId: payload.register.id })
        .sort({ createdAt: 1, id: 1 })
        .lean()
    : [];

  res.json({ ...payload, history, corrections: history });
}

export async function submitAdminAttendance(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  const academicSessionId = req.body?.academicSessionId
    ? String(req.body.academicSessionId).trim()
    : undefined;
  const schoolDate = req.body?.date
    ? assertDate(req.body.date, "date")
    : new Date().toISOString().slice(0, 10);
  const operationKey = req.body?.operationKey
    ? String(req.body.operationKey).trim()
    : req.headers["idempotency-key"]
      ? String(req.headers["idempotency-key"]).trim()
      : null;

  const result = await submitRegisterInternal({
    schoolId,
    actorUserId: req.actor.appUserId,
    sectionId,
    academicSessionId,
    schoolDate,
    rawRecords: req.body?.records,
    expectedRevision: req.body?.expectedRevision,
    operationKey,
    requireTeacherAssignment: false,
  });

  res.status(201).json(result);
}

export async function correctAdminAttendance(req, res) {
  const schoolId = req.actor.schoolId;
  const registerId = assertNonEmpty(String(req.params?.registerId ?? ""), "registerId");
  const reason = assertNonEmpty(req.body?.reason, "reason");
  const updates = normalizeRecords(req.body?.updates);
  const expectedRevision = req.body?.expectedRevision;
  const authorizationPolicy = await getSchoolAuthorizationPolicy(schoolId);

  const result = await withMongoTransaction(async (session) => {
    const register = await ClassRegister.findOne({ id: registerId, schoolId }, null, { session });
    if (!register) {
      throw new AppError(404, "REGISTER_NOT_FOUND", "Attendance register not found.");
    }
    assertScope(req.actor, "academic_session", register.sessionId);
    assertScope(req.actor, "section", register.sectionId);
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    if (register.schoolDate < today && !authorizationPolicy.attendance.teachersCanCorrectPastAttendance
      && !req.actor.roles.some((role) => ["admin", "principal"].includes(role))) {
      throw new AppError(403, "PAST_ATTENDANCE_CORRECTION_FORBIDDEN", "Past attendance corrections require an authorised school manager.");
    }
    if (expectedRevision !== undefined && expectedRevision !== null) {
      const expectedNum = Number(expectedRevision);
      if (!Number.isInteger(expectedNum) || expectedNum !== register.revision) {
        throw new AppError(
          409,
          "STALE_REVISION",
          `Register revision mismatch: expected ${expectedRevision}, current is ${register.revision}.`,
        );
      }
    }

    const existingMarks = await AttendanceMark.find({ schoolId, registerId: register.id }, null, {
      session,
    });
    const markByPlacement = new Map(existingMarks.map((m) => [m.placementId, m]));
    const markByStudent = new Map(existingMarks.map((m) => [m.studentId, m]));
    const markByEnrolment = new Map(existingMarks.map((m) => [m.enrolmentId, m]));

    const now = new Date();
    const historyEntries = [];
    const updatedMarks = [];

    for (const upd of updates) {
      const target =
        (upd.placementId && markByPlacement.get(upd.placementId)) ||
        (upd.enrolmentId && markByEnrolment.get(upd.enrolmentId)) ||
        (upd.studentId && markByStudent.get(upd.studentId)) ||
        null;
      if (!target) {
        throw new AppError(
          400,
          "MARK_NOT_FOUND",
          "Correction target mark was not found in this register.",
        );
      }

      const previousMark = target.mark;
      const previousAuthorId = target.markedBy;
      // Retain original markedBy/markedAt; update current mark + updatedBy/updatedAt
      target.mark = upd.mark;
      if (upd.note !== undefined) target.note = upd.note;
      target.updatedBy = req.actor.appUserId;
      target.updatedAt = now;
      await target.save({ session });
      updatedMarks.push(target.toObject());

      const histId = await nextId("attendance_mark_history", session);
      const [hist] = await AttendanceMarkHistory.create(
        [
          {
            id: histId,
            schoolId,
            registerId: register.id,
            markId: target.id,
            placementId: target.placementId,
            studentId: target.studentId,
            schoolDate: register.schoolDate,
            previousMark,
            nextMark: upd.mark,
            previousAuthorId,
            changedBy: req.actor.appUserId,
            reason,
            operationType: "correction",
            createdAt: now,
          },
        ],
        { session },
      );
      historyEntries.push(hist.toObject());
    }

    register.revision += 1;
    register.lastCorrectedBy = req.actor.appUserId;
    register.lastCorrectedAt = now;
    register.updatedAt = now;
    await register.save({ session });

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "attendance.register_corrected",
          targetType: "class_register",
          targetId: register.id,
          metadata: { reason, revision: register.revision, updateCount: updatedMarks.length },
          createdAt: now,
        },
      ],
      { session },
    );

    return {
      register: register.toObject(),
      marks: updatedMarks,
      history: historyEntries,
    };
  });

  res.json(result);
}

export async function listTeacherPermissions(req, res) {
  const filter = { schoolId: req.actor.schoolId, revokedAt: null };
  if (req.query?.academicSessionId) {
    filter.sessionId = String(req.query.academicSessionId).trim();
  }
  const permissions = await TeacherAttendancePermission.find(filter).sort({ id: -1 }).lean();
  res.json({ permissions });
}

export async function grantTeacherPermission(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const academicSessionId = req.body?.academicSessionId
    ? String(req.body.academicSessionId).trim()
    : undefined;
  const schoolDate = assertDate(req.body?.date, "date");

  const section = await resolveSectionContext({ schoolId, sectionId, academicSessionId });
  if (section.classId !== classId) {
    throw new AppError(400, "VALIDATION_ERROR", "classId does not match section.");
  }

  const id = await nextId("teacher_attendance_permissions");
  const permission = await TeacherAttendancePermission.create({
    id,
    schoolId,
    sessionId: section.academicSessionId,
    classId,
    sectionId,
    schoolDate,
    grantedBy: req.actor.appUserId,
    createdAt: new Date(),
  });

  res.status(201).json({ permission: permission.toObject() });
}

export async function revokeTeacherPermission(req, res) {
  const schoolId = req.actor.schoolId;
  const permissionId = assertNonEmpty(String(req.params?.permissionId ?? ""), "permissionId");

  const permission = await TeacherAttendancePermission.findOneAndUpdate(
    { id: permissionId, schoolId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedBy: req.actor.appUserId } },
    { returnDocument: "after" },
  ).lean();

  if (!permission) {
    throw new AppError(404, "PERMISSION_NOT_FOUND", "Teacher attendance permission not found.");
  }
  res.json({ permission });
}

export async function getDailyAttendanceReport(req, res) {
  const schoolId = req.actor.schoolId;
  const schoolDate = req.query?.date
    ? assertDate(req.query.date, "date")
    : new Date().toISOString().slice(0, 10);

  const regFilter = { schoolId, schoolDate };
  if (req.query?.academicSessionId)
    regFilter.sessionId = String(req.query.academicSessionId).trim();
  if (req.query?.classId) regFilter.classId = String(req.query.classId).trim();
  if (req.query?.sectionId) regFilter.sectionId = String(req.query.sectionId).trim();

  const registers = await ClassRegister.find(regFilter).sort({ classId: 1, sectionId: 1 }).lean();
  const registerIds = registers.map((r) => r.id);
  const marks = registerIds.length
    ? await AttendanceMark.find({ schoolId, registerId: { $in: registerIds } }).lean()
    : [];

  const countsByRegister = new Map();
  for (const m of marks) {
    const bucket = countsByRegister.get(m.registerId) ?? {
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      total: 0,
    };
    bucket[m.mark] = (bucket[m.mark] ?? 0) + 1;
    bucket.total += 1;
    countsByRegister.set(m.registerId, bucket);
  }

  const [classes, sections] = await Promise.all([
    SchoolClass.find({ schoolId, id: { $in: [...new Set(registers.map((r) => r.classId))] } }).lean(),
    Section.find({ schoolId, id: { $in: [...new Set(registers.map((r) => r.sectionId))] } }).lean(),
  ]);
  const classNames = new Map(classes.map((row) => [row.id, row.name]));
  const sectionNames = new Map(sections.map((row) => [row.id, row.name]));

  res.json({
    rows: registers.map((r) => {
      const counts = countsByRegister.get(r.id) ?? {
        present: 0, absent: 0, late: 0, excused: 0, total: 0,
      };
      return {
      registerId: r.id,
      sessionId: r.sessionId,
      classId: r.classId,
      className: classNames.get(r.classId) ?? "",
      sectionId: r.sectionId,
      sectionName: sectionNames.get(r.sectionId) ?? "",
      schoolDate: r.schoolDate,
      attendanceDate: r.schoolDate,
      revision: r.revision,
      ...counts,
      presentRatio: counts.present,
      absentRatio: counts.absent,
      totalCount: counts.total,
    };}),
  });
}

export async function getMonthlyStudentReport(req, res) {
  const schoolId = req.actor.schoolId;
  const academicSessionId = assertNonEmpty(
    String(req.query?.academicSessionId ?? ""),
    "academicSessionId",
  );
  const sectionId = assertNonEmpty(String(req.query?.sectionId ?? ""), "sectionId");
  const month = assertMonth(req.query?.month, "month");

  const start = `${month}-01`;
  const end = `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;

  const marks = await AttendanceMark.find({
    schoolId,
    sessionId: academicSessionId,
    sectionId,
    schoolDate: { $gte: start, $lte: end },
  }).lean();

  const session = await AcademicSession.findOne({ id: academicSessionId, schoolId }).lean();
  if (!session) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
  const section = await resolveSectionContext({ schoolId, sectionId, academicSessionId });
  const placements = await StudentPlacement.find({
    schoolId,
    sessionId: academicSessionId,
    classId: section.classId,
    sectionId,
    startsOn: { $lte: end },
    $or: [{ endsBefore: null }, { endsBefore: { $gt: start } }],
  }).lean();
  const enrolments = placements.length
    ? await StudentEnrolment.find({ schoolId, id: { $in: placements.map((p) => p.enrolmentId) } }).lean()
    : [];
  const studentIdsInSection = [...new Set(enrolments.filter((e) => e.status === "active").map((e) => e.studentId))];
  const rosterStudents = studentIdsInSection.length
    ? await Student.find({ schoolId, id: { $in: studentIdsInSection } }).select({ _id: 0, id: 1, fullName: 1, admissionNumber: 1 }).lean()
    : [];

  const byStudent = new Map();
  for (const m of marks) {
    const entry = byStudent.get(m.studentId) ?? {
      studentId: m.studentId,
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      totalMarked: 0,
    };
    entry[m.mark] += 1;
    entry.totalMarked += 1;
    byStudent.set(m.studentId, entry);
  }

  const studentMap = new Map(rosterStudents.map((s) => [s.id, s]));
  const rosterIds = new Set(studentIdsInSection);

  res.json({
    students: [...rosterIds]
      .map((studentId) => {
        const student = studentMap.get(studentId);
        const row = byStudent.get(studentId) ?? { studentId, present: 0, absent: 0, late: 0, excused: 0, totalMarked: 0 };
        return {
          ...row,
          displayName: student?.fullName ?? "",
          fullName: student?.fullName ?? "",
          admissionNumber: student?.admissionNumber ?? "",
          rollNumber: null,
          presentRatio: row.present,
          absentRatio: row.absent,
          totalDays: row.totalMarked,
          days: Object.fromEntries(marks.filter((mark) => mark.studentId === studentId).map((mark) => [mark.schoolDate, mark.mark === "present" || mark.mark === "late" ? "P" : "A"])),
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }) || a.admissionNumber.localeCompare(b.admissionNumber))
      .map((item, idx) => ({ ...item, rollNumber: String(idx + 1) })),
  });
}

export async function resolveCurrentStudentForSubject(subject) {
  const access = await StudentAccess.findOne({
    authSubject: subject,
    activatedAt: { $ne: null },
    revokedAt: null,
  }).lean();
  if (!access) return null;

  const student = await Student.findOne({
    schoolId: access.schoolId,
    id: access.studentId,
  }).lean();
  if (!student) return null;

  const enrolment = await StudentEnrolment.findOne({
    schoolId: access.schoolId,
    studentId: student.id,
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

  const [school, session, cls, section] = await Promise.all([
    School.findOne({ id: access.schoolId }).lean(),
    AcademicSession.findOne({ schoolId: access.schoolId, id: placement.sessionId }).lean(),
    SchoolClass.findOne({ schoolId: access.schoolId, id: placement.classId }).lean(),
    Section.findOne({ schoolId: access.schoolId, id: placement.sectionId }).lean(),
  ]);

  return {
    access,
    student,
    enrolment,
    placement,
    school,
    session,
    cls,
    section,
  };
}

export async function getStudentMe(req, res) {
  const resolved = await resolvePortalStudentScope(req);
  res.set("Cache-Control", "no-store").json({
    actorType: resolved.actorType,
    user: {
      id: resolved.student.id,
      fullName: resolved.student.fullName,
      admissionNumber: resolved.student.admissionNumber,
      school: resolved.school?.name ?? null,
      session: resolved.session?.name ?? null,
      class: resolved.cls?.name ?? null,
      section: resolved.section?.name ?? null,
    },
  });
}

export async function getStudentDashboard(req, res) {
  const resolved = await resolvePortalStudentScope(req);

  const today = new Date().toISOString().slice(0, 10);
  const marks = await AttendanceMark.find({
    schoolId: resolved.access.schoolId,
    studentId: resolved.student.id,
    sessionId: resolved.placement.sessionId,
  })
    .sort({ schoolDate: -1 })
    .limit(10)
    .lean();
  const feeObligations = await FeeObligation.find({ schoolId: resolved.access.schoolId, studentId: resolved.student.id, sessionId: resolved.placement.sessionId }).sort({ dueDate: 1 }).lean();
  const feePayments = feeObligations.length ? await FeePayment.find({ schoolId: resolved.access.schoolId, sessionId: resolved.placement.sessionId, studentId: resolved.student.id, obligationId: { $in: feeObligations.map((row) => row.id) }, status: "confirmed" }).sort({ createdAt: -1 }).lean() : [];
  const feePaid = feeObligations.filter((row) => row.status === "paid").reduce((sum, row) => sum + row.amount, 0);
  const feeGatewayConfig = Boolean(config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET);

  res.set("Cache-Control", "no-store").json({
    student: {
      id: resolved.student.id,
      fullName: resolved.student.fullName,
      admissionNumber: resolved.student.admissionNumber,
      school: resolved.school?.name ?? null,
      session: resolved.session?.name ?? null,
      class: resolved.cls?.name ?? null,
      section: resolved.section?.name ?? null,
    },
    today,
    attendance: marks.map((m) => ({
      date: m.schoolDate,
      mark: m.mark,
      sectionId: m.sectionId,
    })),
    timetable: [],
    notices: [],
    results: null,
    fees: { obligations: feeObligations, payments: feePayments, total: feeObligations.reduce((sum, row) => sum + row.amount, 0), paid: feePaid, outstanding: feeObligations.reduce((sum, row) => sum + row.amount, 0) - feePaid, onlinePaymentsConfigured: feeGatewayConfig },
  });
}

export async function getOwnAttendance(req, res) {
  const subject = req.identity.subject;
  const account = await AppUser.findOne({neonAuthUserId:subject}).lean();
  if(account && !account.isActive) throw new AppError(403,"ACCOUNT_DISABLED","Account is disabled.");
  let schoolId = account?.schoolId;
  const studentIds = new Set();
  if(account) {
    const grants = await RoleGrant.find({schoolId,appUserId:account.id,role:{$in:["student","parent"]}}).lean();
    const roles = grants.map(g=>g.role);
    if(!roles.length) throw new AppError(403,"ATTENDANCE_ACCESS_REQUIRED","Student or parent access required.");
    const db = await connectMongo();
    const links = await db.collection("attendance_account_links").find({schoolId,accountId:account.id,role:{$in:roles},isVerified:true}).toArray();
    for(const l of links) studentIds.add(l.studentId);
    if(roles.includes("parent")) {
      const today = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
      const guardianLinks = await GuardianLink.find({schoolId,authSubject:subject,activatedAt:{$ne:null},revokedAt:null,expiresOn:{$gte:today}}).lean();
      for(const l of guardianLinks) studentIds.add(l.studentId);
    }
    if(roles.includes("student")) {
      const access = await resolveCurrentStudentForSubject(subject);
      if(access?.access.schoolId === schoolId) studentIds.add(access.student.id);
    }
  } else {
    const access = await resolveCurrentStudentForSubject(subject);
    if(!access) throw new AppError(403,"STUDENT_ACCESS_REQUIRED","Activated student access is required.");
    schoolId = access.access.schoolId;
    studentIds.add(access.student.id);
  }
  const filter = {schoolId,studentId:{$in:[...studentIds]}};
  if(req.query.date) filter.schoolDate = assertDate(req.query.date,"date");
  else if(req.query.month) {
    if(typeof req.query.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month)) throw new AppError(400,"INVALID_MONTH","Choose a valid month.");
    filter.schoolDate = {$gte:req.query.month+"-01",$lte:req.query.month+"-31"};
  }
  const marks = await AttendanceMark.find(filter).sort({schoolDate:-1}).lean();
  const names = async (model,ids,field) => new Map((await model.find({schoolId,id:{$in:[...new Set(ids)]}}, "id "+field).lean()).map(row=>[row.id,row[field]]));
  const [students,classes,sections] = await Promise.all([
    names(Student,marks.map(m=>m.studentId),"fullName"), names(SchoolClass,marks.map(m=>m.classId),"name"), names(Section,marks.map(m=>m.sectionId),"name"),
  ]);
  const records = marks.map(m=>({studentId:m.studentId,date:m.schoolDate,displayName:students.get(m.studentId),class:classes.get(m.classId),section:sections.get(m.sectionId),status:m.mark}));
  res.json({items:marks,records,hasVerifiedLinks:studentIds.size>0});
}
