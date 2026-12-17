import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { requireAction } from "../middleware/departmentAccess.js";
import {
  createGuardianLink,
  createStudentAccess,
  getDatedRoster,
  getPlacementHistory,
  previewStudentImport,
  revokeGuardianLink,
  revokeStudentAccess,
  searchDirectory,
  updatePlacement,
} from "../controllers/students.controller.js";

export function createMongoStudentsRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    requireRole("admin", "principal", "admissions", "registrar"),
    searchDirectory,
  );
  router.post(
    "/import-preview",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.import_preview"),
    previewStudentImport,
  );
  router.get("/roster", requireRole("admin", "principal", "admissions", "registrar", "teacher"), getDatedRoster);
  router.get("/sections/:sectionId/roster", requireRole("admin", "principal", "admissions", "registrar", "teacher"), getDatedRoster);
  router.get("/:studentId/placements", requireRole("admin", "principal", "admissions", "registrar"), getPlacementHistory);

  router.patch("/:studentId/placement", requireRole("admin", "principal", "admissions", "registrar"), updatePlacement);
  router.post(
    "/:studentId/transfer",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.transfer"),
    (req, res, next) => {
      req.body = { ...(req.body ?? {}), action: "transfer" };
      return updatePlacement(req, res, next);
    },
  );
  router.post(
    "/:studentId/withdraw",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.withdraw"),
    (req, res, next) => {
      req.body = { ...(req.body ?? {}), action: "withdraw" };
      return updatePlacement(req, res, next);
    },
  );

  router.post(
    "/:studentId/access",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.access"),
    createStudentAccess,
  );
  router.delete(
    "/:studentId/access",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.access"),
    revokeStudentAccess,
  );
  router.post(
    "/:studentId/guardian-links",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.access"),
    createGuardianLink,
  );
  router.delete(
    "/guardian-links/:linkId",
    requireRole("admin", "principal", "admissions", "registrar"),
    requireAction("students.access"),
    revokeGuardianLink,
  );

  return router;
}
