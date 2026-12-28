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

export function fetchImportTemplates(token, signal) {
  return apiRequest("/api/v1/admin/imports/templates", { token, signal });
}

export function downloadImportTemplate(token, dataset, signal) {
  return apiDownload(`/api/v1/admin/imports/${encodeURIComponent(dataset)}/template`, {
    token,
    signal,
  });
}

export function previewBulkImport(token, dataset, csv) {
  return apiRequest(`/api/v1/admin/imports/${encodeURIComponent(dataset)}/preview`, {
    method: "POST",
    token,
    body: JSON.stringify({ csv }),
  });
}

export function commitBulkImport(token, dataset, csv) {
  return apiRequest(`/api/v1/admin/imports/${encodeURIComponent(dataset)}`, {
    method: "POST",
    token,
    body: JSON.stringify({ csv }),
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

export function sendCommunicationTest(token, payload) {
  return apiRequest("/api/v1/admin/communications/test", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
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

export function fetchAuthorizationPolicy(token, signal) {
  return apiRequest("/api/v1/admin/authorization-policy", { token, signal });
}

export function saveAuthorizationPolicy(token, policy) {
  return apiRequest("/api/v1/admin/authorization-policy", {
    method: "PUT",
    token,
    body: JSON.stringify({ policy }),
  });
}

export function fetchCustomRoles(token, signal) {
  return apiRequest("/api/v1/admin/custom-roles", { token, signal });
}

export function createCustomRole(token, role) {
  return apiRequest("/api/v1/admin/custom-roles", { method: "POST", token, body: JSON.stringify(role) });
}

export function updateCustomRole(token, roleId, role) {
  return apiRequest(`/api/v1/admin/custom-roles/${encodeURIComponent(roleId)}`, { method: "PATCH", token, body: JSON.stringify(role) });
}

export function deleteCustomRole(token, roleId) {
  return apiRequest(`/api/v1/admin/custom-roles/${encodeURIComponent(roleId)}`, { method: "DELETE", token });
}

export function assignCustomRole(token, assignment) {
  return apiRequest("/api/v1/admin/role-assignments", { method: "POST", token, body: JSON.stringify(assignment) });
}

export function fetchRoleAssignments(token, signal) {
  return apiRequest("/api/v1/admin/role-assignments", { token, signal });
}

export function fetchRoleScopeOptions(token, signal) {
  return apiRequest("/api/v1/admin/role-assignments/scope-options", { token, signal });
}

export function fetchEffectiveAccessPreview(token, userId, signal) {
  return apiRequest(`/api/v1/admin/role-assignments/preview/${encodeURIComponent(userId)}`, { token, signal });
}

export function fetchRoleChangeAudits(token, signal) {
  return apiRequest("/api/v1/admin/custom-roles/audit", { token, signal });
}

export function revokeCustomRole(token, assignmentId) {
  return apiRequest(`/api/v1/admin/role-assignments/${encodeURIComponent(assignmentId)}/revoke`, { method: "POST", token });
}
