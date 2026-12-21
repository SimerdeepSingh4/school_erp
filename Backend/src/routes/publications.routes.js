import { Router } from "express";
import express from "express";
import { requireRole } from "../middleware/requireRole.js";
import { deletePublication, downloadStudentPublicationAttachment, downloadStudentPublicationSubmission, downloadTeacherSubmission, gradePublicationSubmission, publicationHistory, savePublication, studentPublications, teacherPublicationDetail, teacherPublications, unpublishPublication, uploadPublicationAttachment, uploadStudentPublicationSubmission } from "../controllers/publications.controller.js";

export function createPublicationsRouter({requireAuth, identityAuth}) {
  const router = Router();
  const teacher = [requireAuth, requireRole("teacher")];
  router.get("/teacher/publications", teacher, teacherPublications);
  router.post("/teacher/publications/attachments", teacher, express.raw({ type: ["application/pdf", "image/jpeg", "image/png", "image/webp"], limit: "10mb" }), uploadPublicationAttachment);
  router.post("/teacher/publications/drafts", teacher, savePublication);
  router.put("/teacher/publications/:id/draft", teacher, savePublication);
  router.post("/teacher/publications/:id/publish", teacher, savePublication);
  router.post("/teacher/publications/:id/unpublish", teacher, unpublishPublication);
  router.delete("/teacher/publications/:id", teacher, deletePublication);
  router.get("/teacher/publications/:id/detail", teacher, teacherPublicationDetail);
  router.patch("/teacher/publications/:id/submissions/:submissionId", teacher, gradePublicationSubmission);
  router.get("/teacher/publications/:id/submissions/:submissionId/download", teacher, downloadTeacherSubmission);
  router.get("/teacher/publications/:id/history", teacher, publicationHistory);
  router.get("/student/publications/:id/attachment", identityAuth, downloadStudentPublicationAttachment);
  router.post("/student/publications/:id/submission", identityAuth, express.raw({ type: ["application/pdf", "image/jpeg", "image/png", "image/webp"], limit: "10mb" }), uploadStudentPublicationSubmission);
  router.get("/student/publications/:id/submission/download", identityAuth, downloadStudentPublicationSubmission);
  router.get(["/student/publications", "/student/publications/:id"], identityAuth, studentPublications);
  return router;
}
