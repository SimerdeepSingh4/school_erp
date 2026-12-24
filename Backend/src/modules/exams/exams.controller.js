import { ExamPreset } from "../../models/ExamPreset.js";
import { AcademicSession, AppUser, RoleGrant, ExamResult, ExamResultSubject, Room, School, SchoolCalendarEvent, SchoolClass, Section,
  StaffIdentity, Student, StudentEnrolment, StudentPlacement, Subject, TeacherAssignment } from "../../models/index.js";
import { AppError } from "../../middleware/requestContext.js";
import { nextId, nextIds, withMongoTransaction } from "../../config/db.js";
import { resolveCurrentStudentForSubject } from "../../controllers/attendance.controller.js";
import { checkConflicts, ensure, nameOf, schemeOf, settingsOf } from "./rules.js";
import { buildSeatingPlan } from "./seating.js";
import { expandHolidayDates } from "./calendarSync.js";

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
  const [exams, tasks, school, holidayEvents, staff, teacherGrants] = await Promise.all([
    ExamResult.find({ schoolId, sessionId }).select("+sheet +publishedSheet").sort({ createdAt: -1 }).lean(),
    ExamResultSubject.find({ schoolId, sessionId }).lean(),
    School.findOne({ id: schoolId }, "name").lean(),
    SchoolCalendarEvent.find({ schoolId, sessionId, kind: "holiday" }).lean(),
    StaffIdentity.find({ schoolId, isActive: true }).lean(),
    RoleGrant.find({ schoolId, role: { $in: ["teacher", "class_teacher", "subject_teacher"] } }).select("appUserId -_id").lean(),
  ]);
  const schoolHolidays = expandHolidayDates(holidayEvents);
  const teacherUserIds = [...new Set(teacherGrants.map(grant => grant.appUserId).filter(Boolean))];
  const teacherUsers = await AppUser.find({ schoolId, id: { $in: teacherUserIds }, isActive: true })
    .select("id fullName -_id").lean();
  const teacherNames = new Map(teacherUsers.map(user => [user.id, user.fullName]));
  res.json({
    school: school?.name,
    schoolHolidays,
    staff: staff.filter(person => teacherNames.has(person.appUserId)).map(person => ({
      id: person.id,
      fullName: teacherNames.get(person.appUserId) || person.employeeCode,
      employeeCode: person.employeeCode,
    })),
    exams: exams.map(exam => ({ ...exam, tasks: tasks.filter(t => t.resultId === exam.id) })),
  });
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
  const { rows, publish, version, duties } = req.body ?? {};
  ensure(Array.isArray(rows) && rows.length <= 3000 && typeof publish === "boolean", "Invalid date sheet.");
  ensure(duties === undefined || typeof duties === "boolean", "Invalid invigilation setting.");
  const saved = await withMongoTransaction(async session => {
    const exam = await ExamResult.findOne({ schoolId, id: req.params.id }).session(session);
    if (!exam?.plan?.schedule) throw missing();
    if ((exam.sheetVersion ?? 0) !== version) throw conflict();
    const dutiesEnabled = duties === undefined ? Boolean(exam.plan.duties) : duties;
    const term = await AcademicSession.findOne({ schoolId, id: exam.sessionId }).session(session).lean();
    const tasks = await ExamResultSubject.find({ schoolId, resultId: exam.id }).session(session).lean();
    const scheduled = new Set();
    const sheet = rows.map(row => {
      const date = row?.date;
      ensure(typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) && (!term?.startDate || date >= term.startDate) &&
        Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date), "Use a valid exam date.");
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
      const invigilatorId = dutiesEnabled && row.invigilatorId ? nameOf(row.invigilatorId) : null;
      ensure(!publish || ((!exam.plan.rooms || roomId) && (!dutiesEnabled || invigilatorId)), "Complete room and invigilator assignments before publishing.");
      return { date, taskId: task.id, sectionId: task.sectionId, subjectId: task.subjectId, start, end, roomId, invigilatorId };
    });
    ensure(!publish || (tasks.length && scheduled.size === tasks.length), "Schedule all papers before publishing.");
    if (publish) {
      const holidayEvents = await SchoolCalendarEvent.find({ schoolId, sessionId: exam.sessionId, kind: "holiday" }).session(session).lean();
      const holidayMap = new Map(expandHolidayDates(holidayEvents).map((h) => [h.date, h.title]));
      for (const item of sheet) {
        if (item.kind) continue;
        const holidayTitle = holidayMap.get(item.date);
        ensure(!holidayTitle, `Cannot publish an exam on school holiday "${holidayTitle}" (${item.date}).`);
      }
    }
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
    exam.plan = { ...exam.plan, duties: dutiesEnabled };
    exam.sheetNotice = typeof req.body?.notice === "string" ? req.body.notice.trim().slice(0, 1500) : "";
    exam.sheetVersion = version + 1;
    if (publish) exam.publishedSheet = sheet;
    exam.updatedAt = new Date();
    await exam.save({ session });
    return { version: exam.sheetVersion, rows: sheet, notice: exam.sheetNotice };
  });
  res.json(saved);
}

async function loadExamStudentsWithRoll(schoolId, sessionId, sectionIds) {
  if (!sectionIds.length) return [];
  const [placements, sections, classes] = await Promise.all([
    StudentPlacement.find({ schoolId, sectionId: { $in: sectionIds }, sessionId, endsBefore: null }).lean(),
    Section.find({ schoolId, academicSessionId: sessionId, id: { $in: sectionIds } }).lean(),
    SchoolClass.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).lean(),
  ]);
  const enrolments = await StudentEnrolment.find({
    schoolId,
    academicSessionId: sessionId,
    status: "active",
    id: { $in: placements.map((p) => p.enrolmentId) },
  }).lean();
  const students = await Student.find(
    { schoolId, id: { $in: enrolments.map((e) => e.studentId) } },
    "id fullName admissionNumber -_id",
  ).lean();

  const classById = new Map(classes.map((c, idx) => [c.id, { name: c.name, order: idx }]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const placementByEnrolment = new Map(placements.map((p) => [p.enrolmentId, p.sectionId]));
  const enrolmentByStudent = new Map(enrolments.map((e) => [e.studentId, e]));

  const rows = [];
  for (const s of students) {
    const enrolment = enrolmentByStudent.get(s.id);
    if (!enrolment) continue;
    const sectionId = placementByEnrolment.get(enrolment.id);
    const sec = sectionById.get(sectionId);
    if (!sec) continue;
    const cls = classById.get(sec.classId);
    rows.push({
      studentId: s.id,
      admissionNumber: s.admissionNumber,
      fullName: s.fullName,
      classId: sec.classId,
      className: cls?.name || "",
      classOrder: cls?.order ?? 9999,
      sectionId: sec.id,
      sectionName: sec.name,
    });
  }

  // Compute alphabetical rollNumber per section (matching app-wide convention)
  const bySection = new Map();
  for (const r of rows) {
    if (!bySection.has(r.sectionId)) bySection.set(r.sectionId, []);
    bySection.get(r.sectionId).push(r);
  }
  for (const list of bySection.values()) {
    list.sort((a, b) => a.fullName.localeCompare(b.fullName) || a.admissionNumber.localeCompare(b.admissionNumber));
    list.forEach((item, idx) => {
      item.rollNumber = String(idx + 1);
    });
  }
  return rows;
}

export async function getSeating(req, res) {
  const { schoolId } = req.actor;
  const exam = await ExamResult.findOne({ id: req.params.id, schoolId }).select("+seatingPlan").lean();
  if (!exam) throw missing();

  const [sectionIds, allRooms, school, classes] = await Promise.all([
    ExamResultSubject.distinct("sectionId", { schoolId, resultId: exam.id }),
    Room.find({ schoolId }).sort({ code: 1, name: 1 }).lean(),
    School.findOne({ id: schoolId }, "name").lean(),
    SchoolClass.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).lean(),
  ]);

  const students = await loadExamStudentsWithRoll(schoolId, exam.sessionId, sectionIds);
  const classOrder = new Map(classes.map((c, idx) => [c.id, idx]));
  const summaryMap = new Map();
  for (const s of students) {
    if (!summaryMap.has(s.classId)) {
      summaryMap.set(s.classId, { classId: s.classId, className: s.className, studentCount: 0, order: classOrder.get(s.classId) ?? 9999 });
    }
    summaryMap.get(s.classId).studentCount += 1;
  }

  res.set("Cache-Control", "no-store").json({
    school: school?.name || "",
    exam: {
      id: exam.id,
      title: exam.title,
      sessionId: exam.sessionId,
      seatingPublished: Boolean(exam.seatingPublished),
      seatingVersion: exam.seatingVersion ?? 0,
    },
    rooms: allRooms.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      roomType: r.roomType || "classroom",
      capacity: r.capacity ?? null,
      location: r.location || "",
    })),
    classes: Array.from(summaryMap.values())
      .sort((a, b) => a.order - b.order || a.className.localeCompare(b.className))
      .map(({ classId, className, studentCount }) => ({ classId, className, studentCount })),
    totalStudents: students.length,
    seatingPlan: exam.seatingPlan || null,
  });
}

export async function generateSeating(req, res) {
  const { schoolId } = req.actor;
  const { mode = "interleave", seatsPerBench = 2, rooms: requestedRooms = [], classIds = [] } = req.body ?? {};
  ensure(Array.isArray(requestedRooms) && requestedRooms.length > 0, "Select at least one exam room.");
  ensure(["interleave", "shuffle", "sequential", "class-alphabetical"].includes(mode), "Choose a valid seating arrangement mode.");

  const saved = await withMongoTransaction(async (session) => {
    const exam = await ExamResult.findOne({ id: req.params.id, schoolId }).session(session);
    if (!exam) throw missing();

    const roomIds = unique(requestedRooms.map((r) => nameOf(r?.roomId)));
    const dbRooms = await Room.find({ schoolId, id: { $in: roomIds } }).session(session).lean();
    ensure(dbRooms.length === roomIds.length, "One or more selected rooms are unavailable.");
    const roomById = new Map(dbRooms.map((r) => [r.id, r]));

    const selectedRooms = requestedRooms.map((r) => {
      const room = roomById.get(nameOf(r.roomId));
      const cap = Math.floor(Number(r.capacity ?? room.capacity ?? 30));
      ensure(Number.isFinite(cap) && cap >= 1 && cap <= 500, `Enter a valid seat capacity (1–500) for ${room.name}.`);
      return {
        roomId: room.id,
        roomName: room.name,
        roomCode: room.code,
        location: room.location || null,
        capacity: cap,
      };
    });

    const sectionIds = await ExamResultSubject.distinct("sectionId", { schoolId, resultId: exam.id }).session(session);
    let students = await loadExamStudentsWithRoll(schoolId, exam.sessionId, sectionIds);
    const chosenClassIds = Array.isArray(classIds) && classIds.length ? unique(classIds.map(nameOf)) : [];
    if (chosenClassIds.length) {
      const clsSet = new Set(chosenClassIds);
      students = students.filter((s) => clsSet.has(s.classId));
    }
    ensure(students.length > 0, "No active students found for the selected classes.");

    const plan = buildSeatingPlan({
      students,
      rooms: selectedRooms,
      mode,
      seatsPerBench: Number(seatsPerBench) === 1 ? 1 : 2,
      classIds: chosenClassIds,
    });

    exam.seatingPlan = plan;
    exam.seatingVersion = (exam.seatingVersion ?? 0) + 1;
    exam.updatedAt = new Date();
    await exam.save({ session });

    return {
      seatingPlan: plan,
      seatingVersion: exam.seatingVersion,
      seatingPublished: Boolean(exam.seatingPublished),
    };
  });

  res.json(saved);
}

export async function saveSeating(req, res) {
  const { schoolId } = req.actor;
  const { assignments, unplaced = [], published, version } = req.body ?? {};
  ensure(Number.isInteger(version), "Reload the seating plan before saving.");

  const saved = await withMongoTransaction(async (session) => {
    const exam = await ExamResult.findOne({ id: req.params.id, schoolId }).select("+seatingPlan").session(session);
    if (!exam) throw missing();
    if ((exam.seatingVersion ?? 0) !== version) throw conflict();

    if (Array.isArray(assignments)) {
      ensure(exam.seatingPlan, "Generate a seating plan first.");
      const roomIds = unique(assignments.map((a) => a?.roomId).filter(Boolean));
      const dbRooms = roomIds.length ? await Room.find({ schoolId, id: { $in: roomIds } }).session(session).lean() : [];
      ensure(dbRooms.length === roomIds.length, "One or more rooms are invalid.");
      const roomById = new Map(dbRooms.map((r) => [r.id, r]));

      const seenStudents = new Set();
      const seatCounter = new Map();
      const benchSize = exam.seatingPlan.seatsPerBench === 1 ? 1 : 2;
      const cleanedAssignments = assignments.map((a) => {
        const studentId = nameOf(a?.studentId);
        ensure(!seenStudents.has(studentId), "Each student can only be assigned to one seat.");
        seenStudents.add(studentId);
        const room = roomById.get(nameOf(a?.roomId));
        const seatNumber = (seatCounter.get(room.id) ?? 0) + 1;
        seatCounter.set(room.id, seatNumber);
        const benchLabel = benchSize === 2
          ? `B${Math.ceil(seatNumber / 2)}-${seatNumber % 2 === 1 ? "A" : "B"}`
          : `S${String(seatNumber).padStart(2, "0")}`;
        return {
          roomId: room.id,
          roomName: room.name,
          roomCode: room.code,
          seatNumber,
          benchLabel,
          studentId,
          admissionNumber: String(a.admissionNumber || ""),
          fullName: String(a.fullName || ""),
          classId: String(a.classId || ""),
          className: String(a.className || ""),
          sectionId: String(a.sectionId || ""),
          sectionName: String(a.sectionName || ""),
          rollNumber: String(a.rollNumber || ""),
        };
      });

      const cleanedUnplaced = (Array.isArray(unplaced) ? unplaced : [])
        .filter((u) => u?.studentId && !seenStudents.has(u.studentId))
        .map((u) => ({
          studentId: String(u.studentId),
          admissionNumber: String(u.admissionNumber || ""),
          fullName: String(u.fullName || ""),
          classId: String(u.classId || ""),
          className: String(u.className || ""),
          sectionId: String(u.sectionId || ""),
          sectionName: String(u.sectionName || ""),
          rollNumber: String(u.rollNumber || ""),
        }));

      exam.seatingPlan = {
        ...exam.seatingPlan,
        assignments: cleanedAssignments,
        unplaced: cleanedUnplaced,
        updatedAt: new Date().toISOString(),
      };
    }

    if (typeof published === "boolean") {
      ensure(!published || exam.seatingPlan?.assignments?.length > 0, "Generate a seating plan before publishing.");
      exam.seatingPublished = published;
    }

    exam.seatingVersion = (exam.seatingVersion ?? 0) + 1;
    exam.updatedAt = new Date();
    await exam.save({ session });

    return {
      seatingPlan: exam.seatingPlan,
      seatingVersion: exam.seatingVersion,
      seatingPublished: Boolean(exam.seatingPublished),
    };
  });

  res.json(saved);
}

export async function getSeatingSheet(req, res) {
  const { schoolId, roles } = req.actor;
  const isPrincipal = roles.includes("principal");
  const exam = await ExamResult.findOne({ id: req.params.id, schoolId }).select("+seatingPlan").lean();
  if (!exam || !exam.seatingPlan) throw missing();
  if (!isPrincipal && !exam.seatingPublished) throw missing();

  const [school, term] = await Promise.all([
    School.findOne({ id: schoolId }, "name").lean(),
    AcademicSession.findOne({ id: exam.sessionId, schoolId }, "name").lean(),
  ]);

  const byRoom = new Map();
  for (const r of exam.seatingPlan.rooms ?? []) {
    byRoom.set(r.roomId, { ...r, students: [] });
  }
  for (const a of exam.seatingPlan.assignments ?? []) {
    if (!byRoom.has(a.roomId)) {
      byRoom.set(a.roomId, {
        roomId: a.roomId,
        roomName: a.roomName,
        roomCode: a.roomCode,
        location: null,
        capacity: 0,
        students: [],
      });
    }
    byRoom.get(a.roomId).students.push(a);
  }

  const rooms = Array.from(byRoom.values())
    .filter((r) => r.students.length > 0)
    .map((r) => ({
      ...r,
      students: r.students.sort((a, b) => a.seatNumber - b.seatNumber),
    }));

  res.set("Cache-Control", "no-store").json({
    school: school?.name || "",
    sessionName: term?.name || "",
    exam: {
      id: exam.id,
      title: exam.title,
      seatingPublished: Boolean(exam.seatingPublished),
      seatsPerBench: exam.seatingPlan.seatsPerBench ?? 2,
      mode: exam.seatingPlan.mode || "interleave",
    },
    rooms,
  });
}

export async function admitRoster(req, res) {
  const schoolId = req.actor.schoolId;
  const exam = await ExamResult.findOne({ id: req.params.id, schoolId }).select("+publishedSheet +seatingPlan").lean();
  if (!exam?.plan?.cards || (exam.plan.schedule && !exam.publishedSheet)) throw missing();
  const sectionIds = await ExamResultSubject.distinct("sectionId", { schoolId, resultId: exam.id });
  const placements = await StudentPlacement.find({ schoolId, sectionId: { $in: sectionIds }, sessionId: exam.sessionId, endsBefore: null }).lean();
  const enrolments = await StudentEnrolment.find({ schoolId, academicSessionId: exam.sessionId, status: "active",
    id: { $in: placements.map(p => p.enrolmentId) } }).lean();
  const students = await Student.find({ schoolId, id: { $in: enrolments.map(e => e.studentId) } }, "id fullName admissionNumber -_id").lean();
  const section = new Map(placements.map(p => [p.enrolmentId, p.sectionId]));
  const sectionByStudent = new Map(enrolments.map(e => [e.studentId, section.get(e.id)]));
  const seatByStudent = new Map(
    (exam.seatingPlan?.assignments ?? []).map((a) => [
      a.studentId,
      { roomName: a.roomName, roomCode: a.roomCode, seatNumber: a.seatNumber, benchLabel: a.benchLabel },
    ]),
  );
  res.set("Cache-Control", "no-store").json({
    students: students.map((s) => ({
      ...s,
      sectionId: sectionByStudent.get(s.id),
      seat: seatByStudent.get(s.id) || null,
    })),
  });
}

async function published(schoolId, sessionId, allowed, teacherId, studentId = null) {
  const [exams, subjects, sections, classes, rooms, school] = await Promise.all([
    ExamResult.find({ schoolId, sessionId, "publishedSheet.0": { $exists: true } }).select("+publishedSheet +seatingPlan").lean(),
    Subject.find({ schoolId }).lean(), Section.find({ schoolId, academicSessionId: sessionId }).lean(),
    SchoolClass.find({ schoolId }).lean(), Room.find({ schoolId }).lean(), School.findOne({ id: schoolId }).lean(),
  ]);
  const subject = byId(subjects), room = byId(rooms), grade = byId(classes);
  const section = new Map(sections.map(s => [s.id, [grade.get(s.classId), s.name].join(" · ")]));
  return { school: school?.name, exams: exams.flatMap(exam => {
    const rows = exam.publishedSheet.filter(row => allowed.has(row.sectionId) || (teacherId && row.invigilatorId === teacherId))
      .map(row => ({ date: row.date, start: row.start, end: row.end, subject: row.kind || subject.get(row.subjectId),
        room: room.get(row.roomId), section: section.get(row.sectionId), duty: Boolean(teacherId && row.invigilatorId === teacherId) }));
    if (!rows.length) return [];
    const foundSeat = studentId && exam.seatingPublished
      ? (exam.seatingPlan?.assignments ?? []).find((a) => a.studentId === studentId)
      : null;
    const mySeat = foundSeat
      ? { roomName: foundSeat.roomName, roomCode: foundSeat.roomCode, seatNumber: foundSeat.seatNumber, benchLabel: foundSeat.benchLabel }
      : null;
    return [{ id: exam.id, name: exam.title, notice: exam.sheetNotice || "", mySeat, rows }];
  }) };
}

export async function studentSheets(req, res) {
  const student = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!student) throw missing();
  const { schoolId, sessionId, sectionId } = student.placement;
  res.set("Cache-Control", "no-store").json(await published(schoolId, sessionId, new Set([sectionId]), null, student.student.id));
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

export async function staffSheets(req, res) {
  const { schoolId } = req.actor;
  const requestedSessionId = typeof req.query.sessionId === "string" ? req.query.sessionId.trim() : "";
  const allSessions = await AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean();
  if (!allSessions.length) {
    return res.set("Cache-Control", "no-store").json({ school: "", session: null, sessions: [], exams: [] });
  }
  const activeSession = requestedSessionId
    ? allSessions.find((s) => s.id === requestedSessionId)
    : (allSessions.find((s) => s.isCurrent) ?? allSessions[0]);
  if (!activeSession) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");

  const [exams, subjects, sections, classes, rooms, school] = await Promise.all([
    ExamResult.find({ schoolId, sessionId: activeSession.id, "publishedSheet.0": { $exists: true } })
      .select("+publishedSheet")
      .sort({ createdAt: -1 })
      .lean(),
    Subject.find({ schoolId }).lean(),
    Section.find({ schoolId, academicSessionId: activeSession.id }).lean(),
    SchoolClass.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).lean(),
    Room.find({ schoolId }).lean(),
    School.findOne({ id: schoolId }, "name").lean(),
  ]);

  const subjectById = byId(subjects);
  const roomById = byId(rooms);
  const classById = new Map(classes.map((c, idx) => [c.id, { name: c.name, order: idx }]));
  const sectionToClass = new Map(
    sections.map((s) => {
      const cls = classById.get(s.classId);
      return [s.id, { classId: s.classId, className: cls?.name || s.name, order: cls?.order ?? 9999 }];
    }),
  );

  const rowOrder = (a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || ""));

  const formattedExams = exams
    .map((exam) => {
      const classMap = new Map();
      for (const row of exam.publishedSheet ?? []) {
        const clsInfo = sectionToClass.get(row.sectionId);
        if (!clsInfo) continue;
        if (!classMap.has(clsInfo.classId)) {
          classMap.set(clsInfo.classId, {
            classId: clsInfo.classId,
            className: clsInfo.className,
            order: clsInfo.order,
            items: new Map(),
          });
        }
        const entry = classMap.get(clsInfo.classId);
        const key = row.kind ? `${row.kind}::${row.date}` : `${row.subjectId}::${row.date}::${row.start}`;
        if (!entry.items.has(key)) {
          entry.items.set(key, {
            date: row.date,
            start: row.start || "",
            end: row.end || "",
            kind: row.kind || "",
            subject: row.kind || subjectById.get(row.subjectId) || "",
            room: roomById.get(row.roomId) || "",
          });
        }
      }

      const classPages = Array.from(classMap.values())
        .sort((a, b) => a.order - b.order || a.className.localeCompare(b.className))
        .map((entry) => {
          const sorted = Array.from(entry.items.values()).sort(rowOrder);
          const examDates = sorted.filter((r) => !r.kind && r.date).map((r) => r.date).sort();
          const firstExam = examDates[0];
          const lastExam = examDates.at(-1);
          const trimmed = firstExam && lastExam
            ? sorted.filter((r) => !r.kind || (r.date >= firstExam && r.date <= lastExam))
            : sorted;
          return {
            classId: entry.classId,
            className: entry.className,
            rows: trimmed,
          };
        });

      return {
        id: exam.id,
        name: exam.title,
        notice: exam.sheetNotice || "",
        seatingPublished: Boolean(exam.seatingPublished),
        classes: classPages,
      };
    })
    .filter((exam) => exam.classes.length > 0);

  res.set("Cache-Control", "no-store").json({
    school: school?.name || "",
    session: { id: activeSession.id, name: activeSession.name },
    sessions: allSessions.map((s) => ({ id: s.id, name: s.name, isCurrent: Boolean(s.isCurrent) })),
    exams: formattedExams,
  });
}
