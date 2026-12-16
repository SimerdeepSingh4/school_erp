import { apiRequest } from "./client.js";

/**
 * Fetch the active school's settings (admin-only).
 * @param {string} token
 */
export function fetchSchoolSettings(token, signal) {
  return apiRequest("/api/v1/admin/settings", { token, signal });
}

/**
 * Update school settings (admin-only).
 * @param {string} token
 * @param {{ name?: string, code?: string }} payload
 */
export function updateSchoolSettings(token, payload) {
  return apiRequest("/api/v1/admin/settings", {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

/**
 * List school users with granted roles and linked staff info (admin-only).
 * @param {string} token
 */
export function fetchAdminUsers(token, signal) {
  return apiRequest("/api/v1/admin/users", { token, signal });
}

/**
 * Provision a new school user account with optional staff profile and roles (admin-only).
 * @param {string} token
 * @param {{ fullName: string, email: string, password: string, roles?: string[], employeeCode?: string, jobTitle?: string, department?: string }} payload
 */
export function createAdminUser(token, payload) {
  return apiRequest("/api/v1/admin/users", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

/**
 * Grant a role to a school user (admin-only).
 * @param {string} token
 * @param {string|number} userId
 * @param {string} role
 */
export function grantAdminUserRole(token, userId, role) {
  return apiRequest(`/api/v1/admin/users/${userId}/roles`, {
    method: "POST",
    token,
    body: JSON.stringify({ role }),
  });
}

/**
 * Revoke a role from a school user (admin-only).
 * @param {string} token
 * @param {string|number} userId
 * @param {string} role
 */
export function revokeAdminUserRole(token, userId, role) {
  return apiRequest(
    `/api/v1/admin/users/${userId}/roles/${encodeURIComponent(role)}`,
    {
      method: "DELETE",
      token,
    }
  );
}

/**
 * Activate or deactivate a school user account (admin-only).
 * @param {string} token
 * @param {string|number} userId
 * @param {boolean} isActive
 */
export function updateAdminUserStatus(token, userId, isActive) {
  return apiRequest(`/api/v1/admin/users/${userId}/status`, {
    method: "PATCH",
    token,
    body: JSON.stringify({ isActive }),
  });
}

/**
 * List school audit events with optional filters and cursor pagination (admin-only).
 * @param {string} token
 * @param {{ action?: string, targetType?: string, targetId?: string, limit?: number, beforeId?: string|number }} params
 */
export function fetchAuditEvents(token, params = {}, signal) {
  const search = new URLSearchParams();
  if (params.action) search.set("action", params.action);
  if (params.targetType) search.set("targetType", params.targetType);
  if (params.targetId) search.set("targetId", params.targetId);
  if (params.limit) search.set("limit", String(params.limit));
  if (params.beforeId) search.set("beforeId", String(params.beforeId));
  const qs = search.toString();
  return apiRequest(`/api/v1/setup/audit-events${qs ? `?${qs}` : ""}`, {
    token,
    signal,
  });
}

