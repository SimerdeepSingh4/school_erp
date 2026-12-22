import { apiDownload, apiRequest } from "./client.js";

export function listInquiries(token, { status, q } = {}, signal) {
  const params = new URLSearchParams();
  if (status && status !== "all") params.set("status", status);
  if (q) params.set("q", q);
  const query = params.toString();
  return apiRequest(`/api/v1/admissions/inquiries${query ? `?${query}` : ""}`, { token, signal });
}

export function createInquiry(token, payload) {
  return apiRequest("/api/v1/admissions/inquiries", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateInquiry(token, inquiryId, payload) {
  return apiRequest(`/api/v1/admissions/inquiries/${encodeURIComponent(inquiryId)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function deleteInquiry(token, inquiryId) {
  return apiRequest(`/api/v1/admissions/inquiries/${encodeURIComponent(inquiryId)}`, {
    method: "DELETE",
    token,
  });
}

export function getSeatAvailability(token, sessionId, signal) {
  const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
  return apiRequest(`/api/v1/admissions/seat-availability${query}`, { token, signal });
}

export function getApplicationDocuments(token, applicationId, signal) {
  return apiRequest(`/api/v1/admissions/applications/${encodeURIComponent(applicationId)}/documents`, {
    token,
    signal,
  });
}

export function updateApplicationDocument(token, applicationId, payload) {
  return apiRequest(`/api/v1/admissions/applications/${encodeURIComponent(applicationId)}/documents`, {
    method: "PUT",
    token,
    body: JSON.stringify(payload),
  });
}

export function downloadApplicationDocument(token, applicationId, docId, signal) {
  return apiDownload(
    `/api/v1/admissions/applications/${encodeURIComponent(applicationId)}/documents/${encodeURIComponent(docId)}/download`,
    { token, signal },
  );
}
