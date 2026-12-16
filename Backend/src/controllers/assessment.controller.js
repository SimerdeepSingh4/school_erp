import {
  AuditEvent,
  ExamMark,
  ExamResult,
  ExamResultSubject,
  StaffIdentity,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
  TeacherAssignment,
} from "../models/index.js";
import { nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";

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
  const filter = { schoolId: req.actor.schoolId };
  if (req.query?.academicSessionId) filter.sessionId = String(req.query.academicSessionId).trim();
  const results = await ExamResult.find(filter).sort({ createdAt: -1, id: -1 }).lean();
  res.json({ results });
}

export async function createResult(req, res) {
  const schoolId = req.actor.schoolId;
  const payload = req.body ?? {};
  const sessionId = assertNonEmpty(
    String(payload.academicSessionId ?? payload.sessionId ?? ""),
    "academicSessionId",
  );
  const title = assertNonEmpty(payload.title, "title");
  const examCode = assertNonEmpty(payload.examCode, "examCode");
  const subjects = Array.isArray(payload.subjects) ? payload.subjects : [];

  const created = await withMongoTransaction(async (session) => {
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
          status: "draft",
          createdBy: req.actor.appUserId,
          createdAt: now,
          updatedAt: now,
        },
      ],
      { session },
    );

    const createdSubjects = [];
    for (const sub of subjects) {
      const subId = await nextId("exam_result_subjects", session);
      const [doc] = await ExamResultSubject.create(
        [
          {
            id: subId,
            schoolId,
            resultId,
            sessionId,
            classId: assertNonEmpty(String(sub.classId ?? ""), "subjects[].classId"),
            sectionId: assertNonEmpty(String(sub.sectionId ?? ""), "subjects[].sectionId"),
            subjectId: assertNonEmpty(String(sub.subjectId ?? ""), "subjects[].subjectId"),
            staffIdentityId: assertNonEmpty(
              String(sub.staffIdentityId ?? ""),
              "subjects[].staffIdentityId",
            ),
            maxMarks: Number(sub.maxMarks ?? 100),
            status: "pending",
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session },
      );
      createdSubjects.push(doc.toObject());
    }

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
  res.json({ tasks });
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
  const resultSubjectId = assertNonEmpty(
    String(req.params?.resultSubjectId ?? ""),
    "resultSubjectId",
  );
  const { task } = await resolveTeacherTask({
    schoolId: req.actor.schoolId,
    appUserId: req.actor.appUserId,
    resultSubjectId,
  });

  const placements = await StudentPlacement.find({
    schoolId: req.actor.schoolId,
    sessionId: task.sessionId,
    classId: task.classId,
    sectionId: task.sectionId,
    endsBefore: null,
  }).lean();
  const enrolmentIds = placements.map((p) => p.enrolmentId);
  const enrolments = enrolmentIds.length
    ? await StudentEnrolment.find({
        schoolId: req.actor.schoolId,
        id: { $in: enrolmentIds },
      }).lean()
    : [];
  const studentIds = enrolments.map((e) => e.studentId);
  const students = studentIds.length
    ? await Student.find({ schoolId: req.actor.schoolId, id: { $in: studentIds } })
        .select({ _id: 0, id: 1, fullName: 1, admissionNumber: 1 })
        .lean()
    : [];
  const marks = await ExamMark.find({
    schoolId: req.actor.schoolId,
    resultSubjectId: task.id,
  }).lean();

  res.json({ task: task.toObject(), students, marks });
}

async function saveTaskMarks({ schoolId, appUserId, resultSubjectId, entries, isDraft }) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "entries must be a non-empty array.");
  }

  return withMongoTransaction(async (session) => {
    const { task } = await resolveTeacherTask({ schoolId, appUserId, resultSubjectId }, session);

    const result = await ExamResult.findOne({ id: task.resultId, schoolId }, null, {
      session,
    }).lean();
    if (!result || result.status === "released") {
      throw new AppError(409, "RESULT_ALREADY_RELEASED", "Released results cannot be edited.");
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
      ? await StudentEnrolment.find({ schoolId, id: { $in: enrolmentIds } }, null, {
          session,
        }).lean()
      : [];
    const enrolmentByStudent = new Map(enrolments.map((e) => [e.studentId, e]));

    const now = new Date();
    const saved = [];

    for (const entry of entries) {
      const studentId = assertNonEmpty(String(entry?.studentId ?? ""), "studentId");
      const enrolment = enrolmentByStudent.get(studentId);
      if (!enrolment) {
        throw new AppError(
          400,
          "UNRELATED_ENROLMENT",
          `Student ${studentId} is not enrolled in this section.`,
        );
      }
      const marksObtained = Number(entry?.marksObtained);
      if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > task.maxMarks) {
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
        existing.marksObtained = marksObtained;
        existing.remarks = typeof entry?.remarks === "string" ? entry.remarks.trim() : "";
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
              marksObtained,
              remarks: typeof entry?.remarks === "string" ? entry.remarks.trim() : "",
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

export async function releaseExamResult(req, res) {
  const schoolId = req.actor.schoolId;
  const resultId = assertNonEmpty(String(req.params?.resultId ?? ""), "resultId");

  const updated = await withMongoTransaction(async (session) => {
    const result = await ExamResult.findOne({ id: resultId, schoolId }, null, { session });
    if (!result) throw new AppError(404, "RESULT_NOT_FOUND", "Exam result not found.");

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

export async function listStudentReleasedResults(req, res) {
  const subject = req.identity?.subject ?? req.actor?.authSubject;
  const access = await StudentAccess.findOne({
    authSubject: subject,
    activatedAt: { $ne: null },
    revokedAt: null,
  }).lean();
  if (!access) {
    throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "Activated student access is required.");
  }

  const releasedResults = await ExamResult.find({
    schoolId: access.schoolId,
    status: "released",
  })
    .sort({ releasedAt: -1, id: -1 })
    .lean();

  if (releasedResults.length === 0) {
    return res.json({ results: [] });
  }

  const resultIds = releasedResults.map((r) => r.id);
  const marks = await ExamMark.find({
    schoolId: access.schoolId,
    studentId: access.studentId,
    resultId: { $in: resultIds },
    isDraft: false,
  }).lean();

  const marksByResult = new Map();
  for (const m of marks) {
    const arr = marksByResult.get(m.resultId) ?? [];
    arr.push(m);
    marksByResult.set(m.resultId, arr);
  }

  res.json({
    results: releasedResults
      .filter((r) => marksByResult.has(r.id))
      .map((r) => ({
        ...r,
        marks: marksByResult.get(r.id) ?? [],
      })),
  });
}
