import { query } from "../../db/client.js";
import { lookup, publicLimit, reviewRouter } from "./admissions.review.js";
import { requireAction } from "../../middleware/departmentAccess.js";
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

  router.use("/public", publicLimit());
  router.post("/public/status", lookup);
  router.post("/public/intakes", async (req, res) => {
    const code = typeof req.body?.schoolCode === "string" ? req.body.schoolCode.toUpperCase().trim() : "";
    const result = await query(
      `SELECT a.name AS session,c.name AS class,i.required_documents,i.test_required,i.payment_required
      FROM admission_intakes i JOIN schools s ON s.id=i.school_id JOIN academic_sessions a ON a.id=i.session_id JOIN classes c ON c.id=i.class_id
      WHERE upper(s.code)=$1 AND i.is_open AND a.status<>'closed' AND (now() AT TIME ZONE 'Asia/Kolkata')::date BETWEEN i.opens_on AND i.closes_on
      ORDER BY a.start_date,c.sort_order`,
      [code],
    );
    res.json({ intakes: result.rows });
  });
  router.post("/public/applications", async (req, res, next) => {
    try {
      const application = await submitAdmissionApplication(req.body);
      const { id, applicationReference, status } = application;
      return res.status(201).json({ application: { id, applicationReference, status } });
    } catch (error) {
      return next(error);
    }
  });

  router.use(requireAuth, requireRole("admin", "admissions", "principal", "registrar"));
  router.use(reviewRouter());
  router.post("/walk-in", requireRole("admissions"), requireAction("admissions.intake"), async (req, res) => {
    const application = await submitAdmissionApplication(req.body, req.actor);
    res.status(201).json({ application });
  });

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
      const applicationId = parsePositiveId(req.params.applicationId, "applicationId");
      const application = await getAdmissionApplication(req.actor.schoolId, applicationId);
      return res.status(200).json({ application });
    } catch (error) {
      return next(error);
    }
  });

  router.patch(
    "/applications/:applicationId/status",
    requireAction("admissions.review"),
    async (req, res, next) => {
      try {
        const applicationId = parsePositiveId(req.params.applicationId, "applicationId");
        const application = await updateAdmissionApplicationStatus(
          req.actor.schoolId,
          applicationId,
          req.body?.status,
          req.actor,
          req.body,
        );
        return res.status(200).json({ application });
      } catch (error) {
        return next(error);
      }
    },
  );

  router.post(
    ["/applications/:applicationId/approve", "/applications/:applicationId/enrol"],
    requireRole("admissions"),
    requireAction("admissions.enrol"),
    async (req, res, next) => {
      try {
        const applicationId = parsePositiveId(req.params.applicationId, "applicationId");
        const confirmsMatch = req.body?.duplicateReviewed || req.body?.existingAdmissionNumber;
        if (confirmsMatch && req.actor.limits.includes("admissions.review")) {
          throw new AppError(403, "ACTION_RESTRICTED", "Duplicate review is restricted.");
        }
        const result = await approveAdmissionApplication({
          schoolId: req.actor.schoolId,
          actorUserId: req.actor.appUserId,
          existingAdmissionNumber: req.body?.existingAdmissionNumber,
          duplicateReviewed: req.body?.duplicateReviewed === true,
          applicationId,
          academicSessionId: parsePositiveId(req.body?.academicSessionId, "academicSessionId"),
          classId: parsePositiveId(req.body?.classId, "classId"),
          sectionId: parsePositiveId(req.body?.sectionId, "sectionId"),
        });
        return res.status(200).json(result);
      } catch (error) {
        return next(error);
      }
    },
  );

  return router;
}
