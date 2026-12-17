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
  listApplications,
  listIntakes,
  listOptions,
  submitApplication,
  updateApplicationStatus,
  upsertIntake,
} from "../controllers/admissions.controller.js";

export function createMongoAdmissionsRouter({ requireAuth }) {
  const router = Router();

  router.use("/public", publicLimit());
  router.post("/public/intakes", publicIntakes);
  router.post("/public/applications", submitApplication);
  router.post("/public/status", lookupPublicStatus);
  router.get("/options", requireAuth, requireRole("principal", "admissions", "registrar"), listOptions);
  router.post("/applications", submitApplication);

  router.use(requireAuth);
  router.post("/applications/:id/status-access", requireRole("principal", "admissions"), requireAction("admissions.status_code"), issueStatusAccess);
  router.get("/intakes", requireRole("principal", "admissions", "registrar"), listIntakes);
  router.put("/intakes", requireRole("principal"), upsertIntake);
  router.post(
    "/walk-in",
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
