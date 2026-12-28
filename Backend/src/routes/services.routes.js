import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { requireAction } from "../middleware/departmentAccess.js";
import { submitAdminAttendance, submitTeacherAttendance } from "../controllers/attendance.controller.js";
import {
  createGuardianLink,
  createStudentAccess,
  revokeGuardianLink,
  revokeStudentAccess,
} from "../controllers/students.controller.js";
import {
  createCalendarEvent,
  createLibraryCopy,
  getManagementDashboard,
  getPolicy,
  importGoogleHolidays,
  issueCertificate,
  issueLibraryLoan,
  listCalendarEvents,
  previewGoogleHolidays,
  toggleSchoolHoliday,
  resetSchoolHolidays,
  sectionReport,
  removeCalendarEvent,
  listLibraryCopies,
  listStudentCertificates,
  listStudentRecords,
  returnLibraryLoan,
  updateCalendarEvent,
  updatePolicy,
} from "../controllers/services.controller.js";

export function createMongoServicesRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get("/policy", requireRole("admin", "librarian", "registrar", "principal"), getPolicy);
  router.put("/policy", requireRole("admin"), updatePolicy);

  router.get("/library", requireRole("librarian"), listLibraryCopies);
  router.post("/library/copies", requireRole("librarian"), requireAction("library.catalogue"), createLibraryCopy);
  router.post("/library/loans", requireRole("librarian"), requireAction("library.issue"), issueLibraryLoan);
  router.post(
    "/library/copies/:copyId/return",
    requireRole("librarian"),
    requireAction("library.return"),
    returnLibraryLoan,
  );

  router.post(
    "/students/:id/certificates",
    requireRole("registrar"),
    requireAction("students.certificates"),
    issueCertificate,
  );
  router.get(
    "/students/:id/certificates",
    requireRole("admin", "registrar", "principal"),
    listStudentCertificates,
  );
  router.get(
    "/students/:studentId/records",
    requireRole("admin", "principal", "admissions", "registrar", "librarian", "teacher", "class_teacher", "subject_teacher", "accounts"),
    listStudentRecords,
  );

  router.get("/reports", requireRole("admin", "principal"), sectionReport);
  router.get(
    "/calendar",
    requireRole("principal", "admin", "teacher", "accounts", "hr", "registrar", "admissions", "librarian", "parent", "student"),
    listCalendarEvents,
  );
  router.get("/calendar/holidays/preview", requireRole("principal", "admin"), previewGoogleHolidays);
  router.post("/calendar/holidays/import", requireRole("principal", "admin"), importGoogleHolidays);
  router.post("/calendar/holiday-toggle", requireRole("principal", "admin"), toggleSchoolHoliday);
  router.post("/calendar/holidays/reset", requireRole("principal", "admin"), resetSchoolHolidays);
  router.post("/calendar", requireRole("principal", "admin"), createCalendarEvent);
  router.patch("/calendar/:id", requireRole("principal", "admin"), updateCalendarEvent);
  router.delete("/calendar/:id", requireRole("principal", "admin"), removeCalendarEvent);

  router.get("/dashboard", requireRole("admin", "principal"), getManagementDashboard);

  router.post("/register", requireRole("teacher", "admin", "principal"), (req, res, next) => {
    const b = req.body ?? {};
    req.body = {
      academicSessionId: b.sessionId ?? b.academicSessionId,
      sectionId: b.sectionId,
      date: b.date,
      expectedRevision: b.revision ?? b.expectedRevision,
      operationKey: b.operationId ?? b.operationKey,
      records: b.marks ?? b.records,
      reason: b.reason,
    };
    return (req.actor.permissions ?? []).includes("teaching.manage")
      ? submitTeacherAttendance(req, res, next)
      : submitAdminAttendance(req, res, next);
  });

  router.post(
    "/students/:studentId/access",
    requireRole("principal", "admissions"),
    requireAction("students.access"),
    createStudentAccess,
  );
  router.delete(
    "/students/:studentId/access",
    requireRole("principal", "admissions"),
    requireAction("students.access"),
    revokeStudentAccess,
  );
  router.post(
    "/students/:studentId/guardians",
    requireRole("principal", "admissions"),
    requireAction("students.access"),
    createGuardianLink,
  );
  router.post(
    "/guardian-links/:linkId/revoke",
    requireRole("principal", "admissions"),
    requireAction("students.access"),
    revokeGuardianLink,
  );

  return router;
}
