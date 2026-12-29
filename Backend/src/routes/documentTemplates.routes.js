import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  approveDocumentTemplate,
  getDocumentTemplate,
  listDocumentBatchData,
  updateDocumentTemplate,
} from "../controllers/documentTemplates.controller.js";

export function createDocumentTemplatesRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    requireRole(
      "admin",
      "principal",
      "academic_coordinator",
      "examination_controller",
      "registrar",
      "admissions",
      "teacher",
      "class_teacher",
    ),
    getDocumentTemplate,
  );

  router.put(
    "/",
    requireRole("admin", "principal", "academic_coordinator", "registrar"),
    updateDocumentTemplate,
  );

  router.post(
    "/approve",
    requireRole("admin", "principal"),
    approveDocumentTemplate,
  );

  router.get(
    "/batch",
    requireRole(
      "admin",
      "principal",
      "academic_coordinator",
      "examination_controller",
      "registrar",
      "admissions",
      "teacher",
      "class_teacher",
    ),
    listDocumentBatchData,
  );

  return router;
}
