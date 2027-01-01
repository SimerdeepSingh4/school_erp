import { apiDownload, apiRequest } from "./client.js";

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

export function uploadTeacherPublicationAttachment(token, target, file) {
  return apiRequest("/api/v1/academics/teacher/publications/attachments", {
    token,
    method: "POST",
    headers: {
      "Content-Type": file.type,
      "X-File-Name": encodeURIComponent(file.name),
      "X-Academic-Session-Id": target.academicSessionId,
      "X-Class-Id": target.classId,
      "X-Section-Id": target.sectionId || "",
      "X-Subject-Id": target.subjectId || "",
    },
    body: file,
  });
}

export async function downloadStudentPublicationAttachment(token, publicationId, fileName) {
  const objectUrl = URL.createObjectURL(await apiDownload(`/api/v1/academics/student/publications/${encodeURIComponent(publicationId)}/attachment`, { token }));
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fileName || "attachment";
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function publishTeacherPublication(token, publicationId) {
  return apiRequest(`/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}/publish`, { token, method: "POST" });
}

export function unpublishTeacherPublication(token, publicationId) {
  return apiRequest(`/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}/unpublish`, { token, method: "POST" });
}

export function deleteTeacherPublication(token, publicationId) {
  return apiRequest(`/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}`, { token, method: "DELETE" });
}

export function fetchTeacherPublicationDetail(token, publicationId, signal) {
  return apiRequest(`/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}/detail`, { token, signal });
}

export function fetchTeacherRubricTemplates(token, signal) {
  return apiRequest("/api/v1/academics/teacher/rubric-templates", { token, signal });
}

export function createTeacherRubricTemplate(token, payload) {
  return apiRequest("/api/v1/academics/teacher/rubric-templates", { token, method: "POST", body: JSON.stringify(payload) });
}

export function updateTeacherRubricTemplate(token, templateId, payload) {
  return apiRequest(`/api/v1/academics/teacher/rubric-templates/${encodeURIComponent(templateId)}`, { token, method: "PUT", body: JSON.stringify(payload) });
}

export function deleteTeacherRubricTemplate(token, templateId) {
  return apiRequest(`/api/v1/academics/teacher/rubric-templates/${encodeURIComponent(templateId)}`, { token, method: "DELETE" });
}

export function gradeTeacherPublicationSubmission(token, publicationId, submissionId, payload) {
  return apiRequest(`/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}/submissions/${encodeURIComponent(submissionId)}`, { token, method: "PATCH", body: JSON.stringify(payload) });
}

export async function downloadTeacherPublicationSubmission(token, publicationId, submissionId, fileName) {
  const objectUrl = URL.createObjectURL(await apiDownload(`/api/v1/academics/teacher/publications/${encodeURIComponent(publicationId)}/submissions/${encodeURIComponent(submissionId)}/download`, { token }));
  const link = document.createElement("a"); link.href = objectUrl; link.download = fileName || "student-submission"; link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function uploadStudentPublicationSubmission(token, publicationId, file) {
  return apiRequest(`/api/v1/academics/student/publications/${encodeURIComponent(publicationId)}/submission`, {
    token, method: "POST", headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) }, body: file,
  });
}

export async function downloadStudentPublicationSubmission(token, publicationId, fileName) {
  const objectUrl = URL.createObjectURL(await apiDownload(`/api/v1/academics/student/publications/${encodeURIComponent(publicationId)}/submission/download`, { token }));
  const link = document.createElement("a"); link.href = objectUrl; link.download = fileName || "completed-assignment"; link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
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
