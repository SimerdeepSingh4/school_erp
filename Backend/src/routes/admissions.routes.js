import { publicLimit } from "../middleware/publicAdmissionLimit.js";
import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { requireAction } from "../middleware/departmentAccess.js";
import {
  issueStatusAccess,
  lookupPublicStatus,
  publicIntakes,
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
  router.get("/options", requireAuth, requireRole("admin", "principal", "admissions", "registrar"), listOptions);
  router.post("/applications", submitApplication);

  router.use(requireAuth);
  router.post("/applications/:id/status-access", requireRole("admin", "principal", "admissions", "registrar"), requireAction("admissions.status_code"), issueStatusAccess);
  router.get("/intakes", requireRole("admin", "principal", "admissions", "registrar"), listIntakes);
  router.put("/intakes", requireRole("admin", "principal"), upsertIntake);
  router.post(
    "/walk-in",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("admissions.intake"),
    submitApplication,
  );
  router.get(
    "/applications",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("admissions.review"),
    listApplications,
  );
  router.get(
    "/applications/:applicationId",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("admissions.review"),
    getApplication,
  );
  router.patch(
    "/applications/:applicationId/status",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("admissions.review"),
    updateApplicationStatus,
  );
  router.post(
    "/applications/:applicationId/approve",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("admissions.review"),
    (req, res, next) => {
      req.body = { ...(req.body ?? {}), status: "approved" };
      return updateApplicationStatus(req, res, next);
    },
  );
  router.post(
    "/applications/:applicationId/enrol",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("admissions.enrol"),
    enrolApplication,
  );

  return router;
}
