import { apiDownload, apiRequest } from "./client.js";

function buildQuery(filters = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  }
  const q = params.toString();
  return q ? `?${q}` : "";
}

export function fetchExpenseCategories(token, includeInactive = false, signal) {
  return apiRequest(`/api/v1/expenses/categories${includeInactive ? "?includeInactive=true" : ""}`, { token, signal });
}

export function createExpenseCategory(token, payload) {
  return apiRequest("/api/v1/expenses/categories", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateExpenseCategory(token, categoryId, payload) {
  return apiRequest(`/api/v1/expenses/categories/${encodeURIComponent(categoryId)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchExpenses(token, filters = {}, signal) {
  return apiRequest(`/api/v1/expenses${buildQuery(filters)}`, { token, signal });
}

export function fetchExpenseDetails(token, expenseId, signal) {
  return apiRequest(`/api/v1/expenses/${encodeURIComponent(expenseId)}`, { token, signal });
}

export function createExpense(token, payload) {
  return apiRequest("/api/v1/expenses", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateExpense(token, expenseId, payload) {
  return apiRequest(`/api/v1/expenses/${encodeURIComponent(expenseId)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function submitExpense(token, expenseId) {
  return apiRequest(`/api/v1/expenses/${encodeURIComponent(expenseId)}/submit`, {
    method: "POST",
    token,
  });
}

export function approveExpense(token, expenseId, remarks = "") {
  return apiRequest(`/api/v1/expenses/${encodeURIComponent(expenseId)}/approve`, {
    method: "POST",
    token,
    body: JSON.stringify({ remarks }),
  });
}

export function rejectExpense(token, expenseId, reason) {
  return apiRequest(`/api/v1/expenses/${encodeURIComponent(expenseId)}/reject`, {
    method: "POST",
    token,
    body: JSON.stringify({ reason }),
  });
}

export function cancelExpense(token, expenseId, reason) {
  return apiRequest(`/api/v1/expenses/${encodeURIComponent(expenseId)}/cancel`, {
    method: "PATCH",
    token,
    body: JSON.stringify({ reason }),
  });
}

export function recordExpensePayment(token, expenseId, payload) {
  return apiRequest(`/api/v1/expenses/${encodeURIComponent(expenseId)}/payments`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function downloadExpenseAttachment(token, expenseId, attachmentId, signal) {
  return apiDownload(
    `/api/v1/expenses/${encodeURIComponent(expenseId)}/attachments/${encodeURIComponent(attachmentId)}`,
    { token, signal },
  );
}

export function fetchExpenseLedger(token, filters = {}, signal) {
  return apiRequest(`/api/v1/expenses/ledger${buildQuery(filters)}`, { token, signal });
}

export function fetchExpenseReports(token, filters = {}, signal) {
  return apiRequest(`/api/v1/expenses/reports${buildQuery(filters)}`, { token, signal });
}

export function downloadExpenseReportPdf(token, filters = {}, signal) {
  return apiDownload(`/api/v1/expenses/reports/pdf${buildQuery(filters)}`, { token, signal });
}
