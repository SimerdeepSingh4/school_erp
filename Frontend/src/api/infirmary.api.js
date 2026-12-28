import { apiRequest } from "./client.js";

export function fetchInfirmarySummary(token, signal) {
  return apiRequest("/api/v1/infirmary/summary", { token, signal });
}

export function fetchInfirmaryLookups(token, signal) {
  return apiRequest("/api/v1/infirmary/lookups", { token, signal });
}

export function fetchHealthProfiles(token, q = "", signal) {
  const qs = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiRequest(`/api/v1/infirmary/profiles${qs}`, { token, signal });
}

export function saveHealthProfile(token, studentId, payload) {
  return apiRequest(`/api/v1/infirmary/profiles/${encodeURIComponent(studentId)}`, {
    method: "PUT",
    token,
    body: JSON.stringify(payload),
  });
}

export function addVaccinationRecord(token, studentId, payload) {
  return apiRequest(`/api/v1/infirmary/profiles/${encodeURIComponent(studentId)}/vaccinations`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchInfirmaryVisits(token, visitType = "", signal) {
  const qs = visitType ? `?visitType=${encodeURIComponent(visitType)}` : "";
  return apiRequest(`/api/v1/infirmary/visits${qs}`, { token, signal });
}

export function createInfirmaryVisit(token, payload) {
  return apiRequest("/api/v1/infirmary/visits", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function markVisitParentNotified(token, id) {
  return apiRequest(`/api/v1/infirmary/visits/${encodeURIComponent(id)}/notify-parent`, {
    method: "POST",
    token,
  });
}
