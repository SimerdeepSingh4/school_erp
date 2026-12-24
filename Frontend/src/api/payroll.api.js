import { apiDownload, apiRequest } from "./client.js";

function buildQuery(filters = {}) {
  const params = new URLSearchParams();
  if (filters.salaryMonth) params.set("salaryMonth", filters.salaryMonth);
  if (filters.financialYear) params.set("financialYear", filters.financialYear);
  if (filters.paymentStatus) params.set("paymentStatus", filters.paymentStatus);
  if (filters.q) params.set("q", filters.q);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function fetchMySalarySlips(token, filters = {}, signal) {
  return apiRequest(`/api/v1/payroll/my-slips${buildQuery(filters)}`, { token, signal });
}

export function fetchMySalarySlip(token, slipId, signal) {
  return apiRequest(`/api/v1/payroll/my-slips/${encodeURIComponent(slipId)}`, { token, signal });
}

export function downloadMySalarySlipPdf(token, slipId, signal) {
  return apiDownload(`/api/v1/payroll/my-slips/${encodeURIComponent(slipId)}/pdf`, { token, signal });
}

export function fetchAdminSalarySlips(token, filters = {}, signal) {
  return apiRequest(`/api/v1/payroll/slips${buildQuery(filters)}`, { token, signal });
}

export function fetchAdminSalarySlip(token, slipId, signal) {
  return apiRequest(`/api/v1/payroll/slips/${encodeURIComponent(slipId)}`, { token, signal });
}

export function downloadAdminSalarySlipPdf(token, slipId, signal) {
  return apiDownload(`/api/v1/payroll/slips/${encodeURIComponent(slipId)}/pdf`, { token, signal });
}
