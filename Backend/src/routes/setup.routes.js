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
  bulkCreateTeacherAssignments,
  updateTeacherAssignment,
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
  router.get("/workspace", requireRole("admin", "principal", "hr", "examination_controller", "academic_coordinator"), getSchoolWorkspace);

  router.get("/audit-events", requireRole("admin", "principal"), listAuditEvents);

  router.get(["/academic-sessions", "/sessions"], requireRole("admin", "principal", "academic_coordinator", "admissions", "registrar", "teacher"), listAcademicSessions);
  router.post(["/academic-sessions", "/sessions"], requireRole("admin", "principal", "academic_coordinator"), createAcademicSession);
  router.post(["/academic-sessions/:sessionId/activate", "/sessions/:sessionId/activate"], requireRole("admin", "principal", "academic_coordinator"), activateAcademicSession);
  router.patch(["/academic-sessions/:sessionId/activate", "/sessions/:sessionId/activate"], requireRole("admin", "principal", "academic_coordinator"), activateAcademicSession);
  router.post(["/academic-sessions/:sessionId/close", "/sessions/:sessionId/close"], requireRole("admin", "principal"), closeAcademicSession);
  router.patch(["/academic-sessions/:sessionId/close", "/sessions/:sessionId/close"], requireRole("admin", "principal"), closeAcademicSession);

  router.get("/classes", requireRole("admin", "principal", "academic_coordinator", "admissions", "registrar", "teacher"), listClasses);
  router.post("/classes", requireRole("admin", "principal", "academic_coordinator"), createClass);
  router.patch("/classes/:classId", requireRole("admin", "principal", "academic_coordinator"), updateClass);
  router.delete("/classes/:classId", requireRole("admin", "principal", "academic_coordinator"), deleteClass);
  router.put("/classes/:classId/subjects", requireRole("principal", "academic_coordinator"), setClassSubjects);
  router.post(["/classes/setup", "/class-setup"], requireRole("admin", "principal", "academic_coordinator"), createClassSetup);

  router.post("/sections", requireRole("admin", "principal", "academic_coordinator"), createSection);
  router.patch("/sections/:sectionId", requireRole("admin", "principal", "academic_coordinator"), updateSection);
  router.delete("/sections/:sectionId", requireRole("admin", "principal", "academic_coordinator"), deleteSection);

  router.post("/subjects", requireRole("principal", "academic_coordinator"), createSubject);
  router.post("/subject-presets", requireRole("principal", "academic_coordinator"), saveSubjectPreset);
  router.patch("/subject-presets/:id", requireRole("principal", "academic_coordinator"), saveSubjectPreset);
  router.post("/subject-presets/starter", requireRole("principal", "academic_coordinator"), createStarterSubjectPreset);
  router.post("/rooms", requireRole("admin", "principal"), createRoom);
  router.post("/rooms/bulk", requireRole("admin", "principal"), createRoomsBulk);
  router.post("/rooms/from-sections", requireRole("admin", "principal"), createRoomsFromSections);
  router.patch("/rooms/:roomId", requireRole("admin", "principal"), updateRoom);

  router.get("/staff-identities", requireRole("admin", "principal", "hr"), listStaffIdentities);
  router.post("/staff-identities", requireRole("admin", "principal", "hr"), createStaffIdentity);
  router.patch("/staff-identities/:staffIdentityId", requireRole("admin", "principal", "hr"), updateStaffIdentity);

  router.get("/teacher-assignments", requireRole("admin", "principal", "academic_coordinator", "admissions", "registrar", "teacher"), listTeacherAssignments);
  router.post("/teacher-assignments", requireRole("admin", "principal", "academic_coordinator"), createTeacherAssignment);
  router.post("/teacher-assignments/bulk", requireRole("admin", "principal", "academic_coordinator"), bulkCreateTeacherAssignments);
  router.patch("/teacher-assignments/:assignmentId", requireRole("admin", "principal", "academic_coordinator"), updateTeacherAssignment);
  router.get("/teacher-assignments/check", requireRole("admin", "principal", "academic_coordinator", "admissions", "registrar", "teacher"), checkTeacherAssignment);

  return router;
}
