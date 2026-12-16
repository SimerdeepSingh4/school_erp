import express, { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  createAdminSubstitution,
  listAdminSubstitutions,
  listAdminTimetable,
  listStudentTimetable,
  listTeacherLessonPlanHistory,
  listTeacherLessonPlans,
  listTeacherTimetable,
  removeAdminTimetableEntry,
  revokeAdminSubstitution,
  saveAdminTimetableEntry,
  saveTeacherLessonPlan,
} from "./timetable.service.js";
import {
  downloadLessonMaterial,
  downloadSyllabus,
  listAdminSyllabi,
  listStudentLessonMaterials,
  listStudentSyllabi,
  listTeacherLessonMaterials,
  listTeacherSyllabusHistory,
  listTeacherSyllabi,
  setAdminSyllabusActive,
  uploadTeacherLessonMaterial,
  uploadTeacherSyllabus,
} from "./materials.service.js";

const parsePdfUpload = express.raw({ type: "application/pdf", limit: "10mb" });

function uploadedFile(req) {
  if (!Buffer.isBuffer(req.body)) throw new AppError(400, "INVALID_FILE", "Send the PDF file as the request body with Content-Type application/pdf.");
  return { bytes: req.body, contentType: req.get("content-type"), fileName: req.get("x-file-name") };
}

function sendPrivateDocument(res, document) {
  const safeName = document.fileName.replace(/[^\x20-\x7E]|[\\"\r\n]/g, "_");
  res.setHeader("Content-Type", document.contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(document.fileName)}`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).send(document.bytes);
}

function optionalId(raw, field) {
  if (raw === undefined || raw === "") return undefined;
  const value = String(raw);
  if (!/^[1-9]\d*$/.test(value)) throw new AppError(400, "VALIDATION_ERROR", `Valid ${field} is required.`);
  return value;
}

export function createTimetableRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get("/admin/syllabi", requireRole("admin"), async (req, res, next) => {
    try { return res.json({ syllabi: await listAdminSyllabi({ schoolId: req.actor.schoolId }) }); }
    catch (error) { return next(error); }
  });

  router.patch("/admin/syllabi/:syllabusId/status", requireRole("admin"), async (req, res, next) => {
    try {
      const syllabus = await setAdminSyllabusActive({
        schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId,
        syllabusId: req.params.syllabusId, isActive: req.body?.isActive,
      });
      return res.json({ syllabus });
    } catch (error) { return next(error); }
  });

  router.get("/teacher/syllabi", requireRole("teacher"), async (req, res, next) => {
    try { return res.json({ syllabi: await listTeacherSyllabi({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId }) }); }
    catch (error) { return next(error); }
  });

  router.get("/teacher/syllabi/:teacherAssignmentId/history", requireRole("teacher"), async (req, res, next) => {
    try {
      return res.json({ history: await listTeacherSyllabusHistory({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, teacherAssignmentId: req.params.teacherAssignmentId }) });
    } catch (error) { return next(error); }
  });

  router.post("/teacher/syllabi/:teacherAssignmentId", requireRole("teacher"), parsePdfUpload, async (req, res, next) => {
    try {
      const syllabus = await uploadTeacherSyllabus({
        schoolId: req.actor.schoolId, appUserId: req.actor.appUserId,
        teacherAssignmentId: req.params.teacherAssignmentId, ...uploadedFile(req),
      });
      return res.status(201).json({ syllabus });
    } catch (error) { return next(error); }
  });

  router.post("/teacher/lesson-plans/:planId/materials", requireRole("teacher"), parsePdfUpload, async (req, res, next) => {
    try {
      const material = await uploadTeacherLessonMaterial({
        schoolId: req.actor.schoolId, appUserId: req.actor.appUserId,
        lessonPlanId: req.params.planId, ...uploadedFile(req),
      });
      return res.status(201).json({ material });
    } catch (error) { return next(error); }
  });

  router.get("/teacher/lesson-plans/:planId/materials", requireRole("teacher"), async (req, res, next) => {
    try { return res.json({ materials: await listTeacherLessonMaterials({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, lessonPlanId: req.params.planId }) }); }
    catch (error) { return next(error); }
  });

  router.get("/student/syllabi", requireRole("student"), async (req, res, next) => {
    try { return res.json({ syllabi: await listStudentSyllabi({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId }) }); }
    catch (error) { return next(error); }
  });

  router.get("/student/lesson-materials", requireRole("student"), async (req, res, next) => {
    try { return res.json({ materials: await listStudentLessonMaterials({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId }) }); }
    catch (error) { return next(error); }
  });

  router.get("/syllabi/:syllabusId/download", requireRole("admin", "teacher", "student"), async (req, res, next) => {
    try {
      const document = await downloadSyllabus({ schoolId: req.actor.schoolId, syllabusId: req.params.syllabusId, actor: { role: req.actor.roles.includes("admin") ? "admin" : req.actor.roles.includes("teacher") ? "teacher" : "student", appUserId: req.actor.appUserId } });
      return sendPrivateDocument(res, document);
    } catch (error) { return next(error); }
  });

  router.get("/lesson-materials/:materialId/download", requireRole("admin", "teacher", "student"), async (req, res, next) => {
    try {
      const document = await downloadLessonMaterial({ schoolId: req.actor.schoolId, materialId: req.params.materialId, actor: { role: req.actor.roles.includes("admin") ? "admin" : req.actor.roles.includes("teacher") ? "teacher" : "student", appUserId: req.actor.appUserId } });
      return sendPrivateDocument(res, document);
    } catch (error) { return next(error); }
  });

  router.get("/admin/entries", requireRole("admin"), async (req, res, next) => {
    try {
      const entries = await listAdminTimetable({
        schoolId: req.actor.schoolId,
        sessionId: optionalId(req.query.academicSessionId, "academicSessionId"),
        classId: optionalId(req.query.classId, "classId"),
        sectionId: optionalId(req.query.sectionId, "sectionId"),
        staffIdentityId: optionalId(req.query.staffIdentityId, "staffIdentityId"),
      });
      return res.json({ entries });
    } catch (error) { return next(error); }
  });

  router.post("/admin/entries", requireRole("admin"), async (req, res, next) => {
    try {
      const entry = await saveAdminTimetableEntry({ schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId, payload: req.body });
      return res.status(201).json({ entry });
    } catch (error) { return next(error); }
  });

  router.put("/admin/entries/:entryId", requireRole("admin"), async (req, res, next) => {
    try {
      const entry = await saveAdminTimetableEntry({ schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId, entryId: optionalId(req.params.entryId, "entryId"), payload: req.body });
      return res.json({ entry });
    } catch (error) { return next(error); }
  });

  router.delete("/admin/entries/:entryId", requireRole("admin"), async (req, res, next) => {
    try {
      const result = await removeAdminTimetableEntry({ schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId, entryId: req.params.entryId });
      return res.json(result);
    } catch (error) { return next(error); }
  });

  router.get("/admin/substitutions", requireRole("admin"), async (req, res, next) => {
    try {
      const substitutions = await listAdminSubstitutions({ schoolId: req.actor.schoolId, sessionId: optionalId(req.query.academicSessionId, "academicSessionId") });
      return res.json({ substitutions });
    } catch (error) { return next(error); }
  });

  router.post("/admin/substitutions", requireRole("admin"), async (req, res, next) => {
    try {
      const substitution = await createAdminSubstitution({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        timetableEntryId: req.body?.timetableEntryId,
        substituteStaffIdentityId: req.body?.substituteStaffIdentityId,
        date: req.body?.date,
        startsAt: req.body?.startsAt,
        endsAt: req.body?.endsAt,
      });
      return res.status(201).json({ substitution });
    } catch (error) { return next(error); }
  });

  router.delete("/admin/substitutions/:substitutionId", requireRole("admin"), async (req, res, next) => {
    try {
      const substitution = await revokeAdminSubstitution({ schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId, substitutionId: req.params.substitutionId });
      return res.json({ substitution });
    } catch (error) { return next(error); }
  });

  router.get("/teacher/entries", requireRole("teacher"), async (req, res, next) => {
    try {
      const schedule = await listTeacherTimetable({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        sessionId: optionalId(req.query.academicSessionId, "academicSessionId"),
        date: req.query.date,
      });
      return res.json(schedule);
    } catch (error) { return next(error); }
  });

  router.get("/teacher/lesson-plans", requireRole("teacher"), async (req, res, next) => {
    try {
      const plans = await listTeacherLessonPlans({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, date: req.query.date });
      return res.json({ plans });
    } catch (error) { return next(error); }
  });

  router.post("/teacher/lesson-plans", requireRole("teacher"), async (req, res, next) => {
    try {
      const plan = await saveTeacherLessonPlan({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, payload: req.body });
      return res.status(201).json({ plan });
    } catch (error) { return next(error); }
  });

  router.put("/teacher/lesson-plans/:planId", requireRole("teacher"), async (req, res, next) => {
    try {
      const plan = await saveTeacherLessonPlan({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, planId: req.params.planId, expectedVersion: req.body?.expectedVersion, payload: req.body });
      return res.json({ plan });
    } catch (error) { return next(error); }
  });

  router.get("/teacher/lesson-plans/:planId/history", requireRole("teacher"), async (req, res, next) => {
    try {
      const history = await listTeacherLessonPlanHistory({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, planId: req.params.planId });
      return res.json({ history });
    } catch (error) { return next(error); }
  });

  router.get("/student/entries", requireRole("student"), async (req, res, next) => {
    try {
      const entries = await listStudentTimetable({ schoolId: req.actor.schoolId, appUserId: req.actor.appUserId });
      return res.json({ entries });
    } catch (error) { return next(error); }
  });

  return router;
}
