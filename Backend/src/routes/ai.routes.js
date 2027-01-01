import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  confirmOCRTask,
  createConversationHandler,
  createOCRTask,
  deleteConversationHandler,
  generalChat,
  generateSchoolContent,
  getAIAnalytics,
  getAIContextForRole,
  getAIDashboard,
  getAISettingsHandler,
  getAIUsageSummary,
  getConversationHandler,
  getEarlyWarningById,
  getOCRTask,
  listConversationMessagesHandler,
  listConversations,
  listEarlyWarnings,
  listOCRTasks,
  parentAssistantChat,
  postConversationMessageHandler,
  renameConversationHandler,
  reviewEarlyWarning,
  reviewOCRTask,
  scanEarlyWarningsHandler,
  saveAIProviderBillingReport,
  schoolAssistantChat,
  studentTutorChat,
  submitMessageFeedback,
  teacherToolGenerate,
  updateAISettingsHandler,
} from "../controllers/ai.controller.js";

export function createMongoAIRouter({ requireAuth }) {
  const router = Router();
  const anyAIUser = requireRole("admin", "principal", "teacher", "class_teacher", "subject_teacher", "student", "parent", "accounts");
  const adminOnly = requireRole("admin");
  const schoolAnalyticsRole = requireRole("admin", "principal", "accounts");
  const teacherRole = requireRole("admin", "principal", "teacher", "class_teacher", "subject_teacher");
  const ocrRole = requireRole("admin", "principal", "accounts", "admissions", "registrar");
  const earlyWarningRole = requireRole("admin", "principal", "teacher", "class_teacher");

  router.use(requireAuth, anyAIUser);

  router.get("/dashboard", getAIDashboard);
  router.get("/context", getAIContextForRole);

  // Conversations (private to req.actor.appUserId)
  router.get("/conversations", listConversations);
  router.post("/conversations", createConversationHandler);
  router.get("/conversations/:id", getConversationHandler);
  router.patch("/conversations/:id", renameConversationHandler);
  router.delete("/conversations/:id", deleteConversationHandler);
  router.get("/conversations/:id/messages", listConversationMessagesHandler);
  router.post("/conversations/:id/messages", postConversationMessageHandler);
  router.post("/messages/:id/feedback", submitMessageFeedback);

  // General & School Assistant
  router.post("/chat", generalChat);
  router.post("/generate", generalChat);
  router.post("/school-assistant", schoolAnalyticsRole, schoolAssistantChat);

  // Teacher Assistant
  router.post("/teacher/lesson-plan", teacherRole, (req, res) => teacherToolGenerate(req, res, "lesson_plan"));
  router.post("/teacher/question-paper", teacherRole, (req, res) => teacherToolGenerate(req, res, "question_paper"));
  router.post("/teacher/mcq", teacherRole, (req, res) => teacherToolGenerate(req, res, "mcq"));
  router.post("/teacher/worksheet", teacherRole, (req, res) => teacherToolGenerate(req, res, "worksheet"));
  router.post("/teacher/notes", teacherRole, (req, res) => teacherToolGenerate(req, res, "notes"));
  router.post("/teacher/homework", teacherRole, (req, res) => teacherToolGenerate(req, res, "homework"));
  router.post("/teacher/rubric", teacherRole, (req, res) => teacherToolGenerate(req, res, "rubric"));
  router.post("/teacher/class-insights", teacherRole, (req, res) => teacherToolGenerate(req, res, "class_insights"));

  // Student Learning Assistant
  router.post("/student/tutor", requireRole("student"), (req, res) => studentTutorChat(req, res, "tutor"));
  router.post("/student/quiz", requireRole("student"), (req, res) => studentTutorChat(req, res, "quiz"));
  router.post("/student/study-plan", requireRole("student"), (req, res) => studentTutorChat(req, res, "study_plan"));

  // Parent Assistant
  router.post("/parent/assistant", requireRole("parent"), parentAssistantChat);

  // Content Generator
  router.post("/content/generate", teacherRole, generateSchoolContent);

  // Document OCR
  router.get("/ocr", ocrRole, listOCRTasks);
  router.post("/ocr", ocrRole, createOCRTask);
  router.get("/ocr/:id", ocrRole, getOCRTask);
  router.post("/ocr/:id/review", ocrRole, reviewOCRTask);
  router.post("/ocr/:id/confirm", ocrRole, confirmOCRTask);

  // Early Warning System
  router.get("/early-warning", earlyWarningRole, listEarlyWarnings);
  router.post("/early-warning/scan", earlyWarningRole, scanEarlyWarningsHandler);
  router.get("/early-warning/:id", earlyWarningRole, getEarlyWarningById);
  router.patch("/early-warning/:id/review", earlyWarningRole, reviewEarlyWarning);

  // Analytics
  router.get("/analytics", schoolAnalyticsRole, getAIAnalytics);
  router.get("/analytics/:domain", schoolAnalyticsRole, getAIAnalytics);

  // Usage & Settings (Admin)
  router.get("/usage", adminOnly, getAIUsageSummary);
  router.get("/usage/summary", adminOnly, getAIUsageSummary);
  router.get("/usage/by-assistant", adminOnly, getAIUsageSummary);
  router.get("/usage/by-user", adminOnly, getAIUsageSummary);
  router.put("/usage/billing-report", adminOnly, saveAIProviderBillingReport);
  router.get("/settings", adminOnly, getAISettingsHandler);
  router.patch("/settings", adminOnly, updateAISettingsHandler);

  return router;
}
