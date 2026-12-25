import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  approveExpense,
  cancelExpense,
  createExpense,
  createExpenseCategory,
  downloadExpenseAttachment,
  downloadExpenseReportPdf,
  getExpenseDetails,
  getExpenseLedger,
  getExpenseReports,
  listExpenseCategories,
  listExpensePayments,
  listExpenses,
  recordExpensePayment,
  rejectExpense,
  submitExpenseForApproval,
  updateExpense,
  updateExpenseCategory,
} from "../controllers/expenses.controller.js";

export function createMongoExpensesRouter({ requireAuth }) {
  const router = Router();
  const requireExpenseAccess = (req, res, next) => {
    const permissions = Array.isArray(req.actor?.permissions) ? req.actor.permissions : [];
    if (permissions.some((permission) => ["fees.view", "finance.post", "payroll.view", "payroll.prepare", "payroll.approve", "payroll.disburse", "payroll.manage"].includes(permission))) return next();
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "Finance permission is required." } });
  };
  const requireExpenseApprover = (req, res, next) => {
    const permissions = Array.isArray(req.actor?.permissions) ? req.actor.permissions : [];
    if (permissions.some((permission) => ["principal.overview", "school.admin.manage", "payroll.approve", "payroll.disburse", "payroll.manage"].includes(permission))) return next();
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "An authorised approver is required." } });
  };
  router.use(requireAuth, requireExpenseAccess);

  router.get("/categories", listExpenseCategories);
  router.post("/categories", createExpenseCategory);
  router.patch("/categories/:categoryId", updateExpenseCategory);

  router.get("/ledger", getExpenseLedger);
  router.get("/reports", getExpenseReports);
  router.get("/reports/pdf", downloadExpenseReportPdf);

  router.get("/", listExpenses);
  router.post("/", createExpense);
  router.get("/:expenseId", getExpenseDetails);
  router.patch("/:expenseId", updateExpense);
  router.post("/:expenseId/submit", submitExpenseForApproval);
  router.post("/:expenseId/approve", requireExpenseApprover, approveExpense);
  router.patch("/:expenseId/approve", requireExpenseApprover, approveExpense);
  router.post("/:expenseId/reject", requireRole("principal", "admin"), rejectExpense);
  router.patch("/:expenseId/cancel", cancelExpense);

  router.get("/:expenseId/payments", listExpensePayments);
  router.post("/:expenseId/payments", recordExpensePayment);
  router.get("/:expenseId/attachments/:attachmentId", downloadExpenseAttachment);

  return router;
}
