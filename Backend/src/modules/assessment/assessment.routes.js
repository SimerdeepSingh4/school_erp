import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  createResult,
  getTeacherResultTask,
  listAdminResults,
  listTeacherResultTasks,
  saveTeacherMarksDraft,
  submitTeacherMarks,
} from "./assessment.service.js";

function positiveId(value, field) {
  const text = String(value ?? "");
  if (!/^[1-9]\d*$/.test(text)) throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [{ field, message: "Use a positive identifier." }]);
  return text;
}

function optionalId(value, field) {
  return value === undefined || value === "" ? null : positiveId(value, field);
}

export function createAssessmentRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get("/admin/results", requireRole("admin"), async (req, res, next) => {
    try {
      return res.json({ results: await listAdminResults({
        schoolId: req.actor.schoolId,
        academicSessionId: optionalId(req.query.academicSessionId, "academicSessionId"),
      }) });
    } catch (error) { return next(error); }
  });

  router.post("/admin/results", requireRole("admin"), async (req, res, next) => {
    try {
      return res.status(201).json({ result: await createResult({
        schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId, payload: req.body,
      }) });
    } catch (error) { return next(error); }
  });

  router.get("/teacher/tasks", requireRole("teacher"), async (req, res, next) => {
    try {
      return res.json({ tasks: await listTeacherResultTasks({
        schoolId: req.actor.schoolId, appUserId: req.actor.appUserId,
        academicSessionId: optionalId(req.query.academicSessionId, "academicSessionId"),
      }) });
    } catch (error) { return next(error); }
  });

  router.get("/teacher/tasks/:resultSubjectId", requireRole("teacher"), async (req, res, next) => {
    try {
      return res.json({ ...(await getTeacherResultTask({
        schoolId: req.actor.schoolId, appUserId: req.actor.appUserId,
        resultSubjectId: positiveId(req.params.resultSubjectId, "resultSubjectId"),
      })) });
    } catch (error) { return next(error); }
  });

  router.put("/teacher/tasks/:resultSubjectId/draft", requireRole("teacher"), async (req, res, next) => {
    try {
      return res.json({ draft: await saveTeacherMarksDraft({
        schoolId: req.actor.schoolId, appUserId: req.actor.appUserId,
        resultSubjectId: positiveId(req.params.resultSubjectId, "resultSubjectId"), entries: req.body?.entries,
      }) });
    } catch (error) { return next(error); }
  });

  router.post("/teacher/tasks/:resultSubjectId/submit", requireRole("teacher"), async (req, res, next) => {
    try {
      return res.json({ submission: await submitTeacherMarks({
        schoolId: req.actor.schoolId, appUserId: req.actor.appUserId,
        resultSubjectId: positiveId(req.params.resultSubjectId, "resultSubjectId"),
      }) });
    } catch (error) { return next(error); }
  });

  // Review and publication stay unavailable. Their future authorization checks
  // must independently require results.review and results.publish.
  return router;
}
