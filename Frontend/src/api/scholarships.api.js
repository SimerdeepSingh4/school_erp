import { apiRequest } from "@/api/client.js";

export function fetchScholarshipSummary(token, signal) {
  return apiRequest("/api/v1/scholarships/summary", { token, signal });
}

export function fetchScholarshipStudents(token, q = "", signal) {
  const qs = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiRequest(`/api/v1/scholarships/students${qs}`, { token, signal });
}

export function createScholarshipTier(token, body) {
  return apiRequest("/api/v1/scholarships/tiers", { method: "POST", token, body });
}

export function updateScholarshipTier(token, id, body) {
  return apiRequest(`/api/v1/scholarships/tiers/${id}`, { method: "PATCH", token, body });
}

export function deleteScholarshipTier(token, id) {
  return apiRequest(`/api/v1/scholarships/tiers/${id}`, { method: "DELETE", token });
}

export function createScholarshipAward(token, body) {
  return apiRequest("/api/v1/scholarships/awards", { method: "POST", token, body });
}

export function updateScholarshipAward(token, id, body) {
  return apiRequest(`/api/v1/scholarships/awards/${id}`, { method: "PATCH", token, body });
}
