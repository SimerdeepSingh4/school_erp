import { examPlan } from "../modules/exams/exams.controller.js";
import { resolvePortalStudentScope } from "../utils/portalScope.js";
import { ensure, scoreFor } from "../modules/exams/rules.js";
import {
  AcademicSession,
  AttendanceMark,
  AppUser,
  AuditEvent,
  ExamMark,
  ExamResult,
  ExamResultSubject,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  StudentEnrolment,
  StudentPlacement,
  Subject,
  TeacherAssignment,
} from "../models/index.js";
import { nextId, nextIds, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import { getSchoolAuthorizationPolicy } from "../policy/schoolAuthorizationPolicy.js";
import { assertScope } from "../policy/authorize.js";

function assertNonEmpty(raw, field) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} is required.`, [
      { field, message: "Must be a non-empty string." },
    ]);
  }
  return value;
}

export async function listAdminResults(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.query?.academicSessionId) filter.sessionId = String(req.query.academicSessionId).trim();
  const results = await ExamResult.find(filter).sort({ createdAt: -1, id: -1 }).lean();
  if (!results.length) return res.json({ results: [] });

  const resultIds = results.map((r) => r.id);
  const [subjects, sessions, classes, sections] = await Promise.all([
    ExamResultSubject.find({ schoolId, resultId: { $in: resultIds } }).lean(),
    AcademicSession.find({ schoolId }).lean(),
    SchoolClass.find({ schoolId }).lean(),
    Section.find({ schoolId }).lean(),
  ]);

  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const classById = new Map(classes.map((c) => [c.id, c]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const subjectsByResult = new Map();
  for (const s of subjects) {
    const arr = subjectsByResult.get(s.resultId) ?? [];
    arr.push(s);
    subjectsByResult.set(s.resultId, arr);
  }

  res.json({
    results: results.map((r) => {
      const subs = subjectsByResult.get(r.id) ?? [];
      const firstSub = subs[0];
      const uniqueClasses = [...new Set(subs.map((s) => classById.get(s.classId)?.name).filter(Boolean))];
      const uniqueSections = [...new Set(subs.map((s) => sectionById.get(s.sectionId)?.name).filter(Boolean))];
      const submittedSubjects = subs.filter((s) => s.status === "submitted").length;
      return {
        ...r,
        name: r.title,
        resultDate: r.resultDate || (r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 10) : ""),
        isWindowOpen: r.isWindowOpen !== false,
        sessionName: sessionById.get(r.sessionId)?.name ?? "",
        className: uniqueClasses.length > 1 ? `${uniqueClasses.length} classes` : (firstSub ? (classById.get(firstSub.classId)?.name ?? "") : ""),
        sectionName: uniqueSections.length > 1 ? `${uniqueSections.length} sections` : (firstSub ? (sectionById.get(firstSub.sectionId)?.name ?? "") : ""),
        subjectCount: subs.length,
        submittedSubjects,
      };
    }),
  });
}

export async function createResult(req, res) {
  const schoolId = req.actor.schoolId;
  const payload = req.body ?? {};
  const sessionId = assertNonEmpty(
    String(payload.academicSessionId ?? payload.sessionId ?? ""),
    "academicSessionId",
  );
  const title = assertNonEmpty(payload.title ?? payload.name, "title");
  const rawExamCode = String(payload.examCode ?? "").trim();
  const examCode = rawExamCode || `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "exam"}-${Date.now()}`;
  const resultDate = payload.resultDate ? String(payload.resultDate).trim() : new Date().toISOString().slice(0, 10);
  const isWindowOpen = payload.isWindowOpen !== false;
  const defaultMaxMarks = Number(payload.defaultMaxMarks ?? payload.maximumMarks ?? 100);
  const defaultPassingMarks = Number(payload.defaultPassingMarks ?? payload.passingMarks ?? 33);

  if (title.length > 120 || !/^\d{4}-\d{2}-\d{2}$/.test(resultDate) ||
      !Number.isFinite(Date.parse(resultDate)) || new Date(resultDate).toISOString().slice(0, 10) !== resultDate) {
    throw new AppError(400, "VALIDATION_ERROR", "Use a valid result date and an exam name of up to 120 characters.");
  }
  if (payload.isWindowOpen !== undefined && typeof payload.isWindowOpen !== "boolean") {
    throw new AppError(400, "VALIDATION_ERROR", "Choose whether to open marks entry.");
  }
  const subjects = Array.isArray(payload.subjects) ? payload.subjects : [];
  const classIds = Array.isArray(payload.classIds) ? [...new Set(payload.classIds.map(String))] : [];
  if (!subjects.length && !classIds.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Select at least one class for this exam.");
  }
  function checkMarks(max, pass) {
    if (!Number.isFinite(max) || max < 1 || !Number.isFinite(pass) || pass < 0 || pass > max) {
      throw new AppError(400, "VALIDATION_ERROR", "Maximum marks must be at least 1. Pass marks must be between zero and maximum marks.");
    }
  }
  checkMarks(defaultMaxMarks, defaultPassingMarks);

  const created = await withMongoTransaction(async (session) => {
    const academicSession = await AcademicSession.findOne({ schoolId, id: sessionId }).session(session).lean();
    if (!academicSession) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session unavailable.");
    const plan = payload.plan ? await examPlan(payload.plan, schoolId, session) : null;
    if (plan) {
      ensure(!subjects.length && classIds.length && plan.classIds.every(id => classIds.includes(id)) &&
        classIds.every(id => plan.classIds.includes(id)), "Check the classes selected for this exam.");
      ensure(Array.isArray(payload.sectionIds) && payload.sectionIds.length && payload.sectionIds.every(id => typeof id === "string"),
        "Select at least one section.");
      ensure(academicSession.status !== "closed", "Choose an open session.");
      const sections = await Section.find({ schoolId, academicSessionId: sessionId, classId: { $in: classIds },
        id: { $in: payload.sectionIds } }).session(session).lean();
      ensure(sections.length === payload.sectionIds.length, "Check the selected sections.");
    }
    const assignments = await TeacherAssignment.find({
      ...(plan && { sectionId: { $in: payload.sectionIds },
        $and: [
          { $or: [{ startsOn: null }, { startsOn: { $lte: resultDate } }] },
          { $or: [{ endsOn: null }, { endsOn: { $gte: resultDate } }] },
        ],
      }),
      schoolId, academicSessionId: sessionId, isActive: true, subjectId: plan?.subjectIds.length ? { $in: plan.subjectIds } : { $ne: null },
      ...(classIds.length ? { classId: { $in: classIds } } : {}),
    }).session(session).lean();

    const selected = subjects.length ? subjects.map(sub => {
      const assignment = assignments.find(item =>
        (!sub?.teacherAssignmentId || item.id === String(sub.teacherAssignmentId)) &&
        item.classId === String(sub?.classId ?? payload.classId ?? "") &&
        item.sectionId === String(sub?.sectionId ?? payload.sectionId ?? "") &&
        item.subjectId === String(sub?.subjectId ?? "") &&
        (sub?.staffIdentityId ? item.staffIdentityId === String(sub.staffIdentityId) : Boolean(sub?.teacherAssignmentId)));
      if (!assignment) throw new AppError(409, "ASSIGNMENT_UNAVAILABLE", "Choose an active subject teacher for each section.");
      return { ...assignment, maxMarks: sub.maxMarks ?? sub.maximumMarks, passingMarks: sub.passingMarks };
    }) : assignments;

    if (classIds.some(id => !selected.some(item => item.classId === id))) {
      throw new AppError(409, "NO_SUBJECT_TEACHERS", "Each selected class needs an active subject teacher. Refresh and check your selection.");
    }
    if (plan) {
      ensure(payload.sectionIds.every(id => selected.some(a => a.sectionId === id)), "Every selected section needs subject teachers.");
      ensure(plan.subjectIds.every(id => selected.some(a => a.subjectId === id)), "Review subjects no longer assigned.");
      ensure(plan.overrides.every(o => o.classId || selected.some(a => a.subjectId === o.subjectId)), "Review overrides for subjects no longer assigned.");
    }
    const bySectionSubject = new Map();
    for (const item of selected) {
      const key = JSON.stringify([item.sectionId, item.subjectId]);
      if (plan && bySectionSubject.has(key) && bySectionSubject.get(key).staffIdentityId !== item.staffIdentityId) {
        throw new AppError(409, "AMBIGUOUS_ASSIGNMENT", "Multiple teachers are assigned to one paper. Review subject assignments.");
      }
      if (!bySectionSubject.has(key)) bySectionSubject.set(key, item);
    }
    const resolvedSubjects = [...bySectionSubject.values()];
    for (const item of resolvedSubjects) {
      checkMarks(Number(item.maxMarks ?? defaultMaxMarks), Number(item.passingMarks ?? defaultPassingMarks));
    }
    const resultId = await nextId("exam_results", session);
    const now = new Date();
    const [result] = await ExamResult.create(
      [
        {
          id: resultId,
          schoolId,
          sessionId,
          title,
          examCode,
          plan,
          resultDate,
          isWindowOpen,
          status: "draft",
          createdBy: req.actor.appUserId,
          createdAt: now,
          updatedAt: now,
        },
      ],
      { session },
    );

    const subIds = await nextIds("exam_result_subjects", resolvedSubjects.length, session);
    const subjectDocs = resolvedSubjects.map((sub, idx) => {
      const pattern = plan?.overrides.find(o => o.classId === sub.classId && o.subjectId === sub.subjectId)?.pattern
        ?? plan?.overrides.find(o => !o.classId && o.subjectId === sub.subjectId)?.pattern ?? plan?.pattern;
      return {
        id: subIds[idx],
        schoolId,
        resultId,
        sessionId,
        classId: sub.classId,
        sectionId: sub.sectionId,
        subjectId: sub.subjectId,
        staffIdentityId: sub.staffIdentityId,
        pattern,
        allowRemarks: plan?.remarks ?? true,
        maxMarks: pattern?.max ?? Number(sub.maxMarks ?? sub.maximumMarks ?? defaultMaxMarks),
        passingMarks: pattern?.pass ?? Number(sub.passingMarks ?? defaultPassingMarks),
        status: "pending",
        createdAt: now,
        updatedAt: now,
      };
    });
    const createdSubjects = subjectDocs.length
      ? (await ExamResultSubject.insertMany(subjectDocs, { session })).map((doc) => doc.toObject())
      : [];

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "assessment.result_created",
          targetType: "exam_result",
          targetId: resultId,
          metadata: { examCode, subjectCount: createdSubjects.length },
          createdAt: now,
        },
      ],
      { session },
    );

    return { ...result.toObject(), subjects: createdSubjects };
  });

  res.status(201).json({ result: created });
}

export async function createTeacherResult(req, res) {
  const schoolId = req.actor.schoolId;
  const payload = req.body ?? {};
  const sessionId = assertNonEmpty(
    String(payload.academicSessionId ?? payload.sessionId ?? ""),
    "academicSessionId",
  );
  const classId = assertNonEmpty(String(payload.classId ?? ""), "classId");
  const sectionId = assertNonEmpty(String(payload.sectionId ?? ""), "sectionId");
  const subjectId = assertNonEmpty(String(payload.subjectId ?? ""), "subjectId");
  const title = assertNonEmpty(String(payload.title ?? payload.name ?? ""), "title");
  const maxMarks = Number(payload.maxMarks ?? payload.maximumMarks ?? 100);
  if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", "maximumMarks must be greater than 0.");
  }

  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "No active staff identity.");

  const assignment = await TeacherAssignment.findOne({
    schoolId,
    staffIdentityId: staff.id,
    academicSessionId: sessionId,
    classId,
    sectionId,
    subjectId,
    isActive: true,
  }).lean();
  if (!assignment) {
    throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "You can only upload marks for your assigned class, section, and subject.");
  }

  const examCode = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "exam"}-${Date.now()}`;
  const created = await withMongoTransaction(async (session) => {
    const resultId = await nextId("exam_results", session);
    const subId = await nextId("exam_result_subjects", session);
    const auditId = await nextId("audit_events", session);
    const now = new Date();
    const [result] = await ExamResult.create(
      [{ id: resultId, schoolId, sessionId, title, examCode, status: "draft", createdBy: req.actor.appUserId, createdAt: now, updatedAt: now }],
      { session },
    );
    const [task] = await ExamResultSubject.create(
      [{ id: subId, schoolId, resultId, sessionId, classId, sectionId, subjectId, staffIdentityId: staff.id, maxMarks, status: "pending", createdAt: now, updatedAt: now }],
      { session },
    );
    await AuditEvent.create(
      [{ id: auditId, schoolId, actorUserId: req.actor.appUserId, action: "assessment.teacher_result_created", targetType: "exam_result", targetId: resultId, metadata: { examCode, subjectId }, createdAt: now }],
      { session },
    );
    return { result: result.toObject(), task: { ...task.toObject(), resultSubjectId: task.id } };
  });

  res.status(201).json(created);
}

export async function listTeacherResultTasks(req, res) {
  const schoolId = req.actor.schoolId;
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId: req.actor.appUserId,
    isActive: true,
  }).lean();
  if (!staff) return res.json({ tasks: [] });

  const filter = { schoolId, staffIdentityId: staff.id };
  if (req.query?.academicSessionId) filter.sessionId = String(req.query.academicSessionId).trim();
  const tasks = await ExamResultSubject.find(filter).sort({ id: -1 }).lean();
  if (!tasks.length) return res.json({ tasks: [] });

  const resultIds = [...new Set(tasks.map((t) => t.resultId))];
  const taskIds = tasks.map((t) => t.id);
  const [results, sessions, classes, sections, subjects, marks] = await Promise.all([
    ExamResult.find({ schoolId, id: { $in: resultIds } }).lean(),
    AcademicSession.find({ schoolId }).lean(),
    SchoolClass.find({ schoolId }).lean(),
    Section.find({ schoolId }).lean(),
    Subject.find({ schoolId }).lean(),
    ExamMark.find({ schoolId, resultSubjectId: { $in: taskIds } }).lean(),
  ]);

  const resultById = new Map(results.map((r) => [r.id, r]));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const classById = new Map(classes.map((c) => [c.id, c]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const markCountByTask = new Map();
  for (const m of marks) {
    markCountByTask.set(m.resultSubjectId, (markCountByTask.get(m.resultSubjectId) ?? 0) + 1);
  }

  res.json({
    tasks: tasks
      .filter((t) => {
        const resDoc = resultById.get(t.resultId);
        return resDoc && resDoc.isWindowOpen !== false && resDoc.status !== "released";
      })
      .map((t) => {
        const resDoc = resultById.get(t.resultId);
        const uiStatus = t.status === "submitted" ? "submitted" : "draft";
        return {
          ...t,
          resultSubjectId: t.id,
          resultName: resDoc?.title ?? "Exam Result",
          resultDate: resDoc?.resultDate ?? "",
          subjectName: subjectById.get(t.subjectId)?.name ?? t.subjectId,
          className: classById.get(t.classId)?.name ?? t.classId,
          sectionName: sectionById.get(t.sectionId)?.name ?? t.sectionId,
          sessionName: sessionById.get(t.sessionId)?.name ?? t.sessionId,
          maximumMarks: t.maxMarks ?? 100,
          passingMarks: t.passingMarks ?? Math.round((t.maxMarks ?? 100) * 0.33),
          status: uiStatus,
          enteredCount: markCountByTask.get(t.id) ?? 0,
          missingCount: markCountByTask.get(t.id) ? 0 : 1,
        };
      }),
  });
}

async function resolveTeacherTask({ schoolId, appUserId, resultSubjectId }, session = null) {
  const staff = await StaffIdentity.findOne(
    { schoolId, appUserId, isActive: true },
    null,
    session ? { session } : undefined,
  ).lean();
  if (!staff) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "No active staff identity.");

  const task = await ExamResultSubject.findOne(
    { id: resultSubjectId, schoolId, staffIdentityId: staff.id },
    null,
    session ? { session } : undefined,
  );
  if (!task) throw new AppError(404, "TASK_NOT_FOUND", "Assessment task not found for teacher.");

  const assignment = await TeacherAssignment.findOne(
    {
      schoolId,
      staffIdentityId: staff.id,
      academicSessionId: task.sessionId,
      classId: task.classId,
      sectionId: task.sectionId,
      subjectId: task.subjectId,
      isActive: true,
    },
    null,
    session ? { session } : undefined,
  ).lean();
  if (!assignment) {
    throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "Teacher assignment is inactive.");
  }
  return { staff, task };
}

export async function getTeacherResultTask(req, res) {
  const schoolId = req.actor.schoolId;
  const resultSubjectId = assertNonEmpty(
    String(req.params?.resultSubjectId ?? ""),
    "resultSubjectId",
  );
  const { task } = await resolveTeacherTask({
    schoolId,
    appUserId: req.actor.appUserId,
    resultSubjectId,
  });

  const [resDoc, cls, sec, subj, placements, marks] = await Promise.all([
    ExamResult.findOne({ schoolId, id: task.resultId }).lean(),
    SchoolClass.findOne({ schoolId, id: task.classId }).lean(),
    Section.findOne({ schoolId, id: task.sectionId }).lean(),
    Subject.findOne({ schoolId, id: task.subjectId }).lean(),
    StudentPlacement.find({
      schoolId,
      sessionId: task.sessionId,
      classId: task.classId,
      sectionId: task.sectionId,
      endsBefore: null,
    }).lean(),
    ExamMark.find({ schoolId, resultSubjectId: task.id }).lean(),
  ]);

  const enrolmentIds = placements.map((p) => p.enrolmentId);
  const enrolments = enrolmentIds.length
    ? await StudentEnrolment.find({ schoolId, status: "active", academicSessionId: task.sessionId, id: { $in: enrolmentIds } }).lean()
    : await StudentEnrolment.find({
        schoolId,
        academicSessionId: task.sessionId,
        classId: task.classId,
        sectionId: task.sectionId,
        status: "active",
      }).lean();
  const studentIds = enrolments.map((e) => e.studentId);
  const students = studentIds.length
    ? await Student.find({ schoolId, id: { $in: studentIds } })
        .select({ _id: 0, id: 1, fullName: 1, admissionNumber: 1, rollNumber: 1 })
        .lean()
    : [];

  const studentById = new Map(students.map((s) => [s.id, s]));
  const markByEnrolment = new Map(marks.map((m) => [m.enrolmentId, m]));
  const markByStudent = new Map(marks.map((m) => [m.studentId, m]));

  const formattedStudents = enrolments
    .map((enr) => {
      const stu = studentById.get(enr.studentId);
      const mark = markByEnrolment.get(enr.id) ?? markByStudent.get(enr.studentId);
      const status = mark ? (mark.isAbsent ? "absent" : "marked") : "missing";
      return {
        id: stu?.id ?? enr.studentId,
        studentId: enr.studentId,
        enrolmentId: enr.id,
        studentName: stu?.fullName ?? "Student",
        admissionNumber: stu?.admissionNumber ?? "",
        status,
        scores: mark?.rawScores ?? mark?.scores,
        gradeValue: mark?.gradeValue,
        marksObtained: mark && !mark.isAbsent ? mark.marksObtained : "",
        remarks: mark?.remarks ?? "",
      };
    })
    .sort((a, b) => a.studentName.localeCompare(b.studentName, undefined, { sensitivity: "base" }) || a.admissionNumber.localeCompare(b.admissionNumber))
    .map((item, idx) => ({ ...item, rollNumber: String(idx + 1) }));

  const taskObj = task.toObject();
  res.json({
    task: {
      ...taskObj,
      resultSubjectId: taskObj.id,
      resultName: resDoc?.title ?? "Exam Result",
      subjectName: subj?.name ?? taskObj.subjectId,
      className: cls?.name ?? taskObj.classId,
      sectionName: sec?.name ?? taskObj.sectionId,
      maximumMarks: taskObj.maxMarks ?? 100,
      passingMarks: taskObj.passingMarks ?? Math.round((taskObj.maxMarks ?? 100) * 0.33),
      isWindowOpen: resDoc?.isWindowOpen !== false && resDoc?.status !== "released",
      status: taskObj.status === "submitted" ? "submitted" : "draft",
    },
    students: formattedStudents,
    marks,
  });
}

async function saveTaskMarks({ schoolId, appUserId, resultSubjectId, entries, isDraft }) {
  return withMongoTransaction(async (session) => {
    const { task } = await resolveTeacherTask({ schoolId, appUserId, resultSubjectId }, session);

    const result = await ExamResult.findOne({ id: task.resultId, schoolId }, null, {
      session,
    }).lean();
    if (!result || result.status === "released") {
      throw new AppError(409, "RESULT_ALREADY_RELEASED", "Released results cannot be edited.");
    }
    if (task.status === "submitted") throw new AppError(409, "SUBMITTED", "Ask the principal to reopen this paper.");
    if (result.isWindowOpen === false) {
      throw new AppError(409, "WINDOW_CLOSED", "The Principal has closed the marks entry window for this exam.");
    }

    if (!Array.isArray(entries) || entries.length === 0) {
      if (isDraft) {
        throw new AppError(400, "VALIDATION_ERROR", "entries must be a non-empty array.");
      }
      if (result.plan) {
        ensure(await ExamMark.exists({ schoolId, resultSubjectId: task.id }).session(session),
          "Enter marks or record an absence before submitting.");
      }
      await ExamMark.updateMany(
        { schoolId, resultSubjectId: task.id },
        { $set: { isDraft: false, updatedBy: appUserId, updatedAt: new Date() } },
        { session },
      );
      task.status = "submitted";
      task.submittedBy = appUserId;
      task.submittedAt = new Date();
      task.updatedAt = new Date();
      await task.save({ session });
      return { task: task.toObject(), marks: [] };
    }

    const placements = await StudentPlacement.find(
      {
        schoolId,
        sessionId: task.sessionId,
        classId: task.classId,
        sectionId: task.sectionId,
        endsBefore: null,
      },
      null,
      { session },
    ).lean();
    const enrolmentIds = placements.map((p) => p.enrolmentId);
    const enrolments = enrolmentIds.length
      ? await StudentEnrolment.find({ schoolId, status: "active", academicSessionId: task.sessionId, id: { $in: enrolmentIds } }, null, {
          session,
        }).lean()
      : [];
    const enrolmentByStudent = new Map(enrolments.map((e) => [e.studentId, e]));
    const enrolmentById = new Map(enrolments.map((e) => [e.id, e]));

    const now = new Date();
    const saved = [];

    // Prevent duplicate entries for the same student in a single payload
    const dedupedEntries = [];
    const seenStudents = new Set();
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      const enrolment = entry?.enrolmentId
        ? enrolmentById.get(String(entry.enrolmentId))
        : enrolmentByStudent.get(String(entry?.studentId ?? ""));
      if (!enrolment) {
        throw new AppError(400, "UNRELATED_ENROLMENT", "Student is not enrolled in this section.");
      }
      if (!seenStudents.has(enrolment.studentId)) {
        seenStudents.add(enrolment.studentId);
        dedupedEntries.unshift({ entry, enrolment });
      }
    }

    for (const { entry, enrolment } of dedupedEntries) {
      const studentId = enrolment.studentId;
      if (entry?.status === "missing") {
        ensure(isDraft, "Enter marks or select absent before submitting.");
        await ExamMark.deleteOne({ schoolId, resultSubjectId: task.id, studentId, isDraft: true }, { session });
        continue;
      }
      const isAbsent = entry?.status === "absent" || Boolean(entry?.isAbsent);
      const score = scoreFor(task.pattern, entry, isAbsent);
      const { marksObtained } = score;
      if (!isAbsent && task.pattern?.mode !== "grade" && (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > task.maxMarks)) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          `marksObtained must be between 0 and ${task.maxMarks}.`,
        );
      }

      const existing = await ExamMark.findOne(
        { schoolId, resultSubjectId: task.id, studentId },
        null,
        { session },
      );
      if (existing) {
        Object.assign(existing, score);
        existing.isAbsent = isAbsent;
        existing.remarks = task.allowRemarks !== false && typeof entry?.remarks === "string" ? entry.remarks.trim().slice(0, 240) : "";
        existing.isDraft = isDraft;
        existing.updatedBy = appUserId;
        existing.updatedAt = now;
        await existing.save({ session });
        saved.push(existing.toObject());
      } else {
        const markId = await nextId("exam_marks", session);
        const [created] = await ExamMark.create(
          [
            {
              id: markId,
              schoolId,
              resultId: task.resultId,
              resultSubjectId: task.id,
              sessionId: task.sessionId,
              classId: task.classId,
              sectionId: task.sectionId,
              subjectId: task.subjectId,
              studentId,
              enrolmentId: enrolment.id,
              ...score,
              isAbsent,
              remarks: task.allowRemarks !== false && typeof entry?.remarks === "string" ? entry.remarks.trim().slice(0, 240) : "",
              isDraft,
              updatedBy: appUserId,
              updatedAt: now,
            },
          ],
          { session },
        );
        saved.push(created.toObject());
      }
    }

    if (!isDraft) {
      task.status = "submitted";
      task.submittedBy = appUserId;
      task.submittedAt = now;
      task.updatedAt = now;
      await task.save({ session });
    }

    return { task: task.toObject(), marks: saved };
  });
}

export async function saveTeacherMarksDraft(req, res) {
  const resultSubjectId = assertNonEmpty(
    String(req.params?.resultSubjectId ?? ""),
    "resultSubjectId",
  );
  const draft = await saveTaskMarks({
    schoolId: req.actor.schoolId,
    appUserId: req.actor.appUserId,
    resultSubjectId,
    entries: req.body?.entries,
    isDraft: true,
  });
  res.json({ draft });
}

export async function submitTeacherMarks(req, res) {
  const resultSubjectId = assertNonEmpty(
    String(req.params?.resultSubjectId ?? ""),
    "resultSubjectId",
  );
  const submission = await saveTaskMarks({
    schoolId: req.actor.schoolId,
    appUserId: req.actor.appUserId,
    resultSubjectId,
    entries: req.body?.entries,
    isDraft: false,
  });
  res.json({ submission });
}

export async function getPeriodicTestSuggestions(req, res) {
  const schoolId = req.actor.schoolId;
  const resultSubjectId = assertNonEmpty(String(req.params?.resultSubjectId ?? ""), "resultSubjectId");
  const mode = req.query?.mode === "best" ? "best" : "average";
  const targetMax = Number(req.query?.targetMax) > 0 ? Number(req.query.targetMax) : null;

  const { task } = await resolveTeacherTask({
    schoolId,
    appUserId: req.actor.appUserId,
    resultSubjectId,
  });

  const [priorTasks, priorMarks] = await Promise.all([
    ExamResultSubject.find({
      schoolId,
      sessionId: task.sessionId,
      sectionId: task.sectionId,
      subjectId: task.subjectId,
      id: { $ne: task.id },
    }).lean(),
    ExamMark.find({
      schoolId,
      sessionId: task.sessionId,
      sectionId: task.sectionId,
      subjectId: task.subjectId,
      resultSubjectId: { $ne: task.id },
    }).lean(),
  ]);

  if (!priorTasks.length || !priorMarks.length) {
    return res.json({ mode, sourceExams: 0, suggestionsByEnrolment: {} });
  }

  const priorTaskById = new Map(priorTasks.map((t) => [t.id, t]));
  const scaleTo = targetMax ?? Number(task.maxMarks ?? 100);
  const byEnrolment = new Map();

  for (const m of priorMarks) {
    const ptTask = priorTaskById.get(m.resultSubjectId);
    if (!ptTask) continue;
    const ptMax = Number(ptTask.maxMarks ?? 100);
    if (ptMax <= 0) continue;
    const bucket = byEnrolment.get(m.enrolmentId) ?? { ratios: [], absentCount: 0 };
    if (m.isAbsent) {
      bucket.absentCount += 1;
    } else if (m.marksObtained != null && Number.isFinite(Number(m.marksObtained))) {
      bucket.ratios.push(Number(m.marksObtained) / ptMax);
    }
    byEnrolment.set(m.enrolmentId, bucket);
  }

  const suggestionsByEnrolment = {};
  for (const [enrolmentId, bucket] of byEnrolment.entries()) {
    if (bucket.ratios.length > 0) {
      const ratio = mode === "best"
        ? Math.max(...bucket.ratios)
        : bucket.ratios.reduce((sum, r) => sum + r, 0) / bucket.ratios.length;
      suggestionsByEnrolment[enrolmentId] = {
        status: "marked",
        marksObtained: Number((ratio * scaleTo).toFixed(2)),
        attempts: bucket.ratios.length,
        absentCount: bucket.absentCount,
      };
    } else if (bucket.absentCount > 0) {
      suggestionsByEnrolment[enrolmentId] = {
        status: "absent",
        marksObtained: "",
        attempts: 0,
        absentCount: bucket.absentCount,
      };
    }
  }

  res.json({
    mode,
    sourceExams: priorTasks.length,
    suggestionsByEnrolment,
  });
}

export async function releaseExamResult(req, res) {
  const schoolId = req.actor.schoolId;
  const resultId = assertNonEmpty(String(req.params?.resultId ?? ""), "resultId");

  const updated = await withMongoTransaction(async (session) => {
    const result = await ExamResult.findOne({ id: resultId, schoolId }, null, { session });
    if (!result) throw new AppError(404, "RESULT_NOT_FOUND", "Exam result not found.");
    assertScope(req.actor, "academic_session", result.sessionId);
    const resultSubjects = await ExamResultSubject.find({ schoolId, resultId }, "sectionId", { session }).lean();
    for (const subject of resultSubjects) assertScope(req.actor, "section", subject.sectionId);
    const authorizationPolicy = await getSchoolAuthorizationPolicy(schoolId, session);
    if (authorizationPolicy.results.examinationControllerReviewRequired && !result.reviewedBy) {
      throw new AppError(409, "EXAMINATION_REVIEW_REQUIRED", "An Examination Controller must review this result before release.");
    }

    const now = new Date();
    result.status = "released";
    result.releasedBy = req.actor.appUserId;
    result.releasedAt = now;
    result.updatedAt = now;
    await result.save({ session });

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId: req.actor.appUserId,
          action: "assessment.result_released",
          targetType: "exam_result",
          targetId: result.id,
          metadata: { examCode: result.examCode },
          createdAt: now,
        },
      ],
      { session },
    );

    return result.toObject();
  });

  res.json({ result: updated });
}

export async function reviewExamResult(req, res) {
  const schoolId = req.actor.schoolId;
  const resultId = assertNonEmpty(String(req.params?.resultId ?? ""), "resultId");
  const current = await ExamResult.findOne({ id: resultId, schoolId, status: "draft" }).lean();
  if (!current) throw new AppError(404, "RESULT_NOT_FOUND", "Draft exam result not found.");
  assertScope(req.actor, "academic_session", current.sessionId);
  const resultSubjects = await ExamResultSubject.find({ schoolId, resultId: current.id }, "sectionId").lean();
  for (const subject of resultSubjects) assertScope(req.actor, "section", subject.sectionId);
  const result = await ExamResult.findOneAndUpdate(
    { id: resultId, schoolId, status: "draft" },
    { $set: { reviewedBy: req.actor.appUserId, reviewedAt: new Date(), updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  res.json({ result });
}

export async function toggleExamWindow(req, res) {
  const schoolId = req.actor.schoolId;
  const resultId = assertNonEmpty(String(req.params?.resultId ?? ""), "resultId");
  const isWindowOpen = Boolean(req.body?.isWindowOpen);
  const result = await ExamResult.findOneAndUpdate(
    { id: resultId, schoolId },
    { $set: { isWindowOpen, updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!result) throw new AppError(404, "RESULT_NOT_FOUND", "Exam result not found.");
  res.json({ result });
}

export async function unreleaseExamResult(req, res) {
  const schoolId = req.actor.schoolId;
  const resultId = assertNonEmpty(String(req.params?.resultId ?? ""), "resultId");
  const result = await ExamResult.findOneAndUpdate(
    { id: resultId, schoolId },
    { $set: { status: "draft", releasedBy: null, releasedAt: null, reviewedBy: null, reviewedAt: null, updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!result) throw new AppError(404, "RESULT_NOT_FOUND", "Exam result not found.");
  res.json({ result });
}

export async function reopenResultSubject(req, res) {
  const schoolId = req.actor.schoolId;
  const resultSubjectId = assertNonEmpty(String(req.params?.resultSubjectId ?? ""), "resultSubjectId");
  const updated = await withMongoTransaction(async (session) => {
    const task = await ExamResultSubject.findOne({ id: resultSubjectId, schoolId }, null, { session });
    if (!task) throw new AppError(404, "TASK_NOT_FOUND", "Result subject not found.");
    const exam = await ExamResult.findOne({ id: task.resultId, schoolId }, null, { session }).lean();
    if (exam?.status === "released") {
      throw new AppError(409, "RESULT_ALREADY_RELEASED", "Unrelease the exam before reopening a subject.");
    }
    task.status = "pending";
    task.submittedBy = null;
    task.submittedAt = null;
    task.updatedAt = new Date();
    await task.save({ session });
    await ExamMark.updateMany(
      { schoolId, resultSubjectId: task.id },
      { $set: { isDraft: true, updatedAt: new Date() } },
      { session },
    );
    return task.toObject();
  });
  res.json({ task: updated });
}

export async function getAdminResultMarksheet(req, res) {
  const schoolId = req.actor.schoolId;
  const resultId = assertNonEmpty(String(req.params?.resultId ?? ""), "resultId");
  const result = await ExamResult.findOne({ id: resultId, schoolId }).lean();
  if (!result) throw new AppError(404, "RESULT_NOT_FOUND", "Exam result not found.");

  const [subjectTasks, marks, classes, sections, subjects, staff] = await Promise.all([
    ExamResultSubject.find({ schoolId, resultId }).lean(),
    ExamMark.find({ schoolId, resultId }).lean(),
    SchoolClass.find({ schoolId }).lean(),
    Section.find({ schoolId }).lean(),
    Subject.find({ schoolId }).lean(),
    StaffIdentity.find({ schoolId }).lean(),
  ]);

  const sectionIds = [...new Set(subjectTasks.map((t) => t.sectionId))];
  const enrolments = sectionIds.length
    ? await StudentEnrolment.find({ schoolId, academicSessionId: result.sessionId, sectionId: { $in: sectionIds }, status: "active" }).lean()
    : [];
  const studentIds = [...new Set(enrolments.map((e) => e.studentId))];
  const students = studentIds.length
    ? await Student.find({ schoolId, id: { $in: studentIds } }).select({ _id: 0, id: 1, fullName: 1, admissionNumber: 1, rollNumber: 1 }).lean()
    : [];

  const classById = new Map(classes.map((c) => [c.id, c.name]));
  const sectionById = new Map(sections.map((s) => [s.id, s.name]));
  const subjectById = new Map(subjects.map((s) => [s.id, s.name]));
  const users = await AppUser.find({ schoolId, id: { $in: staff.map(s => s.appUserId) } }, "id fullName").lean();
  const names = new Map(users.map(user => [user.id, user.fullName]));
  const staffById = new Map(staff.map(s => [s.id, names.get(s.appUserId)]));
  const studentById = new Map(students.map((s) => [s.id, s]));

  const marksBySectionStudent = new Map();
  for (const m of marks) {
    const key = `${m.sectionId}:${m.studentId}:${m.subjectId}`;
    marksBySectionStudent.set(key, m);
  }

  const sectionGroups = sectionIds.map((secId) => {
    const tasks = subjectTasks
      .filter((t) => t.sectionId === secId)
      .map((t) => ({
        ...t,
        subjectName: subjectById.get(t.subjectId) ?? t.subjectId,
        teacherName: staffById.get(t.staffIdentityId) ?? "Teacher",
      }));
    const secEnrolments = enrolments.filter((e) => e.sectionId === secId);
    const rows = secEnrolments
      .map((e) => {
        const stu = studentById.get(e.studentId);
        const subjectMarks = {};
        let obtained = 0;
        let max = 0;
        for (const t of tasks) {
          const m = marksBySectionStudent.get(`${secId}:${e.studentId}:${t.subjectId}`);
          max += Number(t.maxMarks ?? 100);
          if (m) {
            if (!m.isAbsent) obtained += Number(m.marksObtained ?? 0);
            subjectMarks[t.subjectId] = { gradeValue: m.gradeValue, scores: m.scores, marksObtained: m.marksObtained, isAbsent: m.isAbsent, remarks: m.remarks };
          }
        }
        return {
          studentId: e.studentId,
          studentName: stu?.fullName ?? "Student",
          admissionNumber: stu?.admissionNumber ?? "",
          subjectMarks,
          totalObtained: obtained,
          totalMax: max,
          percentage: max > 0 ? Number(((obtained / max) * 100).toFixed(1)) : 0,
        };
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName, undefined, { sensitivity: "base" }) || a.admissionNumber.localeCompare(b.admissionNumber))
      .map((row, idx) => ({ ...row, rollNumber: String(idx + 1) }));
    const firstTask = tasks[0];
    return {
      sectionId: secId,
      className: firstTask ? (classById.get(firstTask.classId) ?? "") : "",
      sectionName: sectionById.get(secId) ?? secId,
      tasks,
      rows,
    };
  });

  res.json({ result, sections: sectionGroups });
}

async function getReleasedResultsForStudent(access) {
  const releasedResults = await ExamResult.find({
    schoolId: access.schoolId,
    status: "released",
  })
    .sort({ releasedAt: -1, id: -1 })
    .lean();

  if (releasedResults.length === 0) return [];

  const resultIds = releasedResults.map((r) => r.id);
  const [marks, resultSubjects, allSubjects, terms] = await Promise.all([
    ExamMark.find({
      schoolId: access.schoolId,
      studentId: access.studentId,
      resultId: { $in: resultIds },
      isDraft: false,
    }).lean(),
    ExamResultSubject.find({ schoolId: access.schoolId, resultId: { $in: resultIds } }).lean(),
    Subject.find({ schoolId: access.schoolId }).lean(),
    AcademicSession.find({ schoolId: access.schoolId }, "id name").lean(),
  ]);

  const resultSubjectById = new Map(resultSubjects.map((rs) => [rs.id, rs]));
  const subjectNameById = new Map(allSubjects.map((s) => [s.id, s.name]));

  const computeGrade = (obtained, max, absent) => {
    if (absent) return "AB";
    const pct = max > 0 ? (Number(obtained ?? 0) / max) * 100 : 0;
    if (pct >= 90) return "A+";
    if (pct >= 80) return "A";
    if (pct >= 70) return "B+";
    if (pct >= 60) return "B";
    if (pct >= 50) return "C";
    if (pct >= 33) return "D";
    return "F";
  };

  const marksByResult = new Map();
  for (const m of marks) {
    const rs = resultSubjectById.get(m.resultSubjectId);
    const maxMarks = Number(rs?.maxMarks ?? 100);
    const passingMarks = Number(rs?.passingMarks ?? Math.round(maxMarks * 0.33));
    const isAbsent = Boolean(m.isAbsent);
    const grade = m.gradeValue || computeGrade(m.marksObtained, maxMarks, isAbsent);
    const arr = marksByResult.get(m.resultId) ?? [];
    arr.push({
      ...m,
      subjectName: subjectNameById.get(m.subjectId) ?? m.subjectId,
      components: !isAbsent && rs?.pattern?.mode === "parts"
        ? rs.pattern.parts.map((p, i) => ({ name: p.name, maximum: p.max, score: m.scores?.[i] })) : undefined,
      maximumMarks: maxMarks,
      passingMarks,
      grade,
      passed: m.gradeValue ? null : !isAbsent && Number(m.marksObtained ?? 0) >= passingMarks,
    });
    marksByResult.set(m.resultId, arr);
  }

  return releasedResults
      .filter((r) => marksByResult.has(r.id))
      .map((r) => ({
        id: r.id, title: r.title, name: r.title, sessionId: r.sessionId, resultDate: r.resultDate,
        examCode: r.examCode, status: r.status, releasedAt: r.releasedAt, weight: r.plan?.weight,
        expectedTemplates: r.plan?.expectedTemplates, schemeId: r.plan?.schemeId, schemeName: r.plan?.schemeName, templateId: r.plan?.templateId,
        sessionName: terms.find(term => term.id === r.sessionId)?.name,
        expectedPapers: resultSubjects.filter(task => task.resultId === r.id &&
          marksByResult.get(r.id).some(mark => mark.sectionId === task.sectionId)).length,
        marks: marksByResult.get(r.id) ?? [],
      }));
}

export async function listStudentReleasedResults(req, res) {
  const { access } = await resolvePortalStudentScope(req);
  res.set("Cache-Control", "no-store").json({ results: await getReleasedResultsForStudent(access) });
}

export async function getStudentProgress(req, res) {
  const { access } = await resolvePortalStudentScope(req);
  const [attendance, results] = await Promise.all([
    AttendanceMark.aggregate([
      { $match: { schoolId: access.schoolId, studentId: access.studentId } },
      { $group: {
        _id: { sessionId: "$sessionId", month: { $substrBytes: ["$schoolDate", 0, 7] } },
        present: { $sum: { $cond: [{ $eq: ["$mark", "present"] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ["$mark", "absent"] }, 1, 0] } },
        late: { $sum: { $cond: [{ $eq: ["$mark", "late"] }, 1, 0] } },
        excused: { $sum: { $cond: [{ $eq: ["$mark", "excused"] }, 1, 0] } },
      } },
      { $sort: { "_id.month": 1, "_id.sessionId": 1 } },
    ]),
    getReleasedResultsForStudent(access),
  ]);
  const sessionIds = [...new Set(attendance.map((row) => row._id.sessionId))];
  const sessions = sessionIds.length ? await AcademicSession.find({ schoolId: access.schoolId, id: { $in: sessionIds } }, "id name").lean() : [];
  const sessionNameById = new Map(sessions.map((session) => [session.id, session.name]));
  res.set("Cache-Control", "no-store").json({
    attendance: attendance.map((row) => ({
      sessionId: row._id.sessionId,
      sessionName: sessionNameById.get(row._id.sessionId) ?? "",
      month: row._id.month,
      present: row.present,
      absent: row.absent,
      late: row.late,
      excused: row.excused,
    })),
    results,
  });
}
