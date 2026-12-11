import { apiRequest } from "./client.js";

/**
 * Fetch the active school's settings (admin-only).
 * @param {string} token
 */
export function fetchSchoolSettings(token) {
  return apiRequest("/api/v1/admin/settings", { token });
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
