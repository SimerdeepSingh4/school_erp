import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  getStudentPublication,
  getTeacherPublicationHistory,
  listStudentPublications,
  listTeacherPublications,
  publishTeacherDraft,
  saveTeacherDraft,
} from "./academics.service.js";

function parsePositiveId(value, field) {
  const text = String(value ?? "");
  if (!/^[1-9]\d*$/.test(text)) throw new AppError(400, "VALIDATION_ERROR", `Valid ${field} is required.`);
  return text;
}

export function createAcademicsRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get("/teacher/publications", requireRole("teacher"), async (req, res, next) => {
    try {
      const items = await listTeacherPublications({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, status: req.query.status });
      return res.json({ items });
    } catch (error) { return next(error); }
  });

  router.post("/teacher/publications/drafts", requireRole("teacher"), async (req, res, next) => {
    try {
      const item = await saveTeacherDraft({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, payload: req.body });
      return res.status(201).json({ item });
    } catch (error) { return next(error); }
  });

  router.put("/teacher/publications/:publicationId/draft", requireRole("teacher"), async (req, res, next) => {
    try {
      const item = await saveTeacherDraft({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, publicationId: parsePositiveId(req.params.publicationId, "publicationId"), payload: req.body });
      return res.json({ item });
    } catch (error) { return next(error); }
  });

  router.post("/teacher/publications/:publicationId/publish", requireRole("teacher"), async (req, res, next) => {
    try {
      const item = await publishTeacherDraft({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, publicationId: parsePositiveId(req.params.publicationId, "publicationId") });
      return res.json({ item });
    } catch (error) { return next(error); }
  });

  router.get("/teacher/publications/:publicationId/history", requireRole("teacher"), async (req, res, next) => {
    try {
      const history = await getTeacherPublicationHistory({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, publicationId: parsePositiveId(req.params.publicationId, "publicationId") });
      return res.json({ history });
    } catch (error) { return next(error); }
  });

  router.get("/student/publications", requireRole("student"), async (req, res, next) => {
    try {
      const items = await listStudentPublications({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, type: req.query.type });
      return res.json({ items });
    } catch (error) { return next(error); }
  });

  router.get("/student/publications/:publicationId", requireRole("student"), async (req, res, next) => {
    try {
      const item = await getStudentPublication({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, publicationId: parsePositiveId(req.params.publicationId, "publicationId") });
      return res.json({ item });
    } catch (error) { return next(error); }
  });

  return router;
}
