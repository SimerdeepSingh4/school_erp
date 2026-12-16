import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  activateAcademicSession,
  checkTeacherAssignment,
  closeAcademicSession,
  createAcademicSession,
  createClassSetup,
  createRoom,
  createSection,
  createSubject,
  createTeacherAssignment,
  getSchoolWorkspace,
  listAcademicSessions,
  listClasses,
  listTeacherAssignments,
  updateSection,
} from "../controllers/setup.controller.js";

export function createMongoSetupRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.get("/workspace", requireRole("admin"), getSchoolWorkspace);

  router.get("/academic-sessions", requireRole("admin", "principal", "admissions", "registrar", "teacher"), listAcademicSessions);
  router.post("/academic-sessions", requireRole("admin", "principal"), createAcademicSession);
  router.post("/academic-sessions/:sessionId/activate", requireRole("admin", "principal"), activateAcademicSession);
  router.post("/academic-sessions/:sessionId/close", requireRole("admin", "principal"), closeAcademicSession);

  router.get("/classes", requireRole("admin", "principal", "admissions", "registrar", "teacher"), listClasses);
  router.post("/classes/setup", requireRole("admin", "principal"), createClassSetup);

  router.post("/sections", requireRole("admin", "principal"), createSection);
  router.patch("/sections/:sectionId", requireRole("admin", "principal"), updateSection);

  router.post("/subjects", requireRole("admin", "principal"), createSubject);
  router.post("/rooms", requireRole("admin", "principal"), createRoom);

  router.get("/teacher-assignments", requireRole("admin", "principal", "admissions", "registrar", "teacher"), listTeacherAssignments);
  router.post("/teacher-assignments", requireRole("admin", "principal"), createTeacherAssignment);
  router.get("/teacher-assignments/check", requireRole("admin", "principal", "admissions", "registrar", "teacher"), checkTeacherAssignment);

  return router;
}
