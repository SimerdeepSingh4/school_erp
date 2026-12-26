import express, { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  createAdminSubstitution,
  downloadSyllabus,
  downloadLessonMaterial,
  getAdminWeeklyTimetable,
  getTeacherWeeklyTimetable,
  getTeacherWeeklyTimetableContext,
  listStudentTimetable,
  listAdminTimetablePeriods,
  listAdminSubstitutions,
  listAdminSyllabi,
  listAdminTimetable,
  listStudentLessonMaterials,
  listStudentSyllabi,
  listTeacherLessonMaterials,
  listTeacherLessonPlanHistory,
  listTeacherLessonPlans,
  listTeacherSubstitutions,
  listTeacherSyllabi,
  getTeacherSyllabusHistory,
  listTeacherTimetable,
  removeAdminTimetableEntry,
  revokeAdminSubstitution,
  saveAdminTimetableEntry,
  saveAdminTimetablePeriods,
  saveAdminTeacherDailyLimit,
  saveAdminWeeklyTimetableDraft,
  publishAdminWeeklyTimetable,
  saveTeacherWeeklyTimetableDraft,
  publishTeacherWeeklyTimetable,
  saveTeacherLessonPlan,
  setAdminSyllabusActive,
  uploadTeacherLessonMaterial,
  uploadTeacherSyllabus,
} from "../controllers/timetable.controller.js";

export function createMongoTimetableRouter({ requireAuth, identityAuth }) {
  const router = Router();

  router.get("/student/entries", identityAuth, listStudentTimetable);
  router.get("/student/syllabi", identityAuth, listStudentSyllabi);
  router.get("/student/syllabi/:syllabusId/download", identityAuth, downloadSyllabus);
  router.get(["/student/materials", "/student/lesson-materials"], identityAuth, listStudentLessonMaterials);
  router.get("/student/lesson-materials/:materialId/download", identityAuth, downloadLessonMaterial);

  router.use(requireAuth);
  router.get("/admin/periods", requireRole("principal", "academic_coordinator"), listAdminTimetablePeriods);
  router.put("/admin/periods", requireRole("principal", "academic_coordinator"), saveAdminTimetablePeriods);
  router.put("/admin/teacher-limit", requireRole("principal", "academic_coordinator"), saveAdminTeacherDailyLimit);
  router.get("/admin/weekly", requireRole("principal", "academic_coordinator"), getAdminWeeklyTimetable);
  router.put("/admin/weekly/draft", requireRole("principal", "academic_coordinator"), saveAdminWeeklyTimetableDraft);
  router.post("/admin/weekly/publish", requireRole("principal", "academic_coordinator"), publishAdminWeeklyTimetable);
  router.get("/admin/entries", requireRole("principal", "academic_coordinator"), listAdminTimetable);
  router.get("/admin/syllabi", requireRole("principal", "academic_coordinator"), listAdminSyllabi);
  router.patch("/admin/syllabi/:syllabusId/status", requireRole("principal", "academic_coordinator"), setAdminSyllabusActive);
  router.post("/admin/entries", requireRole("principal", "academic_coordinator"), saveAdminTimetableEntry);
  router.put("/admin/entries/:entryId", requireRole("principal", "academic_coordinator"), saveAdminTimetableEntry);
  router.delete("/admin/entries/:entryId", requireRole("principal", "academic_coordinator"), removeAdminTimetableEntry);

  router.get("/admin/substitutions", requireRole("principal", "academic_coordinator"), listAdminSubstitutions);
  router.post("/admin/substitutions", requireRole("principal", "academic_coordinator"), createAdminSubstitution);
  router.delete(
    "/admin/substitutions/:substitutionId",
    requireRole("principal", "academic_coordinator"),
    revokeAdminSubstitution,
  );

  router.get("/teacher/entries", requireRole("teacher"), listTeacherTimetable);
  router.get("/teacher/substitutions", requireRole("teacher"), listTeacherSubstitutions);
  router.get("/teacher/class-timetable/context", requireRole("teacher"), getTeacherWeeklyTimetableContext);
  router.get("/teacher/class-timetable", requireRole("teacher"), getTeacherWeeklyTimetable);
  router.put("/teacher/class-timetable/draft", requireRole("teacher"), saveTeacherWeeklyTimetableDraft);
  router.post("/teacher/class-timetable/publish", requireRole("teacher"), publishTeacherWeeklyTimetable);
  router.get("/teacher/syllabi", requireRole("teacher"), listTeacherSyllabi);
  router.get("/teacher/syllabi/:teacherAssignmentId/history", requireRole("teacher"), getTeacherSyllabusHistory);
  router.post(
    "/teacher/syllabi/:teacherAssignmentId",
    requireRole("teacher"),
    express.raw({ type: "application/pdf", limit: "10mb" }),
    uploadTeacherSyllabus,
  );
  router.get("/teacher/lesson-plans", requireRole("teacher"), listTeacherLessonPlans);
  router.post("/teacher/lesson-plans", requireRole("teacher"), saveTeacherLessonPlan);
  router.put("/teacher/lesson-plans/:planId", requireRole("teacher"), saveTeacherLessonPlan);
  router.get("/teacher/lesson-plans/:planId/history", requireRole("teacher"), listTeacherLessonPlanHistory);
  router.get("/teacher/lesson-plans/:planId/materials", requireRole("teacher"), listTeacherLessonMaterials);
  router.post(
    "/teacher/lesson-plans/:planId/materials",
    requireRole("teacher"),
    express.raw({ type: "application/pdf", limit: "10mb" }),
    uploadTeacherLessonMaterial,
  );
  router.post("/teacher/materials", requireRole("teacher"), uploadTeacherLessonMaterial);
  router.get("/syllabi/:syllabusId/download", downloadSyllabus);
  router.get(["/materials/:materialId/download", "/lesson-materials/:materialId/download"], downloadLessonMaterial);

  return router;
}
