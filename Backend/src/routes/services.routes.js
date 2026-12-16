import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { requireAction } from "../middleware/departmentAccess.js";
import {
  createCalendarEvent,
  createLibraryCopy,
  getManagementDashboard,
  getPolicy,
  issueCertificate,
  issueLibraryLoan,
  listCalendarEvents,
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

  router.get("/calendar", requireRole("admin", "principal", "teacher"), listCalendarEvents);
  router.post("/calendar", requireRole("admin"), createCalendarEvent);

  router.get("/dashboard", requireRole("admin", "principal"), getManagementDashboard);

  return router;
}
