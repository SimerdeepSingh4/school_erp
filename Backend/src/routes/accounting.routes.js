import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  createAccount,
  createVoucher,
  getGstReport,
  getReconciliation,
  getTrialBalance,
  importBankStatementLines,
  listAccounts,
  listVouchers,
  matchStatementLine,
  reverseVoucher,
  updateStatementLineStatus,
} from "../controllers/accounting.controller.js";

export function createAccountingRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.use(requireRole("admin", "principal", "accounts"));

  router.get("/accounts", listAccounts);
  router.post("/accounts", createAccount);
  router.get("/vouchers", listVouchers);
  router.post("/vouchers", createVoucher);
  router.post("/vouchers/:id/reverse", reverseVoucher);
  router.get("/trial-balance", getTrialBalance);
  router.get("/gst-report", getGstReport);
  router.get("/reconciliation", getReconciliation);
  router.post("/reconciliation/import", importBankStatementLines);
  router.post("/reconciliation/:id/match", matchStatementLine);
  router.post("/reconciliation/:id/status", updateStatementLineStatus);

  return router;
}
