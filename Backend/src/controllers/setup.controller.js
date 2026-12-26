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
import { VALID_ROLES } from "./admin.controller.js";
import { permissionsForRoles } from "../policy/permissions.js";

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

    res.status(201).json({ ...created, session: created });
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
  const isBatch = Array.isArray(req.body?.classes);
  const defaultSectionCapacity = parseOptionalNonNegativeInt(
    req.body?.defaultSectionCapacity,
    "defaultSectionCapacity",
  );

  try {
    const result = await withMongoTransaction(async (session) => {
      const acadSession = await AcademicSession.findOne({ id: academicSessionId, schoolId }, null, {
        session,
      }).lean();
      if (!acadSession) {
        throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
      }

      const classItems = isBatch
        ? req.body.classes
        : [
            {
              name: req.body?.name,
              code: req.body?.code,
              sortOrder: req.body?.sortOrder,
              sections: req.body?.sections,
            },
          ];

      if (classItems.length === 0) {
        throw new AppError(400, "VALIDATION_ERROR", "At least one class entry is required.");
      }

      const createdClasses = [];
      const createdSections = [];

      for (let c = 0; c < classItems.length; c += 1) {
        const entry = classItems[c] ?? {};
        let clsDoc;

        if (entry.classId) {
          const existingId = assertId(entry.classId, `classes[${c}].classId`);
          clsDoc = await SchoolClass.findOne({ id: existingId, schoolId }, null, {
            session,
          }).lean();
          if (!clsDoc) {
            throw new AppError(404, "CLASS_NOT_FOUND", "Class not found.");
          }
        } else {
          const name = assertNonEmpty(entry.name, isBatch ? `classes[${c}].name` : "name");
          const code = assertNonEmpty(
            entry.code ?? name.toUpperCase().replace(/\s+/g, "_"),
            isBatch ? `classes[${c}].code` : "code",
          );
          const sortOrder =
            parseOptionalNonNegativeInt(entry.sortOrder, "sortOrder") ?? c + 1;
          const classId = await nextId("classes", session);
          const [createdCls] = await SchoolClass.create(
            [{ id: classId, schoolId, name, code, sortOrder, createdAt: new Date() }],
            { session },
          );
          clsDoc = createdCls.toObject();
          createdClasses.push(clsDoc);
        }

        const sectionInputs = Array.isArray(entry.sections) ? entry.sections : [];
        for (let i = 0; i < sectionInputs.length; i += 1) {
          const item = sectionInputs[i] ?? {};
          const secName = assertNonEmpty(item.name, `sections[${i}].name`);
          const secCode = assertNonEmpty(
            item.code ?? secName.toUpperCase().replace(/\s+/g, "_"),
            `sections[${i}].code`,
          );
          const capacity =
            parseOptionalNonNegativeInt(item.capacity, `sections[${i}].capacity`) ??
            defaultSectionCapacity;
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
                classId: clsDoc.id,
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
          entityId: clsDoc.id,
          details: { name: clsDoc.name, code: clsDoc.code, academicSessionId },
        });
      }

      if (defaultSectionCapacity !== null) {
        await School.updateOne(
          { id: schoolId },
          { $set: { defaultSectionCapacity } },
          { session },
        );
      }

      if (isBatch) {
        return {
          classes: createdClasses,
          createdClasses,
          sections: createdSections,
          sectionCount: createdSections.length,
        };
      }
      return { class: createdClasses[0], sections: createdSections };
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

    if (req.body?.homeRoomId !== undefined) {
      if (req.body.homeRoomId === null || req.body.homeRoomId === "") {
        sec.homeRoomId = null;
      } else {
        const roomId = assertId(req.body.homeRoomId, "homeRoomId");
        const exists = await Room.exists({ id: roomId, schoolId }).session(session);
        if (!exists) {
          throw new AppError(404, "ROOM_NOT_FOUND", "Room not found in this school.");
        }
        sec.homeRoomId = roomId;
      }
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

    res.status(201).json({ ...created, subject: created });
  } catch (err) {
    mapMongoConflict(err, "SUBJECT_CONFLICT", "Subject code already exists.");
  }
}

const VALID_ROOM_TYPES = ["classroom", "lab", "hall", "other"];
function parseRoomType(raw, fallback = "classroom") {
  if (raw === undefined || raw === null || String(raw).trim() === "") return fallback;
  const val = String(raw).trim().toLowerCase();
  if (!VALID_ROOM_TYPES.includes(val)) {
    throw new AppError(400, "VALIDATION_ERROR", `roomType must be one of: ${VALID_ROOM_TYPES.join(", ")}.`);
  }
  return val;
}
function makeRoomCode(name) {
  return String(name ?? "")
    .normalize("NFKD")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "ROOM";
}
function formatHomeRoomName(className, sectionName) {
  const c = String(className ?? "").replace(/^class\s+/i, "").trim();
  const s = String(sectionName ?? "").replace(/^section\s+/i, "").trim();
  const label = [c, s].filter(Boolean).join("-");
  return label ? `Room ${label}` : "Room";
}

export async function createRoom(req, res) {
  const schoolId = req.actor.schoolId;
  const name = assertNonEmpty(req.body?.name, "name");
  const code = req.body?.code ? assertNonEmpty(req.body.code, "code") : makeRoomCode(name);
  const roomType = parseRoomType(req.body?.roomType, "classroom");
  const capacity = parseOptionalNonNegativeInt(req.body?.capacity, "capacity");
  const location = req.body?.location ? String(req.body.location).trim() : null;

  try {
    const id = await nextId("rooms");
    const room = await Room.create({
      id,
      schoolId,
      name,
      code,
      roomType,
      capacity,
      location,
      createdAt: new Date(),
    });
    res.status(201).json(room.toObject());
  } catch (err) {
    mapMongoConflict(err, "ROOM_CONFLICT", "Room code already exists.");
  }
}

export async function updateRoom(req, res) {
  const schoolId = req.actor.schoolId;
  const roomId = assertId(req.params.roomId, "roomId");

  const room = await Room.findOne({ id: roomId, schoolId });
  if (!room) {
    throw new AppError(404, "ROOM_NOT_FOUND", "Room not found.");
  }

  if (req.body?.name !== undefined) {
    room.name = assertNonEmpty(req.body.name, "name");
  }
  if (req.body?.code !== undefined) {
    room.code = assertNonEmpty(req.body.code, "code");
  }
  if (req.body?.roomType !== undefined) {
    room.roomType = parseRoomType(req.body.roomType, room.roomType || "classroom");
  }
  if (req.body?.capacity !== undefined) {
    room.capacity = req.body.capacity === "" ? null : parseOptionalNonNegativeInt(req.body.capacity, "capacity");
  }
  if (req.body?.location !== undefined) {
    room.location = req.body.location ? String(req.body.location).trim() : null;
  }

  try {
    await room.save();
    res.json(room.toObject());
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
    const alsoMakeClassTeacher = Boolean(req.body?.alsoMakeClassTeacher) && Boolean(subjectId);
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

    if (alsoMakeClassTeacher) {
      const existingClassTeacher = await TeacherAssignment.exists({
        schoolId,
        staffIdentityId,
        academicSessionId,
        sectionId,
        subjectId: null,
        isActive: true,
      }).session(session);
      if (!existingClassTeacher) {
        const ctId = await nextId("teacher_assignments", session);
        await TeacherAssignment.create(
          [
            {
              id: ctId,
              schoolId,
              staffIdentityId,
              academicSessionId,
              classId,
              sectionId,
              subjectId: null,
              startsOn,
              endsOn,
              isActive: req.body?.isActive !== false,
              createdAt: now,
              updatedAt: now,
            },
          ],
          { session },
        );
      }
    }

    await writeAudit(session, {
      schoolId,
      actorId: req.actor.appUserId,
      action: "teacher_assignment.created",
      entityType: "teacher_assignment",
      entityId: id,
      details: { staffIdentityId, academicSessionId, classId, sectionId, subjectId, alsoMakeClassTeacher },
    });

    return assignment.toObject();
  });

  res.status(201).json(created);
}

export async function bulkCreateTeacherAssignments(req, res) {
  const schoolId = req.actor.schoolId;
  const items = Array.isArray(req.body?.assignments) ? req.body.assignments : [];
  if (!items.length) {
    throw new AppError(400, "VALIDATION_ERROR", "assignments must be a non-empty array.");
  }

  const created = await withMongoTransaction(async (session) => {
    const now = new Date();
    const results = [];
    for (const item of items) {
      const staffIdentityId = assertId(item?.staffIdentityId, "staffIdentityId");
      const academicSessionId = assertId(item?.academicSessionId, "academicSessionId");
      const classId = assertId(item?.classId, "classId");
      const sectionId = assertId(item?.sectionId, "sectionId");
      const subjectId = item?.subjectId ? assertId(item.subjectId, "subjectId") : null;
      const startsOn = item?.startsOn ? assertDate(item.startsOn, "startsOn") : null;
      const endsOn = item?.endsOn ? assertDate(item.endsOn, "endsOn") : null;
      if (startsOn && endsOn && endsOn < startsOn) {
        throw new AppError(400, "VALIDATION_ERROR", "endsOn cannot precede startsOn.");
      }

      const [staff, acadSession, sec] = await Promise.all([
        StaffIdentity.findOne({ id: staffIdentityId, schoolId }, null, { session }).lean(),
        AcademicSession.findOne({ id: academicSessionId, schoolId }, null, { session }).lean(),
        Section.findOne({ id: sectionId, schoolId, academicSessionId, classId }, null, { session }).lean(),
      ]);
      if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Staff identity not found.");
      if (!acadSession) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
      if (!sec) {
        throw new AppError(404, "SECTION_NOT_FOUND", "Section not found for the given academicSessionId and classId.");
      }
      if (subjectId) {
        const subj = await Subject.findOne({ id: subjectId, schoolId }, null, { session }).lean();
        if (!subj) throw new AppError(404, "SUBJECT_NOT_FOUND", "Subject not found.");
      }

      const existing = await TeacherAssignment.findOne({
        schoolId,
        staffIdentityId,
        academicSessionId,
        classId,
        sectionId,
        subjectId,
        isActive: true,
      }, null, { session }).lean();
      if (existing) {
        results.push(existing);
        continue;
      }

      const id = await nextId("teacher_assignments", session);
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
            isActive: item?.isActive !== false,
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
        details: { staffIdentityId, academicSessionId, classId, sectionId, subjectId, bulk: true },
      });
      results.push(assignment.toObject());
    }
    return results;
  });

  res.status(201).json({ assignments: created, count: created.length });
}

export async function updateTeacherAssignment(req, res) {
  const schoolId = req.actor.schoolId;
  const assignmentId = assertId(req.params?.assignmentId, "assignmentId");
  const updates = { updatedAt: new Date() };
  if (typeof req.body?.isActive === "boolean") updates.isActive = req.body.isActive;
  if (req.body?.startsOn !== undefined) {
    updates.startsOn = req.body.startsOn ? assertDate(req.body.startsOn, "startsOn") : null;
  }
  if (req.body?.endsOn !== undefined) {
    updates.endsOn = req.body.endsOn ? assertDate(req.body.endsOn, "endsOn") : null;
  }
  if (updates.startsOn && updates.endsOn && updates.endsOn < updates.startsOn) {
    throw new AppError(400, "VALIDATION_ERROR", "endsOn cannot precede startsOn.");
  }

  const updated = await withMongoTransaction(async (session) => {
    const doc = await TeacherAssignment.findOneAndUpdate(
      { id: assignmentId, schoolId },
      { $set: updates },
      { session, returnDocument: "after" },
    ).lean();
    if (!doc) throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "Teacher assignment not found.");

    await writeAudit(session, {
      schoolId,
      actorId: req.actor.appUserId,
      action: updates.isActive === false ? "teacher_assignment.revoked" : "teacher_assignment.updated",
      entityType: "teacher_assignment",
      entityId: assignmentId,
      details: updates,
    });
    return doc;
  });

  res.json(updated);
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

export async function assignmentOverview(req,res) {
  const schoolId = req.actor.schoolId;
  const academicSessionId = assertId(req.query.academicSessionId, "academicSessionId");
  const filter = {schoolId, academicSessionId};
  const [rows, people, staff, classes, sections, subjects] = await Promise.all([
    TeacherAssignment.find(filter).sort({createdAt:-1}).lean(), AppUser.find({schoolId},"id fullName").lean(),
    StaffIdentity.find({schoolId},"id appUserId").lean(), SchoolClass.find({schoolId},"id name").lean(),
    Section.find({schoolId,academicSessionId},"id name").lean(), Subject.find({schoolId},"id name").lean(),
  ]);
  const names = records => new Map(records.map(r=>[r.id,r.name]));
  const users = new Map(people.map(p=>[p.id,p.fullName]));
  const staffNames = new Map(staff.map(s=>[s.id,users.get(s.appUserId)]));
  const classNames = names(classes), sectionNames = names(sections), subjectNames = names(subjects);
  const workload = new Map();
  const assignments = rows.map(row=>{
    const staffName = staffNames.get(row.staffIdentityId);
    if(row.isActive) {
      const total = workload.get(row.staffIdentityId) || {staffIdentityId:row.staffIdentityId,staffName,assignmentCount:0,sections:new Set()};
      total.assignmentCount++;
      total.sections.add(row.sectionId);
      workload.set(row.staffIdentityId,total);
    }
    return {...row,staffName,className:classNames.get(row.classId),sectionName:sectionNames.get(row.sectionId),subjectName:subjectNames.get(row.subjectId)};
  });
  if(req.path.endsWith("/history")) return res.json({assignments});
  res.json({workload:Array.from(workload.values(),({sections,...row})=>({...row,sectionCount:sections.size}))});
}

export async function sessionHistory(req,res) {
  const history = await AcademicSessionHistory.find({schoolId:req.actor.schoolId,sessionId:req.params.id}).sort({createdAt:-1}).lean();
  res.json({history});
}

export async function createClass(req, res) {
  const schoolId = req.actor.schoolId;
  const name = assertNonEmpty(req.body?.name, "name");
  const code = assertNonEmpty(req.body?.code ?? name.toUpperCase().replace(/\s+/g, "_"), "code");
  const sortOrder = parseOptionalNonNegativeInt(req.body?.sortOrder, "sortOrder") ?? 1;
  try {
    const id = await nextId("classes");
    const cls = await SchoolClass.create({ id, schoolId, name, code, sortOrder, createdAt: new Date() });
    const obj = cls.toObject();
    res.status(201).json({ ...obj, class: obj });
  } catch (err) {
    mapMongoConflict(err, "CLASS_CONFLICT", "Class code already exists.");
  }
}

export async function updateClass(req, res) {
  const schoolId = req.actor.schoolId;
  const classId = assertId(req.params.classId, "classId");
  const update = {};
  if (req.body?.name !== undefined) update.name = assertNonEmpty(req.body.name, "name");
  if (req.body?.code !== undefined) update.code = assertNonEmpty(req.body.code, "code");
  if (req.body?.sortOrder !== undefined) {
    update.sortOrder = parseOptionalNonNegativeInt(req.body.sortOrder, "sortOrder") ?? 1;
  }
  try {
    const updated = await SchoolClass.findOneAndUpdate(
      { id: classId, schoolId },
      { $set: update },
      { returnDocument: "after" },
    ).lean();
    if (!updated) throw new AppError(404, "CLASS_NOT_FOUND", "Class not found.");
    res.json({ ...updated, class: updated });
  } catch (err) {
    mapMongoConflict(err, "CLASS_CONFLICT", "Class code already exists.");
  }
}

export async function deleteClass(req, res) {
  const schoolId = req.actor.schoolId;
  const classId = assertId(req.params.classId, "classId");
  const hasSections = await Section.exists({ schoolId, classId });
  if (hasSections) {
    throw new AppError(409, "CLASS_IN_USE", "Delete sections in this class before deleting the class.");
  }
  const deleted = await SchoolClass.findOneAndDelete({ id: classId, schoolId }).lean();
  if (!deleted) throw new AppError(404, "CLASS_NOT_FOUND", "Class not found.");
  res.json({ deleted: true, id: classId });
}

export async function deleteSection(req, res) {
  const schoolId = req.actor.schoolId;
  const sectionId = assertId(req.params.sectionId, "sectionId");
  const hasPlacements = await StudentPlacement.exists({ schoolId, sectionId });
  if (hasPlacements) {
    throw new AppError(409, "SECTION_IN_USE", "Section has student placements and cannot be deleted.");
  }
  const deleted = await Section.findOneAndDelete({ id: sectionId, schoolId }).lean();
  if (!deleted) throw new AppError(404, "SECTION_NOT_FOUND", "Section not found.");
  res.json({ deleted: true, id: sectionId });
}

export async function createRoomsBulk(req, res) {
  const schoolId = req.actor.schoolId;
  const items = Array.isArray(req.body?.rooms) ? req.body.rooms : [];
  if (items.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "rooms must be a non-empty array.");
  }
  try {
    const created = await withMongoTransaction(async (session) => {
      const rooms = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i] ?? {};
        const name = assertNonEmpty(item.name, `rooms[${i}].name`);
        const code = item.code ? assertNonEmpty(item.code, `rooms[${i}].code`) : makeRoomCode(name);
        const roomType = parseRoomType(item.roomType, "classroom");
        const capacity = item.capacity === "" ? null : parseOptionalNonNegativeInt(item.capacity, `rooms[${i}].capacity`);
        const location = item.location ? String(item.location).trim() : null;
        const id = await nextId("rooms", session);
        const [doc] = await Room.create(
          [{ id, schoolId, name, code, roomType, capacity, location, createdAt: new Date() }],
          { session },
        );
        rooms.push(doc.toObject());
      }
      return rooms;
    });
    res.status(201).json({ rooms: created });
  } catch (err) {
    mapMongoConflict(err, "ROOM_CONFLICT", "Room code already exists.");
  }
}

export async function createRoomsFromSections(req, res) {
  const schoolId = req.actor.schoolId;
  const requestedSessionId = req.body?.academicSessionId ? assertId(req.body.academicSessionId, "academicSessionId") : null;
  const linkSections = req.body?.linkSections !== false;
  const defaultCapacity = req.body?.defaultCapacity === "" || req.body?.defaultCapacity === undefined || req.body?.defaultCapacity === null
    ? null
    : parseOptionalNonNegativeInt(req.body.defaultCapacity, "defaultCapacity");

  const result = await withMongoTransaction(async (session) => {
    const sessions = await AcademicSession.find({ schoolId }).sort({ startDate: -1 }).session(session).lean();
    const targetSession = requestedSessionId
      ? sessions.find((s) => s.id === requestedSessionId)
      : (sessions.find((s) => s.isCurrent) ?? sessions[0]);
    if (!targetSession) {
      throw new AppError(404, "SESSION_NOT_FOUND", "No academic session found for this school.");
    }

    const [classes, sections, existingRooms] = await Promise.all([
      SchoolClass.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).session(session).lean(),
      Section.find({ schoolId, academicSessionId: targetSession.id }).sort({ sortOrder: 1, name: 1 }).session(session),
      Room.find({ schoolId }).session(session).lean(),
    ]);

    const classById = new Map(classes.map((c, idx) => [c.id, { name: c.name, order: idx }]));
    const roomByName = new Map(existingRooms.map((r) => [r.name.trim().toLowerCase(), r]));
    const usedCodes = new Set(existingRooms.map((r) => r.code.trim().toUpperCase()));

    const sortedSections = [...sections].sort((a, b) => {
      const ca = classById.get(a.classId)?.order ?? 9999;
      const cb = classById.get(b.classId)?.order ?? 9999;
      return ca - cb || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
    });

    const created = [];
    let linkedCount = 0;
    let skippedCount = 0;

    for (const sec of sortedSections) {
      const cls = classById.get(sec.classId);
      const roomName = formatHomeRoomName(cls?.name || "", sec.name);
      const existing = roomByName.get(roomName.toLowerCase());
      if (existing) {
        if (linkSections && !sec.homeRoomId) {
          sec.homeRoomId = existing.id;
          await sec.save({ session });
          linkedCount += 1;
        } else {
          skippedCount += 1;
        }
        continue;
      }

      let code = makeRoomCode(roomName);
      let suffix = 2;
      while (usedCodes.has(code.toUpperCase())) {
        code = `${makeRoomCode(roomName).slice(0, 35)}-${suffix}`;
        suffix += 1;
      }
      usedCodes.add(code.toUpperCase());

      const id = await nextId("rooms", session);
      const [doc] = await Room.create(
        [{
          id,
          schoolId,
          name: roomName,
          code,
          roomType: "classroom",
          capacity: defaultCapacity,
          location: null,
          createdAt: new Date(),
        }],
        { session },
      );
      const obj = doc.toObject();
      roomByName.set(roomName.toLowerCase(), obj);
      created.push(obj);

      if (linkSections && !sec.homeRoomId) {
        sec.homeRoomId = obj.id;
        await sec.save({ session });
        linkedCount += 1;
      }
    }

    return { createdCount: created.length, linkedCount, skippedCount, rooms: created };
  });

  res.status(201).json(result);
}

export async function setClassSubjects(req, res) {
  const schoolId = req.actor.schoolId;
  const classId = assertId(req.params.classId, "classId");
  const academicSessionId = assertId(req.body?.academicSessionId, "academicSessionId");
  const subjectIds = Array.isArray(req.body?.subjectIds)
    ? [...new Set(req.body.subjectIds.map((id) => assertId(id, "subjectIds")))]
    : [];

  await withMongoTransaction(async (session) => {
    await ClassSubject.deleteMany({ schoolId, academicSessionId, classId }, { session });
    for (const subjectId of subjectIds) {
      const id = await nextId("class_subjects", session);
      await ClassSubject.create(
        [{ id, schoolId, academicSessionId, classId, subjectId }],
        { session },
      );
    }
  });

  res.json({ saved: true, classId, academicSessionId, subjectIds });
}

export async function saveSubjectPreset(req, res) {
  const schoolId = req.actor.schoolId;
  const db = await connectMongo();
  const name = assertNonEmpty(req.body?.name, "name");
  const subjectIds = Array.isArray(req.body?.subjectIds)
    ? req.body.subjectIds.map((id) => String(id).trim()).filter(Boolean)
    : [];
  const presetId = req.params?.id ? String(req.params.id).trim() : await nextId("subject_presets");
  const doc = { id: presetId, schoolId, name, subjectIds, updatedAt: new Date() };
  await db.collection("subject_presets").updateOne(
    { id: presetId, schoolId },
    { $set: doc },
    { upsert: true },
  );
  res.status(req.params?.id ? 200 : 201).json({ preset: doc });
}

export async function createStarterSubjectPreset(req, res) {
  const schoolId = req.actor.schoolId;
  const db = await connectMongo();
  const starter = [
    { name: "English", code: "ENG" },
    { name: "Mathematics", code: "MATH" },
    { name: "Science", code: "SCI" },
    { name: "Social Studies", code: "SST" },
  ];
  const subjectIds = [];
  for (const item of starter) {
    let existing = await Subject.findOne({ schoolId, code: item.code }).lean();
    if (!existing) {
      const id = await nextId("subjects");
      const created = await Subject.create({ id, schoolId, name: item.name, code: item.code });
      existing = created.toObject();
    }
    subjectIds.push(existing.id);
  }
  const presetId = await nextId("subject_presets");
  const preset = { id: presetId, schoolId, name: "Common Subjects", subjectIds, updatedAt: new Date() };
  await db.collection("subject_presets").insertOne(preset);
  res.status(201).json({ preset });
}

export async function listAuditEvents(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.query?.targetType) filter.targetType = String(req.query.targetType).trim();
  if (req.query?.action) filter.action = String(req.query.action).trim();
  if (req.query?.beforeId) {
    const beforeId = String(req.query.beforeId).trim();
    const anchor = await AuditEvent.findOne({ schoolId, id: beforeId }).select("id createdAt").lean();
    if (anchor?.createdAt) {
      filter.$or = [
        { createdAt: { $lt: anchor.createdAt } },
        { createdAt: anchor.createdAt, id: { $lt: anchor.id } },
      ];
    } else {
      filter.id = { $lt: beforeId };
    }
  }
  const limit = Math.min(200, Math.max(1, Number(req.query?.limit || 50)));
  const events = await AuditEvent.find(filter).sort({ createdAt: -1, id: -1 }).limit(limit).lean();
  res.json({ events });
}

export async function listStaffIdentities(req, res) {
  const staff = await StaffIdentity.find({ schoolId: req.actor.schoolId })
    .sort({ employeeCode: 1, id: 1 })
    .lean();
  res.json({ staff });
}

export async function createStaffIdentity(req, res) {
  const schoolId = req.actor.schoolId;
  const appUserId = assertId(req.body?.appUserId, "appUserId");
  const employeeCode = assertNonEmpty(req.body?.employeeCode, "employeeCode");
  const jobTitle = req.body?.jobTitle ? String(req.body.jobTitle).trim() : null;
  const department = req.body?.department ? String(req.body.department).trim() : null;
  if (req.body?.roles !== undefined && !Array.isArray(req.body.roles)) {
    throw new AppError(400, "VALIDATION_ERROR", "roles must be an array.");
  }
  const requestedRoles = [...new Set(
    (Array.isArray(req.body?.roles) ? req.body.roles : [])
      .map((role) => (typeof role === "string" ? role.trim() : ""))
      .filter(Boolean),
  )];
  const invalidRoles = requestedRoles.filter((role) => !VALID_ROLES.includes(role));
  if (invalidRoles.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid role.", [
      { field: "roles", message: `Roles must be chosen from: ${VALID_ROLES.join(", ")}.` },
    ]);
  }
  if (requestedRoles.length > 0) {
    if (String(appUserId) === String(req.actor.appUserId)) {
      throw new AppError(
        403,
        "SELF_ROLE_GRANT_FORBIDDEN",
        "Another authorised administrator must grant roles to your account.",
      );
    }
    const actorPermissions = Array.isArray(req.actor.permissions)
      ? req.actor.permissions
      : permissionsForRoles(req.actor.roles);
    if (
      !actorPermissions.includes("school.admin.manage")
      && requestedRoles.some((role) => ["admin", "principal"].includes(role))
    ) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to grant Administrator or Principal roles.");
    }
  }

  try {
    const created = await withMongoTransaction(async (session) => {
      const user = await AppUser.findOne({ id: appUserId, schoolId }, null, { session }).lean();
      if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "School account not found.");
      }

      const id = await nextId("staff_identities", session);
      const now = new Date();
      const [staff] = await StaffIdentity.create(
        [
          {
            id,
            schoolId,
            appUserId,
            employeeCode,
            jobTitle,
            department,
            isActive: req.body?.isActive !== false,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session },
      );

      const grantedRoles = [];
      for (const role of requestedRoles) {
        const exists = await RoleGrant.exists({ schoolId, appUserId, role }).session(session);
        if (!exists) {
          const grantId = await nextId("role_grants", session);
          await RoleGrant.create(
            [
              {
                id: grantId,
                schoolId,
                appUserId,
                role,
                grantedBy: req.actor.appUserId,
                createdAt: now,
              },
            ],
            { session },
          );
          grantedRoles.push(role);
        }
      }

      await writeAudit(session, {
        schoolId,
        actorId: req.actor.appUserId,
        action: "staff_identity.created",
        entityType: "staff_identity",
        entityId: id,
        details: { appUserId, employeeCode, grantedRoles },
      });

      return staff.toObject();
    });

    res.status(201).json({ staff: created });
  } catch (err) {
    mapMongoConflict(err, "STAFF_CONFLICT", "Staff identity or employee code already exists.");
  }
}

export async function updateStaffIdentity(req, res) {
  const schoolId = req.actor.schoolId;
  const staffIdentityId = assertId(req.params.staffIdentityId, "staffIdentityId");
  const update = { updatedAt: new Date() };

  if (req.body?.employeeCode !== undefined) {
    update.employeeCode = assertNonEmpty(req.body.employeeCode, "employeeCode");
  }
  if (req.body?.jobTitle !== undefined) {
    update.jobTitle = req.body.jobTitle ? String(req.body.jobTitle).trim() : null;
  }
  if (req.body?.department !== undefined) {
    update.department = req.body.department ? String(req.body.department).trim() : null;
  }
  if (req.body?.isActive !== undefined) {
    update.isActive = Boolean(req.body.isActive);
  }

  try {
    const updated = await withMongoTransaction(async (session) => {
      const staff = await StaffIdentity.findOneAndUpdate(
        { id: staffIdentityId, schoolId },
        { $set: update },
        { session, returnDocument: "after" },
      ).lean();
      if (!staff) {
        throw new AppError(404, "STAFF_NOT_FOUND", "Staff profile not found.");
      }

      await writeAudit(session, {
        schoolId,
        actorId: req.actor.appUserId,
        action: "staff_identity.updated",
        entityType: "staff_identity",
        entityId: staffIdentityId,
        details: update,
      });

      return staff;
    });

    res.json({ staff: updated });
  } catch (err) {
    mapMongoConflict(err, "STAFF_CONFLICT", "Employee code already exists.");
  }
}
