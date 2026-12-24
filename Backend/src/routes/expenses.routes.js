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
  router.use(requireAuth, requireRole("accounts", "principal", "admin"));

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
  router.post("/:expenseId/approve", requireRole("principal", "admin"), approveExpense);
  router.patch("/:expenseId/approve", requireRole("principal", "admin"), approveExpense);
  router.post("/:expenseId/reject", requireRole("principal", "admin"), rejectExpense);
  router.patch("/:expenseId/cancel", cancelExpense);

  router.get("/:expenseId/payments", listExpensePayments);
  router.post("/:expenseId/payments", recordExpensePayment);
  router.get("/:expenseId/attachments/:attachmentId", downloadExpenseAttachment);

  return router;
}
