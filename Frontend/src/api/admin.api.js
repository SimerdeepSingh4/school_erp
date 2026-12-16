import { apiRequest } from "./client.js";

export function fetchSchoolSettings(token, signal) {
  return apiRequest("/api/v1/admin/settings", { token, signal });
}

export function updateSchoolSettings(token, payload) {
  return apiRequest("/api/v1/admin/settings", { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function fetchAdminUsers(token, signal) {
  return apiRequest("/api/v1/admin/users", { token, signal });
}

export function createSchoolUser(token, payload) {
  return apiRequest("/api/v1/admin/users", { method: "POST", token, body: JSON.stringify(payload) });
}

export const createAdminUser = createSchoolUser;

export function updateSchoolUserStatus(token, userId, isActive) {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/status`, { method: "PATCH", token, body: JSON.stringify({ isActive }) });
}

export const updateAdminUserStatus = updateSchoolUserStatus;

export function grantSchoolUserRole(token, userId, role) {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/roles`, { method: "POST", token, body: JSON.stringify({ role }) });
}

export const grantAdminUserRole = grantSchoolUserRole;

export function revokeSchoolUserRole(token, userId, role) {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(role)}`, { method: "DELETE", token });
}

export const revokeAdminUserRole = revokeSchoolUserRole;

export function fetchAttendanceAccountLinks(token, signal) {
  return apiRequest("/api/v1/admin/attendance-account-links", { token, signal });
}

export function saveAttendanceAccountLink(token, payload) {
  return apiRequest("/api/v1/admin/attendance-account-links", { method: "PUT", token, body: JSON.stringify(payload) });
}

export function saveStudentAttendanceAccountLink(token, payload) {
  return apiRequest("/api/v1/admin/attendance-student-account-links", { method: "PUT", token, body: JSON.stringify(payload) });
}

export function unlinkStudentAttendanceAccount(token, accountId, studentId) {
  return apiRequest(`/api/v1/admin/attendance-student-account-links/${encodeURIComponent(accountId)}/${encodeURIComponent(studentId)}`, { method: "DELETE", token });
}

export function fetchAuthProvisioningRecovery(token, signal) {
  return apiRequest("/api/v1/admin/users/provisioning-recovery", { token, signal });
}

export function retryAuthProvisioningRecovery(token, attemptId) {
  return apiRequest(`/api/v1/admin/users/provisioning-recovery/${encodeURIComponent(attemptId)}/retry`, { method: "POST", token });
}

export function fetchAuditEvents(token, params = {}, signal) {
  const search = new URLSearchParams();
  if (params.action) search.set("action", params.action);
  if (params.targetType) search.set("targetType", params.targetType);
  if (params.targetId) search.set("targetId", params.targetId);
  if (params.limit) search.set("limit", String(params.limit));
  if (params.beforeId) search.set("beforeId", String(params.beforeId));
  const query = search.toString();
  return apiRequest(`/api/v1/setup/audit-events${query ? `?${query}` : ""}`, { token, signal });
}
