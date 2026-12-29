import { apiRequest } from "@/api/client.js";

export function fetchAccounts(token, signal) {
  return apiRequest("/api/v1/accounting/accounts", { token, signal });
}

export function createAccount(token, body) {
  return apiRequest("/api/v1/accounting/accounts", { method: "POST", token, body });
}

export function fetchVouchers(token, signal) {
  return apiRequest("/api/v1/accounting/vouchers", { token, signal });
}

export function createVoucher(token, body) {
  return apiRequest("/api/v1/accounting/vouchers", { method: "POST", token, body });
}

export function reverseVoucher(token, id, reason = "") {
  return apiRequest(`/api/v1/accounting/vouchers/${id}/reverse`, {
    method: "POST",
    token,
    body: { reason },
  });
}

export function fetchTrialBalance(token, signal) {
  return apiRequest("/api/v1/accounting/trial-balance", { token, signal });
}

export function fetchGstReport(token, signal) {
  return apiRequest("/api/v1/accounting/gst-report", { token, signal });
}

export function fetchReconciliation(token, bankAccountId = "", signal) {
  const qs = bankAccountId ? `?bankAccountId=${encodeURIComponent(bankAccountId)}` : "";
  return apiRequest(`/api/v1/accounting/reconciliation${qs}`, { token, signal });
}

export function importBankLines(token, body) {
  return apiRequest("/api/v1/accounting/reconciliation/import", { method: "POST", token, body });
}

export function matchBankLine(token, lineId, voucherId) {
  return apiRequest(`/api/v1/accounting/reconciliation/${lineId}/match`, {
    method: "POST",
    token,
    body: { voucherId },
  });
}

export function updateBankLineStatus(token, lineId, action) {
  return apiRequest(`/api/v1/accounting/reconciliation/${lineId}/status`, {
    method: "POST",
    token,
    body: { action },
  });
}
