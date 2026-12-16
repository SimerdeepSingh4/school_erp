import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { requireAction } from "../middleware/departmentAccess.js";
import {
  createResult,
  getTeacherResultTask,
  listAdminResults,
  listStudentReleasedResults,
  listTeacherResultTasks,
  releaseExamResult,
  saveTeacherMarksDraft,
  submitTeacherMarks,
} from "../controllers/assessment.controller.js";

export function createMongoAssessmentRouter({ requireAuth, identityAuth }) {
  const router = Router();

  router.get("/student/results", identityAuth, listStudentReleasedResults);

  router.use(requireAuth);
  router.get("/admin/results", requireRole("admin", "principal"), listAdminResults);
  router.post("/admin/results", requireRole("admin", "principal"), createResult);
  router.post(
    "/admin/results/:resultId/release",
    requireRole("admin", "principal"),
    requireAction("assessment.release"),
    releaseExamResult,
  );

  router.get("/teacher/tasks", requireRole("teacher"), listTeacherResultTasks);
  router.get("/teacher/tasks/:resultSubjectId", requireRole("teacher"), getTeacherResultTask);
  router.put("/teacher/tasks/:resultSubjectId/draft", requireRole("teacher"), saveTeacherMarksDraft);
  router.post("/teacher/tasks/:resultSubjectId/submit", requireRole("teacher"), submitTeacherMarks);

  return router;
}
