import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  createAdminSubstitution,
  downloadLessonMaterial,
  listAdminSubstitutions,
  listAdminSyllabi,
  listAdminTimetable,
  listStudentLessonMaterials,
  listStudentSyllabi,
  listStudentTimetable,
  listTeacherLessonMaterials,
  listTeacherLessonPlanHistory,
  listTeacherLessonPlans,
  listTeacherSyllabi,
  listTeacherSyllabusHistory,
  listTeacherTimetable,
  removeAdminTimetableEntry,
  revokeAdminSubstitution,
  saveAdminTimetableEntry,
  saveTeacherLessonPlan,
  setAdminSyllabusActive,
  uploadTeacherLessonMaterial,
  uploadTeacherSyllabus,
} from "../controllers/timetable.controller.js";

export function createMongoTimetableRouter({ requireAuth, identityAuth }) {
  const router = Router();

  router.get("/student/entries", identityAuth, listStudentTimetable);
  router.get("/student/syllabi", identityAuth, listStudentSyllabi);
  router.get(["/student/materials", "/student/lesson-materials"], identityAuth, listStudentLessonMaterials);
  router.get(
    [
      "/student/materials/:materialId/download",
      "/lesson-materials/:materialId/download",
      "/syllabi/:materialId/download",
    ],
    identityAuth,
    downloadLessonMaterial,
  );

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

  router.get("/admin/syllabi", requireRole("admin", "principal"), listAdminSyllabi);
  router.patch("/admin/syllabi/:syllabusId/status", requireRole("admin", "principal"), setAdminSyllabusActive);

  router.get("/teacher/entries", requireRole("teacher"), listTeacherTimetable);
  router.get("/teacher/syllabi", requireRole("teacher"), listTeacherSyllabi);
  router.get("/teacher/syllabi/:teacherAssignmentId/history", requireRole("teacher"), listTeacherSyllabusHistory);
  router.post("/teacher/syllabi/:teacherAssignmentId", requireRole("teacher"), uploadTeacherSyllabus);
  router.get("/teacher/lesson-plans", requireRole("teacher"), listTeacherLessonPlans);
  router.post("/teacher/lesson-plans", requireRole("teacher"), saveTeacherLessonPlan);
  router.put("/teacher/lesson-plans/:planId", requireRole("teacher"), saveTeacherLessonPlan);
  router.get("/teacher/lesson-plans/:planId/history", requireRole("teacher"), listTeacherLessonPlanHistory);
  router.get("/teacher/lesson-plans/:planId/materials", requireRole("teacher"), listTeacherLessonMaterials);
  router.post("/teacher/lesson-plans/:planId/materials", requireRole("teacher"), uploadTeacherLessonMaterial);
  router.post("/teacher/materials", requireRole("teacher"), uploadTeacherLessonMaterial);
  router.get(["/materials/:materialId/download", "/lesson-materials/:materialId/download"], downloadLessonMaterial);

  return router;
}
