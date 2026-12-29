import { apiRequest } from "@/api/client.js";

export function fetchDocumentTemplate(token, signal) {
  return apiRequest("/api/v1/document-templates", { token, signal });
}

export function saveDocumentTemplate(token, payload) {
  return apiRequest("/api/v1/document-templates", {
    method: "PUT",
    token,
    body: payload,
  });
}

export function fetchDocumentBatchData(token, params = {}, signal) {
  const qs = new URLSearchParams();
  if (params.sessionId) qs.set("sessionId", params.sessionId);
  if (params.classId) qs.set("classId", params.classId);
  if (params.sectionId) qs.set("sectionId", params.sectionId);
  if (params.examId) qs.set("examId", params.examId);
  const query = qs.toString();
  return apiRequest(`/api/v1/document-templates/batch${query ? `?${query}` : ""}`, {
    token,
    signal,
  });
}

export function approveDocumentTemplate(token, docType) {
  return apiRequest("/api/v1/document-templates/approve", {
    method: "POST",
    token,
    body: { docType },
  });
}

export function fetchMyStudentIdCard(token, signal) {
  return apiRequest("/api/v1/student/id-card", { token, signal });
}
