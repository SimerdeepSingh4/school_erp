import { publicLimit } from "../middleware/publicAdmissionLimit.js";
import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { requireAction } from "../middleware/departmentAccess.js";
import {
  issueStatusAccess,
  lookupPublicStatus,
  publicIntakes,
  deleteApplication,
  enrolApplication,
  getApplication,
  getApplicationReview,
  listApplications,
  listIntakes,
  listOptions,
  submitApplication,
  updateApplicationStatus,
  upsertIntake,
} from "../controllers/admissions.controller.js";
import {
  createInquiry,
  deleteInquiry,
  downloadApplicationDocument,
  getApplicationDocuments,
  getSeatAvailability,
  listInquiries,
  updateApplicationDocument,
  updateInquiry,
} from "../controllers/admissionsCrm.controller.js";

export function createMongoAdmissionsRouter({ requireAuth }) {
  const router = Router();

  router.use("/public", publicLimit());
  router.post("/public/intakes", publicIntakes);
  router.post("/public/applications", submitApplication);
  router.post("/public/status", lookupPublicStatus);
  router.get("/options", requireAuth, requireRole("principal", "admissions", "registrar"), listOptions);

  router.use(requireAuth);
  router.post("/applications/:id/status-access", requireRole("principal", "admissions"), requireAction("admissions.status_code"), issueStatusAccess);
  router.get("/intakes", requireRole("principal", "admissions", "registrar"), listIntakes);
  router.put("/intakes", requireRole("principal"), upsertIntake);

  // Admission Inquiry / Follow-up CRM
  router.get("/inquiries", requireRole("principal", "admissions", "registrar"), listInquiries);
  router.post("/inquiries", requireRole("principal", "admissions"), createInquiry);
  router.patch("/inquiries/:inquiryId", requireRole("principal", "admissions"), updateInquiry);
  router.delete("/inquiries/:inquiryId", requireRole("principal"), deleteInquiry);

  // Waitlist & Seat Availability
  router.get("/seat-availability", requireRole("principal", "admissions", "registrar"), getSeatAvailability);

  // Document Verification Checklist
  router.get("/applications/:applicationId/documents", requireRole("principal", "admissions", "registrar"), getApplicationDocuments);
  router.put("/applications/:applicationId/documents", requireRole("principal", "admissions", "registrar"), updateApplicationDocument);
  router.get("/applications/:applicationId/documents/:docId/download", requireRole("principal", "admissions", "registrar"), downloadApplicationDocument);
  router.post(
    "/walk-in",
    requireRole("principal", "admissions"),
    requireAction("admissions.intake"),
    submitApplication,
  );
  router.post(
    "/applications",
    requireRole("principal", "admissions"),
    requireAction("admissions.intake"),
    submitApplication,
  );
  router.get(
    "/applications",
    requireRole("principal", "admissions", "registrar"),
    requireAction("admissions.review"),
    listApplications,
  );
  router.get(
    "/applications/:applicationId/review",
    requireRole("principal", "admissions", "registrar"),
    requireAction("admissions.review"),
    getApplicationReview,
  );
  router.get(
    "/applications/:applicationId",
    requireRole("principal", "admissions", "registrar"),
    requireAction("admissions.review"),
    getApplication,
  );
  router.delete(
    "/applications/:applicationId",
    requireRole("principal"),
    deleteApplication,
  );
  router.patch(
    "/applications/:applicationId/status",
    requireRole("principal", "admissions", "registrar"),
    requireAction("admissions.review"),
    updateApplicationStatus,
  );
  router.post(
    "/applications/:applicationId/approve",
    requireRole("principal", "admissions"),
    requireAction("admissions.enrol"),
    enrolApplication,
  );
  router.post(
    "/applications/:applicationId/enrol",
    requireRole("principal", "admissions"),
    requireAction("admissions.enrol"),
    enrolApplication,
  );

  return router;
}
