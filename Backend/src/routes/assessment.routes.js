import { Router } from "express";
import { admitRoster, generateSchemeExams, generateSeating, getSeating, getSeatingSheet, manageExams, presets, savePreset, saveSeating, saveSheet, staffSheets, studentSheets, teacherSheets } from "../modules/exams/exams.controller.js";
import { requireRole } from "../middleware/requireRole.js";
import { requireAction } from "../middleware/departmentAccess.js";
import {
  createResult,
  createTeacherResult,
  getAdminResultMarksheet,
  getPeriodicTestSuggestions,
  getTeacherResultTask,
  listAdminResults,
  listStudentReleasedResults,
  listTeacherResultTasks,
  releaseExamResult,
  reviewExamResult,
  reopenResultSubject,
  saveTeacherMarksDraft,
  submitTeacherMarks,
  toggleExamWindow,
  unreleaseExamResult,
} from "../controllers/assessment.controller.js";

export function createMongoAssessmentRouter({ requireAuth, identityAuth }) {
  const router = Router();

  router.get("/student/results", identityAuth, listStudentReleasedResults);
  router.get("/student/exams", identityAuth, studentSheets);

  router.use(requireAuth);
  router.get("/teacher/exams", requireRole("teacher"), teacherSheets);
  router.get(
    "/staff/exams",
    requireRole("admin", "principal", "teacher", "class_teacher", "subject_teacher", "examination_controller", "academic_coordinator", "accounts", "registrar", "admissions", "librarian"),
    staffSheets,
  );
  router.get("/exams", requireRole("principal", "examination_controller"), manageExams);
  router.get("/presets", requireRole("principal", "examination_controller"), presets);
  router.post("/presets", requireRole("principal", "examination_controller"), savePreset);
  router.post("/schemes/:schemeId/generate", requireRole("principal", "examination_controller"), generateSchemeExams);
  router.put("/exams/:id/sheet", requireRole("principal", "examination_controller"), saveSheet);
  router.get("/exams/:id/cards", requireRole("principal", "examination_controller"), admitRoster);
  router.get("/exams/:id/seating", requireRole("principal", "examination_controller"), getSeating);
  router.post("/exams/:id/seating/generate", requireRole("principal", "examination_controller"), generateSeating);
  router.put("/exams/:id/seating", requireRole("principal", "examination_controller"), saveSeating);
  router.get(
    "/exams/:id/seating/sheet",
    requireRole("admin", "principal", "teacher", "accounts", "registrar", "admissions", "librarian"),
    getSeatingSheet,
  );
  router.get("/admin/results", requireRole("admin", "principal", "examination_controller"), listAdminResults);
  router.post("/admin/results", requireRole("principal", "examination_controller"), createResult);
  router.get("/admin/results/:resultId/marksheet", requireRole("admin", "principal", "examination_controller"), getAdminResultMarksheet);
  router.post("/admin/results/:resultId/window", requireRole("principal", "examination_controller"), toggleExamWindow);
  router.post(
    "/admin/results/:resultId/release",
    requireRole("principal", "examination_controller"),
    requireAction("assessment.release"),
    releaseExamResult,
  );
  router.post("/admin/results/:resultId/review", requireRole("examination_controller"), reviewExamResult);
  router.post("/admin/results/:resultId/unrelease", requireRole("principal", "examination_controller", "academic_coordinator"), unreleaseExamResult);
  router.post("/admin/subjects/:resultSubjectId/reopen", requireRole("principal", "examination_controller", "academic_coordinator"), reopenResultSubject);

  router.get("/teacher/tasks", requireRole("teacher"), listTeacherResultTasks);
  router.post("/teacher/results", requireRole("teacher"), createTeacherResult);
  router.get("/teacher/tasks/:resultSubjectId", requireRole("teacher"), getTeacherResultTask);
  router.get("/teacher/tasks/:resultSubjectId/periodic-marks", requireRole("teacher"), getPeriodicTestSuggestions);
  router.put("/teacher/tasks/:resultSubjectId/draft", requireRole("teacher"), saveTeacherMarksDraft);
  router.post("/teacher/tasks/:resultSubjectId/submit", requireRole("teacher"), submitTeacherMarks);

  return router;
}
