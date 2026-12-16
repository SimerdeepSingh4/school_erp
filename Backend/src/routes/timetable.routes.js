import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  createAdminSubstitution,
  downloadLessonMaterial,
  listAdminSubstitutions,
  listAdminTimetable,
  listStudentLessonMaterials,
  listTeacherLessonPlans,
  listTeacherTimetable,
  removeAdminTimetableEntry,
  revokeAdminSubstitution,
  saveAdminTimetableEntry,
  saveTeacherLessonPlan,
  uploadTeacherLessonMaterial,
} from "../controllers/timetable.controller.js";

export function createMongoTimetableRouter({ requireAuth, identityAuth }) {
  const router = Router();

  router.get("/student/materials", identityAuth, listStudentLessonMaterials);
  router.get("/student/materials/:materialId/download", identityAuth, downloadLessonMaterial);

  router.use(requireAuth);
  router.get("/admin/entries", requireRole("admin", "principal"), listAdminTimetable);
  router.post("/admin/entries", requireRole("admin", "principal"), saveAdminTimetableEntry);
  router.put("/admin/entries/:entryId", requireRole("admin", "principal"), saveAdminTimetableEntry);
  router.delete("/admin/entries/:entryId", requireRole("admin", "principal"), removeAdminTimetableEntry);

  router.get("/admin/substitutions", requireRole("admin", "principal"), listAdminSubstitutions);
  router.post("/admin/substitutions", requireRole("admin", "principal"), createAdminSubstitution);
  router.delete(
    "/admin/substitutions/:substitutionId",
    requireRole("admin", "principal"),
    revokeAdminSubstitution,
  );

  router.get("/teacher/entries", requireRole("teacher"), listTeacherTimetable);
  router.get("/teacher/lesson-plans", requireRole("teacher"), listTeacherLessonPlans);
  router.post("/teacher/lesson-plans", requireRole("teacher"), saveTeacherLessonPlan);
  router.put("/teacher/lesson-plans/:planId", requireRole("teacher"), saveTeacherLessonPlan);
  router.post("/teacher/materials", requireRole("teacher"), uploadTeacherLessonMaterial);
  router.get("/materials/:materialId/download", downloadLessonMaterial);

  return router;
}
