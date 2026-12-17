import {
  AppUser,
  RoleGrant,
  School,
  AcademicSession,
  AcademicSessionHistory,
  AuditEvent,
  ClassSubject,
  Room,
  SchoolClass,
  Section,
  StaffIdentity,
  StudentPlacement,
  Subject,
  TeacherAssignment,
} from "../models/index.js";
import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertId(raw, field) {
  const value = String(raw ?? "").trim();
  if (!value) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "Must be a non-empty identifier." },
    ]);
  }
  return value;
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

function parseOptionalNonNegativeInt(raw, field) {
  if (raw === undefined || raw === null || raw === "") return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "Must be a non-negative integer." },
    ]);
  }
  return num;
}

function mapMongoConflict(err, code, message) {
  if (err?.code === 11000) {
    throw new AppError(409, code, message);
  }
  throw err;
}

async function writeAudit(session, { schoolId, actorId, action, entityType, entityId, details }) {
  const id = await nextId("audit_events", session);
  await AuditEvent.create(
    [
      {
        id,
        schoolId,
        actorUserId: actorId ?? null,
        action,
        targetType: entityType,
        targetId: String(entityId),
        metadata: details ?? {},
        createdAt: new Date(),
      },
    ],
    { session },
  );
}

export async function listAcademicSessions(req, res) {
  const sessions = await AcademicSession.find({ schoolId: req.actor.schoolId })
    .sort({ startDate: -1, id: -1 })
    .lean();
  res.json({ items: sessions });
}

export async function createAcademicSession(req, res) {
  const schoolId = req.actor.schoolId;
  const name = assertNonEmpty(req.body?.name, "name");
  const startDate = assertDate(req.body?.startDate, "startDate");
  const endDate = assertDate(req.body?.endDate, "endDate");
  if (endDate <= startDate) {
    throw new AppError(400, "VALIDATION_ERROR", "endDate must be after startDate.", [
      { field: "endDate", message: "Must be after startDate." },
    ]);
  }
  const isCurrent = Boolean(req.body?.isCurrent);
  const activateOnStart = Boolean(req.body?.activateOnStart);
  const status = isCurrent ? "active" : req.body?.status === "active" ? "active" : "upcoming";

  try {
    const created = await withMongoTransaction(async (session) => {
      if (isCurrent) {
        await AcademicSession.updateMany(
          { schoolId, isCurrent: true },
          { $set: { isCurrent: false, updatedAt: new Date() } },
          { session },
        );
      }

      const id = await nextId("academic_sessions", session);
      const now = new Date();
      const [doc] = await AcademicSession.create(
        [
          {
            id,
            schoolId,
            name,
            startDate,
            endDate,
            isCurrent,
            status,
            activateOnStart,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session },
      );

      const historyId = await nextId("academic_session_history", session);
      await AcademicSessionHistory.create(
        [
          {
            id: historyId,
            schoolId,
            sessionId: id,
            actorUserId: req.actor.appUserId,
            previousStatus: null,
            nextStatus: status,
            reason: null,
            createdAt: now,
          },
        ],
        { session },
      );

      await writeAudit(session, {
        schoolId,
        actorId: req.actor.appUserId,
        action: "academic_session.created",
        entityType: "academic_session",
        entityId: id,
        details: { name, startDate, endDate, isCurrent, status },
      });

      return doc.toObject();
    });

    res.status(201).json(created);
  } catch (err) {
    mapMongoConflict(
      err,
      "SESSION_CONFLICT",
      "Academic session name or current session conflicts.",
    );
  }
}

export async function activateAcademicSession(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertId(req.params.sessionId, "sessionId");

  const updated = await withMongoTransaction(async (session) => {
    const target = await AcademicSession.findOne({ id: sessionId, schoolId }, null, { session });
    if (!target) {
      throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
    }
    if (target.status === "closed") {
      throw new AppError(409, "SESSION_CLOSED", "Closed academic session cannot be activated.");
    }

    const now = new Date();
    await AcademicSession.updateMany(
      { schoolId, isCurrent: true, id: { $ne: sessionId } },
      { $set: { isCurrent: false, updatedAt: now } },
      { session },
    );

    const previousStatus = target.status;
    target.isCurrent = true;
    target.status = "active";
    target.updatedAt = now;
    await target.save({ session });

    const historyId = await nextId("academic_session_history", session);
    await AcademicSessionHistory.create(
      [
        {
          id: historyId,
          schoolId,
          sessionId,
          actorUserId: req.actor.appUserId,
          previousStatus,
          nextStatus: "active",
          reason: req.body?.note ?? null,
          createdAt: now,
        },
      ],
      { session },
    );

    await writeAudit(session, {
      schoolId,
      actorId: req.actor.appUserId,
      action: "academic_session.activated",
      entityType: "academic_session",
      entityId: sessionId,
      details: { name: target.name },
    });

    return target.toObject();
  });

  res.json(updated);
}

export async function closeAcademicSession(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertId(req.params.sessionId, "sessionId");

  const updated = await withMongoTransaction(async (session) => {
    const target = await AcademicSession.findOne({ id: sessionId, schoolId }, null, { session });
    if (!target) {
      throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
    }

    const now = new Date();
    const previousStatus = target.status;
    target.status = "closed";
    target.isCurrent = false;
    target.updatedAt = now;
    await target.save({ session });

    const historyId = await nextId("academic_session_history", session);
    await AcademicSessionHistory.create(
      [
        {
          id: historyId,
          schoolId,
          sessionId,
          actorUserId: req.actor.appUserId,
          previousStatus,
          nextStatus: "closed",
          reason: req.body?.note ?? null,
          createdAt: now,
        },
      ],
      { session },
    );

    await writeAudit(session, {
      schoolId,
      actorId: req.actor.appUserId,
      action: "academic_session.closed",
      entityType: "academic_session",
      entityId: sessionId,
      details: { name: target.name },
    });

    return target.toObject();
  });

  res.json(updated);
}

export async function createClassSetup(req, res) {
  const schoolId = req.actor.schoolId;
  const academicSessionId = assertId(req.body?.academicSessionId, "academicSessionId");
  const name = assertNonEmpty(req.body?.name, "name");
  const code = assertNonEmpty(req.body?.code ?? name.toUpperCase().replace(/\s+/g, "_"), "code");
  const sortOrder = parseOptionalNonNegativeInt(req.body?.sortOrder, "sortOrder") ?? 1;
  const sectionInputs = Array.isArray(req.body?.sections) ? req.body.sections : [];

  try {
    const result = await withMongoTransaction(async (session) => {
      const acadSession = await AcademicSession.findOne({ id: academicSessionId, schoolId }, null, {
        session,
      }).lean();
      if (!acadSession) {
        throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
      }

      const classId = await nextId("classes", session);
      const [cls] = await SchoolClass.create(
        [{ id: classId, schoolId, name, code, sortOrder, createdAt: new Date() }],
        { session },
      );

      const createdSections = [];
      for (let i = 0; i < sectionInputs.length; i += 1) {
        const item = sectionInputs[i] ?? {};
        const secName = assertNonEmpty(item.name, `sections[${i}].name`);
        const secCode = assertNonEmpty(
          item.code ?? secName.toUpperCase().replace(/\s+/g, "_"),
          `sections[${i}].code`,
        );
        const capacity = parseOptionalNonNegativeInt(item.capacity, `sections[${i}].capacity`);
        const plannedStudentCount = parseOptionalNonNegativeInt(
          item.plannedStudentCount,
          `sections[${i}].plannedStudentCount`,
        );
        const secId = await nextId("sections", session);
        const [sec] = await Section.create(
          [
            {
              id: secId,
              schoolId,
              academicSessionId,
              classId,
              name: secName,
              code: secCode,
              sortOrder:
                parseOptionalNonNegativeInt(item.sortOrder, `sections[${i}].sortOrder`) ?? i + 1,
              capacity,
              plannedStudentCount,
              createdAt: new Date(),
            },
          ],
          { session },
        );
        createdSections.push(sec.toObject());
      }

      await writeAudit(session, {
        schoolId,
        actorId: req.actor.appUserId,
        action: "class.setup_created",
        entityType: "class",
        entityId: classId,
        details: { name, code, academicSessionId, sectionCount: createdSections.length },
      });

      return { class: cls.toObject(), sections: createdSections };
    });

    res.status(201).json(result);
  } catch (err) {
    mapMongoConflict(err, "CLASS_CONFLICT", "Class or section code already exists.");
  }
}

export async function listClasses(req, res) {
  const schoolId = req.actor.schoolId;
  const academicSessionId = req.query?.academicSessionId
    ? String(req.query.academicSessionId).trim()
    : null;

  const classes = await SchoolClass.find({ schoolId }).sort({ sortOrder: 1, id: 1 }).lean();
  const sectionFilter = { schoolId };
  if (academicSessionId) {
    sectionFilter.academicSessionId = academicSessionId;
  }
  const sections = await Section.find(sectionFilter).sort({ sortOrder: 1, id: 1 }).lean();

  const occupancy = await StudentPlacement.aggregate([
    {
      $match: {
        schoolId,
        ...(academicSessionId ? { sessionId: academicSessionId } : {}),
        endsBefore: null,
      },
    },
    { $group: { _id: "$sectionId", activeCount: { $sum: 1 } } },
  ]);
  const occupancyMap = new Map(occupancy.map((row) => [row._id, row.activeCount]));

  const sectionsByClass = new Map();
  for (const sec of sections) {
    const enriched = {
      ...sec,
      activeStudentCount: occupancyMap.get(sec.id) ?? 0,
    };
    const arr = sectionsByClass.get(sec.classId) ?? [];
    arr.push(enriched);
    sectionsByClass.set(sec.classId, arr);
  }

  res.json({
    items: classes.map((cls) => ({
      ...cls,
      sections: sectionsByClass.get(cls.id) ?? [],
    })),
  });
}

export async function createSection(req, res) {
  const schoolId = req.actor.schoolId;
  const academicSessionId = assertId(req.body?.academicSessionId, "academicSessionId");
  const classId = assertId(req.body?.classId, "classId");
  const name = assertNonEmpty(req.body?.name, "name");
  const code = assertNonEmpty(req.body?.code ?? name.toUpperCase().replace(/\s+/g, "_"), "code");
  const capacity = parseOptionalNonNegativeInt(req.body?.capacity, "capacity");
  const plannedStudentCount = parseOptionalNonNegativeInt(
    req.body?.plannedStudentCount,
    "plannedStudentCount",
  );
  const sortOrder = parseOptionalNonNegativeInt(req.body?.sortOrder, "sortOrder") ?? 1;

  try {
    const created = await withMongoTransaction(async (session) => {
      const acadSession = await AcademicSession.findOne({ id: academicSessionId, schoolId }, null, {
        session,
      }).lean();
      const cls = await SchoolClass.findOne({ id: classId, schoolId }, null, { session }).lean();
      if (!acadSession) {
        throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
      }
      if (!cls) {
        throw new AppError(404, "CLASS_NOT_FOUND", "Class not found.");
      }

      const id = await nextId("sections", session);
      const [sec] = await Section.create(
        [
          {
            id,
            schoolId,
            academicSessionId,
            classId,
            name,
            code,
            sortOrder,
            capacity,
            plannedStudentCount,
            createdAt: new Date(),
          },
        ],
        { session },
      );

      return sec.toObject();
    });

    res.status(201).json(created);
  } catch (err) {
    mapMongoConflict(err, "SECTION_CONFLICT", "Section code already exists in this class/session.");
  }
}

export async function updateSection(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertId(req.params.sectionId, "sectionId");

  const updated = await withMongoTransaction(async (session) => {
    const sec = await Section.findOne({ id: sectionId, schoolId }, null, { session });
    if (!sec) {
      throw new AppError(404, "SECTION_NOT_FOUND", "Section not found.");
    }

    if (req.body?.name !== undefined) sec.name = assertNonEmpty(req.body.name, "name");
    if (req.body?.code !== undefined) sec.code = assertNonEmpty(req.body.code, "code");
    if (req.body?.sortOrder !== undefined) {
      sec.sortOrder = parseOptionalNonNegativeInt(req.body.sortOrder, "sortOrder") ?? sec.sortOrder;
    }
    if (req.body?.plannedStudentCount !== undefined) {
      sec.plannedStudentCount = parseOptionalNonNegativeInt(
        req.body.plannedStudentCount,
        "plannedStudentCount",
      );
    }

    if (req.body?.capacity !== undefined) {
      const nextCapacity = parseOptionalNonNegativeInt(req.body.capacity, "capacity");
      if (nextCapacity !== null) {
        const activeCount = await StudentPlacement.countDocuments(
          {
            schoolId,
            sessionId: sec.academicSessionId,
            classId: sec.classId,
            sectionId: sec.id,
            endsBefore: null,
          },
          { session },
        );
        if (nextCapacity < activeCount) {
          throw new AppError(
            409,
            "CAPACITY_CONFLICT",
            `Capacity ${nextCapacity} is below active section occupancy (${activeCount}).`,
          );
        }
      }
      sec.capacity = nextCapacity;
    }

    await sec.save({ session });
    return sec.toObject();
  });

  res.json(updated);
}

export async function createSubject(req, res) {
  const schoolId = req.actor.schoolId;
  const name = assertNonEmpty(req.body?.name, "name");
  const code = assertNonEmpty(req.body?.code ?? name.toUpperCase().replace(/\s+/g, "_"), "code");
  const classIds = Array.isArray(req.body?.classIds) ? req.body.classIds : [];
  const academicSessionId = req.body?.academicSessionId
    ? assertId(req.body.academicSessionId, "academicSessionId")
    : null;

  try {
    const created = await withMongoTransaction(async (session) => {
      const id = await nextId("subjects", session);
      const [subject] = await Subject.create(
        [{ id, schoolId, name, code, createdAt: new Date() }],
        { session },
      );

      if (classIds.length > 0 && academicSessionId) {
        for (const rawClassId of classIds) {
          const classId = assertId(rawClassId, "classIds");
          const csId = await nextId("class_subjects", session);
          await ClassSubject.create(
            [{ id: csId, schoolId, academicSessionId, classId, subjectId: id }],
            { session },
          );
        }
      }

      return subject.toObject();
    });

    res.status(201).json(created);
  } catch (err) {
    mapMongoConflict(err, "SUBJECT_CONFLICT", "Subject code already exists.");
  }
}

export async function createRoom(req, res) {
  const schoolId = req.actor.schoolId;
  const name = assertNonEmpty(req.body?.name, "name");
  const code = assertNonEmpty(req.body?.code ?? name.toUpperCase().replace(/\s+/g, "_"), "code");
  const capacity = parseOptionalNonNegativeInt(req.body?.capacity, "capacity");
  const location = req.body?.location ? String(req.body.location).trim() : null;

  try {
    const id = await nextId("rooms");
    const room = await Room.create({
      id,
      schoolId,
      name,
      code,
      capacity,
      location,
      createdAt: new Date(),
    });
    res.status(201).json(room.toObject());
  } catch (err) {
    mapMongoConflict(err, "ROOM_CONFLICT", "Room code already exists.");
  }
}

export async function createTeacherAssignment(req, res) {
  const schoolId = req.actor.schoolId;
  const staffIdentityId = assertId(req.body?.staffIdentityId, "staffIdentityId");
  const academicSessionId = assertId(req.body?.academicSessionId, "academicSessionId");
  const classId = assertId(req.body?.classId, "classId");
  const sectionId = assertId(req.body?.sectionId, "sectionId");
  const subjectId = req.body?.subjectId ? assertId(req.body.subjectId, "subjectId") : null;
  const startsOn = req.body?.startsOn ? assertDate(req.body.startsOn, "startsOn") : null;
  const endsOn = req.body?.endsOn ? assertDate(req.body.endsOn, "endsOn") : null;

  if (startsOn && endsOn && endsOn < startsOn) {
    throw new AppError(400, "VALIDATION_ERROR", "endsOn cannot precede startsOn.");
  }

  const created = await withMongoTransaction(async (session) => {
    const staff = await StaffIdentity.findOne({ id: staffIdentityId, schoolId }, null, {
      session,
    }).lean();
    const acadSession = await AcademicSession.findOne({ id: academicSessionId, schoolId }, null, {
      session,
    }).lean();
    const sec = await Section.findOne(
      { id: sectionId, schoolId, academicSessionId, classId },
      null,
      {
        session,
      },
    ).lean();
    if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Staff identity not found.");
    if (!acadSession) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
    if (!sec) {
      throw new AppError(
        404,
        "SECTION_NOT_FOUND",
        "Section not found for the given academicSessionId and classId.",
      );
    }
    if (subjectId) {
      const subj = await Subject.findOne({ id: subjectId, schoolId }, null, { session }).lean();
      if (!subj) throw new AppError(404, "SUBJECT_NOT_FOUND", "Subject not found.");
    }

    const id = await nextId("teacher_assignments", session);
    const now = new Date();
    const [assignment] = await TeacherAssignment.create(
      [
        {
          id,
          schoolId,
          staffIdentityId,
          academicSessionId,
          classId,
          sectionId,
          subjectId,
          startsOn,
          endsOn,
          isActive: req.body?.isActive !== false,
          createdAt: now,
          updatedAt: now,
        },
      ],
      { session },
    );

    await writeAudit(session, {
      schoolId,
      actorId: req.actor.appUserId,
      action: "teacher_assignment.created",
      entityType: "teacher_assignment",
      entityId: id,
      details: { staffIdentityId, academicSessionId, classId, sectionId, subjectId },
    });

    return assignment.toObject();
  });

  res.status(201).json(created);
}

export async function listTeacherAssignments(req, res) {
  const filter = { schoolId: req.actor.schoolId };
  if (req.query?.academicSessionId)
    filter.academicSessionId = String(req.query.academicSessionId).trim();
  if (req.query?.classId) filter.classId = String(req.query.classId).trim();
  if (req.query?.sectionId) filter.sectionId = String(req.query.sectionId).trim();
  if (req.query?.staffIdentityId) filter.staffIdentityId = String(req.query.staffIdentityId).trim();
  if (req.query?.isActive !== undefined) {
    filter.isActive = req.query.isActive === "true" || req.query.isActive === true;
  }

  const items = await TeacherAssignment.find(filter).sort({ id: -1 }).lean();
  res.json({ items });
}

export async function checkTeacherAssignment(req, res) {
  const schoolId = req.actor.schoolId;
  const staffIdentityId = assertId(req.query?.staffIdentityId, "staffIdentityId");
  const academicSessionId = assertId(req.query?.academicSessionId, "academicSessionId");
  const classId = assertId(req.query?.classId, "classId");
  const sectionId = assertId(req.query?.sectionId, "sectionId");
  const date = req.query?.date
    ? assertDate(req.query.date, "date")
    : new Date().toISOString().slice(0, 10);

  const assignment = await TeacherAssignment.findOne({
    schoolId,
    staffIdentityId,
    academicSessionId,
    classId,
    sectionId,
    isActive: true,
    $and: [
      { $or: [{ startsOn: null }, { startsOn: { $lte: date } }] },
      { $or: [{ endsOn: null }, { endsOn: { $gte: date } }] },
    ],
  }).lean();

  res.json({
    assigned: Boolean(assignment),
    assignment: assignment ?? null,
    date,
  });
}

export async function getTeacherWorkspace(req, res) {
  const schoolId = req.actor.schoolId;
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();

  if (!staff) {
    return res.json({ staffIdentity: null, staffLinked: false, today: schoolToday(), sessions: [], classes: [], sections: [], subjects: [], rooms: [], staff: [], assignments: [] });
  }

  const assignments = await TeacherAssignment.find({
    schoolId,
    staffIdentityId: staff.id,
    isActive: true,
  })
    .sort({ academicSessionId: -1, classId: 1, sectionId: 1 })
    .lean();

  const [sessions, classes, sections, subjects, teacherUser, classSubjects, rooms] = await Promise.all([
    AcademicSession.find({
      schoolId,
      $or: [
        { id: { $in: [...new Set(assignments.map((a) => a.academicSessionId))] } },
        { status: { $ne: "closed" } },
      ],
    })
      .sort({ startDate: -1 })
      .lean(),
    SchoolClass.find({
      schoolId,
      id: { $in: [...new Set(assignments.map((a) => a.classId))] },
    }).lean(),
    Section.find({
      schoolId,
      id: { $in: [...new Set(assignments.map((a) => a.sectionId))] },
    }).lean(),
    Subject.find({
      schoolId,
      id: { $in: [...new Set(assignments.map((a) => a.subjectId).filter(Boolean))] },
    }).lean(),
    AppUser.findOne({ schoolId, id: req.actor.appUserId, isActive: true }).lean(),
    ClassSubject.find({ schoolId, academicSessionId: { $in: [...new Set(assignments.map((a) => a.academicSessionId))] }, isActive: { $ne: false } }).lean(),
    Room.find({ schoolId }).sort({ name: 1 }).lean(),
  ]);

  const sessionMap = new Map(sessions.map((s) => [s.id, s]));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const today = schoolToday();
  const todaySessions = resolveAcademicSessions(sessions, today);
  const openSessions = todaySessions.filter((item) => item.status !== "closed");
  const openSessionById = new Map(openSessions.map((item) => [item.id, item]));
  const sessionAssignments = assignments.filter((assignment) => {
    const academicSession = openSessionById.get(assignment.academicSessionId);
    return academicSession &&
      (!assignment.startsOn || assignment.startsOn <= academicSession.endDate) &&
      (!assignment.endsOn || assignment.endsOn >= academicSession.startDate);
  });
  const decoratedAssignments = sessionAssignments.map((a) => ({
    ...a,
    staffId: a.staffIdentityId,
    subjectId: a.subjectId ?? "",
    sessionName: sessionMap.get(a.academicSessionId)?.name ?? "",
    className: classMap.get(a.classId)?.name ?? "",
    sectionName: sectionMap.get(a.sectionId)?.name ?? "",
    sectionCapacity: sectionMap.get(a.sectionId)?.capacity ?? null,
    subjectName: subjectMap.get(a.subjectId)?.name ?? null,
  }));

  res.json({
    staffIdentity: staff,
    staffLinked: true,
    today,
    sessions: todaySessions.filter((item) => item.status !== "closed"),
    classes: classes.filter((item) => sessionAssignments.some((assignment) => assignment.classId === item.id)),
    sections: sections.filter((item) => sessionAssignments.some((assignment) => assignment.sectionId === item.id))
      .map((section) => ({ ...section, sessionId: section.academicSessionId, className: classMap.get(section.classId)?.name ?? "" })),
    subjects: subjects.filter((item) => sessionAssignments.some((assignment) => assignment.subjectId === item.id)),
    rooms,
    staff: [{ ...staff, fullName: teacherUser?.fullName ?? "", name: teacherUser?.fullName ?? "", isAccountActive: Boolean(teacherUser?.isActive), roles: ["teacher"] }],
    classSubjects: [...new Map(classSubjects.filter((item) => sessionAssignments.some((assignment) => assignment.academicSessionId === item.academicSessionId && assignment.classId === item.classId)).map((item) => [`${item.academicSessionId}:${item.classId}`, item])).values()].map((item) => ({
      sessionId: item.academicSessionId,
      academicSessionId: item.academicSessionId,
      classId: item.classId,
      subjectIds: classSubjects.filter((row) => row.academicSessionId === item.academicSessionId && row.classId === item.classId).map((row) => row.subjectId),
    })),
    assignments: decoratedAssignments,
  });
}

const schoolDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});

function schoolToday() {
  return schoolDateFormatter.format(new Date());
}

function resolveAcademicSessions(sessions, today) {
  const current = sessions.find((session) =>
    session.activateOnStart && session.status !== "closed" && session.startDate <= today && today <= session.endDate
  ) ?? (!sessions.some((session) => session.activateOnStart && session.startDate <= today)
    ? sessions.find((session) => !session.activateOnStart && session.isCurrent)
    : undefined);
  return sessions.map((session) => {
    const isCurrent = session.id === current?.id;
    const ended = session.activateOnStart && session.endDate < today;
    const status = isCurrent ? "active" : session.status === "closed" || ended ? "closed" : "upcoming";
    return { ...session, isCurrent, status };
  });
}


export async function getSchoolWorkspace(req, res) {
  const schoolId = req.actor.schoolId;
  const db = await connectMongo();
  const scoped = { schoolId };
  const [school, sessions, classes, sections, subjects, rooms, users, grants, identities,
    assignments, occupancy, classSubjects, subjectPresets] = await Promise.all([
    School.findOne({ id: schoolId }, "defaultSectionCapacity").lean(),
    AcademicSession.find(scoped, "-_id").sort({ startDate: -1 }).lean(),
    SchoolClass.find(scoped, "-_id").sort({ sortOrder: 1, name: 1 }).lean(),
    Section.find(scoped, "-_id").sort({ sortOrder: 1, name: 1 }).lean(),
    Subject.find(scoped, "-_id").sort({ name: 1 }).lean(),
    Room.find(scoped, "-_id").sort({ name: 1 }).lean(),
    AppUser.find(scoped, "id fullName email isActive -_id").sort({ fullName: 1 }).lean(),
    RoleGrant.find(scoped, "appUserId role").sort({ role: 1 }).lean(),
    StaffIdentity.find(scoped, "-_id").sort({ employeeCode: 1 }).lean(),
    TeacherAssignment.find({ schoolId, isActive: true }, "-_id").lean(),
    StudentPlacement.aggregate([{ $match: { schoolId, endsBefore: null } },
      { $group: { _id: "$sectionId", count: { $sum: 1 } } }]),
    ClassSubject.aggregate([{ $match: { schoolId, isActive: { $ne: false } } },
      { $group: { _id: { sessionId: "$academicSessionId", classId: "$classId" }, subjectIds: { $addToSet: "$subjectId" } } },
      { $project: { _id: 0, sessionId: "$_id.sessionId", classId: "$_id.classId", subjectIds: 1 } }]),
    db.collection("subject_presets").find(scoped, { projection: { _id: 0, id: 1, name: 1, subjectIds: 1 } }).sort({ name: 1 }).toArray(),
  ]);
  const byId = rows => new Map(rows.map(row => [row.id, row]));
  const accountById = byId(users);
  const classById = byId(classes);
  const sessionById = byId(sessions);
  const sectionById = byId(sections);
  const subjectById = byId(subjects);
  const roles = new Map();
  for (const { appUserId, role } of grants) {
    if (!roles.has(appUserId)) roles.set(appUserId, []);
    roles.get(appUserId).push(role);
  }
  const staff = identities.map(identity => {
    const account = accountById.get(identity.appUserId);
    return { ...identity, fullName: account?.fullName, email: account?.email,
      isAccountActive: account?.isActive, roles: roles.get(identity.appUserId) || [] };
  });
  const staffById = byId(staff);
  const occupied = new Map(occupancy.map(row => [row._id, row.count]));
  const staffAccounts = new Set(staff.map(row => row.appUserId));
  const today = schoolToday();
  res.json({
    today, sessions: resolveAcademicSessions(sessions, today), classes, subjects, rooms,
    staff, classSubjects, subjectPresets, defaultSectionCapacity: school?.defaultSectionCapacity ?? null,
    clearSetupEnabled: false,
    sections: sections.map(row => ({ ...row, className: classById.get(row.classId)?.name,
      enrolledCount: occupied.get(row.id) || 0 })),
    accounts: users.filter(row => row.isActive && !staffAccounts.has(row.id)).map(row => ({
      id: row.id, fullName: row.fullName, email: row.email, roles: roles.get(row.id) || [],
    })),
    assignments: assignments.map(row => ({ ...row, employeeCode: staffById.get(row.staffIdentityId)?.employeeCode,
      staffName: staffById.get(row.staffIdentityId)?.fullName, sessionName: sessionById.get(row.academicSessionId)?.name,
      className: classById.get(row.classId)?.name, sectionName: sectionById.get(row.sectionId)?.name,
      sectionCapacity: sectionById.get(row.sectionId)?.capacity, subjectName: subjectById.get(row.subjectId)?.name ?? null })),
  });
}
