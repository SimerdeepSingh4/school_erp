import { apiDownload, apiRequest } from "./client.js";

export function fetchExportSummary(token, signal) {
  return apiRequest("/api/v1/admin/exports/summary", { token, signal });
}

export function downloadExportDataset(token, dataset, format = "csv", signal) {
  return apiDownload(`/api/v1/admin/exports/${encodeURIComponent(dataset)}?format=${encodeURIComponent(format)}`, {
    token,
    signal,
  });
}

export function fetchCommunicationSettings(token, signal) {
  return apiRequest("/api/v1/admin/communications", { token, signal });
}

export function saveCommunicationSettings(token, communication) {
  return apiRequest("/api/v1/admin/communications", {
    method: "PUT",
    token,
    body: JSON.stringify({ communication }),
  });
}

export function fetchSecuritySettings(token, signal) {
  return apiRequest("/api/v1/admin/security", { token, signal });
}

export function saveSecuritySettings(token, security) {
  return apiRequest("/api/v1/admin/security", {
    method: "PUT",
    token,
    body: JSON.stringify({ security }),
  });
}

export function revokeUserSession(token, sessionId) {
  return apiRequest(`/api/v1/admin/security/sessions/${encodeURIComponent(sessionId)}/revoke`, {
    method: "POST",
    token,
  });
}

export function fetchRolePermissions(token, signal) {
  return apiRequest("/api/v1/admin/role-permissions", { token, signal });
}

export function saveRolePermissions(token, matrix) {
  return apiRequest("/api/v1/admin/role-permissions", {
    method: "PUT",
    token,
    body: JSON.stringify({ matrix }),
  });
}
