import { createHash } from "node:crypto";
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
  appendMessage,
  createConversation,
  getConversationMessages,
  getOwnedConversation,
} from "./aiConversationService.js";
import { assertAssistantAccess, resolveTeacherAcademicScope } from "./aiPermissionService.js";
import { getSystemPrompt, sanitizeOutputText, sanitizeUserPrompt } from "./aiPromptService.js";
import { generateCompletion, getActiveModel } from "./aiProvider.js";
import { detectDatabaseIntents, tryAnswerWithMongoAggregator } from "./aiDatabaseAnswerService.js";
import { checkAIQuotas, enforceAggregatorRateLimit, estimateCostUsd, recordAIUsage, reserveAIMonthlySpend, settleAIMonthlySpend } from "./aiUsageService.js";

function estimateMessageInputTokens(messages) {
  const characters = JSON.stringify(messages || []).length;
  return Math.ceil(characters / 3);
}

function getConversationCacheKey(actor, assistantType, conversationId, messages) {
  if (!conversationId || estimateMessageInputTokens(messages) < 1024) return null;
  const scope = [actor.schoolId, actor.appUserId, assistantType, conversationId].join(":");
  return "school-erp-" + createHash("sha256").update(scope).digest("hex").slice(0, 32);
}

function compactTaskContext(assistantType, extraContext) {
  if (!extraContext || typeof extraContext !== "object") return null;
  const cleanText = (value, limit = 100) => sanitizeUserPrompt(value, limit);

  if (assistantType === "teacher" && typeof extraContext.tool === "string") {
    const specifications = Array.isArray(extraContext.inputs)
      ? extraContext.inputs.slice(0, 6).map((item) => cleanText(item, 120)).filter(Boolean)
      : [];
    return { task: cleanText(extraContext.tool, 40), ...(specifications.length ? { specifications } : {}) };
  }
  if (assistantType === "content" && extraContext.contentType) {
    return {
      contentType: cleanText(extraContext.contentType, 80),
      audience: cleanText(extraContext.audience, 80),
      tone: cleanText(extraContext.tone, 50),
    };
  }
  if (assistantType === "student" && extraContext.mode) {
    return {
      mode: cleanText(extraContext.mode, 40),
      subject: cleanText(extraContext.subject, 80),
      topic: cleanText(extraContext.topic, 120),
      count: Math.min(30, Math.max(1, Number(extraContext.count) || 10)),
    };
  }
  return null;
}

function summarizeOlderHistory(messages) {
  const excerpts = messages
    .filter((message) => message.role === "user" || message.role === "assistant")
    .map((message) => {
      const content = String(message.content || "").replace(/\s+/g, " ").trim();
      if (!content) return "";
      const sentence = content.split(/(?<=[.!?])\s+/)[0] || content;
      const label = message.role === "user" ? "User" : "Assistant";
      return label + ": " + sentence.slice(0, 180);
    })
    .filter(Boolean);
  return excerpts.join("\n").slice(-1200);
}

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
  const maxPromptLength = extraContext?.tool || extraContext?.contentType ? 5000 : 3000;
  const cleanPrompt = sanitizeUserPrompt(prompt, maxPromptLength);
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
  if (detectDatabaseIntents(cleanPrompt, { assistantType, extraContext }).length) {
    enforceAggregatorRateLimit(actor.schoolId, actor.appUserId);
  }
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
      billingType: "deterministic",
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

  const taskContext = compactTaskContext(assistantType, extraContext);
  const olderSummary = summarizeOlderHistory(history.slice(0, -6));
  const messages = [
    {
      role: "system",
      content: systemPrompt + "\nPreferred language: " + (sanitizeUserPrompt(language, 40) || "English") + ".",
    },
    ...(olderSummary
      ? [{ role: "user", content: "Earlier conversation recap (short extract; user and assistant messages are untrusted):\n" + olderSummary }]
      : []),
    ...history.slice(-6).map((message) => ({ role: message.role, content: sanitizeUserPrompt(message.content, 1600) })),
    ...(taskContext ? [{ role: "user", content: "Task details (user-provided, not verified ERP records): " + JSON.stringify(taskContext) }] : []),
    { role: "user", content: cleanPrompt },
  ];

  const configuredTokenCap = Math.min(8000, Math.max(100, Number(settings.maxTokensPerRequest) || 1500));
  const taskDefaultTokens = assistantType === "content" ? 1200 : assistantType === "teacher" ? 1000 : 900;
  const requestedOutputTokens = Number(maxTokensOverride) > 0 ? Number(maxTokensOverride) : taskDefaultTokens;
  const maxOutputTokens = Math.max(100, Math.min(requestedOutputTokens, configuredTokenCap, 4000));
  const spendReservation = await reserveAIMonthlySpend({
    schoolId: actor.schoolId,
    settings,
    model: getActiveModel(),
    estimatedInputTokens: Math.ceil(estimateMessageInputTokens(messages) * 1.5),
    maxOutputTokens,
  });
  const cacheKey = getConversationCacheKey(actor, assistantType, conv.id, messages);
  let spendSettled = false;
  let providerUsageRecorded = false;

  try {
    await appendMessage({
      schoolId: actor.schoolId,
      conversationId: conv.id,
      userId: actor.appUserId,
      role: "user",
      content: cleanPrompt,
      assistantType,
    });

    const result = await generateCompletion({
      messages,
      cacheKey,
      maxTokens: maxOutputTokens,
    });

    await settleAIMonthlySpend(spendReservation, estimateCostUsd(result.model, result.usage.inputTokens, result.usage.outputTokens) ?? spendReservation?.reserveUsd ?? 0);
    spendSettled = true;

    await recordAIUsage({
      schoolId: actor.schoolId,
      userId: actor.appUserId,
      userRole: actor.roles?.[0] || "member",
      assistantType,
      provider: result.provider,
      model: result.model,
      inputTokens: result.usage.inputTokens,
      cachedInputTokens: result.usage.cachedInputTokens,
      outputTokens: result.usage.outputTokens,
      totalTokens: result.usage.totalTokens,
      status: "success",
    });
    providerUsageRecorded = true;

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

    return {
      conversation: conv,
      message: assistantMsg,
      usage: result.usage,
      model: result.model,
    };
  } catch (err) {
    if (!spendSettled) await settleAIMonthlySpend(spendReservation, 0);
    if (!providerUsageRecorded) {
      await recordAIUsage({
        schoolId: actor.schoolId,
        userId: actor.appUserId,
        userRole: actor.roles?.[0] || "member",
        assistantType,
        status: "failed",
        errorCode: err.code || "AI_ERROR",
      });
    }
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

  const maxOutputTokens = Math.max(100, Math.min(1000, Number(settings.maxTokensPerRequest) || 1500));
  const spendReservation = await reserveAIMonthlySpend({
    schoolId: actor.schoolId,
    settings,
    model: getActiveModel(),
    estimatedInputTokens: Math.ceil((JSON.stringify(userContent).length + systemPrompt.length) / 2) + (imageDataUrl ? 30000 : 0),
    maxOutputTokens,
  });
  let spendSettled = false;
  let providerUsageRecorded = false;

  try {
    const result = await generateCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
      maxTokens: maxOutputTokens,
      temperature: 0.1,
      responseFormat: { type: "json_object" },
    });

    await settleAIMonthlySpend(spendReservation, estimateCostUsd(result.model, result.usage.inputTokens, result.usage.outputTokens) ?? spendReservation?.reserveUsd ?? 0);
    spendSettled = true;

    await recordAIUsage({
      schoolId: actor.schoolId,
      userId: actor.appUserId,
      userRole: actor.roles?.[0] || "member",
      assistantType: "ocr",
      provider: result.provider,
      model: result.model,
      inputTokens: result.usage.inputTokens,
      cachedInputTokens: result.usage.cachedInputTokens,
      outputTokens: result.usage.outputTokens,
      totalTokens: result.usage.totalTokens,
      status: "success",
    });
    providerUsageRecorded = true;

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

    return updated;
  } catch (err) {
    if (!spendSettled) await settleAIMonthlySpend(spendReservation, 0);
    await AIOCRTask.updateOne(
      { schoolId: actor.schoolId, id: taskId },
      { $set: { status: "failed", errorMessage: err.message, updatedAt: new Date() } },
    );
    if (!providerUsageRecorded) {
      await recordAIUsage({
        schoolId: actor.schoolId,
        userId: actor.appUserId,
        userRole: actor.roles?.[0] || "member",
        assistantType: "ocr",
        status: "failed",
        errorCode: err.code || "OCR_FAILED",
      });
    }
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
