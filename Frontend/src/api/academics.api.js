import { apiRequest } from "./client.js";

export function fetchTeacherPublications(token, signal) {
  return apiRequest("/api/v1/academics/teacher/publications", { token, signal });
}

export function saveTeacherPublicationDraft(token, payload, publicationId) {
  const path = publicationId
    ? `/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}/draft`
    : "/api/v1/academics/teacher/publications/drafts";
  return apiRequest(path, {
    token,
    method: publicationId ? "PUT" : "POST",
    body: JSON.stringify(payload),
  });
}

export function publishTeacherPublication(token, publicationId) {
  return apiRequest(`/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}/publish`, { token, method: "POST" });
}

export function fetchTeacherPublicationHistory(token, publicationId, signal) {
  return apiRequest(`/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}/history`, { token, signal });
}

export function fetchStudentPublications(token, type, signal) {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  const query = params.toString();
  return apiRequest(`/api/v1/academics/student/publications${query ? `?${query}` : ""}`, { token, signal });
}

export function fetchStudentPublication(token, publicationId, signal) {
  return apiRequest(`/api/v1/academics/student/publications/${encodeURIComponent(publicationId)}`, { token, signal });
}
