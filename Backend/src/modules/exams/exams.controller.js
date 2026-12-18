import { ExamPreset } from "../../models/ExamPreset.js";
import { AcademicSession, AppUser, RoleGrant, ExamResult, ExamResultSubject, Room, School, SchoolClass, Section,
  StaffIdentity, Student, StudentEnrolment, StudentPlacement, Subject, TeacherAssignment } from "../../models/index.js";
import { AppError } from "../../middleware/requestContext.js";
import { nextId, nextIds, withMongoTransaction } from "../../config/db.js";
import { resolveCurrentStudentForSubject } from "../../controllers/attendance.controller.js";
import { checkConflicts, ensure, nameOf, schemeOf, settingsOf } from "./rules.js";

const unique = values => [...new Set(values)];
const conflict = () => new AppError(409, "EXAM_CHANGED", "This record changed. Reload it before saving.");
const missing = () => new AppError(404, "EXAM_NOT_FOUND", "Exam unavailable.");
const validId = id => /^[a-f0-9]{24}$/.test(id);
const byId = rows => new Map(rows.map(row => [row.id, row.name]));

export async function presets(req, res) {
  const items = await ExamPreset.find({ schoolId: req.actor.schoolId }).sort({ updatedAt: -1 }).lean();
  res.json({ items });
}

export async function savePreset(req, res) {
  const { schoolId, appUserId } = req.actor;
  const { kind, config: input, id, revision } = req.body ?? {};
  if (kind === "twoTerms") {
    const config = settingsOf(input);
    ensure(config.pattern.max === 100 && config.overrides.every(o => o.pattern.max === 100),
      "Each term must total 100 marks per subject.");
    const ids = unique([...config.subjectIds, ...config.overrides.map(o => o.subjectId)]);
    ensure(await SchoolClass.countDocuments({ schoolId, id: { $in: config.classIds } }) === config.classIds.length &&
      await Subject.countDocuments({ schoolId, id: { $in: ids } }) === ids.length, "Check classes and subjects.");
    const item = await withMongoTransaction(async session => {
      const common = { schoolId, updatedBy: appUserId };
      const templates = await ExamPreset.insertMany(["Half-Yearly", "Annual"].map(label => ({
        ...common, kind: "template", config: { ...config, name: nameOf(label + " · " + config.name) },
      })), { session });
      const scheme = schemeOf({ name: config.name, items: templates.map((template, index) => ({
        templateId: String(template._id), month: input.months?.[index],
      })) });
      const [created] = await ExamPreset.create([{ ...common, kind: "scheme", config: scheme }], { session });
      return created;
    });
    return res.status(201).json({ item });
  }
  ensure(["template", "scheme"].includes(kind), "Choose a template or scheme.");
  const config = kind === "template" ? settingsOf(input) : schemeOf(input);
  if (kind === "scheme") {
    const ids = config.items.map(item => item.templateId);
    ensure(ids.every(validId) && await ExamPreset.countDocuments({ schoolId, kind: "template", _id: { $in: ids } }) === ids.length,
      "Choose templates from this school.");
  } else {
    const ids = unique([...config.subjectIds, ...config.overrides.map(item => item.subjectId)]);
    ensure(await SchoolClass.countDocuments({ schoolId, id: { $in: config.classIds } }) === config.classIds.length &&
      await Subject.countDocuments({ schoolId, id: { $in: ids } }) === ids.length, "Check classes and subjects.");
  }
  const fields = { schoolId, kind, config, updatedBy: appUserId };
  if (!id) return res.status(201).json({ item: await ExamPreset.create(fields) });
  ensure(validId(id) && Number.isInteger(revision), "Check the saved template version.");
  const item = await ExamPreset.findOneAndUpdate({ schoolId, kind, _id: String(id), revision },
    { $set: fields, $inc: { revision: 1 } }, { returnDocument: "after" });
  if (!item) throw conflict();
  res.json({ item });
}

export async function examPlan(input, schoolId, session) {
  const plan = settingsOf(input);
  if (input.templateId) {
    const templateId = nameOf(input.templateId);
    ensure(validId(templateId) && await ExamPreset.exists({ _id: templateId, schoolId, kind: "template" }).session(session),
      "Template unavailable.");
    plan.templateId = templateId;
  }
  if (input.schemeId) {
    const schemeId = nameOf(input.schemeId);
    const scheme = validId(schemeId) && await ExamPreset.findOne({ _id: schemeId, schoolId, kind: "scheme" }).session(session).lean();
    const item = scheme?.config?.items.find(row => row.templateId === plan.templateId);
    ensure(item, "Select an exam in this scheme.");
    plan.schemeId = schemeId;
    plan.schemeName = scheme.config.name;
    plan.weight = scheme.config.equalShares ? 100 / scheme.config.items.length : item.weight;
    if (scheme.config.equalShares) plan.expectedTemplates = scheme.config.items.map(row => row.templateId);
  }
  return plan;
}

export async function manageExams(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = nameOf(req.query.sessionId);
  const exams = await ExamResult.find({ schoolId, sessionId }).select("+sheet +publishedSheet").sort({ createdAt: -1 }).lean();
  const tasks = await ExamResultSubject.find({ schoolId, sessionId }).lean();
  const school = await School.findOne({ id: schoolId }, "name").lean();
  res.json({ school: school?.name, exams: exams.map(exam => ({ ...exam, tasks: tasks.filter(t => t.resultId === exam.id) })) });
}

const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
function suggestDateForMonth(monthNum, startDate, endDate) {
  const m = Number(monthNum);
  const startYear = Number(String(startDate ?? "").slice(0, 4)) || new Date().getFullYear();
  const startMonth = Number(String(startDate ?? "").slice(5, 7)) || 4;
  const endYear = Number(String(endDate ?? "").slice(0, 4)) || startYear + 1;
  const targetYear = m >= startMonth ? startYear : endYear;
  const candidate = `${targetYear}-${String(m).padStart(2, "0")}-15`;
  if (startDate && candidate < startDate) return startDate;
  if (endDate && candidate > endDate) return endDate;
  return candidate;
}

export async function generateSchemeExams(req, res) {
  const { schoolId, appUserId } = req.actor;
  const schemeId = nameOf(req.params.schemeId);
  const sessionId = nameOf(req.body?.academicSessionId ?? req.body?.sessionId ?? "");
  const isWindowOpen = req.body?.isWindowOpen !== false;
  ensure(validId(schemeId), "Invalid scheme ID.");

  const [scheme, academicSession, existingExams] = await Promise.all([
    ExamPreset.findOne({ _id: schemeId, schoolId, kind: "scheme" }).lean(),
    AcademicSession.findOne({ id: sessionId, schoolId }).lean(),
    ExamResult.find({ schoolId, sessionId, "plan.schemeId": schemeId }).lean(),
  ]);
  if (!scheme) throw missing();
  if (!academicSession) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");

  const items = scheme.config?.items ?? [];
  const templateIds = items.map((i) => i.templateId).filter(validId);
  const templates = await ExamPreset.find({ schoolId, kind: "template", _id: { $in: templateIds } }).lean();
  const templateById = new Map(templates.map((t) => [String(t._id), t]));
  const alreadyCreatedTemplateIds = new Set(existingExams.map((e) => e.plan?.templateId).filter(Boolean));

  const pendingItems = items.filter((item) => !alreadyCreatedTemplateIds.has(item.templateId) && templateById.has(item.templateId));
  if (!pendingItems.length) {
    return res.json({ createdCount: 0, skippedCount: items.length, exams: [] });
  }

  const allAssignments = await TeacherAssignment.find({
    schoolId,
    academicSessionId: sessionId,
    subjectId: { $ne: null },
    isActive: true,
  }).lean();

  const createdExams = await withMongoTransaction(async (session) => {
    const out = [];
    for (const item of pendingItems) {
      const tpl = templateById.get(item.templateId);
      const classIds = tpl.config?.classIds ?? [];
      const seen = new Set();
      const subjectTasks = [];
      for (const a of allAssignments) {
        if (!classIds.includes(a.classId)) continue;
        const key = `${a.sectionId}:${a.subjectId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const override = (tpl.config?.overrides ?? []).find((o) => o.classId === a.classId && o.subjectId === a.subjectId);
        const pattern = override?.pattern ?? tpl.config?.pattern ?? { max: 100, pass: 33 };
        subjectTasks.push({
          classId: a.classId,
          sectionId: a.sectionId,
          subjectId: a.subjectId,
          staffIdentityId: a.staffIdentityId,
          maxMarks: Number(pattern.max ?? 100),
          passingMarks: Number(pattern.pass ?? 33),
        });
      }
      if (!subjectTasks.length) continue;

      const resultId = await nextId("exam_results", session);
      const now = new Date();
      const title = tpl.config.name;
      const examCode = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "exam"}-${resultId}`;
      const resultDate = suggestDateForMonth(item.month, academicSession.startDate, academicSession.endDate);
      const weight = scheme.config?.equalShares ? 100 / items.length : Number(item.weight ?? 100 / items.length);

      const [createdResult] = await ExamResult.create([{
        id: resultId,
        schoolId,
        sessionId,
        title,
        examCode,
        resultDate,
        isWindowOpen,
        status: "draft",
        plan: {
          ...tpl.config,
          templateId: item.templateId,
          schemeId,
          schemeName: scheme.config.name,
          weight,
          expectedTemplates: items.map((r) => r.templateId),
        },
        createdBy: appUserId,
        createdAt: now,
        updatedAt: now,
      }], { session });

      const subIds = await nextIds("exam_result_subjects", subjectTasks.length, session);
      await ExamResultSubject.insertMany(
        subjectTasks.map((st, idx) => ({
          id: subIds[idx],
          schoolId,
          resultId,
          sessionId,
          classId: st.classId,
          sectionId: st.sectionId,
          subjectId: st.subjectId,
          staffIdentityId: st.staffIdentityId,
          maxMarks: st.maxMarks,
          passingMarks: st.passingMarks,
          status: "pending",
          createdAt: now,
          updatedAt: now,
        })),
        { session },
      );
      out.push(createdResult.toObject());
    }
    return out;
  });

  res.status(201).json({
    createdCount: createdExams.length,
    skippedCount: items.length - pendingItems.length,
    exams: createdExams,
  });
}

export async function saveSheet(req, res) {
  const schoolId = req.actor.schoolId;
  const { rows, publish, version } = req.body ?? {};
  ensure(Array.isArray(rows) && rows.length <= 3000 && typeof publish === "boolean", "Invalid date sheet.");
  const saved = await withMongoTransaction(async session => {
    const exam = await ExamResult.findOne({ schoolId, id: req.params.id }).session(session);
    if (!exam?.plan?.schedule) throw missing();
    if ((exam.sheetVersion ?? 0) !== version) throw conflict();
    const term = await AcademicSession.findOne({ schoolId, id: exam.sessionId }).session(session).lean();
    const tasks = await ExamResultSubject.find({ schoolId, resultId: exam.id }).session(session).lean();
    const scheduled = new Set();
    const sheet = rows.map(row => {
      const date = row?.date;
      ensure(typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) && date >= term.startDate && date <= term.endDate &&
        Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date), "Use a valid date within this academic session.");
      if (["Holiday", "Preparation leave"].includes(row.kind)) {
        ensure(tasks.some(t => t.sectionId === row.sectionId), "Unknown section.");
        return { kind: row.kind, date, sectionId: row.sectionId };
      }
      const task = tasks.find(t => t.id === row.taskId);
      ensure(task && !scheduled.has(task.id), "Choose each exam paper once.");
      scheduled.add(task.id);
      const { start, end } = row;
      ensure(typeof start === "string" && typeof end === "string" && clock.test(start) && clock.test(end) && start < end,
        "Choose valid start and end times.");
      const roomId = exam.plan.rooms && row.roomId ? nameOf(row.roomId) : null;
      const invigilatorId = exam.plan.duties && row.invigilatorId ? nameOf(row.invigilatorId) : null;
      ensure(!publish || ((!exam.plan.rooms || roomId) && (!exam.plan.duties || invigilatorId)), "Complete room and invigilator assignments before publishing.");
      return { date, taskId: task.id, sectionId: task.sectionId, subjectId: task.subjectId, start, end, roomId, invigilatorId };
    });
    ensure(!publish || (tasks.length && scheduled.size === tasks.length), "Schedule all papers before publishing.");
    for (const [model, field] of [[Section, "sectionId"], [Room, "roomId"], [StaffIdentity, "invigilatorId"]]) {
      const ids = unique(sheet.map(s => s[field]).filter(Boolean));
      if (!ids.length) continue;
      const filter = { schoolId, id: { $in: ids }, ...(model === StaffIdentity && { isActive: true }) };
      if (model === StaffIdentity) {
        const users = await StaffIdentity.distinct("appUserId", filter).session(session);
        const accounts = { schoolId, id: { $in: users }, isActive: true };
        const teachers = { schoolId, appUserId: { $in: users }, role: "teacher" };
        ensure(await AppUser.countDocuments(accounts).session(session) === ids.length &&
          await RoleGrant.countDocuments(teachers).session(session) === ids.length, "Choose active teachers for invigilation.");
      }
      // Serialise bookings for shared resources before checking other published sheets.
      const count = publish ? (await model.updateMany(filter, { $inc: { bookingLockVersion: 1 } }, { session })).matchedCount
        : await model.countDocuments(filter).session(session);
      ensure(count === ids.length, "A room, section or invigilator is no longer available.");
    }
    const others = await ExamResult.find({ schoolId, id: { $ne: exam.id }, "publishedSheet.date": { $in: unique(sheet.map(s => s.date)) } })
      .select("+publishedSheet").session(session).lean();
    checkConflicts(sheet, others.flatMap(e => e.publishedSheet));
    exam.sheet = sheet;
    exam.sheetVersion = version + 1;
    if (publish) exam.publishedSheet = sheet;
    exam.updatedAt = new Date();
    await exam.save({ session });
    return { version: exam.sheetVersion, rows: sheet };
  });
  res.json(saved);
}

export async function admitRoster(req, res) {
  const schoolId = req.actor.schoolId;
  const exam = await ExamResult.findOne({ id: req.params.id, schoolId }).select("+publishedSheet").lean();
  if (!exam?.plan?.cards || (exam.plan.schedule && !exam.publishedSheet)) throw missing();
  const sectionIds = await ExamResultSubject.distinct("sectionId", { schoolId, resultId: exam.id });
  const placements = await StudentPlacement.find({ schoolId, sectionId: { $in: sectionIds }, sessionId: exam.sessionId, endsBefore: null }).lean();
  const enrolments = await StudentEnrolment.find({ schoolId, academicSessionId: exam.sessionId, status: "active",
    id: { $in: placements.map(p => p.enrolmentId) } }).lean();
  const students = await Student.find({ schoolId, id: { $in: enrolments.map(e => e.studentId) } }, "id fullName admissionNumber -_id").lean();
  const section = new Map(placements.map(p => [p.enrolmentId, p.sectionId]));
  const sectionByStudent = new Map(enrolments.map(e => [e.studentId, section.get(e.id)]));
  res.set("Cache-Control", "no-store").json({ students: students.map(s => ({ ...s, sectionId: sectionByStudent.get(s.id) })) });
}

async function published(schoolId, sessionId, allowed, teacherId) {
  const [exams, subjects, sections, classes, rooms, school] = await Promise.all([
    ExamResult.find({ schoolId, sessionId, "publishedSheet.0": { $exists: true } }).select("+publishedSheet").lean(),
    Subject.find({ schoolId }).lean(), Section.find({ schoolId, academicSessionId: sessionId }).lean(),
    SchoolClass.find({ schoolId }).lean(), Room.find({ schoolId }).lean(), School.findOne({ id: schoolId }).lean(),
  ]);
  const subject = byId(subjects), room = byId(rooms), grade = byId(classes);
  const section = new Map(sections.map(s => [s.id, [grade.get(s.classId), s.name].join(" · ")]));
  return { school: school?.name, exams: exams.flatMap(exam => {
    const rows = exam.publishedSheet.filter(row => allowed.has(row.sectionId) || (teacherId && row.invigilatorId === teacherId))
      .map(row => ({ date: row.date, start: row.start, end: row.end, subject: row.kind || subject.get(row.subjectId),
        room: room.get(row.roomId), section: section.get(row.sectionId), duty: Boolean(teacherId && row.invigilatorId === teacherId) }));
    return rows.length ? [{ id: exam.id, name: exam.title, rows }] : [];
  }) };
}

export async function studentSheets(req, res) {
  const student = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!student) throw missing();
  const { schoolId, sessionId, sectionId } = student.placement;
  res.set("Cache-Control", "no-store").json(await published(schoolId, sessionId, new Set([sectionId])));
}

export async function teacherSheets(req, res) {
  const { schoolId, appUserId } = req.actor;
  const sessionId = nameOf(req.query.sessionId);
  const staff = await StaffIdentity.findOne({ schoolId, appUserId, isActive: true }).lean();
  if (!staff) throw missing();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const assignments = await TeacherAssignment.find({ schoolId, academicSessionId: sessionId, staffIdentityId: staff.id, isActive: true }).lean();
  const allowed = new Set(assignments.filter(a => (!a.startsOn || a.startsOn <= today) && (!a.endsOn || a.endsOn >= today)).map(a => a.sectionId));
  res.set("Cache-Control", "no-store").json(await published(schoolId, sessionId, allowed, staff.id));
}
