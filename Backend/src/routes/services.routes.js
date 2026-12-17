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
  issueCertificate,
  issueLibraryLoan,
  listCalendarEvents,
  sectionReport,
  removeCalendarEvent,
  listLibraryCopies,
  listStudentCertificates,
  returnLibraryLoan,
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

  router.get("/reports", requireRole("admin", "principal"), sectionReport);
  router.delete("/calendar/:id", requireRole("admin"), removeCalendarEvent);
  router.get("/calendar", requireRole("admin", "principal", "teacher"), listCalendarEvents);
  router.post("/calendar", requireRole("admin"), createCalendarEvent);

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
    return req.actor.roles.includes("teacher")
      ? submitTeacherAttendance(req, res, next)
      : submitAdminAttendance(req, res, next);
  });

  router.post(
    "/students/:studentId/access",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.access"),
    createStudentAccess,
  );
  router.delete(
    "/students/:studentId/access",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.access"),
    revokeStudentAccess,
  );
  router.post(
    "/students/:studentId/guardians",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.access"),
    createGuardianLink,
  );
  router.post(
    "/guardian-links/:linkId/revoke",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.access"),
    revokeGuardianLink,
  );

  return router;
}
