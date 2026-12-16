import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { publicationHistory, savePublication, studentPublications, teacherPublications } from "../controllers/publications.controller.js";

export function createPublicationsRouter({requireAuth, identityAuth}) {
  const router = Router();
  const teacher = [requireAuth, requireRole("teacher")];
  router.get("/teacher/publications", teacher, teacherPublications);
  router.post("/teacher/publications/drafts", teacher, savePublication);
  router.put("/teacher/publications/:id/draft", teacher, savePublication);
  router.post("/teacher/publications/:id/publish", teacher, savePublication);
  router.get("/teacher/publications/:id/history", teacher, publicationHistory);
  router.get(["/student/publications","/student/publications/:id"], identityAuth, studentPublications);
  return router;
}
