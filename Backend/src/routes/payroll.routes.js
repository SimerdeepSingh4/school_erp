import { Router } from "express";
import { requireAnyPermission } from "../middleware/requireRole.js";
import {
  downloadAdminSalarySlipPdf,
  downloadMySalarySlipPdf,
  getAdminSalarySlip,
  getMySalarySlip,
  listAdminSalarySlips,
  listMySalarySlips,
} from "../controllers/payroll.controller.js";
import {
  dispatchPayrollEmails,
  exportPayrollNeftCsv,
  generatePayrollBatch,
  getPayrollBatch,
  listPayrollBatches,
  listSalaryStructures,
  transitionPayrollBatch,
  updatePayrollBatchItem,
  upsertSalaryStructure,
} from "../controllers/payrollBatch.controller.js";

const ALL_STAFF_ROLES = [
  "teacher", "class_teacher", "subject_teacher", "hr", "accounts", "librarian",
  "admissions", "registrar", "examination_controller", "academic_coordinator",
  "transport_manager", "driver", "conductor", "principal", "admin",
];

export function createMongoPayrollRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  const staffSelf = requireAnyPermission(
    ["teaching.manage", "payroll.view_own", "staff.manage", "fees.manage"],
    { allowRoles: ALL_STAFF_ROLES },
  );
  const payrollManager = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "payroll.manage", "payroll.prepare", "payroll.approve", "payroll.disburse", "payroll.view"],
    { allowRoles: ["principal", "admin", "hr", "accounts"] },
  );

  // Staff: strictly read-only own salary slips
  router.get("/my-slips", staffSelf, listMySalarySlips);
  router.get("/my-slips/:slipId", staffSelf, getMySalarySlip);
  router.get("/my-slips/:slipId/pdf", staffSelf, downloadMySalarySlipPdf);

  // Principal / Admin / HR / Accounts: school-wide salary slips
  router.get("/slips", payrollManager, listAdminSalarySlips);
  router.get("/slips/:slipId", payrollManager, getAdminSalarySlip);
  router.get("/slips/:slipId/pdf", payrollManager, downloadAdminSalarySlipPdf);

  // Salary structures
  router.get("/structures", payrollManager, listSalaryStructures);
  router.post("/structures", payrollManager, upsertSalaryStructure);
  router.put("/structures/:staffId", payrollManager, upsertSalaryStructure);

  // Full Payroll Batch Runs
  router.get("/batches", payrollManager, listPayrollBatches);
  router.post("/batches/generate", payrollManager, generatePayrollBatch);
  router.get("/batches/:batchId", payrollManager, getPayrollBatch);
  router.patch("/batches/:batchId/items/:slipId", payrollManager, updatePayrollBatchItem);
  router.post("/batches/:batchId/:action", payrollManager, transitionPayrollBatch);
  router.get("/batches/:batchId/neft-csv", payrollManager, exportPayrollNeftCsv);
  router.post("/batches/:batchId/dispatch-emails", payrollManager, dispatchPayrollEmails);

  return router;
}
