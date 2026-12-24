import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  approveExpense,
  cancelExpense,
  createExpense,
  createExpenseCategory,
  fetchExpenseLedger,
  fetchExpenseReports,
  fetchExpenses,
  recordExpensePayment,
  rejectExpense,
} from "../src/api/expenses.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("expenses API client targets expected endpoints, approvals, payments, ledger, and reports", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ expenses: [], categories: [], entries: [], rows: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await createExpenseCategory("acc-tok", { name: "Utilities" });
  await fetchExpenses("acc-tok", { sessionId: "s1", categoryId: "c1", status: "approved", q: "Electric" });
  await createExpense("acc-tok", { categoryId: "c1", title: "Electricity bill", amount: 5400, expenseDate: "2026-12-23" });
  await approveExpense("prin-tok", "exp-1", "Verified");
  await rejectExpense("prin-tok", "exp-2", "Missing invoice");
  await recordExpensePayment("acc-tok", "exp-1", { amount: 2500, paymentDate: "2026-12-23", paymentMode: "upi" });
  await fetchExpenseLedger("acc-tok", { expenseKind: "salary" });
  await fetchExpenseReports("acc-tok", { type: "expense_vs_income" });
  await cancelExpense("acc-tok", "exp-1", "Duplicate entry");

  assert.equal(calls[0].url, "/api/v1/expenses/categories");
  assert.equal(calls[1].url, "/api/v1/expenses?sessionId=s1&categoryId=c1&status=approved&q=Electric");
  assert.equal(calls[2].url, "/api/v1/expenses");
  assert.equal(calls[3].url, "/api/v1/expenses/exp-1/approve");
  assert.equal(calls[3].method, "POST");
  assert.equal(calls[4].url, "/api/v1/expenses/exp-2/reject");
  assert.equal(calls[5].url, "/api/v1/expenses/exp-1/payments");
  assert.equal(calls[6].url, "/api/v1/expenses/ledger?expenseKind=salary");
  assert.equal(calls[7].url, "/api/v1/expenses/reports?type=expense_vs_income");
  assert.equal(calls[8].url, "/api/v1/expenses/exp-1/cancel");
});
