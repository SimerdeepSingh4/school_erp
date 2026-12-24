import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  downloadAdminSalarySlipPdf,
  downloadMySalarySlipPdf,
  getAdminSalarySlip,
  getMySalarySlip,
  listAdminSalarySlips,
  listMySalarySlips,
} from "../controllers/payroll.controller.js";

export function createMongoPayrollRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // Teacher: strictly read-only own salary slips
  router.get("/my-slips", requireRole("teacher"), listMySalarySlips);
  router.get("/my-slips/:slipId", requireRole("teacher"), getMySalarySlip);
  router.get("/my-slips/:slipId/pdf", requireRole("teacher"), downloadMySalarySlipPdf);

  // Principal / Admin: read-only school-wide salary slips
  router.get("/slips", requireRole("principal", "admin", "hr"), listAdminSalarySlips);
  router.get("/slips/:slipId", requireRole("principal", "admin", "hr"), getAdminSalarySlip);
  router.get("/slips/:slipId/pdf", requireRole("principal", "admin", "hr"), downloadAdminSalarySlipPdf);

  return router;
}
