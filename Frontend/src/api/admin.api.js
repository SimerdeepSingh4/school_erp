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

export function createSchoolUser(token, payload) {
  return apiRequest("/api/v1/admin/users", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateSchoolUserStatus(token, userId, isActive) {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/status`, {
    method: "PATCH",
    token,
    body: JSON.stringify({ isActive }),
  });
}

export function grantSchoolUserRole(token, userId, role) {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/roles`, {
    method: "POST",
    token,
    body: JSON.stringify({ role }),
  });
}

export function revokeSchoolUserRole(token, userId, role) {
  return apiRequest(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(role)}`,
    {
      method: "DELETE",
      token,
    },
  );
}

export function fetchAttendanceAccountLinks(token, signal) {
  return apiRequest("/api/v1/admin/attendance-account-links", { token, signal });
}

export function saveAttendanceAccountLink(token, payload) {
  return apiRequest("/api/v1/admin/attendance-account-links", {
    method: "PUT", token, body: JSON.stringify(payload),
  });
}

export function saveStudentAttendanceAccountLink(token, payload) {
  return apiRequest("/api/v1/admin/attendance-student-account-links", {
    method: "PUT", token, body: JSON.stringify(payload),
  });
}

export function unlinkStudentAttendanceAccount(token, accountId, studentId) {
  return apiRequest(`/api/v1/admin/attendance-student-account-links/${encodeURIComponent(accountId)}/${encodeURIComponent(studentId)}`, {
    method: "DELETE", token,
  });
}

export function fetchAuthProvisioningRecovery(token, signal) {
  return apiRequest("/api/v1/admin/users/provisioning-recovery", { token, signal });
}

export function retryAuthProvisioningRecovery(token, attemptId) {
  return apiRequest(`/api/v1/admin/users/provisioning-recovery/${encodeURIComponent(attemptId)}/retry`, {
    method: "POST", token,
  });
}
