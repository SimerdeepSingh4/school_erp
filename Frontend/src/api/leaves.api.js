import { apiDownload, apiRequest } from "./client.js";

export function fetchStudentLeaves(token, signal) {
  return apiRequest("/api/v1/student/leaves", { token, signal });
}

export function submitStudentLeave(token, payload) {
  return apiRequest("/api/v1/student/leaves", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function cancelStudentLeave(token, leaveId) {
  return apiRequest(`/api/v1/student/leaves/${encodeURIComponent(leaveId)}`, {
    method: "DELETE",
    token,
  });
}

export function fetchLeaveRequests(token, { status, sessionId, classId, sectionId } = {}, signal) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (sessionId) params.set("sessionId", sessionId);
  if (classId) params.set("classId", classId);
  if (sectionId) params.set("sectionId", sectionId);
  const query = params.toString();
  return apiRequest(`/api/v1/leaves${query ? `?${query}` : ""}`, { token, signal });
}

export function fetchMyTeacherLeaves(token, signal) {
  return apiRequest("/api/v1/leaves/mine", { token, signal });
}
export function submitTeacherLeave(token, payload) {
  return apiRequest("/api/v1/leaves/mine", { method: "POST", token, body: JSON.stringify(payload) });
}
export function fetchTeacherLeaveInbox(token, signal) {
  return apiRequest("/api/v1/leaves/teacher-inbox", { token, signal });
}

export function reviewLeaveRequest(token, leaveId, payload) {
  return apiRequest(`/api/v1/leaves/${encodeURIComponent(leaveId)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function downloadStudentLeaveAttachment(token, leaveId, signal) {
  return apiDownload(`/api/v1/student/leaves/${encodeURIComponent(leaveId)}/attachment`, { token, signal });
}

export function downloadLeaveAttachment(token, leaveId, signal) {
  return apiDownload(`/api/v1/leaves/${encodeURIComponent(leaveId)}/attachment`, { token, signal });
}
