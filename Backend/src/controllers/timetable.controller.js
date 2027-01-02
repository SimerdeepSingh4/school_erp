import crypto from "node:crypto";
import { resolvePortalStudentScope } from "../utils/portalScope.js";
import {
  AcademicSession,
  AppUser,
  AuditEvent,
  ClassSubject,
  LessonMaterial,
  LessonPlan,
  Room,
  RoleGrant,
  SchoolClass,
  SchoolCalendarEvent,
  SchoolServicePolicy,
  Section,
  StaffIdentity,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
  Subject,
  TeacherAssignment,
  TimetableDraft,
  TimetableEntry,
  TimetablePeriod,
  TimetableSubstitution,
  TeacherSyllabus,
  TeacherSyllabusVersion,
} from "../models/index.js";
import { nextId, nextIds, withMongoTransaction } from "../config/db.js";
import { deleteObject, downloadObject, uploadObject } from "../integrations/storage.js";
import { AppError } from "../middleware/requestContext.js";
import { findSchoolHoliday } from "../utils/schoolCalendar.js";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SYLLABUS_BYTES = 10 * 1024 * 1024;
const schoolDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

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

async function decorateSyllabusRows(rows) {
  if (!rows.length) return [];
  const schoolId = rows[0].schoolId;
  const ids = (field) => [...new Set(rows.map((row) => row[field]).filter(Boolean))];
  const [sessions, classes, sections, subjects, staff] = await Promise.all([
    AcademicSession.find({ schoolId, id: { $in: ids("academicSessionId") } }).lean(),
    SchoolClass.find({ schoolId, id: { $in: ids("classId") } }).lean(),
    Section.find({ schoolId, id: { $in: ids("sectionId") } }).lean(),
    Subject.find({ schoolId, id: { $in: ids("subjectId") } }).lean(),
    StaffIdentity.find({ schoolId, id: { $in: ids("staffIdentityId") } }).lean(),
  ]);
  const users = await AppUser.find({ schoolId, id: { $in: staff.map((item) => item.appUserId) } }).lean();
  const byId = (items) => new Map(items.map((item) => [item.id, item]));
  const sessionById = byId(sessions);
  const classById = byId(classes);
  const sectionById = byId(sections);
  const subjectById = byId(subjects);
  const userById = byId(users);
  return rows.map((row) => {
    const privateSafe = { ...row };
    delete privateSafe.objectKey;
    delete privateSafe.uploadedBy;
    const teacher = staff.find((item) => item.id === row.staffIdentityId);
    const section = sectionById.get(row.sectionId);
    return {
      ...privateSafe,
      sessionName: sessionById.get(row.academicSessionId)?.name ?? "",
      className: classById.get(row.classId)?.name ?? "",
      sectionName: section?.name ?? "",
      subjectName: subjectById.get(row.subjectId)?.name ?? "",
      teacherName: userById.get(teacher?.appUserId)?.fullName ?? "",
    };
  });
}

async function findCurrentTeacherAssignment({ schoolId, appUserId, teacherAssignmentId, session = null }) {
  const options = session ? { session } : undefined;
  const staff = await StaffIdentity.findOne({ schoolId, appUserId, isActive: true }, null, options).lean();
  if (!staff) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "An active teacher identity is required.");
  const today = schoolDay();
  const assignment = await TeacherAssignment.findOne({
    ...(teacherAssignmentId ? { id: teacherAssignmentId } : {}),
    schoolId, staffIdentityId: staff.id, isActive: true, subjectId: { $type: "string", $ne: "" },
    $and: [
      { $or: [{ startsOn: null }, { startsOn: { $lte: today } }] },
      { $or: [{ endsOn: null }, { endsOn: { $gte: today } }] },
    ],
  }, null, options).lean();
  if (!assignment) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "No current subject assignment grants access to this syllabus.");
  const [academicSession, section, configuredSubject] = await Promise.all([
    AcademicSession.findOne({ id: assignment.academicSessionId, schoolId, status: { $ne: "closed" } }, null, options).lean(),
    Section.findOne({ id: assignment.sectionId, schoolId, classId: assignment.classId, academicSessionId: assignment.academicSessionId }, null, options).lean(),
    (() => { const query = ClassSubject.exists({ schoolId, academicSessionId: assignment.academicSessionId, classId: assignment.classId, subjectId: assignment.subjectId, isActive: { $ne: false } }); return session ? query.session(session) : query; })(),
  ]);
  if (!academicSession || !section || !configuredSubject) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "This assignment is no longer eligible for syllabus access.");
  return { staff, assignment, academicSession, section };
}

export async function listAdminSyllabi(req, res) {
  const filter = { schoolId: req.actor.schoolId };
  if (req.query?.academicSessionId) filter.academicSessionId = String(req.query.academicSessionId).trim();
  const records = await TeacherSyllabus.find(filter).sort({ academicSessionId: -1, classId: 1, sectionId: 1, subjectId: 1 }).lean();
  const rows = await decorateSyllabusRows(records);
  res.json({ syllabi: rows.map(({ id, sessionName, className, sectionName, subjectName, teacherName, fileName, version, isActive, uploadedAt }) => ({
    id, sessionName, className, sectionName, subjectName, teacherName, fileName, version, isActive, uploadedAt,
  })) });
}

export async function setAdminSyllabusActive(req, res) {
  const syllabusId = assertNonEmpty(String(req.params?.syllabusId ?? ""), "syllabusId");
  if (typeof req.body?.isActive !== "boolean") throw new AppError(400, "VALIDATION_ERROR", "isActive must be true or false.");
  const result = await withMongoTransaction(async (session) => {
    const syllabus = await TeacherSyllabus.findOneAndUpdate(
      { id: syllabusId, schoolId: req.actor.schoolId },
      { $set: { isActive: req.body.isActive, updatedAt: new Date() } },
      { session, returnDocument: "after" },
    ).lean();
    if (!syllabus) throw new AppError(404, "SYLLABUS_NOT_FOUND", "Syllabus not found.");
    const auditId = await nextId("audit_events", session);
    await AuditEvent.create([{ id: auditId, schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId,
      action: req.body.isActive ? "timetable.syllabus_enabled" : "timetable.syllabus_disabled",
      targetType: "teacher_syllabus", targetId: syllabusId, metadata: { isActive: req.body.isActive }, createdAt: new Date() }], { session });
    return syllabus;
  });
  const [syllabus] = await decorateSyllabusRows([result]);
  res.json({ syllabus });
}

export async function listTeacherSyllabi(req, res) {
  const today = schoolDay();
  const staff = await StaffIdentity.findOne({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, isActive: true }).lean();
  if (!staff) return res.json({ syllabi: [] });
  const assignments = await TeacherAssignment.find({
    schoolId: req.actor.schoolId, staffIdentityId: staff.id, isActive: true, subjectId: { $type: "string", $ne: "" },
    $and: [
      { $or: [{ startsOn: null }, { startsOn: { $lte: today } }] },
      { $or: [{ endsOn: null }, { endsOn: { $gte: today } }] },
    ],
  }).lean();
  const sessions = await AcademicSession.find({ id: { $in: assignments.map((item) => item.academicSessionId) }, schoolId: req.actor.schoolId, status: { $ne: "closed" } }).lean();
  const currentAssignments = assignments.filter((item) => sessions.some((academicSession) => academicSession.id === item.academicSessionId));
  if (!currentAssignments.length) return res.json({ syllabi: [] });

  const sessionIds = [...new Set(currentAssignments.map((item) => item.academicSessionId))];
  const classIds = [...new Set(currentAssignments.map((item) => item.classId))];
  const subjectIds = [...new Set(currentAssignments.map((item) => item.subjectId))];
  const records = await TeacherSyllabus.find({
    schoolId: req.actor.schoolId,
    academicSessionId: { $in: sessionIds },
    classId: { $in: classIds },
    subjectId: { $in: subjectIds },
  }).sort({ version: -1, uploadedAt: -1 }).lean();

  const recordByAssignment = new Map(records.map((item) => [item.teacherAssignmentId, item]));
  const sharedByClassSubject = new Map();
  for (const record of records) {
    const key = `${record.academicSessionId}|${record.classId}|${record.subjectId}`;
    if (!sharedByClassSubject.has(key)) sharedByClassSubject.set(key, record);
  }

  const rows = currentAssignments.map((assignment) => {
    const key = `${assignment.academicSessionId}|${assignment.classId}|${assignment.subjectId}`;
    const matched = recordByAssignment.get(assignment.id) ?? sharedByClassSubject.get(key) ?? null;
    return {
      academicSessionId: assignment.academicSessionId, classId: assignment.classId, sectionId: assignment.sectionId,
      subjectId: assignment.subjectId, staffIdentityId: staff.id, teacherAssignmentId: assignment.id,
      ...(matched ? { ...matched, sectionId: assignment.sectionId, teacherAssignmentId: assignment.id } : {}),
    };
  });
  res.json({ syllabi: await decorateSyllabusRows(rows) });
}

export async function uploadTeacherSyllabus(req, res) {
  const teacherAssignmentId = assertNonEmpty(String(req.params?.teacherAssignmentId ?? ""), "teacherAssignmentId");
  const contentType = String(req.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  let fileName;
  try { fileName = decodeURIComponent(String(req.get("x-file-name") ?? "")).replace(/[\\/\r\n\0]/g, "").trim(); }
  catch { throw new AppError(400, "INVALID_FILE_NAME", "File name is invalid."); }
  if (contentType !== "application/pdf" || !fileName.toLowerCase().endsWith(".pdf") || bytes.length < 5 || bytes.length > MAX_SYLLABUS_BYTES || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new AppError(400, "INVALID_SYLLABUS_FILE", "Upload a valid PDF file no larger than 10 MB.");
  }
  if (fileName.length > 200 || !fileName) throw new AppError(400, "INVALID_FILE_NAME", "File name must be between 1 and 200 characters.");

  await findCurrentTeacherAssignment({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, teacherAssignmentId });
  const uploadKey = `schools/${req.actor.schoolId}/syllabi/${crypto.randomUUID()}.pdf`;
  await uploadObject(uploadKey, bytes, { contentType: "application/pdf" });
  try {
    const syllabus = await withMongoTransaction(async (session) => {
      const today = schoolDay();
      const currentScope = await findCurrentTeacherAssignment({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, teacherAssignmentId, session });
      const { academicSessionId, classId, subjectId } = currentScope.assignment;

      // Sync the shared syllabus PDF across all active section assignments for this class + subject
      const siblingAssignments = await TeacherAssignment.find({
        schoolId: req.actor.schoolId,
        academicSessionId,
        classId,
        subjectId,
        isActive: true,
        $and: [
          { $or: [{ startsOn: null }, { startsOn: { $lte: today } }] },
          { $or: [{ endsOn: null }, { endsOn: { $gte: today } }] },
        ],
      }, null, { session }).lean();

      const targets = siblingAssignments.some((a) => a.id === teacherAssignmentId)
        ? siblingAssignments
        : [currentScope.assignment, ...siblingAssignments];

      const existingRecords = await TeacherSyllabus.find({
        schoolId: req.actor.schoolId,
        academicSessionId,
        classId,
        subjectId,
      }, null, { session }).lean();
      const existingByAssignment = new Map(existingRecords.map((r) => [r.teacherAssignmentId, r]));
      const maxVersion = existingRecords.reduce((max, r) => Math.max(max, r.version ?? 0), 0);
      const version = maxVersion + 1;
      const now = new Date();

      let primaryUploaded = null;
      for (const target of targets) {
        const existing = existingByAssignment.get(target.id);
        const id = existing?.id ?? await nextId("teacher_syllabi", session);
        const uploaded = await TeacherSyllabus.findOneAndUpdate(
          { schoolId: req.actor.schoolId, teacherAssignmentId: target.id },
          { $set: {
            id, academicSessionId, classId, sectionId: target.sectionId, subjectId,
            staffIdentityId: target.staffIdentityId, teacherAssignmentId: target.id,
            objectKey: uploadKey, fileName, contentType: "application/pdf", sizeBytes: bytes.length,
            version, isActive: true, uploadedBy: req.actor.appUserId, uploadedAt: now, updatedAt: now,
          } },
          { session, upsert: true, returnDocument: "after", runValidators: true },
        ).lean();
        const versionId = await nextId("teacher_syllabus_versions", session);
        await TeacherSyllabusVersion.create([{ id: versionId, schoolId: req.actor.schoolId, syllabusId: id, version,
          objectKey: uploadKey, fileName, contentType: "application/pdf", sizeBytes: bytes.length,
          uploadedBy: req.actor.appUserId, uploadedAt: now }], { session });
        if (target.id === teacherAssignmentId) primaryUploaded = uploaded;
      }

      const auditId = await nextId("audit_events", session);
      await AuditEvent.create([{ id: auditId, schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId,
        action: existingRecords.length ? "timetable.syllabus_replaced" : "timetable.syllabus_uploaded",
        targetType: "teacher_syllabus", targetId: primaryUploaded?.id ?? teacherAssignmentId,
        metadata: { teacherAssignmentId, classId, subjectId, version, sharedSectionCount: targets.length }, createdAt: now }], { session });
      return primaryUploaded;
    });
    const [safeSyllabus] = await decorateSyllabusRows([syllabus]);
    res.status(201).json({ syllabus: safeSyllabus });
  } catch (error) {
    await deleteObject(uploadKey).catch(() => {});
    throw error;
  }
}

export async function getTeacherSyllabusHistory(req, res) {
  const teacherAssignmentId = assertNonEmpty(String(req.params?.teacherAssignmentId ?? ""), "teacherAssignmentId");
  const { assignment } = await findCurrentTeacherAssignment({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, teacherAssignmentId });
  const syllabus = await TeacherSyllabus.findOne({ schoolId: req.actor.schoolId, teacherAssignmentId: assignment.id }).lean()
    ?? await TeacherSyllabus.findOne({
      schoolId: req.actor.schoolId,
      academicSessionId: assignment.academicSessionId,
      classId: assignment.classId,
      subjectId: assignment.subjectId,
    }).sort({ version: -1, uploadedAt: -1 }).lean();
  if (!syllabus) return res.json({ history: [] });
  const history = await TeacherSyllabusVersion.find({ schoolId: req.actor.schoolId, syllabusId: syllabus.id })
    .sort({ version: -1 }).select("id version fileName uploadedAt -_id").lean();
  res.json({ history: history.map((item) => ({ ...item, versionId: item.id })) });
}

export async function listStudentSyllabi(req, res) {
  const resolved = await resolvePortalStudentScope(req).catch(() => null);
  const today = schoolDay();
  if (!resolved || resolved.placement.startsOn > today) return res.json({ syllabi: [] });
  const academicSession = await AcademicSession.findOne({ id: resolved.placement.sessionId, schoolId: resolved.access.schoolId, status: { $ne: "closed" }, startDate: { $lte: today }, endDate: { $gte: today } }).lean();
  if (!academicSession) return res.json({ syllabi: [] });
  const records = await TeacherSyllabus.find({ schoolId: resolved.access.schoolId, academicSessionId: academicSession.id,
    classId: resolved.placement.classId, sectionId: resolved.placement.sectionId, isActive: true, uploadedAt: { $lte: new Date() } })
    .sort({ subjectId: 1 }).lean();
  const rows = await decorateSyllabusRows(records);
  res.json({ syllabi: rows.map(({ id, sessionName, className, sectionName, subjectName, fileName, version, uploadedAt }) => ({
    id, sessionName, className, sectionName, subjectName, fileName, version, uploadedAt,
  })) });
}

export async function downloadSyllabus(req, res) {
  const syllabusId = assertNonEmpty(String(req.params?.syllabusId ?? ""), "syllabusId");
  const identityResolved = req.identity?.subject
    ? await resolvePortalStudentScope(req).catch(() => null)
    : null;
  if (req.identity && !identityResolved) {
    throw new AppError(403, "SYLLABUS_FORBIDDEN", "An active student placement is required.");
  }
  const schoolId = req.actor?.schoolId ?? identityResolved?.access.schoolId;
  const syllabus = await TeacherSyllabus.findOne({ id: syllabusId, schoolId }).lean();
  if (!syllabus) throw new AppError(404, "SYLLABUS_NOT_FOUND", "Syllabus not found.");
  if (req.identity) {
    const today = schoolDay();
    const academicSession = await AcademicSession.findOne({
      id: syllabus.academicSessionId,
      schoolId,
      status: { $ne: "closed" },
      startDate: { $lte: today },
      endDate: { $gte: today },
    }).lean();
    const eligible = syllabus.isActive && academicSession &&
      identityResolved.placement.startsOn <= today &&
      identityResolved.placement.sessionId === syllabus.academicSessionId &&
      identityResolved.placement.classId === syllabus.classId &&
      identityResolved.placement.sectionId === syllabus.sectionId &&
      syllabus.uploadedAt <= new Date();
    if (!eligible) throw new AppError(403, "SYLLABUS_FORBIDDEN", "You are not eligible to access this syllabus.");
  }
  if (!req.identity) {
    const roles = req.actor.roles ?? [];
    if (roles.includes("admin") || roles.includes("principal")) {
      // School administrators are scoped by the school-bound lookup above.
    } else if (roles.includes("teacher")) {
      const staff = await StaffIdentity.findOne({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, id: syllabus.staffIdentityId, isActive: true }).lean();
      const { assignment } = await findCurrentTeacherAssignment({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, teacherAssignmentId: syllabus.teacherAssignmentId });
      if (!staff || assignment.id !== syllabus.teacherAssignmentId) throw new AppError(403, "SYLLABUS_FORBIDDEN", "You are not currently assigned to this syllabus.");
    } else if (roles.includes("student")) {
      const resolved = await resolveStudentPlacementForIdentity(req.actor.authUserId);
      const today = schoolDay();
      const academicSession = resolved && await AcademicSession.findOne({ id: syllabus.academicSessionId, schoolId: syllabus.schoolId, status: { $ne: "closed" }, startDate: { $lte: today }, endDate: { $gte: today } }).lean();
      const eligible = resolved && syllabus.isActive && academicSession && resolved.access.schoolId === syllabus.schoolId &&
        resolved.placement.startsOn <= today && resolved.placement.sessionId === syllabus.academicSessionId &&
        resolved.placement.classId === syllabus.classId && resolved.placement.sectionId === syllabus.sectionId && syllabus.uploadedAt <= new Date();
      if (!eligible) throw new AppError(403, "SYLLABUS_FORBIDDEN", "You are not eligible to access this syllabus.");
    } else {
      throw new AppError(403, "SYLLABUS_FORBIDDEN", "Your role cannot access this syllabus.");
    }
  }
  const { bytes } = await downloadObject(syllabus.objectKey);
  const safeName = syllabus.fileName.replace(/[\r\n"\\]/g, "_");
  const encodedName = encodeURIComponent(syllabus.fileName).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).status(200).send(bytes);
}

export async function getAdminWeeklyTimetable(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.query?.academicSessionId ?? ""), "academicSessionId");
  const sectionId = assertNonEmpty(String(req.query?.sectionId ?? ""), "sectionId");
  const section = await Section.findOne({ id: sectionId, schoolId, academicSessionId: sessionId }).lean();
  if (!section) throw new AppError(404, "SECTION_NOT_FOUND", "Section not found in this academic session.");
  const [entries, draft] = await Promise.all([
    TimetableEntry.find({ schoolId, sessionId, sectionId, isActive: true }).sort({ dayOfWeek: 1, startsAt: 1 }).lean(),
    TimetableDraft.findOne({ schoolId, sessionId, sectionId }).lean(),
  ]);
  res.json({ section, entries, draft: draft?.status === "draft" ? draft : null });
}

async function resolveClassPeriods({ schoolId, sessionId, classId = null, session = null }) {
  const opts = session ? { session } : undefined;
  if (classId) {
    const classPeriods = await TimetablePeriod.find(
      { schoolId, sessionId, classId: String(classId), isActive: true },
      null,
      opts,
    )
      .sort({ sortOrder: 1, startsAt: 1 })
      .lean();
    if (classPeriods.length) {
      return { periods: classPeriods, inherited: false };
    }
  }
  const defaultPeriods = await TimetablePeriod.find(
    { schoolId, sessionId, classId: null, isActive: true },
    null,
    opts,
  )
    .sort({ sortOrder: 1, startsAt: 1 })
    .lean();
  return { periods: defaultPeriods, inherited: Boolean(classId) };
}

export async function listAdminTimetablePeriods(req, res) {
  const sessionId = assertNonEmpty(String(req.query?.academicSessionId ?? ""), "academicSessionId");
  const classId = req.query?.classId ? String(req.query.classId).trim() : null;
  const session = await AcademicSession.findOne({ id: sessionId, schoolId: req.actor.schoolId }).lean();
  if (!session) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
  const [{ periods, inherited }, policy] = await Promise.all([
    resolveClassPeriods({
      schoolId: req.actor.schoolId,
      sessionId,
      classId,
    }),
    SchoolServicePolicy.findOne({ schoolId: req.actor.schoolId }, "maxTeacherPeriodsPerDay").lean(),
  ]);
  res.json({
    periods,
    inherited,
    classId,
    maxTeacherPeriodsPerDay: policy?.maxTeacherPeriodsPerDay ?? null,
  });
}

export async function saveAdminTeacherDailyLimit(req, res) {
  const schoolId = req.actor.schoolId;
  const raw = req.body?.maxTeacherPeriodsPerDay;
  let limit = null;
  if (raw !== null && raw !== undefined && String(raw).trim() !== "") {
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 16) {
      throw new AppError(400, "VALIDATION_ERROR", "Daily teacher class limit must be between 1 and 16 (or empty for no limit).");
    }
    limit = parsed;
  }
  const updated = await SchoolServicePolicy.findOneAndUpdate(
    { schoolId },
    {
      $set: { maxTeacherPeriodsPerDay: limit },
      $setOnInsert: {
        schoolId,
        loanLimit: 2,
        loanDays: 14,
        transferLibraryClearance: true,
        separatePromotionApproval: false,
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();
  res.json({ maxTeacherPeriodsPerDay: updated?.maxTeacherPeriodsPerDay ?? null });
}

export async function saveAdminTimetablePeriods(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.body?.academicSessionId ?? ""), "academicSessionId");
  const rawClassIds = Array.isArray(req.body?.classIds)
    ? [...new Set(req.body.classIds.map((id) => String(id ?? "").trim()).filter(Boolean))]
    : [];
  const singleClassId = req.body?.classId ? String(req.body.classId).trim() : null;
  const targetScopes = rawClassIds.length ? rawClassIds : [singleClassId];
  const periods = req.body?.periods;
  if (!Array.isArray(periods) || periods.length > 16) {
    throw new AppError(400, "VALIDATION_ERROR", "Provide up to 16 configured periods.");
  }
  const cleaned = periods.map((period, index) => ({
    id: period?.id ? String(period.id).trim() : null,
    name: assertNonEmpty(period?.name, `periods[${index}].name`),
    sortOrder: Number(period?.sortOrder ?? index + 1),
    startsAt: assertTime(period?.startsAt, `periods[${index}].startsAt`),
    endsAt: assertTime(period?.endsAt, `periods[${index}].endsAt`),
  }));
  if (cleaned.some((period) => period.endsAt <= period.startsAt)) {
    throw new AppError(400, "INVALID_PERIOD", "Every period must end after it starts.");
  }
  if (new Set(cleaned.map((period) => period.name.toLowerCase())).size !== cleaned.length ||
      new Set(cleaned.map((period) => period.sortOrder)).size !== cleaned.length) {
    throw new AppError(400, "DUPLICATE_PERIOD", "Period names and order numbers must be unique.");
  }
  const ordered = [...cleaned].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (ordered.some((period, index) => index > 0 && ordered[index - 1].endsAt > period.startsAt)) {
    throw new AppError(400, "PERIOD_OVERLAP", "Configured period times cannot overlap.");
  }

  const saved = await withMongoTransaction(async (session) => {
    const academicSession = await AcademicSession.findOne({ id: sessionId, schoolId }, null, { session }).lean();
    if (!academicSession) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
    const nonNullClassIds = targetScopes.filter(Boolean);
    if (nonNullClassIds.length) {
      const foundClasses = await SchoolClass.find({ id: { $in: nonNullClassIds }, schoolId }, "id", { session }).lean();
      if (foundClasses.length !== nonNullClassIds.length) {
        throw new AppError(404, "CLASS_NOT_FOUND", "One or more selected classes were not found.");
      }
    }

    let firstResult = [];
    for (const scopeClassId of targetScopes) {
      const existing = await TimetablePeriod.find({ schoolId, sessionId, classId: scopeClassId, isActive: true }, null, { session }).lean();
      const existingIds = new Set(existing.map((period) => period.id));
      const useExistingIds = targetScopes.length === 1 && !cleaned.some((period) => period.id && !existingIds.has(period.id));
      const keepIds = useExistingIds ? new Set(cleaned.map((period) => period.id).filter(Boolean)) : new Set();
      const removedIds = existing.filter((period) => !keepIds.has(period.id)).map((period) => period.id);
      const proposedById = useExistingIds ? new Map(cleaned.filter((period) => period.id).map((period) => [period.id, period])) : new Map();
      const periodsInUse = existing.filter((period) => {
        const next = proposedById.get(period.id);
        return !next || next.startsAt !== period.startsAt || next.endsAt !== period.endsAt;
      });
      const changedOrRemovedIds = periodsInUse.map((period) => period.id);
      const usedIds = [...new Set([...removedIds, ...changedOrRemovedIds])];
      const usageScope = scopeClassId ? { classId: scopeClassId } : {};
      if (usedIds.length && (await TimetableEntry.exists({ schoolId, sessionId, ...usageScope, periodId: { $in: usedIds }, isActive: true }).session(session) ||
        await TimetableDraft.exists({ schoolId, sessionId, ...usageScope, status: "draft", entries: { $elemMatch: { periodId: { $in: usedIds } } } }).session(session))) {
        throw new AppError(409, "PERIOD_IN_USE", "A period used by a saved timetable or draft cannot be removed or have its bell times changed.");
      }
      if (existing.length) {
        await TimetablePeriod.updateMany({ schoolId, sessionId, classId: scopeClassId, isActive: true }, { $set: { isActive: false, updatedAt: new Date() } }, { session });
      }
      const now = new Date();
      const result = [];
      for (const period of cleaned) {
        const id = (useExistingIds && period.id) ? period.id : await nextId("timetable_periods", session);
        const document = {
          id, schoolId, sessionId, classId: scopeClassId, name: period.name, sortOrder: period.sortOrder,
          startsAt: period.startsAt, endsAt: period.endsAt, isActive: true,
          createdAt: existing.find((item) => item.id === id)?.createdAt ?? now, updatedAt: now,
        };
        await TimetablePeriod.replaceOne({ schoolId, sessionId, id }, document, { upsert: true, session });
        result.push(document);
      }
      if (removedIds.length) await TimetablePeriod.updateMany({ schoolId, sessionId, id: { $in: removedIds } }, { $set: { isActive: false, updatedAt: now } }, { session });
      if (!firstResult.length) firstResult = result.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return firstResult;
  });
  res.json({ periods: saved, inherited: false, classId: targetScopes.length === 1 ? targetScopes[0] : null, classIds: targetScopes.filter(Boolean) });
}

async function validateWeeklySchedule({ session, schoolId, sessionId, classId, sectionId, entries, requireSubjectAssignment = false }) {
  const academicSession = await AcademicSession.findOne({ id: sessionId, schoolId }, null, { session }).lean();
  if (!academicSession || academicSession.status === "closed") {
    throw new AppError(409, "SESSION_UNAVAILABLE", "Choose an open academic session.");
  }
  const section = await Section.findOneAndUpdate(
    { id: sectionId, schoolId, academicSessionId: sessionId, classId },
    { $inc: { bookingLockVersion: 1 } },
    { session, returnDocument: "after" },
  ).lean();
  if (!section) throw new AppError(404, "SECTION_NOT_FOUND", "Section does not belong to the selected class and session.");
  const { periods } = await resolveClassPeriods({ schoolId, sessionId, classId, session });
  if (!periods.length) throw new AppError(409, "PERIODS_NOT_CONFIGURED", "Configure school period timings before saving or publishing a weekly timetable.");
  const periodById = new Map(periods.map((period) => [period.id, period]));
  const seenSlots = new Set();
  const validated = [];

  const parsedEntries = [];
  for (const [index, raw] of entries.entries()) {
    const periodId = assertNonEmpty(String(raw?.periodId ?? ""), `entries[${index}].periodId`);
    const period = periodById.get(periodId);
    if (!period) throw new AppError(409, "PERIOD_UNAVAILABLE", "A selected period is not configured for this session.");
    const dayOfWeek = Number(raw?.dayOfWeek);
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 6) {
      throw new AppError(400, "INVALID_WEEKDAY", "Weekly timetable days must be Monday through Saturday.");
    }
    const subjectId = assertNonEmpty(String(raw?.subjectId ?? ""), `entries[${index}].subjectId`);
    const staffIdentityId = assertNonEmpty(String(raw?.staffIdentityId ?? ""), `entries[${index}].staffIdentityId`);
    const roomId = raw?.roomId ? String(raw.roomId).trim() : null;
    const slotKey = `${dayOfWeek}:${periodId}`;
    if (seenSlots.has(slotKey)) throw new AppError(409, "SECTION_BOOKING_CONFLICT", "This section already has an assignment in that period.");
    seenSlots.add(slotKey);
    parsedEntries.push({ periodId, period, dayOfWeek, subjectId, staffIdentityId, roomId });
  }

  const uniqueSubjectIds = [...new Set(parsedEntries.map((item) => item.subjectId))];
  const uniqueStaffIds = [...new Set(parsedEntries.map((item) => item.staffIdentityId))];
  const uniqueRoomIds = [...new Set(parsedEntries.map((item) => item.roomId).filter(Boolean))];

  const [configuredClassSubjects, subjectDocs, staffDocs, assignmentDocs, roomDocs] = parsedEntries.length
    ? await Promise.all([
        ClassSubject.find({ schoolId, academicSessionId: sessionId, classId, subjectId: { $in: uniqueSubjectIds }, isActive: { $ne: false } }, "subjectId", { session }).lean(),
        Subject.find({ schoolId, id: { $in: uniqueSubjectIds } }, "id", { session }).lean(),
        StaffIdentity.find({ schoolId, id: { $in: uniqueStaffIds }, isActive: true }, "id appUserId", { session }).lean(),
        TeacherAssignment.find({
          schoolId, academicSessionId: sessionId, classId, sectionId, staffIdentityId: { $in: uniqueStaffIds }, isActive: true,
          $and: [
            { $or: [{ startsOn: null }, { startsOn: { $lte: academicSession.endDate } }] },
            { $or: [{ endsOn: null }, { endsOn: { $gte: academicSession.startDate } }] },
          ],
        }, "staffIdentityId subjectId", { session }).lean(),
        uniqueRoomIds.length ? Room.find({ schoolId, id: { $in: uniqueRoomIds } }, "id", { session }).lean() : Promise.resolve([]),
      ])
    : [[], [], [], [], []];

  const appUserIds = [...new Set(staffDocs.map((s) => s.appUserId).filter(Boolean))];
  const [activeUsers, teacherRoleGrants] = appUserIds.length
    ? await Promise.all([
        AppUser.find({ id: { $in: appUserIds }, schoolId, isActive: true }, "id", { session }).lean(),
        RoleGrant.find({ schoolId, appUserId: { $in: appUserIds }, role: "teacher" }, "appUserId", { session }).lean(),
      ])
    : [[], []];

  const configuredSubjectSet = new Set(configuredClassSubjects.map((item) => item.subjectId));
  const validSubjectSet = new Set(subjectDocs.map((item) => item.id));
  const staffById = new Map(staffDocs.map((item) => [item.id, item]));
  const activeUserSet = new Set(activeUsers.map((item) => item.id));
  const teacherGrantSet = new Set(teacherRoleGrants.map((item) => item.appUserId));
  const validRoomSet = new Set(roomDocs.map((item) => item.id));

  for (const item of parsedEntries) {
    if (!configuredSubjectSet.has(item.subjectId) || !validSubjectSet.has(item.subjectId)) {
      throw new AppError(409, "SUBJECT_NOT_CONFIGURED", "Subject is not configured for this class and session.");
    }
    const staff = staffById.get(item.staffIdentityId);
    if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Active teacher not found in this school.");
    if (!activeUserSet.has(staff.appUserId) || !teacherGrantSet.has(staff.appUserId)) {
      throw new AppError(403, "TEACHER_ROLE_REQUIRED", "Selected staff member does not have the active Teacher role.");
    }
    const hasAssignment = assignmentDocs.some((a) => (
      a.staffIdentityId === item.staffIdentityId
      && (requireSubjectAssignment ? a.subjectId === item.subjectId : (!a.subjectId || a.subjectId === item.subjectId))
    ));
    if (!hasAssignment) {
      throw new AppError(409, "TEACHER_SUBJECT_ASSIGNMENT_REQUIRED", "Assign this teacher to the selected class, section and subject before scheduling them.");
    }
    if (item.roomId && !validRoomSet.has(item.roomId)) {
      throw new AppError(404, "ROOM_NOT_FOUND", "Room not found in this school.");
    }
    validated.push({
      periodId: item.periodId, dayOfWeek: item.dayOfWeek, startsAt: item.period.startsAt, endsAt: item.period.endsAt,
      subjectId: item.subjectId, staffIdentityId: item.staffIdentityId, roomId: item.roomId,
    });
  }

  if (uniqueStaffIds.length || uniqueRoomIds.length) {
    await Promise.all([
      uniqueStaffIds.length
        ? StaffIdentity.updateMany({ schoolId, id: { $in: uniqueStaffIds }, isActive: true }, { $inc: { bookingLockVersion: 1 } }, { session })
        : Promise.resolve(),
      uniqueRoomIds.length
        ? Room.updateMany({ schoolId, id: { $in: uniqueRoomIds } }, { $inc: { bookingLockVersion: 1 } }, { session })
        : Promise.resolve(),
    ]);
  }

  const otherPublished = await TimetableEntry.find({
    schoolId, sessionId, isActive: true, sectionId: { $ne: sectionId },
  }, null, { session }).lean();
  for (let index = 0; index < validated.length; index += 1) {
    const candidate = validated[index];
    for (const other of [...validated.slice(0, index), ...otherPublished]) {
      if (other.dayOfWeek !== candidate.dayOfWeek || other.startsAt >= candidate.endsAt || other.endsAt <= candidate.startsAt) continue;
      const conflictSectionId = other.sectionId ?? sectionId;
      const conflictClassId = other.classId ?? classId;
      const [conflictClass, conflictSection] = await Promise.all([
        SchoolClass.findOne({ id: conflictClassId, schoolId }, null, { session }).lean(),
        Section.findOne({ id: conflictSectionId, schoolId, academicSessionId: sessionId }, null, { session }).lean(),
      ]);
      const period = periodById.get(other.periodId ?? candidate.periodId);
      const place = `${conflictClass?.name ?? "Class"} · ${conflictSection?.name ?? "Section"}, ${period?.name ?? "period"} (${other.startsAt}–${other.endsAt})`;
      if (other.sectionId === sectionId) throw new AppError(409, "SECTION_BOOKING_CONFLICT", `This section already has an assignment in ${place}.`);
      if (other.staffIdentityId === candidate.staffIdentityId) throw new AppError(409, "TEACHER_BOOKING_CONFLICT", `Teacher is already booked in ${place}.`);
      if (candidate.roomId && other.roomId === candidate.roomId) throw new AppError(409, "ROOM_BOOKING_CONFLICT", `Room is already booked in ${place}.`);
    }
  }

  const policy = await SchoolServicePolicy.findOne({ schoolId }, "maxTeacherPeriodsPerDay", { session }).lean();
  const maxPerDay = policy?.maxTeacherPeriodsPerDay;
  if (Number.isInteger(maxPerDay) && maxPerDay > 0) {
    const counts = new Map();
    for (const item of [...otherPublished, ...validated]) {
      const key = `${item.staffIdentityId}:${item.dayOfWeek}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    for (const candidate of validated) {
      const key = `${candidate.staffIdentityId}:${candidate.dayOfWeek}`;
      const count = counts.get(key) ?? 0;
      if (count > maxPerDay) {
        const staffRow = await StaffIdentity.findOne({ id: candidate.staffIdentityId, schoolId }, "appUserId", { session }).lean();
        const userRow = staffRow ? await AppUser.findOne({ id: staffRow.appUserId, schoolId }, "fullName", { session }).lean() : null;
        const teacherName = userRow?.fullName ?? "Teacher";
        const dayName = dayNames[candidate.dayOfWeek - 1] ?? `Day ${candidate.dayOfWeek}`;
        throw new AppError(
          409,
          "TEACHER_DAILY_LIMIT_EXCEEDED",
          `${teacherName} exceeds the daily limit of ${maxPerDay} classes on ${dayName} (${count}/${maxPerDay}).`,
        );
      }
    }
  }
  return validated;
}

export async function saveAdminWeeklyTimetableDraft(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.body?.academicSessionId ?? ""), "academicSessionId");
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  if (!Array.isArray(req.body?.entries)) throw new AppError(400, "VALIDATION_ERROR", "entries must be an array.");
  const draft = await withMongoTransaction(async (session) => {
    const entries = await validateWeeklySchedule({ session, schoolId, sessionId, classId, sectionId, entries: req.body.entries });
    const now = new Date();
    const current = await TimetableDraft.findOne({ schoolId, sessionId, sectionId }, null, { session }).lean();
    const id = current?.id ?? await nextId("timetable_drafts", session);
    const saved = await TimetableDraft.findOneAndUpdate(
      { schoolId, sessionId, sectionId },
      { $set: { id, classId, entries, status: "draft", updatedBy: req.actor.appUserId, updatedAt: now },
        $setOnInsert: { createdAt: now, publishedAt: null } },
      { session, upsert: true, returnDocument: "after", runValidators: true },
    ).lean();
    const auditId = await nextId("audit_events", session);
    await AuditEvent.create([{ id: auditId, schoolId, actorUserId: req.actor.appUserId,
      action: "timetable.week_draft_saved", targetType: "timetable_draft", targetId: id,
      metadata: { sessionId, classId, sectionId, entryCount: entries.length }, createdAt: now }], { session });
    return saved;
  });
  res.json({ draft });
}

export async function publishAdminWeeklyTimetable(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.body?.academicSessionId ?? ""), "academicSessionId");
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  const result = await withMongoTransaction(async (session) => {
    const draft = await TimetableDraft.findOne({ schoolId, sessionId, classId, sectionId, status: "draft" }, null, { session }).lean();
    if (!draft) throw new AppError(404, "TIMETABLE_DRAFT_NOT_FOUND", "Save a timetable draft before publishing.");
    const entries = await validateWeeklySchedule({ session, schoolId, sessionId, classId, sectionId, entries: draft.entries });
    const now = new Date();
    await TimetableEntry.updateMany({ schoolId, sessionId, sectionId, isActive: true }, { $set: { isActive: false, updatedAt: now } }, { session });
    const entryIds = await nextIds("timetable_entries", entries.length, session);
    const docsToInsert = entries.map((entry, idx) => ({
      id: entryIds[idx], schoolId, sessionId, classId, sectionId, ...entry, isActive: true, createdAt: now, updatedAt: now,
    }));
    const published = docsToInsert.length
      ? (await TimetableEntry.insertMany(docsToInsert, { session })).map((doc) => doc.toObject())
      : [];
    await TimetableDraft.updateOne({ id: draft.id, schoolId }, { $set: { status: "published", publishedAt: now, updatedAt: now, updatedBy: req.actor.appUserId } }, { session });
    const auditId = await nextId("audit_events", session);
    await AuditEvent.create([{ id: auditId, schoolId, actorUserId: req.actor.appUserId,
      action: "timetable.week_published", targetType: "timetable_section", targetId: sectionId,
      metadata: { sessionId, classId, sectionId, entryCount: published.length }, createdAt: now }], { session });
    return { entries: published, publishedAt: now };
  });
  res.json(result);
}

async function findClassTeacherScope({ schoolId, appUserId, sessionId, classId, sectionId, session = null }) {
  const options = session ? { session } : undefined;
  const academicSession = await AcademicSession.findOne({ id: sessionId, schoolId }, null, options).lean();
  if (!academicSession || academicSession.status === "closed") {
    throw new AppError(409, "SESSION_UNAVAILABLE", "Choose an open academic session.");
  }
  const staff = await StaffIdentity.findOne({ schoolId, appUserId, isActive: true }, null, options).lean();
  if (!staff) throw new AppError(403, "CLASS_TEACHER_ASSIGNMENT_REQUIRED", "An active teacher identity is required.");
  const assignment = await TeacherAssignment.findOne({
    schoolId, staffIdentityId: staff.id, academicSessionId: sessionId, classId, sectionId,
    subjectId: null, isActive: true,
    $and: [
      { $or: [{ startsOn: null }, { startsOn: { $lte: academicSession.endDate } }] },
      { $or: [{ endsOn: null }, { endsOn: { $gte: academicSession.startDate } }] },
    ],
  }, null, options).lean();
  if (!assignment) throw new AppError(403, "CLASS_TEACHER_ASSIGNMENT_REQUIRED", "Only the assigned Class Teacher can manage this section's timetable.");
  return { staff, academicSession, assignment };
}

export async function getTeacherWeeklyTimetableContext(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.query?.academicSessionId ?? ""), "academicSessionId");
  const academicSession = await AcademicSession.findOne({ id: sessionId, schoolId }).lean();
  if (!academicSession || academicSession.status === "closed") throw new AppError(404, "SESSION_NOT_FOUND", "Open academic session not found.");
  const ownStaff = await StaffIdentity.findOne({ schoolId, appUserId: req.actor.appUserId, isActive: true }).lean();
  if (!ownStaff) throw new AppError(403, "CLASS_TEACHER_ASSIGNMENT_REQUIRED", "An active teacher identity is required.");
  const classTeacherAssignments = await TeacherAssignment.find({
    schoolId, staffIdentityId: ownStaff.id, academicSessionId: sessionId, subjectId: null, isActive: true,
    $and: [
      { $or: [{ startsOn: null }, { startsOn: { $lte: academicSession.endDate } }] },
      { $or: [{ endsOn: null }, { endsOn: { $gte: academicSession.startDate } }] },
    ],
  }).lean();
  const sectionIds = [...new Set(classTeacherAssignments.map((item) => item.sectionId))];
  const classIds = [...new Set(classTeacherAssignments.map((item) => item.classId))];
  if (!sectionIds.length) return res.json({ classes: [], sections: [], classTeacherSections: [], subjects: [], classSubjects: [], staff: [], assignments: [], rooms: [], periods: [], publishedEntries: [] });

  const [classes, sections, allClasses, allSections, classSubjects, rooms, periods, allStaff, grants, allAssignments, publishedEntries] = await Promise.all([
    SchoolClass.find({ schoolId, id: { $in: classIds } }).lean(),
    Section.find({ schoolId, academicSessionId: sessionId, id: { $in: sectionIds } }).lean(),
    SchoolClass.find({ schoolId }).lean(),
    Section.find({ schoolId, academicSessionId: sessionId }).lean(),
    ClassSubject.find({ schoolId, academicSessionId: sessionId, classId: { $in: classIds }, isActive: { $ne: false } }).lean(),
    Room.find({ schoolId }).sort({ name: 1 }).lean(),
    resolveClassPeriods({ schoolId, sessionId, classId: classIds[0] }).then((res) => res.periods),
    StaffIdentity.find({ schoolId, isActive: true }).lean(),
    RoleGrant.find({ schoolId, role: "teacher" }).lean(),
    TeacherAssignment.find({ schoolId, academicSessionId: sessionId, isActive: true,
      $and: [
        { $or: [{ startsOn: null }, { startsOn: { $lte: academicSession.endDate } }] },
        { $or: [{ endsOn: null }, { endsOn: { $gte: academicSession.startDate } }] },
      ],
    }).lean(),
    TimetableEntry.find({ schoolId, sessionId, isActive: true }).sort({ dayOfWeek: 1, startsAt: 1 }).lean(),
  ]);
  const classById = new Map(allClasses.map((item) => [item.id, item]));
  const sectionById = new Map(allSections.map((item) => [item.id, item]));
  const roleUserIds = [...new Set(grants.map((item) => item.appUserId))];
  const users = await AppUser.find({ schoolId, id: { $in: roleUserIds }, isActive: true }).lean();
  const userById = new Map(users.map((item) => [item.id, item]));
  const staff = allStaff.filter((item) => userById.has(item.appUserId)).map((item) => ({
    ...item, fullName: userById.get(item.appUserId)?.fullName ?? "", roles: ["teacher"], isAccountActive: true,
  }));
  const teacherIds = new Set(staff.map((item) => item.id));
  const assignments = allAssignments.filter((item) => teacherIds.has(item.staffIdentityId)).map((item) => ({
    ...item,
    className: classById.get(item.classId)?.name ?? "",
    sectionName: sectionById.get(item.sectionId)?.name ?? "",
  }));
  const subjectIds = [...new Set(classSubjects.map((item) => item.subjectId))];
  const [subjects, publishedSubjects, publishedStaff, publishedRooms] = await Promise.all([
    Subject.find({ schoolId, id: { $in: subjectIds } }).lean(),
    Subject.find({ schoolId, id: { $in: [...new Set(publishedEntries.map((item) => item.subjectId))] } }).lean(),
    StaffIdentity.find({ schoolId, id: { $in: [...new Set(publishedEntries.map((item) => item.staffIdentityId))] } }).lean(),
    Room.find({ schoolId, id: { $in: [...new Set(publishedEntries.map((item) => item.roomId).filter(Boolean))] } }).lean(),
  ]);
  const publishedUserIds = [...new Set(publishedStaff.map((item) => item.appUserId))];
  const publishedUsers = await AppUser.find({ schoolId, id: { $in: publishedUserIds } }).lean();
  const subjectById = new Map([...subjects, ...publishedSubjects].map((item) => [item.id, item]));
  const staffById = new Map(publishedStaff.map((item) => [item.id, item]));
  const publishedUserById = new Map(publishedUsers.map((item) => [item.id, item]));
  const roomById = new Map(publishedRooms.map((item) => [item.id, item]));
  const policy = await SchoolServicePolicy.findOne({ schoolId }, "maxTeacherPeriodsPerDay").lean();
  res.json({
    maxTeacherPeriodsPerDay: policy?.maxTeacherPeriodsPerDay ?? null,
    classes,
    sections: sections.map((section) => ({ ...section, sessionId: section.academicSessionId, className: classById.get(section.classId)?.name ?? "" })),
    classTeacherSections: classTeacherAssignments.map((item) => ({ ...item, id: item.sectionId, sessionId: item.academicSessionId,
      className: classById.get(item.classId)?.name ?? "", name: sectionById.get(item.sectionId)?.name ?? "" })),
    subjects,
    classSubjects: classIds.map((classId) => ({ academicSessionId: sessionId, classId,
      subjectIds: classSubjects.filter((item) => item.classId === classId).map((item) => item.subjectId) })),
    staff,
    assignments,
    rooms,
    periods,
    publishedEntries: publishedEntries.map((entry) => ({ ...entry,
      className: classById.get(entry.classId)?.name ?? "",
      sectionName: sectionById.get(entry.sectionId)?.name ?? "",
      subjectName: subjectById.get(entry.subjectId)?.name ?? "",
      teacherName: publishedUserById.get(staffById.get(entry.staffIdentityId)?.appUserId)?.fullName ?? "",
      roomName: roomById.get(entry.roomId)?.name ?? "",
    })),
  });
}

export async function getTeacherWeeklyTimetable(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.query?.academicSessionId ?? ""), "academicSessionId");
  const sectionId = assertNonEmpty(String(req.query?.sectionId ?? ""), "sectionId");
  const section = await Section.findOne({ id: sectionId, schoolId, academicSessionId: sessionId }).lean();
  if (!section) throw new AppError(404, "SECTION_NOT_FOUND", "Section not found in this academic session.");
  await findClassTeacherScope({ schoolId, appUserId: req.actor.appUserId, sessionId, classId: section.classId, sectionId });
  const [entries, draft, { periods }] = await Promise.all([
    TimetableEntry.find({ schoolId, sessionId, sectionId, isActive: true }).sort({ dayOfWeek: 1, startsAt: 1 }).lean(),
    TimetableDraft.findOne({ schoolId, sessionId, sectionId }).lean(),
    resolveClassPeriods({ schoolId, sessionId, classId: section.classId }),
  ]);
  res.json({ section, entries, periods, draft: draft?.status === "draft" ? draft : null });
}

export async function saveTeacherWeeklyTimetableDraft(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.body?.academicSessionId ?? ""), "academicSessionId");
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  if (!Array.isArray(req.body?.entries)) throw new AppError(400, "VALIDATION_ERROR", "entries must be an array.");
  const draft = await withMongoTransaction(async (session) => {
    await findClassTeacherScope({ schoolId, appUserId: req.actor.appUserId, sessionId, classId, sectionId, session });
    const entries = await validateWeeklySchedule({ session, schoolId, sessionId, classId, sectionId, entries: req.body.entries, requireSubjectAssignment: true });
    const now = new Date();
    const current = await TimetableDraft.findOne({ schoolId, sessionId, sectionId }, null, { session }).lean();
    const id = current?.id ?? await nextId("timetable_drafts", session);
    const saved = await TimetableDraft.findOneAndUpdate(
      { schoolId, sessionId, sectionId },
      { $set: { id, classId, entries, status: "draft", updatedBy: req.actor.appUserId, updatedAt: now },
        $setOnInsert: { createdAt: now, publishedAt: null } },
      { session, upsert: true, returnDocument: "after", runValidators: true },
    ).lean();
    const auditId = await nextId("audit_events", session);
    await AuditEvent.create([{ id: auditId, schoolId, actorUserId: req.actor.appUserId,
      action: "timetable.class_teacher_draft_saved", targetType: "timetable_draft", targetId: id,
      metadata: { sessionId, classId, sectionId, entryCount: entries.length }, createdAt: now }], { session });
    return saved;
  });
  res.json({ draft });
}

export async function publishTeacherWeeklyTimetable(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = assertNonEmpty(String(req.body?.academicSessionId ?? ""), "academicSessionId");
  const classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
  const sectionId = assertNonEmpty(String(req.body?.sectionId ?? ""), "sectionId");
  const result = await withMongoTransaction(async (session) => {
    await findClassTeacherScope({ schoolId, appUserId: req.actor.appUserId, sessionId, classId, sectionId, session });
    const draft = await TimetableDraft.findOne({ schoolId, sessionId, classId, sectionId, status: "draft" }, null, { session }).lean();
    if (!draft) throw new AppError(404, "TIMETABLE_DRAFT_NOT_FOUND", "Save a timetable draft before publishing.");
    const entries = await validateWeeklySchedule({ session, schoolId, sessionId, classId, sectionId, entries: draft.entries, requireSubjectAssignment: true });
    const now = new Date();
    await TimetableEntry.updateMany({ schoolId, sessionId, sectionId, isActive: true }, { $set: { isActive: false, updatedAt: now } }, { session });
    const entryIds = await nextIds("timetable_entries", entries.length, session);
    const docsToInsert = entries.map((entry, idx) => ({
      id: entryIds[idx], schoolId, sessionId, classId, sectionId, ...entry, isActive: true, createdAt: now, updatedAt: now,
    }));
    const published = docsToInsert.length
      ? (await TimetableEntry.insertMany(docsToInsert, { session })).map((doc) => doc.toObject())
      : [];
    await TimetableDraft.updateOne({ id: draft.id, schoolId }, { $set: { status: "published", publishedAt: now, updatedAt: now, updatedBy: req.actor.appUserId } }, { session });
    const auditId = await nextId("audit_events", session);
    await AuditEvent.create([{ id: auditId, schoolId, actorUserId: req.actor.appUserId,
      action: "timetable.class_teacher_week_published", targetType: "timetable_section", targetId: sectionId,
      metadata: { sessionId, classId, sectionId, entryCount: published.length }, createdAt: now }], { session });
    return { entries: published, publishedAt: now };
  });
  res.json(result);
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
    const instructions =
      typeof req.body?.instructions === "string"
        ? req.body.instructions.trim().slice(0, 500)
        : "";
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
          instructions,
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

  const requestedDate = req.query?.date ? assertDate(req.query.date, "date") : null;
  if (requestedDate) {
    const sessionFilter = req.query?.academicSessionId
      ? { id: String(req.query.academicSessionId).trim() }
      : {};
    const sessions = await AcademicSession.find({ schoolId, ...sessionFilter }).lean();
    const matchingSession = sessions.find((item) => item.startDate <= requestedDate && item.endDate >= requestedDate);
    if (matchingSession && await findSchoolHoliday({ schoolId, sessionId: matchingSession.id, date: requestedDate })) {
      return res.json({ entries: [], substitutions: [], holiday: true, holidayDate: requestedDate });
    }
  }

  const filter = { schoolId, staffIdentityId: staff.id, isActive: true };
  if (req.query?.academicSessionId) filter.sessionId = String(req.query.academicSessionId).trim();
  const entries = await TimetableEntry.find(filter).sort({ dayOfWeek: 1, startsAt: 1 }).lean();

  const subFilter = {
    schoolId,
    revokedAt: null,
    $or: [
      { substituteStaffIdentityId: staff.id },
      { timetableEntryId: { $in: entries.map((item) => item.id) } },
    ],
  };
  if (req.query?.date) subFilter.substitutionDate = assertDate(req.query.date, "date");
  const substitutions = await TimetableSubstitution.find(subFilter)
    .sort({ substitutionDate: 1 })
    .lean();
  const substitutedEntries = await TimetableEntry.find({
    schoolId,
    id: { $in: substitutions.map((item) => item.timetableEntryId) },
  }).lean();
  const relatedEntries = [...entries, ...substitutedEntries];
  const sessionIds = [...new Set([...relatedEntries.map((item) => item.sessionId), ...substitutions.map((item) => item.sessionId)])];
  const classIds = [...new Set(relatedEntries.map((item) => item.classId))];
  const sectionIds = [...new Set(relatedEntries.map((item) => item.sectionId))];
  const subjectIds = [...new Set(relatedEntries.map((item) => item.subjectId))];
  const staffIds = [...new Set([...entries.map((item) => item.staffIdentityId), ...substitutions.flatMap((item) => [item.originalStaffIdentityId, item.substituteStaffIdentityId])])];
  const roomIds = [...new Set(relatedEntries.map((item) => item.roomId).filter(Boolean))];
  const [sessions, classes, sections, subjects, staffRows, rooms, teacherAssignments] = await Promise.all([
    AcademicSession.find({ schoolId, id: { $in: sessionIds } }).lean(),
    SchoolClass.find({ schoolId, id: { $in: classIds } }).lean(),
    Section.find({ schoolId, id: { $in: sectionIds } }).lean(),
    Subject.find({ schoolId, id: { $in: subjectIds } }).lean(),
    StaffIdentity.find({ schoolId, id: { $in: staffIds } }).lean(),
    Room.find({ schoolId, id: { $in: roomIds } }).lean(),
    TeacherAssignment.find({ schoolId, staffIdentityId: staff.id, isActive: true, academicSessionId: { $in: sessionIds } }).lean(),
  ]);
  const userIds = [...new Set(staffRows.map((item) => item.appUserId))];
  const users = await AppUser.find({ schoolId, id: { $in: userIds } }).lean();
  const byId = (rows) => new Map(rows.map((item) => [item.id, item]));
  const sessionById = byId(sessions);
  const classById = byId(classes);
  const sectionById = byId(sections);
  const subjectById = byId(subjects);
  const staffById = byId(staffRows);
  const roomById = byId(rooms);
  const assignmentBySchedule = new Map(teacherAssignments.map((item) => [`${item.academicSessionId}:${item.classId}:${item.sectionId}:${item.subjectId}`, item]));
  const userById = byId(users);
  const displayTeacher = (staffIdentityId) => userById.get(staffById.get(staffIdentityId)?.appUserId)?.fullName ?? "";
  const decorate = (item) => ({
    ...item,
    academicSessionId: item.sessionId,
    sessionName: sessionById.get(item.sessionId)?.name ?? "",
    className: classById.get(item.classId)?.name ?? "",
    sectionName: sectionById.get(item.sectionId)?.name ?? "",
    subjectName: subjectById.get(item.subjectId)?.name ?? "",
    teacherName: displayTeacher(item.staffIdentityId),
    roomName: roomById.get(item.roomId)?.name ?? "",
    teacherAssignmentId: assignmentBySchedule.get(`${item.sessionId}:${item.classId}:${item.sectionId}:${item.subjectId}`)?.id ?? null,
  });
  const entryById = new Map(relatedEntries.map((item) => [item.id, item]));
  res.json({
    entries: entries.map(decorate),
    substitutions: substitutions.map((item) => {
      const entry = entryById.get(item.timetableEntryId) ?? {};
      return {
        ...item,
        sessionId: item.sessionId,
        classId: entry.classId ?? "",
        sectionId: entry.sectionId ?? "",
        subjectId: entry.subjectId ?? "",
        className: classById.get(entry.classId)?.name ?? "",
        sectionName: sectionById.get(entry.sectionId)?.name ?? "",
        subjectName: subjectById.get(entry.subjectId)?.name ?? "",
        roomName: roomById.get(entry.roomId)?.name ?? "",
        originalTeacherName: displayTeacher(item.originalStaffIdentityId),
        substituteTeacherName: displayTeacher(item.substituteStaffIdentityId),
        instructions: item.instructions ?? "",
        status: item.revokedAt ? "revoked" : "approved",
      };
    }),
  });
}

const WEEKDAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export async function listTeacherSubstitutions(req, res) {
  const schoolId = req.actor.schoolId;
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) return res.set("Cache-Control", "no-store").json({ substitutions: [] });

  const filter = {
    schoolId,
    substituteStaffIdentityId: staff.id,
  };
  if (req.query?.academicSessionId) {
    filter.sessionId = String(req.query.academicSessionId).trim();
  }
  if (req.query?.date) {
    filter.substitutionDate = assertDate(req.query.date, "date");
  }

  const substitutions = await TimetableSubstitution.find(filter)
    .sort({ substitutionDate: 1, startsAt: 1, id: 1 })
    .lean();

  if (!substitutions.length) {
    return res.set("Cache-Control", "no-store").json({ substitutions: [] });
  }

  const entryIds = [...new Set(substitutions.map((item) => item.timetableEntryId).filter(Boolean))];
  const entries = entryIds.length
    ? await TimetableEntry.find({ schoolId, id: { $in: entryIds } }).lean()
    : [];
  const entryById = new Map(entries.map((item) => [item.id, item]));

  const sessionIds = [...new Set(substitutions.map((item) => item.sessionId).filter(Boolean))];
  const classIds = [...new Set(entries.map((item) => item.classId).filter(Boolean))];
  const sectionIds = [...new Set(entries.map((item) => item.sectionId).filter(Boolean))];
  const subjectIds = [...new Set(entries.map((item) => item.subjectId).filter(Boolean))];
  const roomIds = [...new Set(entries.map((item) => item.roomId).filter(Boolean))];
  const periodIds = [...new Set(entries.map((item) => item.periodId).filter(Boolean))];
  const staffIds = [
    ...new Set(
      substitutions.flatMap((item) => [item.originalStaffIdentityId, item.substituteStaffIdentityId]).filter(Boolean),
    ),
  ];

  const [sessions, classes, sections, subjects, rooms, periods, staffRows] = await Promise.all([
    sessionIds.length ? AcademicSession.find({ schoolId, id: { $in: sessionIds } }).lean() : [],
    classIds.length ? SchoolClass.find({ schoolId, id: { $in: classIds } }).lean() : [],
    sectionIds.length ? Section.find({ schoolId, id: { $in: sectionIds } }).lean() : [],
    subjectIds.length ? Subject.find({ schoolId, id: { $in: subjectIds } }).lean() : [],
    roomIds.length ? Room.find({ schoolId, id: { $in: roomIds } }).lean() : [],
    periodIds.length ? TimetablePeriod.find({ schoolId, id: { $in: periodIds } }).lean() : [],
    staffIds.length ? StaffIdentity.find({ schoolId, id: { $in: staffIds } }).lean() : [],
  ]);

  const userIds = [...new Set(staffRows.map((item) => item.appUserId).filter(Boolean))];
  const users = userIds.length ? await AppUser.find({ schoolId, id: { $in: userIds } }).lean() : [];

  const byId = (rows) => new Map(rows.map((item) => [item.id, item]));
  const sessionById = byId(sessions);
  const classById = byId(classes);
  const sectionById = byId(sections);
  const subjectById = byId(subjects);
  const roomById = byId(rooms);
  const periodById = byId(periods);
  const staffById = byId(staffRows);
  const userById = byId(users);
  const displayTeacher = (staffIdentityId) => userById.get(staffById.get(staffIdentityId)?.appUserId)?.fullName ?? "";

  const decorated = substitutions.map((item) => {
    const entry = entryById.get(item.timetableEntryId) ?? {};
    const period = entry.periodId ? periodById.get(entry.periodId) : null;
    const weekday = item.substitutionDate
      ? new Date(`${item.substitutionDate}T00:00:00Z`).getUTCDay() || 7
      : entry.dayOfWeek || null;

    return {
      ...item,
      sessionName: sessionById.get(item.sessionId)?.name ?? "",
      dayOfWeek: weekday,
      dayName: weekday ? (WEEKDAY_NAMES[weekday] ?? "") : "",
      periodId: entry.periodId ?? null,
      periodNumber: period?.sortOrder ?? null,
      periodName: period?.name ?? "",
      classId: entry.classId ?? "",
      className: classById.get(entry.classId)?.name ?? "",
      sectionId: entry.sectionId ?? "",
      sectionName: sectionById.get(entry.sectionId)?.name ?? "",
      subjectId: entry.subjectId ?? "",
      subjectName: subjectById.get(entry.subjectId)?.name ?? "",
      roomId: entry.roomId ?? null,
      roomName: roomById.get(entry.roomId)?.name ?? "",
      originalTeacherName: displayTeacher(item.originalStaffIdentityId),
      substituteTeacherName: displayTeacher(item.substituteStaffIdentityId),
      instructions: item.instructions ?? "",
      status: item.revokedAt ? "cancelled" : "assigned",
    };
  });

  return res.set("Cache-Control", "no-store").json({ substitutions: decorated });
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
  const [sessions, classes, sections, subjects, assignments] = await Promise.all([
    AcademicSession.find({ schoolId, id: { $in: [...new Set(plans.map((item) => item.sessionId))] } }).lean(),
    SchoolClass.find({ schoolId, id: { $in: [...new Set(plans.map((item) => item.classId))] } }).lean(),
    Section.find({ schoolId, id: { $in: [...new Set(plans.map((item) => item.sectionId))] } }).lean(),
    Subject.find({ schoolId, id: { $in: [...new Set(plans.map((item) => item.subjectId))] } }).lean(),
    TeacherAssignment.find({ schoolId, staffIdentityId: staff.id, isActive: true, academicSessionId: { $in: [...new Set(plans.map((item) => item.sessionId))] } }).lean(),
  ]);
  const byId = (rows) => new Map(rows.map((item) => [item.id, item]));
  const sessionById = byId(sessions);
  const classById = byId(classes);
  const sectionById = byId(sections);
  const subjectById = byId(subjects);
  const assignmentBySchedule = new Map(assignments.map((item) => [`${item.academicSessionId}:${item.classId}:${item.sectionId}:${item.subjectId}`, item]));
  res.json({ plans: plans.map((plan) => ({
    ...plan,
    academicSessionId: plan.sessionId,
    sessionName: sessionById.get(plan.sessionId)?.name ?? "",
    className: classById.get(plan.classId)?.name ?? "",
    sectionName: sectionById.get(plan.sectionId)?.name ?? "",
    subjectName: subjectById.get(plan.subjectId)?.name ?? "",
    teacherAssignmentId: assignmentBySchedule.get(`${plan.sessionId}:${plan.classId}:${plan.sectionId}:${plan.subjectId}`)?.id ?? null,
    content: plan.summary ?? "",
    canEdit: true,
  })) });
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
  const planId = req.params?.planId ? String(req.params.planId).trim() : null;
  const isBinaryPdf = Buffer.isBuffer(req.body);

  let sessionId;
  let classId;
  let sectionId;
  let subjectId;
  let title;
  let fileName;
  let contentType;
  let isPublished;
  let bytes;

  if (isBinaryPdf) {
    if (!planId) {
      throw new AppError(400, "VALIDATION_ERROR", "lessonPlanId is required for binary PDF upload.");
    }
    contentType = String(req.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    bytes = req.body;
    try {
      fileName = decodeURIComponent(String(req.get("x-file-name") ?? "")).replace(/[\\/\r\n\0]/g, "").trim();
    } catch {
      throw new AppError(400, "INVALID_FILE_NAME", "File name is invalid.");
    }
    if (
      contentType !== "application/pdf" ||
      !fileName.toLowerCase().endsWith(".pdf") ||
      bytes.length < 5 ||
      bytes.length > MAX_SYLLABUS_BYTES ||
      bytes.subarray(0, 5).toString("ascii") !== "%PDF-"
    ) {
      throw new AppError(400, "INVALID_MATERIAL_FILE", "Upload a valid PDF file no larger than 10 MB.");
    }
    if (fileName.length > 200 || !fileName) {
      throw new AppError(400, "INVALID_FILE_NAME", "File name must be between 1 and 200 characters.");
    }
    const plan = await LessonPlan.findOne({ id: planId, schoolId }).lean();
    if (!plan) {
      throw new AppError(404, "LESSON_PLAN_NOT_FOUND", "Lesson plan not found.");
    }
    sessionId = plan.sessionId ?? plan.academicSessionId;
    classId = plan.classId;
    sectionId = plan.sectionId ?? null;
    subjectId = plan.subjectId ?? null;
    title = plan.title || fileName.replace(/\.pdf$/i, "");
    isPublished = plan.isPublished !== false;
  } else {
    sessionId = assertNonEmpty(
      String(req.body?.sessionId ?? req.body?.academicSessionId ?? ""),
      "sessionId",
    );
    classId = assertNonEmpty(String(req.body?.classId ?? ""), "classId");
    sectionId = req.body?.sectionId ? String(req.body.sectionId).trim() : null;
    subjectId = req.body?.subjectId ? String(req.body.subjectId).trim() : null;
    title = assertNonEmpty(req.body?.title, "title");
    fileName = assertNonEmpty(req.body?.fileName ?? `${title}.pdf`, "fileName");
    contentType = req.body?.contentType ? String(req.body.contentType) : "application/pdf";
    isPublished = req.body?.isPublished !== false;
    bytes = Buffer.from(
      typeof req.body?.contentBase64 === "string"
        ? req.body.contentBase64
        : (req.body?.content ?? "PDF"),
      typeof req.body?.contentBase64 === "string" ? "base64" : "utf8",
    );
  }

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

  await uploadObject(objectKey, bytes, { contentType });

  const material = await LessonMaterial.create({
    id,
    schoolId,
    sessionId,
    classId,
    sectionId,
    subjectId,
    lessonPlanId: planId || (req.body?.lessonPlanId ? String(req.body.lessonPlanId) : null),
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

export async function listStudentTimetable(req, res) {
  const resolved = await resolvePortalStudentScope(req).catch(() => null);
  const today = schoolDay();
  if (!resolved || resolved.placement.startsOn > today ||
      resolved.enrolment.academicSessionId !== resolved.placement.sessionId ||
      resolved.enrolment.classId !== resolved.placement.classId ||
      resolved.enrolment.sectionId !== resolved.placement.sectionId) {
    return res.json({ entries: [], periods: [], section: null });
  }
  const { access, placement } = resolved;
  const academicSession = await AcademicSession.findOne({
    id: placement.sessionId,
    schoolId: access.schoolId,
    status: { $ne: "closed" },
    startDate: { $lte: today },
    endDate: { $gte: today },
  }).lean();
  if (!academicSession) return res.json({ entries: [], periods: [], section: null });
  const todayHoliday = await findSchoolHoliday({ schoolId: access.schoolId, sessionId: academicSession.id, date: today });
  const holidayRanges = await SchoolCalendarEvent.find({ schoolId: access.schoolId, sessionId: academicSession.id, kind: "holiday" })
    .select("eventDate endDate title -_id").lean();

  const [section, { periods }, records] = await Promise.all([
    Section.findOne({ id: placement.sectionId, schoolId: access.schoolId, classId: placement.classId, academicSessionId: placement.sessionId }).lean(),
    resolveClassPeriods({ schoolId: access.schoolId, sessionId: placement.sessionId, classId: placement.classId }),
    TimetableEntry.find({ schoolId: access.schoolId, sessionId: placement.sessionId, classId: placement.classId, sectionId: placement.sectionId, isActive: true }).sort({ dayOfWeek: 1, startsAt: 1 }).lean(),
  ]);
  if (!section) return res.json({ entries: [], periods, section: null });
  const [schoolClass, subjects, staff, rooms] = await Promise.all([
    SchoolClass.findOne({ id: placement.classId, schoolId: access.schoolId }).lean(),
    Subject.find({ schoolId: access.schoolId, id: { $in: [...new Set(records.map((entry) => entry.subjectId))] } }).lean(),
    StaffIdentity.find({ schoolId: access.schoolId, id: { $in: [...new Set(records.map((entry) => entry.staffIdentityId))] } }).lean(),
    Room.find({ schoolId: access.schoolId, id: { $in: [...new Set(records.map((entry) => entry.roomId).filter(Boolean))] } }).lean(),
  ]);
  const users = await AppUser.find({ schoolId: access.schoolId, id: { $in: staff.map((item) => item.appUserId) } }).lean();
  const nameMap = (items) => new Map(items.map((item) => [item.id, item]));
  const subjectById = nameMap(subjects);
  const staffById = nameMap(staff);
  const roomById = nameMap(rooms);
  const userById = nameMap(users);
  const periodById = nameMap(periods);
  res.json({
    section: { id: section.id, name: section.name, classId: placement.classId, className: schoolClass?.name ?? "", academicSessionId: academicSession.id, sessionName: academicSession.name },
    periods,
    holiday: Boolean(todayHoliday),
    holidayDate: todayHoliday ? today : null,
    holidayRanges,
    entries: records.map((entry) => ({
      id: entry.id,
      periodId: entry.periodId,
      periodName: periodById.get(entry.periodId)?.name ?? "",
      dayOfWeek: entry.dayOfWeek,
      startsAt: entry.startsAt,
      endsAt: entry.endsAt,
      subjectName: subjectById.get(entry.subjectId)?.name ?? "",
      teacherName: userById.get(staffById.get(entry.staffIdentityId)?.appUserId)?.fullName ?? "",
      roomName: roomById.get(entry.roomId)?.name ?? "",
    })),
  });
}

export async function listStudentLessonMaterials(req, res) {
  const resolved = await resolvePortalStudentScope(req);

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
    const isOversight = req.actor.roles.some((r) => ["admin", "principal", "academic_coordinator"].includes(r));
    const isUploader = material.uploadedBy === req.actor.appUserId;
    if (!isOversight && !isUploader) {
      const staff = await StaffIdentity.findOne({ schoolId: material.schoolId, appUserId: req.actor.appUserId, isActive: true }).select("id").lean();
      const assigned = staff && material.isPublished && await TeacherAssignment.exists({
        schoolId: material.schoolId,
        staffIdentityId: staff.id,
        academicSessionId: material.sessionId,
        classId: material.classId,
        isActive: true,
        ...(material.sectionId ? { sectionId: material.sectionId } : {}),
      });
      if (!assigned) {
        throw new AppError(403, "MATERIAL_FORBIDDEN", "You are not permitted to access this lesson material.");
      }
    }
  } else {
    const resolved = await resolvePortalStudentScope(req).catch(() => null);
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
  const safeName = String(material.fileName ?? "material").split(/[\\/]/).pop().replace(/[\r\n\0"]/g, "").trim() || "material";
  res.setHeader("Content-Type", material.contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(bytes);
}

export async function listTeacherLessonPlanHistory(req, res) {
  const schoolId = req.actor.schoolId;
  const planId = assertNonEmpty(String(req.params?.planId ?? ""), "planId");
  const plan = await LessonPlan.findOne({ id: planId, schoolId }).lean();
  if (!plan) return res.json({ history: [] });
  const actorId = plan.updatedBy || plan.createdBy || null;
  const actor = actorId
    ? await AppUser.findOne({ id: actorId, schoolId }).select("fullName").lean()
    : null;
  res.json({
    history: [
      {
        version: plan.version ?? 1,
        actorName: actor?.fullName || "Teacher",
        createdAt: plan.updatedAt ?? plan.createdAt,
        snapshot: {
          title: plan.title ?? "",
          objectives: plan.objectives ?? "",
          notes: plan.notes ?? "",
        },
      },
    ],
  });
}

export async function listTeacherLessonMaterials(req, res) {
  const { schoolId, appUserId, roles } = req.actor;
  const filter = { schoolId };
  if (req.params?.planId) filter.lessonPlanId = String(req.params.planId).trim();
  const isOversight = roles.some((r) => ["admin", "principal", "academic_coordinator"].includes(r));
  if (!isOversight) {
    const staff = await StaffIdentity.findOne({ schoolId, appUserId, isActive: true }).select("id").lean();
    const assignments = staff
      ? await TeacherAssignment.find({ schoolId, staffIdentityId: staff.id, isActive: true }).select("classId").lean()
      : [];
    const classIds = [...new Set(assignments.map((a) => a.classId).filter(Boolean))];
    filter.$or = [
      { uploadedBy: appUserId },
      ...(classIds.length ? [{ isPublished: true, classId: { $in: classIds } }] : []),
    ];
  }
  const materials = await LessonMaterial.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ materials });
}
