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

export function getAdmissionApplication(token, applicationId) {
  return apiRequest(`/api/v1/admissions/applications/${applicationId}`, {
    token,
  });
}

export function listAdmissionOptions(token) {
  return apiRequest("/api/v1/admissions/options", { token });
}

export function updateAdmissionApplicationStatus(token, applicationId, status) {
  return apiRequest(`/api/v1/admissions/applications/${applicationId}/status`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function approveAdmissionApplication(token, applicationId, body) {
  return apiRequest(`/api/v1/admissions/applications/${applicationId}/approve`, {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}