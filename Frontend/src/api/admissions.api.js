import { apiRequest } from "./client.js";

export function submitAdmissionApplication(body) {
  return apiRequest("/api/v1/admissions/public/applications", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function listAdmissionApplications(token, signal) {
  return apiRequest("/api/v1/admissions/applications", { token, signal });
}

export function getAdmissionApplication(token, applicationId, signal) {
  return apiRequest(`/api/v1/admissions/applications/${applicationId}`, {
    token,
    signal,
  });
}

export function listAdmissionOptions(token) {
  return apiRequest("/api/v1/admissions/options", { token });
}

export function updateAdmissionApplicationStatus(token, applicationId, status, details) {
  return apiRequest(`/api/v1/admissions/applications/${applicationId}/status`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ ...details, status }),
  });
}

export function approveAdmissionApplication(token, applicationId, body) {
  return apiRequest(`/api/v1/admissions/applications/${applicationId}/approve`, {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteAdmissionApplication(token, applicationId) {
  return apiRequest(`/api/v1/admissions/applications/${applicationId}`, {
    token,
    method: "DELETE",
  });
}