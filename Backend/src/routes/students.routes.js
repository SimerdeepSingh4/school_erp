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
    requireRole("admin", "principal", "teacher", "accounts", "admissions", "registrar", "librarian"),
    searchDirectory,
  );
  router.post(
    "/import-preview",
    requireRole("principal", "admissions"),
    requireAction("students.import_preview"),
    previewStudentImport,
  );
  router.get("/roster", requireRole("admin", "principal", "admissions", "registrar", "teacher"), getDatedRoster);
  router.get("/sections/:sectionId/roster", requireRole("admin", "principal", "admissions", "registrar", "teacher"), getDatedRoster);
  router.get(
    "/:studentId/placements",
    requireRole("admin", "principal", "teacher", "accounts", "admissions", "registrar", "librarian"),
    getPlacementHistory,
  );

  router.patch("/:studentId/placement", requireRole("principal"), updatePlacement);
  router.post(
    "/:studentId/transfer",
    requireRole("principal"),
    requireAction("students.transfer"),
    (req, res, next) => {
      req.body = { ...(req.body ?? {}), action: "transfer" };
      return updatePlacement(req, res, next);
    },
  );
  router.post(
    "/:studentId/withdraw",
    requireRole("principal"),
    requireAction("students.withdraw"),
    (req, res, next) => {
      req.body = { ...(req.body ?? {}), action: "withdraw" };
      return updatePlacement(req, res, next);
    },
  );

  router.post(
    "/:studentId/access",
    requireRole("principal", "admissions"),
    requireAction("students.access"),
    createStudentAccess,
  );
  router.delete(
    "/:studentId/access",
    requireRole("principal", "admissions"),
    requireAction("students.access"),
    revokeStudentAccess,
  );
  router.post(
    "/:studentId/guardian-links",
    requireRole("principal", "admissions"),
    requireAction("students.access"),
    createGuardianLink,
  );
  router.delete(
    "/guardian-links/:linkId",
    requireRole("principal", "admissions"),
    requireAction("students.access"),
    revokeGuardianLink,
  );

  return router;
}
