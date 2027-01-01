import crypto from "node:crypto";
import { nextId } from "../config/db.js";
import { uploadObject } from "../integrations/storage.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AIConversation,
  AIEarlyWarning,
  AIMessage,
  AIOCRTask,
  AISettings,
  AIUsageLog,
  AIUsageBudget,
  AIProviderBillingReport,
  AuditEvent,
  School,
} from "../models/index.js";
import { getParentAssistantContext, getSchoolAnalyticsContext, getStudentAssistantContext, getTeacherAssistantContext } from "../services/ai/aiContextService.js";
import {
  createConversation,
  deleteOwnedConversation,
  getConversationMessages,
  getOwnedConversation,
  listUserConversations,
  renameOwnedConversation,
} from "../services/ai/aiConversationService.js";
import { assertAssistantAccess, getAllowedAssistantsForRoles, resolveTeacherAcademicScope } from "../services/ai/aiPermissionService.js";
import { getActiveModel, getActiveProvider, isAIConfigured } from "../services/ai/aiProvider.js";
import { runAssistantChat, runOCRTaskExtraction, scanEarlyWarningsForSchool } from "../services/ai/aiService.js";
import { buildSchoolContentDraft } from "../services/ai/schoolContentTemplates.js";
import { getOrCreateAISettings, MODEL_PRICING_PER_MILLION } from "../services/ai/aiUsageService.js";

const ALLOWED_OCR_MIMES = new Set(["application/pdf", "image/jpeg", "image/png", "image/jpg"]);
const MAX_OCR_BYTES = 4 * 1024 * 1024;

async function logAIAudit(actor, action, targetType, targetId, metadata = {}) {
  const id = await nextId("audit_events");
  await AuditEvent.create([{
    id,
    schoolId: actor.schoolId,
    actorUserId: actor.appUserId,
    action,
    targetType,
    targetId,
    metadata,
    createdAt: new Date(),
  }]);
}

// ---------------------------------------------------------------------------
// DASHBOARD & CONTEXT
// ---------------------------------------------------------------------------

export async function getAIDashboard(req, res) {
  const schoolId = req.actor.schoolId;
  const userId = req.actor.appUserId;
  const settings = await getOrCreateAISettings(schoolId);
  const allowedAssistants = getAllowedAssistantsForRoles(req.actor.roles);

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const [todayRequests, monthlyRequests, recentConversations, recentLogs, openWarnings] = await Promise.all([
    AIUsageLog.countDocuments({ schoolId, userId, createdAt: { $gte: dayStart } }),
    AIUsageLog.countDocuments({ schoolId, createdAt: { $gte: monthStart } }),
    AIConversation.find({ schoolId, userId, status: "active" }).sort({ lastMessageAt: -1 }).limit(8).lean(),
    AIUsageLog.find({ schoolId, userId }).sort({ createdAt: -1 }).limit(10).lean(),
    req.actor.roles.some((r) => ["admin", "principal", "teacher", "class_teacher"].includes(r))
      ? AIEarlyWarning.countDocuments({ schoolId, status: "open" })
      : Promise.resolve(0),
  ]);

  const monthUsageRows = await AIUsageLog.aggregate([
    { $match: { schoolId, status: "success", createdAt: { $gte: monthStart } } },
    { $group: {
      _id: null,
      totalTokens: { $sum: { $ifNull: ["$totalTokens", 0] } },
      cachedInputTokens: { $sum: { $ifNull: ["$cachedInputTokens", 0] } },
      estimatedCostUsd: { $sum: { $ifNull: ["$estimatedCost", 0] } },
      unpricedRequests: { $sum: { $cond: [{ $eq: ["$pricingStatus", "unpriced"] }, 1, 0] } },
    } },
  ]);
  const monthUsage = monthUsageRows[0] || { totalTokens: 0, cachedInputTokens: 0, estimatedCostUsd: 0, unpricedRequests: 0 };

  return res.set("Cache-Control", "no-store").json({
    status: {
      aiEnabled: settings.aiEnabled,
      providerConfigured: isAIConfigured(),
      provider: getActiveProvider(),
      model: getActiveModel(),
      monthlyLimit: settings.monthlyRequestLimit,
      dailyUserLimit: settings.perUserDailyLimit,
    },
    allowedAssistants,
    metrics: {
      todayRequests,
      monthlyRequests,
      monthlyTokens: Number(monthUsage.totalTokens || 0),
      monthlyCachedInputTokens: Number(monthUsage.cachedInputTokens || 0),
      estimatedMonthlyCostUsd: Math.round(Number(monthUsage.estimatedCostUsd || 0) * 10000) / 10000,
      unpricedMonthlyRequests: Number(monthUsage.unpricedRequests || 0),
      openWarnings,
    },
    recentConversations,
    recentLogs,
  });
}

export async function getAIContextForRole(req, res) {
  const roles = req.actor.roles ?? [];
  const data = {};
  if (roles.some((r) => ["admin", "principal", "accounts"].includes(r))) {
    data.school = await getSchoolAnalyticsContext(req.actor);
  }
  if (roles.some((r) => ["teacher", "class_teacher", "subject_teacher"].includes(r))) {
    data.teacher = await getTeacherAssistantContext(req.actor);
  }
  if (roles.includes("student")) {
    data.student = await getStudentAssistantContext(req.actor);
  }
  if (roles.includes("parent")) {
    data.parent = await getParentAssistantContext(req.actor, req.query?.studentId || null);
  }
  return res.set("Cache-Control", "no-store").json({ context: data });
}

// ---------------------------------------------------------------------------
// CONVERSATIONS
// ---------------------------------------------------------------------------

export async function listConversations(req, res) {
  const conversations = await listUserConversations(req.actor, {
    assistantType: req.query?.assistantType || "",
    q: req.query?.q || "",
  });
  return res.set("Cache-Control", "no-store").json({ conversations });
}

export async function createConversationHandler(req, res) {
  const assistantType = String(req.body?.assistantType || "school").trim();
  assertAssistantAccess(req.actor, assistantType);
  const conversation = await createConversation(req.actor, {
    assistantType,
    title: req.body?.title || "New conversation",
  });
  return res.status(201).json({ conversation });
}

export async function getConversationHandler(req, res) {
  const conversation = await getOwnedConversation(req.actor, req.params.id);
  const messages = await getConversationMessages(req.actor, req.params.id);
  return res.set("Cache-Control", "no-store").json({ conversation, messages });
}

export async function renameConversationHandler(req, res) {
  const conversation = await renameOwnedConversation(req.actor, req.params.id, req.body?.title);
  return res.json({ conversation });
}

export async function deleteConversationHandler(req, res) {
  const result = await deleteOwnedConversation(req.actor, req.params.id);
  return res.json(result);
}

export async function listConversationMessagesHandler(req, res) {
  const messages = await getConversationMessages(req.actor, req.params.id);
  return res.set("Cache-Control", "no-store").json({ messages });
}

export async function postConversationMessageHandler(req, res) {
  const conv = await getOwnedConversation(req.actor, req.params.id);
  const result = await runAssistantChat({
    actor: req.actor,
    assistantType: conv.assistantType,
    prompt: req.body?.content || req.body?.prompt,
    conversationId: conv.id,
    language: req.body?.language || "English",
    extraContext: req.body?.extraContext || null,
  });
  return res.status(201).json(result);
}

export async function submitMessageFeedback(req, res) {
  const feedback = req.body?.feedback === "up" ? "up" : req.body?.feedback === "down" ? "down" : null;
  const updated = await AIMessage.findOneAndUpdate(
    { schoolId: req.actor.schoolId, id: req.params.id, userId: req.actor.appUserId },
    { $set: { feedback } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Message not found.");
  return res.json({ message: updated });
}

// ---------------------------------------------------------------------------
// ASSISTANTS (School, Teacher, Student, Parent, Content)
// ---------------------------------------------------------------------------

export async function generalChat(req, res) {
  const assistantType = String(req.body?.assistantType || "school").trim();
  const result = await runAssistantChat({
    actor: req.actor,
    assistantType,
    prompt: req.body?.prompt || req.body?.message,
    conversationId: req.body?.conversationId || null,
    language: req.body?.language || "English",
    extraContext: req.body?.extraContext || null,
  });
  return res.json(result);
}

export async function schoolAssistantChat(req, res) {
  const result = await runAssistantChat({
    actor: req.actor,
    assistantType: "school",
    prompt: req.body?.prompt || req.body?.question,
    conversationId: req.body?.conversationId || null,
    language: req.body?.language || "English",
  });
  return res.json(result);
}

export async function teacherToolGenerate(req, res, toolName) {
  const b = req.body || {};
  if (toolName === "question_paper") {
    const totalMarks = Number(b.totalMarks || 0);
    if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
      throw new AppError(400, "VALIDATION_ERROR", "Total marks must be a positive number for Question Paper generation.");
    }
  }
  const commonDetails = [
    b.className ? `Class: ${b.className}` : null,
    b.subject ? `Subject: ${b.subject}` : null,
    b.language ? `Language: ${b.language}` : null,
    b.difficulty ? `Difficulty: ${b.difficulty}` : null,
  ].filter(Boolean);
  if (Array.isArray(b.chapters) && b.chapters.length > 0) {
    const formattedChapters = b.chapters
      .filter((c) => c && (String(c.chapter || "").trim() || String(c.topics || "").trim()))
      .map((c, idx) => {
        const ch = String(c.chapter || "").trim();
        const tp = String(c.topics || "").trim();
        return `  ${idx + 1}. ${ch || "General"}${tp ? ` — Topics: ${tp}` : ""}`;
      });
    if (formattedChapters.length) {
      commonDetails.push(`Chapters & Topics:\n${formattedChapters.join("\n")}`);
    }
  } else {
    if (b.chapter) commonDetails.push(`Chapter: ${b.chapter}`);
    if (b.topic) commonDetails.push(`Topic(s): ${b.topic}`);
  }
  const needsMarks = ["question_paper", "worksheet", "homework"].includes(toolName);
  const needsCount = ["question_paper", "mcq", "worksheet", "homework"].includes(toolName);
  if (needsMarks && b.totalMarks) commonDetails.push(`Total Marks: ${b.totalMarks}`);
  if (needsCount && b.count) commonDetails.push(`Question Count: ${b.count}`);
  const toolInstructions = {
    lesson_plan: "Create a structured Lesson Plan with learning objectives, prior knowledge, materials needed, timed teaching steps (introduction, guided instruction, activity, wrap-up), differentiation, and brief formative checks. Do NOT generate an MCQ test or question paper.",
    question_paper: "Create a formal Question Paper matching the exact Total Marks and Question Count with clear sections, mark distribution, and an answer key.",
    mcq: "Create a Multiple Choice Question (MCQ) set with 4 options (A–D) per question and an answer key with brief explanations.",
    worksheet: "Create a printable student Worksheet with varied practice exercises and space/prompts for answers.",
    notes: "Create clear, structured Study Notes with key definitions, concepts, examples, and a quick summary. Do NOT generate an MCQ test.",
    homework: "Create a concise Homework Assignment with clear instructions, tasks, and submission expectations.",
    rubric: "Create a grading Rubric table with clear criteria and performance levels (e.g., Excellent, Proficient, Developing, Needs Improvement).",
    class_insights: "Provide actionable Class Performance Insights with strengths, learning gaps, and recommended interventions.",
  };
  const instruction = toolInstructions[toolName] || `Generate a ${toolName.replace(/_/g, " ")}.`;
  const prompt = b.prompt || `${instruction}\n\nSpecifications:\n${commonDetails.join("\n")}`;
  const result = await runAssistantChat({
    actor: req.actor,
    assistantType: "teacher",
    prompt,
    conversationId: b.conversationId || null,
    language: b.language || "English",
    extraContext: { tool: toolName, inputs: b.prompt ? commonDetails : [] },
    maxTokensOverride: ({
      lesson_plan: 2500,
      question_paper: 2500,
      mcq: 2200,
      notes: 2000,
      worksheet: 1800,
      rubric: 1600,
      class_insights: 1400,
      homework: 1200,
    })[toolName] || 1200,
  });
  return res.json(result);
}

export async function studentTutorChat(req, res, mode = "tutor") {
  const b = req.body || {};
  const prompt = b.prompt || b.question || `Help me with ${mode}: subject=${b.subject || "General"}, topic=${b.topic || "General"}`;
  const result = await runAssistantChat({
    actor: req.actor,
    assistantType: "student",
    prompt,
    conversationId: b.conversationId || null,
    language: b.language || "English",
    extraContext: { mode, subject: b.subject || "", topic: b.topic || "", count: b.count || 10 },
  });
  return res.json(result);
}

export async function parentAssistantChat(req, res) {
  const b = req.body || {};
  const result = await runAssistantChat({
    actor: req.actor,
    assistantType: "parent",
    prompt: b.prompt || b.question,
    conversationId: b.conversationId || null,
    language: b.language || "English",
    extraContext: { studentId: b.studentId || null },
  });
  return res.json(result);
}

export async function generateSchoolContent(req, res) {
  assertAssistantAccess(req.actor, "content");
  const b = req.body || {};
  const enhanceWithAI = b.enhanceWithAI === true;

  const school = await School.findOne({ id: req.actor.schoolId }).select("name").lean();
  const schoolName = school?.name || "School";

  if (!enhanceWithAI) {
    const content = buildSchoolContentDraft({
      schoolName,
      contentType: b.contentType || "School Circular",
      audience: b.audience || "Parents",
      language: b.language || "English",
      tone: b.tone || "Formal",
      details: b.details || "",
      date: b.date || "",
      signature: b.signature || "Principal",
    });
    return res.json({
      message: {
        content,
        provider: "template",
        model: "school-template-v1",
      },
      source: "template",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    });
  }

  const isFormalCircular = ["School Circular", "Examination Notice"].includes(b.contentType);
  const formatGuide = isFormalCircular
    ? "Use a clean formal school notice format with heading, date, natural body paragraphs, and signature."
    : "Use a crisp, natural, ready-to-send message format suitable for parents on WhatsApp/school app (do NOT use stiff letter headers like 'To:' or 'Subject:').";
  const prompt = b.prompt || [
    `Write a natural, publication-ready **${b.contentType || "School Circular"}** for **${schoolName}**.`,
    `- Audience: ${b.audience || "Parents"}`,
    `- Language: ${b.language || "English"}`,
    `- Tone: ${b.tone || "Formal"}`,
    `- Key details: ${b.details || "N/A"}`,
    `- Sign-off: ${b.signature || "Principal"}`,
    formatGuide,
    "Do NOT copy rough user notes verbatim — rewrite them smoothly and naturally in Markdown. Keep all facts/dates accurate.",
  ].join("\n");
  const result = await runAssistantChat({
    actor: req.actor,
    assistantType: "content",
    prompt,
    conversationId: b.conversationId || null,
    language: b.language || "English",
    extraContext: b.prompt ? { contentType: b.contentType, audience: b.audience, tone: b.tone } : null,
  });
  return res.json(result);
}

// ---------------------------------------------------------------------------
// OCR (Private upload + extraction + human review/confirm)
// ---------------------------------------------------------------------------

export async function listOCRTasks(req, res) {
  assertAssistantAccess(req.actor, "ocr");
  const tasks = await AIOCRTask.find({ schoolId: req.actor.schoolId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return res.set("Cache-Control", "no-store").json({ tasks });
}

export async function createOCRTask(req, res) {
  assertAssistantAccess(req.actor, "ocr");
  const documentType = String(req.body?.documentType || "admission_form").trim();
  const fileName = String(req.body?.fileName || "document.png").trim();
  const mimeType = String(req.body?.mimeType || "image/png").trim().toLowerCase();
  const contentBase64 = String(req.body?.contentBase64 || "").trim();
  const rawText = String(req.body?.rawText || "").trim();

  if (!ALLOWED_OCR_MIMES.has(mimeType)) {
    throw new AppError(400, "INVALID_FILE_TYPE", "Only PDF, JPG, and PNG files are allowed.");
  }
  if (!contentBase64 && !rawText) {
    throw new AppError(400, "VALIDATION_ERROR", "Upload a document file or provide extracted text.");
  }

  let fileReference = `inline-${crypto.randomUUID()}`;
  let imageDataUrl = null;
  if (contentBase64) {
    const cleanBase64 = contentBase64.replace(/^data:[^;]+;base64,/, "");
    const bytes = Buffer.from(cleanBase64, "base64");
    if (!bytes.length || bytes.length > MAX_OCR_BYTES) {
      throw new AppError(400, "INVALID_FILE_SIZE", "Document must be between 1 byte and 4 MB.");
    }
    fileReference = `ai-ocr/${req.actor.schoolId}/${crypto.randomUUID()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    await uploadObject(fileReference, bytes, { contentType: mimeType });
    if (mimeType.startsWith("image/")) {
      imageDataUrl = `data:${mimeType};base64,${cleanBase64}`;
    }
  }

  const id = await nextId("ai_ocr_tasks");
  const now = new Date();
  await AIOCRTask.create([{
    id,
    schoolId: req.actor.schoolId,
    uploadedBy: req.actor.appUserId,
    uploadedByName: req.actor.fullName || "Staff",
    documentType,
    fileName,
    mimeType,
    fileReference,
    status: "uploaded",
    createdAt: now,
    updatedAt: now,
  }]);

  await logAIAudit(req.actor, "ai.ocr_uploaded", "ai_ocr_task", id, { documentType, fileName });

  try {
    const extracted = await runOCRTaskExtraction({
      actor: req.actor,
      taskId: id,
      imageDataUrl,
      rawText,
    });
    return res.status(201).json({ task: extracted });
  } catch (err) {
    const failedTask = await AIOCRTask.findOne({ schoolId: req.actor.schoolId, id }).lean();
    return res.status(err.statusCode || 502).json({
      task: failedTask,
      error: { code: err.code || "OCR_FAILED", message: err.message },
    });
  }
}

export async function getOCRTask(req, res) {
  assertAssistantAccess(req.actor, "ocr");
  const task = await AIOCRTask.findOne({ schoolId: req.actor.schoolId, id: req.params.id }).lean();
  if (!task) throw new AppError(404, "NOT_FOUND", "OCR task not found.");
  return res.set("Cache-Control", "no-store").json({ task });
}

export async function reviewOCRTask(req, res) {
  assertAssistantAccess(req.actor, "ocr");
  const extractedData = req.body?.extractedData && typeof req.body.extractedData === "object" ? req.body.extractedData : {};
  const updated = await AIOCRTask.findOneAndUpdate(
    { schoolId: req.actor.schoolId, id: req.params.id },
    { $set: { extractedData, status: "reviewed", reviewedBy: req.actor.appUserId, updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "OCR task not found.");
  return res.json({ task: updated });
}

export async function confirmOCRTask(req, res) {
  assertAssistantAccess(req.actor, "ocr");
  const updated = await AIOCRTask.findOneAndUpdate(
    { schoolId: req.actor.schoolId, id: req.params.id },
    {
      $set: {
        ...(req.body?.extractedData ? { extractedData: req.body.extractedData } : {}),
        status: "confirmed",
        reviewedBy: req.actor.appUserId,
        confirmedAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "OCR task not found.");
  await logAIAudit(req.actor, "ai.ocr_confirmed", "ai_ocr_task", updated.id, { documentType: updated.documentType });
  return res.json({ task: updated });
}

// ---------------------------------------------------------------------------
// EARLY WARNING SYSTEM
// ---------------------------------------------------------------------------

export async function listEarlyWarnings(req, res) {
  assertAssistantAccess(req.actor, "early_warning");
  const filter = { schoolId: req.actor.schoolId };
  if (req.query?.status) filter.status = String(req.query.status).trim();
  if (req.query?.severity) filter.severity = String(req.query.severity).trim();
  if (req.query?.warningType) filter.warningType = String(req.query.warningType).trim();

  const scope = await resolveTeacherAcademicScope(req.actor);
  if (!scope.isManager && !scope.isClassTeacher) {
    throw new AppError(403, "FORBIDDEN", "Subject Teachers cannot access Class Teacher Early Warning alerts.");
  }

  const warnings = await AIEarlyWarning.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  return res.set("Cache-Control", "no-store").json({ warnings });
}

export async function scanEarlyWarningsHandler(req, res) {
  const result = await scanEarlyWarningsForSchool(req.actor);
  await logAIAudit(req.actor, "ai.early_warning_scan", "school", req.actor.schoolId, { newAlertsCount: result.newAlertsCount });
  return res.json(result);
}

export async function getEarlyWarningById(req, res) {
  assertAssistantAccess(req.actor, "early_warning");
  const warning = await AIEarlyWarning.findOne({ schoolId: req.actor.schoolId, id: req.params.id }).lean();
  if (!warning) throw new AppError(404, "NOT_FOUND", "Early warning alert not found.");
  return res.set("Cache-Control", "no-store").json({ warning });
}

export async function reviewEarlyWarning(req, res) {
  assertAssistantAccess(req.actor, "early_warning");
  const status = ["reviewed", "resolved", "dismissed", "open"].includes(req.body?.status) ? req.body.status : "reviewed";
  const updated = await AIEarlyWarning.findOneAndUpdate(
    { schoolId: req.actor.schoolId, id: req.params.id },
    {
      $set: {
        status,
        reviewedBy: req.actor.appUserId,
        reviewedByName: req.actor.fullName || "Staff",
        reviewRemarks: String(req.body?.reviewRemarks ?? "").trim(),
        reviewedAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Early warning alert not found.");
  await logAIAudit(req.actor, "ai.early_warning_reviewed", "ai_early_warning", updated.id, { status });
  return res.json({ warning: updated });
}

// ---------------------------------------------------------------------------
// ANALYTICS, USAGE & SETTINGS
// ---------------------------------------------------------------------------

export async function getAIAnalytics(req, res) {
  assertAssistantAccess(req.actor, "analytics");
  const metrics = await getSchoolAnalyticsContext(req.actor, { sessionId: req.query?.sessionId || null });
  return res.set("Cache-Control", "no-store").json({ metrics, domain: req.params?.domain || "all" });
}

export async function getAIUsageSummary(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.query?.assistantType) filter.assistantType = String(req.query.assistantType).trim();
  if (req.query?.status) filter.status = String(req.query.status).trim();
  if (req.query?.userId) filter.userId = String(req.query.userId).trim();

  const logs = await AIUsageLog.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  const now = new Date();
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const requestedMonthKey = String(req.query?.monthKey || currentMonthKey).trim();
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(requestedMonthKey);
  const reportMonthKey = monthMatch && Number(monthMatch[2]) >= 1 && Number(monthMatch[2]) <= 12 ? requestedMonthKey : currentMonthKey;
  const [reportYear, reportMonth] = reportMonthKey.split("-").map(Number);
  const monthStart = new Date(Date.UTC(reportYear, reportMonth - 1, 1));
  const nextMonthStart = new Date(Date.UTC(reportYear, reportMonth, 1));
  const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextCurrentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const [settings, budget] = await Promise.all([
    getOrCreateAISettings(schoolId),
    AIUsageBudget.findOne({ schoolId, monthKey: currentMonthKey }).lean(),
  ]);
  const [summaryRows, byAssistant, byUser, byModel, monthlyProviderRows, billingReports] = await Promise.all([
    AIUsageLog.aggregate([
      { $match: filter },
      { $group: {
        _id: null,
        totalRequests: { $sum: 1 },
        successCount: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } },
        failedCount: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
        totalInputTokens: { $sum: { $ifNull: ["$inputTokens", 0] } },
        cachedInputTokens: { $sum: { $ifNull: ["$cachedInputTokens", 0] } },
        totalOutputTokens: { $sum: { $ifNull: ["$outputTokens", 0] } },
        estimatedCostUsd: { $sum: { $ifNull: ["$estimatedCost", 0] } },
        unpricedRequests: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "success"] }, { $eq: ["$pricingStatus", "unpriced"] }] }, 1, 0] } },
      } },
    ]),
    AIUsageLog.aggregate([
      { $match: filter },
      { $group: {
        _id: "$assistantType", count: { $sum: 1 },
        inputTokens: { $sum: { $ifNull: ["$inputTokens", 0] } },
        cachedInputTokens: { $sum: { $ifNull: ["$cachedInputTokens", 0] } },
        outputTokens: { $sum: { $ifNull: ["$outputTokens", 0] } },
        estimatedCostUsd: { $sum: { $ifNull: ["$estimatedCost", 0] } },
        unpricedRequests: { $sum: { $cond: [{ $eq: ["$pricingStatus", "unpriced"] }, 1, 0] } },
      } },
      { $project: { _id: 0, assistantType: "$_id", count: 1, inputTokens: 1, cachedInputTokens: 1, outputTokens: 1, estimatedCostUsd: 1, unpricedRequests: 1 } },
      { $sort: { assistantType: 1 } },
    ]),
    AIUsageLog.aggregate([{ $match: filter }, { $group: { _id: "$userId", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    AIUsageLog.aggregate([{ $match: { ...filter, model: { $nin: [null, ""] } } }, { $group: { _id: "$model", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    AIUsageLog.aggregate([
      { $match: { schoolId, billingType: { $ne: "deterministic" }, status: "success", createdAt: { $gte: monthStart, $lt: nextMonthStart } } },
      { $group: {
        _id: "$provider",
        estimatedCostUsd: { $sum: { $ifNull: ["$estimatedCost", 0] } },
        unpricedRequests: { $sum: { $cond: [{ $eq: ["$pricingStatus", "unpriced"] }, 1, 0] } },
      } },
    ]),
    AIProviderBillingReport.find({ schoolId, monthKey: reportMonthKey }).lean(),
  ]);
  const currentMonthProviderRows = reportMonthKey === currentMonthKey ? monthlyProviderRows : await AIUsageLog.aggregate([
    { $match: { schoolId, billingType: { $ne: "deterministic" }, status: "success", createdAt: { $gte: currentMonthStart, $lt: nextCurrentMonthStart } } },
    { $group: { _id: "$provider", estimatedCostUsd: { $sum: { $ifNull: ["$estimatedCost", 0] } } } },
  ]);
  const summary = summaryRows[0] || {
    totalRequests: 0, successCount: 0, failedCount: 0, totalInputTokens: 0,
    cachedInputTokens: 0, totalOutputTokens: 0, estimatedCostUsd: 0, unpricedRequests: 0,
  };
  const monthlyEstimateByProvider = Object.fromEntries(monthlyProviderRows.map((row) => [row._id, row]));
  const reportByProvider = Object.fromEntries(billingReports.map((report) => [report.provider, report]));
  const billingComparison = ["openai", "gemini"].map((provider) => {
    const estimate = monthlyEstimateByProvider[provider] || {};
    const report = reportByProvider[provider] || null;
    const estimatedCostUsd = Number(estimate.estimatedCostUsd || 0);
    const reportedCostUsd = report ? Number(report.reportedCostUsd) : null;
    return {
      provider,
      monthKey: reportMonthKey,
      estimatedCostUsd,
      unpricedRequests: Number(estimate.unpricedRequests || 0),
      reportedCostUsd,
      varianceUsd: report ? Math.round((reportedCostUsd - estimatedCostUsd) * 10000) / 10000 : null,
      reportReference: report?.reportReference || "",
      notes: report?.notes || "",
      updatedAt: report?.updatedAt || null,
    };
  });
  const monthlyEstimatedCostUsd = currentMonthProviderRows.reduce((sum, row) => sum + Number(row.estimatedCostUsd || 0), 0);

  return res.set("Cache-Control", "no-store").json({
    summary: {
      totalRequests: Number(summary.totalRequests || 0),
      successCount: Number(summary.successCount || 0),
      failedCount: Number(summary.failedCount || 0),
      totalInputTokens: Number(summary.totalInputTokens || 0),
      cachedInputTokens: Number(summary.cachedInputTokens || 0),
      totalOutputTokens: Number(summary.totalOutputTokens || 0),
      totalTokens: Number(summary.totalInputTokens || 0) + Number(summary.totalOutputTokens || 0),
      estimatedCostUsd: Math.round(Number(summary.estimatedCostUsd || 0) * 10000) / 10000,
      unpricedRequests: Number(summary.unpricedRequests || 0),
    },
    monthlySpend: {
      capUsd: settings.monthlySpendCapUsd ?? null,
      spentUsd: Number(budget?.spentUsd ?? monthlyEstimatedCostUsd),
      reservedUsd: Number(budget?.reservedUsd || 0),
      percentUsed: settings.monthlySpendCapUsd > 0
        ? Math.min(100, Math.round(((Number(budget?.spentUsd ?? monthlyEstimatedCostUsd) + Number(budget?.reservedUsd || 0)) / settings.monthlySpendCapUsd) * 100))
        : null,
      alert: settings.monthlySpendCapUsd > 0 && ((Number(budget?.spentUsd ?? monthlyEstimatedCostUsd) + Number(budget?.reservedUsd || 0)) / settings.monthlySpendCapUsd) >= 0.8,
    },
    byAssistant: byAssistant.map((item) => ({ ...item, estimatedCostUsd: Math.round(Number(item.estimatedCostUsd || 0) * 10000) / 10000 })),
    byUser: byUser.map((item) => ({ userId: item._id, count: item.count })),
    byModel: byModel.map((item) => ({ model: item._id, count: item.count })),
    billingComparison,
    pricingTable: MODEL_PRICING_PER_MILLION,
    logs,
  });
}

export async function saveAIProviderBillingReport(req, res) {
  const provider = String(req.body?.provider || "").trim().toLowerCase();
  const monthKey = String(req.body?.monthKey || "").trim();
  const reportedCostUsd = Number(req.body?.reportedCostUsd);
  const reportReference = String(req.body?.reportReference || "").trim().slice(0, 160);
  const notes = String(req.body?.notes || "").trim().slice(0, 1000);
  const [, , month] = /^(\d{4})-(\d{2})$/.exec(monthKey) || [];
  if (!["openai", "gemini"].includes(provider) || !month || Number(month) < 1 || Number(month) > 12) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose OpenAI or Gemini and a valid month in YYYY-MM format.");
  }
  if (!Number.isFinite(reportedCostUsd) || reportedCostUsd < 0 || reportedCostUsd > 1000000) {
    throw new AppError(400, "VALIDATION_ERROR", "Reported provider cost must be between $0 and $1,000,000.");
  }
  const report = await AIProviderBillingReport.findOneAndUpdate(
    { schoolId: req.actor.schoolId, provider, monthKey },
    { $set: { reportedCostUsd, reportReference, notes, enteredBy: req.actor.appUserId, updatedAt: new Date() } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
  await logAIAudit(req.actor, "ai.provider_billing_reconciled", "ai_provider_billing_report", `${provider}:${monthKey}`, { reportedCostUsd, reportReference });
  return res.json({ report });
}

export async function getAISettingsHandler(req, res) {
  const settings = await getOrCreateAISettings(req.actor.schoolId);
  return res.set("Cache-Control", "no-store").json({
    settings,
    providerStatus: {
      configured: isAIConfigured(),
      provider: getActiveProvider(),
      model: getActiveModel(),
    },
  });
}

export async function updateAISettingsHandler(req, res) {
  const b = req.body || {};
  const updates = { updatedBy: req.actor.appUserId, updatedAt: new Date() };
  if (b.aiEnabled !== undefined) updates.aiEnabled = Boolean(b.aiEnabled);
  if (Array.isArray(b.enabledAssistants)) updates.enabledAssistants = b.enabledAssistants;
  if (Array.isArray(b.allowedRoles)) updates.allowedRoles = b.allowedRoles;
  if (b.monthlyRequestLimit !== undefined) updates.monthlyRequestLimit = Math.max(1, Number(b.monthlyRequestLimit) || 1000);
  if (b.monthlySpendCapUsd !== undefined) {
    const cap = b.monthlySpendCapUsd === null || b.monthlySpendCapUsd === "" ? null : Number(b.monthlySpendCapUsd);
    if (cap !== null && (!Number.isFinite(cap) || cap < 0 || cap > 1000000)) {
      throw new AppError(400, "VALIDATION_ERROR", "Monthly AI spend cap must be between $0 and $1,000,000, or null to disable it.");
    }
    updates.monthlySpendCapUsd = cap;
  }
  if (b.maxTokensPerRequest !== undefined) {
    const tokenCap = Number(b.maxTokensPerRequest);
    if (!Number.isInteger(tokenCap) || tokenCap < 100 || tokenCap > 8000) {
      throw new AppError(400, "VALIDATION_ERROR", "Maximum tokens per AI request must be an integer from 100 to 8,000.");
    }
    updates.maxTokensPerRequest = tokenCap;
  }
  if (b.perUserDailyLimit !== undefined) updates.perUserDailyLimit = Math.max(1, Number(b.perUserDailyLimit) || 50);
  if (b.retentionDays !== undefined) updates.retentionDays = Math.min(3650, Math.max(7, Number(b.retentionDays) || 90));

  const settings = await AISettings.findOneAndUpdate(
    { schoolId: req.actor.schoolId },
    { $set: updates },
    { upsert: true, returnDocument: "after" },
  ).lean();
  await logAIAudit(req.actor, "ai.settings_updated", "ai_settings", req.actor.schoolId, updates);
  return res.json({ settings });
}
