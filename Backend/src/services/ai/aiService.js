import { nextId } from "../../config/db.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  AIEarlyWarning,
  AIOCRTask,
  AttendanceMark,
  ExamResult,
  SchoolClass,
  Student,
  StudentEnrolment,
} from "../../models/index.js";
import {
  getParentAssistantContext,
  getSchoolAnalyticsContext,
  getStudentAssistantContext,
  getTeacherAssistantContext,
} from "./aiContextService.js";
import {
  appendMessage,
  createConversation,
  getConversationMessages,
  getOwnedConversation,
} from "./aiConversationService.js";
import { assertAssistantAccess, resolveTeacherAcademicScope } from "./aiPermissionService.js";
import { getSystemPrompt, sanitizeOutputText, sanitizeUserPrompt } from "./aiPromptService.js";
import { generateCompletion } from "./aiProvider.js";
import { tryAnswerWithMongoAggregator } from "./aiDatabaseAnswerService.js";
import { checkAIQuotas, recordAIUsage } from "./aiUsageService.js";

export async function runAssistantChat({
  actor,
  assistantType = "school",
  prompt,
  conversationId = null,
  extraContext = null,
  language = "English",
  maxTokensOverride = null,
}) {
  assertAssistantAccess(actor, assistantType);
  const cleanPrompt = sanitizeUserPrompt(prompt);
  if (!cleanPrompt) {
    throw new AppError(400, "VALIDATION_ERROR", "Prompt message is required.");
  }

  let conv;
  if (conversationId) {
    conv = await getOwnedConversation(actor, conversationId);
  } else {
    conv = await createConversation(actor, {
      assistantType,
      title: cleanPrompt.slice(0, 60),
    });
  }

  // Answer internal ERP database questions directly with live MongoDB aggregations (0 AI tokens & no quota used).
  const aggregatorResult = await tryAnswerWithMongoAggregator({
    actor,
    assistantType,
    prompt: cleanPrompt,
    extraContext,
  });

  if (aggregatorResult) {
    await appendMessage({
      schoolId: actor.schoolId,
      conversationId: conv.id,
      userId: actor.appUserId,
      role: "user",
      content: cleanPrompt,
      assistantType,
    });

    const assistantMsg = await appendMessage({
      schoolId: actor.schoolId,
      conversationId: conv.id,
      userId: actor.appUserId,
      role: "assistant",
      content: sanitizeOutputText(aggregatorResult.content),
      assistantType,
      tokenUsage: aggregatorResult.usage,
      provider: aggregatorResult.provider,
      model: aggregatorResult.model,
    });

    await recordAIUsage({
      schoolId: actor.schoolId,
      userId: actor.appUserId,
      userRole: actor.roles?.[0] || "member",
      assistantType,
      provider: aggregatorResult.provider,
      model: aggregatorResult.model,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      status: "success",
    });

    return {
      conversation: conv,
      message: assistantMsg,
      usage: aggregatorResult.usage,
      model: aggregatorResult.model,
      source: aggregatorResult.provider,
    };
  }

  const settings = await checkAIQuotas(actor, assistantType);

  const history = await getConversationMessages(actor, conv.id);
  const systemPrompt = await getSystemPrompt(actor.schoolId, assistantType);

  let erpContext = extraContext || {};
  if (assistantType === "school" || assistantType === "analytics") {
    erpContext = { ...erpContext, schoolMetrics: await getSchoolAnalyticsContext(actor) };
  } else if (assistantType === "teacher") {
    erpContext = { ...erpContext, teacherScope: await getTeacherAssistantContext(actor) };
  } else if (assistantType === "student") {
    erpContext = { ...erpContext, studentProfile: await getStudentAssistantContext(actor) };
  } else if (assistantType === "parent") {
    erpContext = { ...erpContext, childSummary: await getParentAssistantContext(actor, extraContext?.studentId || null) };
  }

  const messages = [
    {
      role: "system",
      content: `${systemPrompt}\nPreferred language: ${language}.\nVerified ERP Context (JSON):\n${JSON.stringify(erpContext)}`,
    },
    ...history.slice(-10).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: cleanPrompt },
  ];

  await appendMessage({
    schoolId: actor.schoolId,
    conversationId: conv.id,
    userId: actor.appUserId,
    role: "user",
    content: cleanPrompt,
    assistantType,
  });

  try {
    const result = await generateCompletion({
      messages,
      maxTokens: Math.min(maxTokensOverride || settings.maxTokensPerRequest || 1500, 4000),
    });

    const cleanContent = sanitizeOutputText(result.content);
    const assistantMsg = await appendMessage({
      schoolId: actor.schoolId,
      conversationId: conv.id,
      userId: actor.appUserId,
      role: "assistant",
      content: cleanContent,
      assistantType,
      tokenUsage: result.usage,
      provider: result.provider,
      model: result.model,
    });

    await recordAIUsage({
      schoolId: actor.schoolId,
      userId: actor.appUserId,
      userRole: actor.roles?.[0] || "member",
      assistantType,
      provider: result.provider,
      model: result.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      totalTokens: result.usage.totalTokens,
      status: "success",
    });

    return {
      conversation: conv,
      message: assistantMsg,
      usage: result.usage,
      model: result.model,
    };
  } catch (err) {
    await recordAIUsage({
      schoolId: actor.schoolId,
      userId: actor.appUserId,
      userRole: actor.roles?.[0] || "member",
      assistantType,
      status: "failed",
      errorCode: err.code || "AI_ERROR",
    });
    throw err;
  }
}

export async function runOCRTaskExtraction({ actor, taskId, imageDataUrl = null, rawText = "" }) {
  assertAssistantAccess(actor, "ocr");
  const task = await AIOCRTask.findOne({ schoolId: actor.schoolId, id: taskId }).lean();
  if (!task) throw new AppError(404, "NOT_FOUND", "OCR task not found.");

  const settings = await checkAIQuotas(actor, "ocr");
  const systemPrompt = await getSystemPrompt(actor.schoolId, "ocr");

  const userContent = [];
  userContent.push({
    type: "text",
    text: `Extract structured fields for documentType="${task.documentType}". Return JSON with keys: { "fields": { ... }, "confidence": 0.0-1.0, "uncertainFields": ["..."] }. ${rawText ? `\nDocument text:\n${sanitizeUserPrompt(rawText, 8000)}` : ""}`,
  });
  if (imageDataUrl) {
    userContent.push({
      type: "image_url",
      image_url: { url: imageDataUrl },
    });
  }

  try {
    const result = await generateCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
      maxTokens: settings.maxTokensPerRequest || 1500,
      temperature: 0.1,
      responseFormat: { type: "json_object" },
    });

    let parsed = {};
    try {
      parsed = JSON.parse(result.content);
    } catch {
      parsed = { fields: { raw: result.content }, confidence: 0.5, uncertainFields: ["raw"] };
    }

    const updated = await AIOCRTask.findOneAndUpdate(
      { schoolId: actor.schoolId, id: taskId },
      {
        $set: {
          extractedData: parsed.fields || parsed,
          confidence: Number(parsed.confidence ?? 0.7),
          uncertainFields: Array.isArray(parsed.uncertainFields) ? parsed.uncertainFields : [],
          status: "extracted",
          errorMessage: null,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    ).lean();

    await recordAIUsage({
      schoolId: actor.schoolId,
      userId: actor.appUserId,
      userRole: actor.roles?.[0] || "member",
      assistantType: "ocr",
      provider: result.provider,
      model: result.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      totalTokens: result.usage.totalTokens,
      status: "success",
    });

    return updated;
  } catch (err) {
    await AIOCRTask.updateOne(
      { schoolId: actor.schoolId, id: taskId },
      { $set: { status: "failed", errorMessage: err.message, updatedAt: new Date() } },
    );
    await recordAIUsage({
      schoolId: actor.schoolId,
      userId: actor.appUserId,
      userRole: actor.roles?.[0] || "member",
      assistantType: "ocr",
      status: "failed",
      errorCode: err.code || "OCR_FAILED",
    });
    throw err;
  }
}

/**
 * Generates Early Warning alerts purely from verified MongoDB attendance & exam records
 * (no AI credits required to scan real indicators; optional AI explanation can be requested separately).
 */
export async function scanEarlyWarningsForSchool(actor) {
  assertAssistantAccess(actor, "early_warning");
  const schoolId = actor.schoolId;
  const scope = await resolveTeacherAcademicScope(actor);

  const enrolFilter = { schoolId, status: "active" };
  if (!scope.isManager) {
    if (!scope.isClassTeacher || !scope.classTeacherSectionIds.length) {
      throw new AppError(403, "FORBIDDEN", "Only Admin, Principal, or assigned Class Teachers can scan Early Warnings.");
    }
    enrolFilter.sectionId = { $in: scope.classTeacherSectionIds };
  }

  const enrolments = await StudentEnrolment.find(enrolFilter).limit(300).lean();
  const studentIds = [...new Set(enrolments.map((e) => e.studentId))];
  const [students, classes, marks, exams] = await Promise.all([
    studentIds.length ? Student.find({ schoolId, id: { $in: studentIds } }).select("id fullName").lean() : Promise.resolve([]),
    SchoolClass.find({ schoolId }).select("id name").lean(),
    studentIds.length ? AttendanceMark.find({ schoolId, studentId: { $in: studentIds } }).sort({ attendanceDate: -1 }).limit(3000).lean() : Promise.resolve([]),
    studentIds.length ? ExamResult.find({ schoolId, studentId: { $in: studentIds } }).limit(1000).lean() : Promise.resolve([]),
  ]);

  const stuById = new Map(students.map((s) => [s.id, s]));
  const clsById = new Map(classes.map((c) => [c.id, c.name]));
  const created = [];
  const now = new Date();

  for (const enr of enrolments) {
    const stu = stuById.get(enr.studentId);
    if (!stu) continue;
    const stuMarks = marks.filter((m) => m.studentId === enr.studentId);
    if (stuMarks.length >= 5) {
      const present = stuMarks.filter((m) => m.status === "present").length;
      const pct = Math.round((present / stuMarks.length) * 100);
      if (pct < 75) {
        const exists = await AIEarlyWarning.findOne({ schoolId, studentId: enr.studentId, warningType: "low_attendance", status: "open" }).lean();
        if (!exists) {
          const id = await nextId("ai_early_warnings");
          const [doc] = await AIEarlyWarning.create([{
            id,
            schoolId,
            studentId: enr.studentId,
            studentName: stu.fullName,
            className: clsById.get(enr.classId) || "",
            sessionId: enr.academicSessionId || null,
            warningType: "low_attendance",
            severity: pct < 60 ? "high" : "medium",
            evidence: { presentDays: present, totalDays: stuMarks.length, attendancePct: pct },
            explanation: `Attendance is ${pct}% (${present}/${stuMarks.length} recorded days), below the 75% threshold.`,
            suggestedAction: "Schedule supportive check-in with student and parent.",
            status: "open",
            createdAt: now,
            updatedAt: now,
          }]);
          created.push(doc.toObject());
        }
      }
    }

    const stuExams = exams.filter((e) => e.studentId === enr.studentId && e.passed === false);
    if (stuExams.length > 0) {
      const exists = await AIEarlyWarning.findOne({ schoolId, studentId: enr.studentId, warningType: "marks_decline", status: "open" }).lean();
      if (!exists) {
        const id = await nextId("ai_early_warnings");
        const [doc] = await AIEarlyWarning.create([{
          id,
          schoolId,
          studentId: enr.studentId,
          studentName: stu.fullName,
          className: clsById.get(enr.classId) || "",
          sessionId: enr.academicSessionId || null,
          warningType: "marks_decline",
          severity: stuExams.length >= 2 ? "high" : "medium",
          evidence: { failedSubjectsCount: stuExams.length },
          explanation: `${stuExams.length} recent examination record(s) marked below passing threshold.`,
          suggestedAction: "Arrange remedial practice plan with subject teacher.",
          status: "open",
          createdAt: now,
          updatedAt: now,
        }]);
        created.push(doc.toObject());
      }
    }
  }

  return { scannedStudents: enrolments.length, newAlertsCount: created.length, alerts: created };
}
