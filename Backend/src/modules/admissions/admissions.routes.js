import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  approveAdmissionApplication,
  getAdmissionApplication,
  listAdmissionOptions,
  listAdmissionApplications,
  submitAdmissionApplication,
  updateAdmissionApplicationStatus,
} from "./admissions.service.js";

function parsePositiveId(raw, field) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "Must be a positive integer." },
    ]);
  }
  return value;
}

export function createAdmissionsRouter({ requireAuth }) {
  const router = Router();

  router.post("/public/applications", async (req, res, next) => {
    try {
      const application = await submitAdmissionApplication(req.body);
      return res.status(201).json({ application });
    } catch (error) {
      return next(error);
    }
  });

  router.use(requireAuth, requireRole("admin", "admissions"));

  router.get("/options", async (req, res, next) => {
    try {
      const options = await listAdmissionOptions(req.actor.schoolId);
      return res.status(200).json(options);
    } catch (error) {
      return next(error);
    }
  });

  router.get("/applications", async (req, res, next) => {
    try {
      const applications = await listAdmissionApplications(req.actor.schoolId);
      return res.status(200).json({ applications });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/applications/:applicationId", async (req, res, next) => {
    try {
      const applicationId = parsePositiveId(
        req.params.applicationId,
        "applicationId"
      );
      const application = await getAdmissionApplication(
        req.actor.schoolId,
        applicationId
      );
      return res.status(200).json({ application });
    } catch (error) {
      return next(error);
    }
  });

  router.patch(
    "/applications/:applicationId/status",
    async (req, res, next) => {
      try {
        const applicationId = parsePositiveId(
          req.params.applicationId,
          "applicationId"
        );
        const application = await updateAdmissionApplicationStatus(
          req.actor.schoolId,
          applicationId,
          req.body?.status
        );
        return res.status(200).json({ application });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.post(
    "/applications/:applicationId/approve",
    async (req, res, next) => {
      try {
        const applicationId = parsePositiveId(
          req.params.applicationId,
          "applicationId"
        );
        const result = await approveAdmissionApplication({
          schoolId: req.actor.schoolId,
          actorUserId: req.actor.appUserId,
          applicationId,
          academicSessionId: parsePositiveId(
            req.body?.academicSessionId,
            "academicSessionId"
          ),
          classId: parsePositiveId(req.body?.classId, "classId"),
          sectionId: parsePositiveId(req.body?.sectionId, "sectionId"),
        });
        return res.status(200).json(result);
      } catch (error) {
        return next(error);
      }
    }
  );

  return router;
}