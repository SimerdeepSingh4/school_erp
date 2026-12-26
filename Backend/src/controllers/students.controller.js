import { createHash, randomBytes } from "node:crypto";
import {
  AcademicSession,
  AuditEvent,
  DepartmentActionLimit,
  GuardianLink,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
  TeacherAssignment,
} from "../models/index.js";
import { nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const digest = (value) => createHash("sha256").update(value).digest("hex");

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

async function assertDepartmentActionAllowed(actor, action) {
  if (!actor) return;
  if (Array.isArray(actor.limits) && actor.limits.includes(action)) {
    throw new AppError(403, "ACTION_RESTRICTED", "Your school has restricted this action.");
  }
  const restricted = await DepartmentActionLimit.findOne({
    schoolId: actor.schoolId,
    userId: actor.appUserId,
    action,
  }).lean();
  if (restricted) {
    throw new AppError(403, "ACTION_RESTRICTED", "Your school has restricted this action.");
  }
}

export async function previewStudentImport(req, res) {
  const schoolId = req.actor.schoolId;
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const results = [];
  for (const row of rows) {
    const issues = [];
    const admissionNumber = String(row?.admissionNumber ?? "").trim();
    const name = String(row?.name ?? "").trim();
    const sessionId = String(row?.sessionId ?? "").trim();
    const sectionId = String(row?.sectionId ?? "").trim();
    if (!admissionNumber) issues.push("Missing admissionNumber");
    if (!name) issues.push("Missing name");
    if (!sessionId) issues.push("Missing sessionId");
    if (!sectionId) issues.push("Missing sectionId");
    if (admissionNumber) {
      const dup = await Student.exists({ schoolId, admissionNumber });
      if (dup) issues.push("Duplicate admissionNumber");
    }
    if (sessionId && sectionId) {
      const sec = await Section.exists({ schoolId, academicSessionId: sessionId, id: sectionId });
      if (!sec) issues.push("Section not found in session");
    }
    results.push({ admissionNumber, name, sessionId, sectionId, issues });
  }
  res.json({ rows: results });
}

export async function searchDirectory(req, res) {
  const schoolId = req.actor.schoolId;
  const studentFilter = { schoolId };
  if (req.query?.studentId) {
    studentFilter.id = String(req.query.studentId).trim();
  } else if (req.query?.q) {
    const q = String(req.query.q).trim();
    studentFilter.$or = [
      { fullName: { $regex: q, $options: "i" } },
      { admissionNumber: { $regex: q, $options: "i" } },
    ];
  }

  const enrolmentFilter = { schoolId };
  if (req.query?.academicSessionId) {
    enrolmentFilter.academicSessionId = String(req.query.academicSessionId).trim();
  }
  if (req.query?.classId) enrolmentFilter.classId = String(req.query.classId).trim();
  if (req.query?.sectionId) enrolmentFilter.sectionId = String(req.query.sectionId).trim();
  if (req.query?.status) enrolmentFilter.status = String(req.query.status).trim();

  const hasEnrolmentFilter =
    Boolean(req.query?.academicSessionId) ||
    Boolean(req.query?.classId) ||
    Boolean(req.query?.sectionId) ||
    Boolean(req.query?.status);

  if (hasEnrolmentFilter) {
    const enrolments = await StudentEnrolment.find(enrolmentFilter).lean();
    const studentIds = [...new Set(enrolments.map((e) => e.studentId))];
    if (studentIds.length === 0) {
      return res.json({ students: [], items: [] });
    }
    studentFilter.id = studentFilter.id
      ? (studentIds.includes(studentFilter.id) ? studentFilter.id : "__none__")
      : { $in: studentIds };
  }

  const students = await Student.find(studentFilter).sort({ fullName: 1, id: 1 }).limit(500).lean();
  const ids = students.map((s) => s.id);
  const [enrolments, placements, sessions, classes, sections] = ids.length
    ? await Promise.all([
        StudentEnrolment.find({ schoolId, studentId: { $in: ids } }).sort({ enrolledAt: -1 }).lean(),
        StudentPlacement.find({ schoolId, studentId: { $in: ids } }).sort({ startsOn: -1, id: -1 }).lean(),
        AcademicSession.find({ schoolId }).lean(),
        SchoolClass.find({ schoolId }).lean(),
        Section.find({ schoolId }).lean(),
      ])
    : [[], [], [], [], []];

  const enrolmentByStudent = new Map();
  for (const enr of enrolments) {
    if (!enrolmentByStudent.has(enr.studentId)) {
      enrolmentByStudent.set(enr.studentId, enr);
    }
  }
  const placementByStudent = new Map();
  for (const pl of placements) {
    const current = placementByStudent.get(pl.studentId);
    if (!current || (!pl.endsBefore && current.endsBefore)) {
      placementByStudent.set(pl.studentId, pl);
    }
  }
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const classById = new Map(classes.map((c) => [c.id, c]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));

  // Compute alphabetical roll numbers (1..N) per section
  const activeSectionIds = [...new Set(students.map((s) => {
    const pl = placementByStudent.get(s.id);
    const enr = enrolmentByStudent.get(s.id);
    return pl?.sectionId ?? enr?.sectionId ?? "";
  }).filter(Boolean))];
  const allSectionEnrolments = activeSectionIds.length
    ? await StudentEnrolment.find({ schoolId, sectionId: { $in: activeSectionIds }, status: "active" }).lean()
    : [];
  const allSecStudentIds = [...new Set(allSectionEnrolments.map((e) => e.studentId))];
  const allSecStudents = allSecStudentIds.length
    ? await Student.find({ schoolId, id: { $in: allSecStudentIds } }).select({ _id: 0, id: 1, fullName: 1, admissionNumber: 1 }).lean()
    : [];
  const secStudentById = new Map(allSecStudents.map((s) => [s.id, s]));
  const rollBySectionStudent = new Map();
  for (const secId of activeSectionIds) {
    const members = allSectionEnrolments
      .filter((e) => e.sectionId === secId)
      .map((e) => secStudentById.get(e.studentId))
      .filter(Boolean)
      .sort((a, b) => (a.fullName ?? "").localeCompare(b.fullName ?? "", undefined, { sensitivity: "base" }) || (a.admissionNumber ?? "").localeCompare(b.admissionNumber ?? ""));
    members.forEach((m, idx) => {
      rollBySectionStudent.set(`${secId}:${m.id}`, String(idx + 1));
    });
  }

  const formatted = students.map((s) => {
    const enr = enrolmentByStudent.get(s.id) ?? null;
    const pl = placementByStudent.get(s.id) ?? null;
    const sessionId = enr?.academicSessionId ?? "";
    const classId = pl?.classId ?? enr?.classId ?? "";
    const sectionId = pl?.sectionId ?? enr?.sectionId ?? "";
    const status = s.status ?? enr?.status ?? "active";
    return {
      ...s,
      studentId: s.id,
      name: s.fullName ?? s.name ?? "",
      admissionNumber: s.admissionNumber ?? "",
      rollNumber: sectionId ? (rollBySectionStudent.get(`${sectionId}:${s.id}`) ?? null) : null,
      sessionId,
      session: sessionById.get(sessionId)?.name ?? "",
      classId,
      class: classById.get(classId)?.name ?? "",
      sectionId,
      section: sectionById.get(sectionId)?.name ?? "",
      placementId: pl?.id ?? null,
      status,
      enrolment: enr,
    };
  });

  res.json({ students: formatted, items: formatted });
}

export async function getPlacementHistory(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = assertNonEmpty(String(req.params.studentId ?? ""), "studentId");

  const student = await Student.findOne({ id: studentId, schoolId }).lean();
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  }

  const enrolments = await StudentEnrolment.find({ schoolId, studentId })
    .sort({ enrolledAt: -1 })
    .lean();
  const enrolmentIds = enrolments.map((e) => e.id);
  const placements = enrolmentIds.length
    ? await StudentPlacement.find({ schoolId, enrolmentId: { $in: enrolmentIds } })
        .sort({ startsOn: 1, id: 1 })
        .lean()
    : [];

  res.json({ student, enrolments, placements });
}

export async function updatePlacement(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = assertNonEmpty(String(req.params.studentId ?? ""), "studentId");
  const rawAction = req.body?.action ?? req.body?.kind;
  if (rawAction !== "transfer" && rawAction !== "withdraw") {
    throw new AppError(400, "VALIDATION_ERROR", "Action must be either 'transfer' or 'withdraw'.", [
      { field: "action", message: "Choose transfer or withdraw." },
    ]);
  }
  const action = rawAction;
  const rawDate = req.body?.effectiveDate ?? req.body?.date;
  const effectiveDate = rawDate
    ? assertDate(rawDate, "effectiveDate")
    : new Date().toISOString().slice(0, 10);
  const reason = req.body?.reason ? String(req.body.reason).trim() : action;

  await assertDepartmentActionAllowed(
    req.actor,
    action === "withdraw" ? "students.withdraw" : "students.transfer",
  );

  const result = await withMongoTransaction(async (session) => {
    const enrolmentFilter = { schoolId, studentId, status: "active" };
    if (req.body?.academicSessionId) {
      enrolmentFilter.academicSessionId = String(req.body.academicSessionId).trim();
    }

    const enrolment = await StudentEnrolment.findOne(enrolmentFilter, null, { session });
    if (!enrolment) {
      throw new AppError(404, "ENROLMENT_NOT_FOUND", "Active student enrolment not found.");
    }

    const currentPlacement = await StudentPlacement.findOne(
      { schoolId, enrolmentId: enrolment.id, endsBefore: null },
      null,
      { session },
    );
    if (!currentPlacement) {
      throw new AppError(409, "PLACEMENT_NOT_OPEN", "No open placement found to update.");
    }
    if (effectiveDate < currentPlacement.startsOn) {
      throw new AppError(
        400,
        "INVALID_EFFECTIVE_DATE",
        `effectiveDate (${effectiveDate}) cannot precede current placement startsOn (${currentPlacement.startsOn}).`,
      );
    }

    const now = new Date();

    if (action === "withdraw") {
      currentPlacement.endsBefore = effectiveDate;
      currentPlacement.endedReason = reason;
      await currentPlacement.save({ session });

      enrolment.status = "withdrawn";
      enrolment.withdrawnAt = effectiveDate;
      enrolment.updatedAt = now;
      await enrolment.save({ session });

      const auditId = await nextId("audit_events", session);
      await AuditEvent.create(
        [
          {
            id: auditId,
            schoolId,
            actorUserId: req.actor.appUserId,
            action: "student.withdrawn",
            targetType: "student_enrolment",
            targetId: enrolment.id,
            metadata: { studentId, effectiveDate, reason },
            createdAt: now,
          },
        ],
        { session },
      );

      return {
        enrolment: enrolment.toObject(),
        closedPlacement: currentPlacement.toObject(),
        newPlacement: null,
      };
    }

    const targetSectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
    let targetClassId = req.body?.classId ? String(req.body.classId).trim() : "";
    if (!targetClassId) {
      const destSection = await Section.findOne({
        id: targetSectionId,
        schoolId,
        academicSessionId: enrolment.academicSessionId,
      })
        .session(session)
        .select("classId")
        .lean();
      if (!destSection) {
        throw new AppError(404, "SECTION_NOT_FOUND", "Target section not found.");
      }
      targetClassId = destSection.classId;
    }

    if (
      targetClassId === currentPlacement.classId &&
      targetSectionId === currentPlacement.sectionId
    ) {
      throw new AppError(409, "SAME_SECTION", "Student is already placed in this section.");
    }

    const targetSection = await Section.findOneAndUpdate(
      {
        id: targetSectionId,
        schoolId,
        academicSessionId: enrolment.academicSessionId,
        classId: targetClassId,
      },
      { $inc: { occupancyLockVersion: 1 } },
      { session, returnDocument: "after" },
    ).lean();

    if (!targetSection) {
      throw new AppError(404, "SECTION_NOT_FOUND", "Target section not found.");
    }

    if (targetSection.capacity !== null && targetSection.capacity !== undefined) {
      const activeCount = await StudentPlacement.countDocuments(
        {
          schoolId,
          sessionId: enrolment.academicSessionId,
          classId: targetClassId,
          sectionId: targetSectionId,
          endsBefore: null,
        },
        { session },
      );
      if (activeCount >= targetSection.capacity) {
        throw new AppError(
          409,
          "SECTION_FULL",
          `Target section ${targetSection.name} has reached capacity (${targetSection.capacity}).`,
        );
      }
    }

    currentPlacement.endsBefore = effectiveDate;
    currentPlacement.endedReason = reason;
    await currentPlacement.save({ session });

    const newPlacementId = await nextId("student_placements", session);
    const [newPlacement] = await StudentPlacement.create(
      [
        {
          id: newPlacementId,
          schoolId,
          enrolmentId: enrolment.id,
          sessionId: enrolment.academicSessionId,
          classId: targetClassId,
          sectionId: targetSectionId,
          startsOn: effectiveDate,
          endsBefore: null,
          reason,
          endedReason: null,
          actorId: req.actor.appUserId,
        },
      ],
      { session },
    );

    enrolment.classId = targetClassId;
    enrolment.sectionId = targetSectionId;
    enrolment.updatedAt = now;
    await enrolment.save({ session });

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "student.transferred",
          targetType: "student_enrolment",
          targetId: enrolment.id,
          metadata: {
            studentId,
            fromSectionId: currentPlacement.sectionId,
            toSectionId: targetSectionId,
            toClassId: targetClassId,
            effectiveDate,
          },
          createdAt: now,
        },
      ],
      { session },
    );

    return {
      enrolment: enrolment.toObject(),
      closedPlacement: currentPlacement.toObject(),
      newPlacement: newPlacement.toObject(),
    };
  });

  res.json(result);
}

export async function getDatedRoster(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertNonEmpty(
    String(req.params?.sectionId ?? req.query?.sectionId ?? ""),
    "sectionId",
  );
  const date = req.query?.date
    ? assertDate(req.query.date, "date")
    : new Date().toISOString().slice(0, 10);

  const sectionFilter = { id: sectionId, schoolId };
  if (req.query?.academicSessionId) {
    sectionFilter.academicSessionId = String(req.query.academicSessionId).trim();
  }
  if (req.query?.classId) {
    sectionFilter.classId = String(req.query.classId).trim();
  }

  const section = await Section.findOne(sectionFilter).lean();
  if (!section) {
    throw new AppError(404, "SECTION_NOT_FOUND", "Section not found.");
  }

  const isPrivileged =
    req.actor.roles.includes("admin") ||
    req.actor.roles.includes("principal") ||
    req.actor.roles.includes("admissions") ||
    req.actor.roles.includes("registrar");

  if (!isPrivileged) {
    if (!req.actor.roles.includes("teacher")) {
      throw new AppError(403, "ROSTER_DENIED", "You are not authorized to view this roster.");
    }
    const staff = await StaffIdentity.findOne({
      schoolId,
      appUserId: req.actor.appUserId,
      isActive: true,
    }).lean();
    if (!staff) {
      throw new AppError(403, "ROSTER_DENIED", "No active staff identity for teacher.");
    }
    const assignment = await TeacherAssignment.findOne({
      schoolId,
      staffIdentityId: staff.id,
      academicSessionId: section.academicSessionId,
      classId: section.classId,
      sectionId: section.id,
      isActive: true,
      $and: [
        { $or: [{ startsOn: null }, { startsOn: { $lte: date } }] },
        { $or: [{ endsOn: null }, { endsOn: { $gte: date } }] },
      ],
    }).lean();
    if (!assignment) {
      throw new AppError(
        403,
        "ROSTER_DENIED",
        "Teacher is not actively assigned to this section on the requested date.",
      );
    }
  }

  const placements = await StudentPlacement.find({
    schoolId,
    sessionId: section.academicSessionId,
    classId: section.classId,
    sectionId: section.id,
    startsOn: { $lte: date },
    $or: [{ endsBefore: null }, { endsBefore: { $gt: date } }],
  })
    .sort({ id: 1 })
    .lean();

  if (placements.length === 0) {
    return res.json({ section, date, students: [] });
  }

  const enrolmentIds = placements.map((p) => p.enrolmentId);
  const enrolments = await StudentEnrolment.find({
    schoolId,
    id: { $in: enrolmentIds },
  }).lean();
  const enrolmentMap = new Map(enrolments.map((e) => [e.id, e]));

  const studentIds = [...new Set(enrolments.map((e) => e.studentId))];
  const students = await Student.find({ schoolId, id: { $in: studentIds } })
    .select({
      _id: 0,
      id: 1,
      schoolId: 1,
      admissionNumber: 1,
      fullName: 1,
      dateOfBirth: 1,
      gender: 1,
    })
    .lean();
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const rosterStudents = placements
    .map((p) => {
      const enr = enrolmentMap.get(p.enrolmentId);
      const stu = enr ? studentMap.get(enr.studentId) : null;
      if (!enr || !stu) return null;
      return {
        studentId: stu.id,
        enrolmentId: enr.id,
        placementId: p.id,
        admissionNumber: stu.admissionNumber,
        fullName: stu.fullName,
        dateOfBirth: stu.dateOfBirth,
        gender: stu.gender,
        startsOn: p.startsOn,
        endsBefore: p.endsBefore,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, undefined, { sensitivity: "base" }) || a.admissionNumber.localeCompare(b.admissionNumber))
    .map((student, index) => ({
      ...student,
      rollNumber: String(index + 1),
    }));

  res.json({ section, date, students: rosterStudents });
}

export async function createStudentAccess(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = assertNonEmpty(String(req.params.studentId ?? ""), "studentId");
  const email = assertNonEmpty(req.body?.email, "email").toLowerCase();

  const student = await Student.findOne({ id: studentId, schoolId }).lean();
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  }

  const invitationCode = randomBytes(18).toString("base64url");
  const invitationHash = digest(invitationCode);
  const invitationExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const access = await StudentAccess.findOneAndUpdate(
    { schoolId, studentId },
    {
      $set: {
        email,
        invitationHash,
        invitationExpires,
        verifiedBy: req.actor.appUserId,
        revokedAt: null,
        activatedAt: null,
        authSubject: null,
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();

  res.status(201).json({ access, invitationCode });
}

export async function revokeStudentAccess(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = assertNonEmpty(String(req.params.studentId ?? ""), "studentId");

  const access = await StudentAccess.findOneAndUpdate(
    { schoolId, studentId },
    { $set: { revokedAt: new Date(), invitationHash: null } },
    { returnDocument: "after" },
  ).lean();

  if (!access) {
    throw new AppError(404, "STUDENT_ACCESS_NOT_FOUND", "Student access record not found.");
  }

  res.json({ access });
}

export async function createGuardianLink(req, res) {
  const schoolId = req.actor.schoolId;
  const studentId = assertNonEmpty(String(req.params.studentId ?? ""), "studentId");
  const email = assertNonEmpty(req.body?.email, "email").toLowerCase();
  const relationship = assertNonEmpty(req.body?.relationship, "relationship");
  const expiresOn = req.body?.expiresOn
    ? assertDate(req.body.expiresOn, "expiresOn")
    : `${new Date().getUTCFullYear() + 1}-12-31`;
  const accessScope = req.body?.accessScope
    ? String(req.body.accessScope).trim()
    : "academic_summary";

  const student = await Student.findOne({ id: studentId, schoolId }).lean();
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  }

  const invitationCode = randomBytes(18).toString("base64url");
  const invitationHash = digest(invitationCode);
  const invitationExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const now = new Date();

  const existing = await GuardianLink.findOne({ schoolId, studentId, email }).lean();
  const id = existing ? existing.id : await nextId("guardian_links");

  const link = await GuardianLink.findOneAndUpdate(
    { schoolId, studentId, email },
    {
      $setOnInsert: { id },
      $set: {
        relationship,
        verifiedBy: req.actor.appUserId,
        verifiedAt: now,
        expiresOn,
        revokedAt: null,
        accessScope,
        invitationHash,
        invitationExpires,
        activatedAt: null,
        authSubject: null,
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();

  res.status(201).json({ link, invitationCode });
}

export async function revokeGuardianLink(req, res) {
  const schoolId = req.actor.schoolId;
  const linkId = assertNonEmpty(String(req.params.linkId ?? ""), "linkId");

  const link = await GuardianLink.findOneAndUpdate(
    { id: linkId, schoolId },
    { $set: { revokedAt: new Date(), invitationHash: null } },
    { returnDocument: "after" },
  ).lean();

  if (!link) {
    throw new AppError(404, "GUARDIAN_LINK_NOT_FOUND", "Guardian link not found.");
  }

  res.json({ link });
}
