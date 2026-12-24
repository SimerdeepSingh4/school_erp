import { apiDownload, apiRequest } from "./client.js";

export function fetchInventoryDashboard(token, signal) {
  return apiRequest("/api/v1/inventory/dashboard", { token, signal });
}

export function lookupInventoryCode(token, code, signal) {
  return apiRequest(`/api/v1/inventory/lookup?code=${encodeURIComponent(code)}`, { token, signal });
}

export function fetchInventoryCategories(token, signal) {
  return apiRequest("/api/v1/inventory/categories", { token, signal });
}

export function createInventoryCategory(token, payload) {
  return apiRequest("/api/v1/inventory/categories", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateInventoryCategory(token, id, payload) {
  return apiRequest(`/api/v1/inventory/categories/${encodeURIComponent(id)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchInventoryItems(token, q = "", signal) {
  const query = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiRequest(`/api/v1/inventory/items${query}`, { token, signal });
}

export function createInventoryItem(token, payload) {
  return apiRequest("/api/v1/inventory/items", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchSuppliers(token, signal) {
  return apiRequest("/api/v1/inventory/suppliers", { token, signal });
}

export function createSupplier(token, payload) {
  return apiRequest("/api/v1/inventory/suppliers", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchPurchases(token, signal) {
  return apiRequest("/api/v1/inventory/purchases", { token, signal });
}

export function createPurchase(token, payload) {
  return apiRequest("/api/v1/inventory/purchases", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function approvePurchase(token, id, remarks = "") {
  return apiRequest(`/api/v1/inventory/purchases/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    token,
    body: JSON.stringify({ remarks }),
  });
}

export function rejectPurchase(token, id, reason) {
  return apiRequest(`/api/v1/inventory/purchases/${encodeURIComponent(id)}/reject`, {
    method: "POST",
    token,
    body: JSON.stringify({ reason }),
  });
}

export function receivePurchase(token, id, payload) {
  return apiRequest(`/api/v1/inventory/purchases/${encodeURIComponent(id)}/receive`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchStockMovements(token, signal) {
  return apiRequest("/api/v1/inventory/stock-movements", { token, signal });
}

export function createStockMovement(token, payload) {
  return apiRequest("/api/v1/inventory/stock-movements", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchStockRequests(token, signal) {
  return apiRequest("/api/v1/inventory/stock-requests", { token, signal });
}

export function createStockRequest(token, payload) {
  return apiRequest("/api/v1/inventory/stock-requests", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function approveStockRequest(token, id, payload = {}) {
  return apiRequest(`/api/v1/inventory/stock-requests/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function issueStockRequest(token, id) {
  return apiRequest(`/api/v1/inventory/stock-requests/${encodeURIComponent(id)}/issue`, {
    method: "POST",
    token,
  });
}

export function fetchDistributions(token, signal) {
  return apiRequest("/api/v1/inventory/distributions", { token, signal });
}

export function fetchAssets(token, signal) {
  return apiRequest("/api/v1/inventory/assets", { token, signal });
}

export function createAsset(token, payload) {
  return apiRequest("/api/v1/inventory/assets", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function assignAsset(token, assetId, payload) {
  return apiRequest(`/api/v1/inventory/assets/${encodeURIComponent(assetId)}/assignments`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function returnAsset(token, assetId, payload) {
  return apiRequest(`/api/v1/inventory/assets/${encodeURIComponent(assetId)}/return`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchMaintenance(token, signal) {
  return apiRequest("/api/v1/inventory/maintenance", { token, signal });
}

export function createMaintenance(token, payload) {
  return apiRequest("/api/v1/inventory/maintenance", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateMaintenance(token, id, payload) {
  return apiRequest(`/api/v1/inventory/maintenance/${encodeURIComponent(id)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchDamageReports(token, signal) {
  return apiRequest("/api/v1/inventory/damage-reports", { token, signal });
}

export function createDamageReport(token, payload) {
  return apiRequest("/api/v1/inventory/damage-reports", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function approveDamageReport(token, id, finalDecision = "Approved") {
  return apiRequest(`/api/v1/inventory/damage-reports/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    token,
    body: JSON.stringify({ finalDecision }),
  });
}

export function fetchStockAudits(token, signal) {
  return apiRequest("/api/v1/inventory/stock-audits", { token, signal });
}

export function createStockAudit(token, payload) {
  return apiRequest("/api/v1/inventory/stock-audits", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function approveStockAudit(token, id) {
  return apiRequest(`/api/v1/inventory/stock-audits/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    token,
  });
}

export function fetchInventoryReports(token, type, signal) {
  return apiRequest(`/api/v1/inventory/reports?type=${encodeURIComponent(type)}`, { token, signal });
}

export function downloadInventoryReportPdf(token, type, signal) {
  return apiDownload(`/api/v1/inventory/reports/pdf?type=${encodeURIComponent(type)}`, { token, signal });
}
