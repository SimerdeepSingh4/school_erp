import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  activateAcademicSession,
  checkTeacherAssignment,
  closeAcademicSession,
  createAcademicSession,
  createClass,
  createClassSetup,
  createRoom,
  createRoomsBulk,
  createRoomsFromSections,
  createSection,
  createStaffIdentity,
  createStarterSubjectPreset,
  createSubject,
  createTeacherAssignment,
  deleteClass,
  deleteSection,
  getSchoolWorkspace,
  assignmentOverview,
  sessionHistory,
  listAcademicSessions,
  listAuditEvents,
  listClasses,
  listStaffIdentities,
  listTeacherAssignments,
  saveSubjectPreset,
  setClassSubjects,
  updateClass,
  updateRoom,
  updateSection,
  updateStaffIdentity,
} from "../controllers/setup.controller.js";

export function createMongoSetupRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.get("/sessions/:id/history", requireRole("admin", "principal"), sessionHistory);
  router.get(["/teacher-assignments/workload", "/teacher-assignments/history"], requireRole("admin", "principal"), assignmentOverview);
  router.get("/workspace", requireRole("admin", "principal", "hr", "examination_controller"), getSchoolWorkspace);

  router.get("/audit-events", requireRole("admin", "principal"), listAuditEvents);

  router.get(["/academic-sessions", "/sessions"], requireRole("admin", "principal", "admissions", "registrar", "teacher"), listAcademicSessions);
  router.post(["/academic-sessions", "/sessions"], requireRole("admin", "principal"), createAcademicSession);
  router.post(["/academic-sessions/:sessionId/activate", "/sessions/:sessionId/activate"], requireRole("admin", "principal"), activateAcademicSession);
  router.patch(["/academic-sessions/:sessionId/activate", "/sessions/:sessionId/activate"], requireRole("admin", "principal"), activateAcademicSession);
  router.post(["/academic-sessions/:sessionId/close", "/sessions/:sessionId/close"], requireRole("admin", "principal"), closeAcademicSession);
  router.patch(["/academic-sessions/:sessionId/close", "/sessions/:sessionId/close"], requireRole("admin", "principal"), closeAcademicSession);

  router.get("/classes", requireRole("admin", "principal", "admissions", "registrar", "teacher"), listClasses);
  router.post("/classes", requireRole("admin", "principal"), createClass);
  router.patch("/classes/:classId", requireRole("admin", "principal"), updateClass);
  router.delete("/classes/:classId", requireRole("admin", "principal"), deleteClass);
  router.put("/classes/:classId/subjects", requireRole("principal"), setClassSubjects);
  router.post(["/classes/setup", "/class-setup"], requireRole("admin", "principal"), createClassSetup);

  router.post("/sections", requireRole("admin", "principal"), createSection);
  router.patch("/sections/:sectionId", requireRole("admin", "principal"), updateSection);
  router.delete("/sections/:sectionId", requireRole("admin", "principal"), deleteSection);

  router.post("/subjects", requireRole("principal"), createSubject);
  router.post("/subject-presets", requireRole("principal"), saveSubjectPreset);
  router.patch("/subject-presets/:id", requireRole("principal"), saveSubjectPreset);
  router.post("/subject-presets/starter", requireRole("principal"), createStarterSubjectPreset);
  router.post("/rooms", requireRole("admin", "principal"), createRoom);
  router.post("/rooms/bulk", requireRole("admin", "principal"), createRoomsBulk);
  router.post("/rooms/from-sections", requireRole("admin", "principal"), createRoomsFromSections);
  router.patch("/rooms/:roomId", requireRole("admin", "principal"), updateRoom);

  router.get("/staff-identities", requireRole("admin", "principal", "hr"), listStaffIdentities);
  router.post("/staff-identities", requireRole("admin", "principal", "hr"), createStaffIdentity);
  router.patch("/staff-identities/:staffIdentityId", requireRole("admin", "principal", "hr"), updateStaffIdentity);

  router.get("/teacher-assignments", requireRole("admin", "principal", "admissions", "registrar", "teacher"), listTeacherAssignments);
  router.post("/teacher-assignments", requireRole("admin", "principal"), createTeacherAssignment);
  router.get("/teacher-assignments/check", requireRole("admin", "principal", "admissions", "registrar", "teacher"), checkTeacherAssignment);

  return router;
}
