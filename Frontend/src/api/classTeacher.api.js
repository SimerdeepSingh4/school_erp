import { apiRequest } from "./client.js";

export function fetchClassTeacherStudents(token, { academicSessionId, sectionId, q } = {}, signal) {
  const params = new URLSearchParams();
  if (academicSessionId) params.set("academicSessionId", academicSessionId);
  if (sectionId) params.set("sectionId", sectionId);
  if (q) params.set("q", q);
  const query = params.toString();
  return apiRequest(`/api/v1/class-teacher/students${query ? `?${query}` : ""}`, { token, signal });
}

export function fetchStudentQuickView(token, studentId, signal) {
  return apiRequest(`/api/v1/class-teacher/students/${encodeURIComponent(studentId)}/quick-view`, {
    token,
    signal,
  });
}

export function fetchStudentRemarks(token, studentId, signal) {
  return apiRequest(`/api/v1/class-teacher/students/${encodeURIComponent(studentId)}/remarks`, {
    token,
    signal,
  });
}

export function createStudentRemark(token, studentId, payload) {
  return apiRequest(`/api/v1/class-teacher/students/${encodeURIComponent(studentId)}/remarks`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateStudentRemark(token, remarkId, payload) {
  return apiRequest(`/api/v1/class-teacher/remarks/${encodeURIComponent(remarkId)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchClassTeacherMessages(token, studentId, signal) {
  const path = studentId
    ? `/api/v1/class-teacher/students/${encodeURIComponent(studentId)}/messages`
    : "/api/v1/class-teacher/messages";
  return apiRequest(path, { token, signal });
}

export function sendParentMessage(token, payload) {
  return apiRequest("/api/v1/class-teacher/messages", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchClassTeacherPtms(token, signal) {
  return apiRequest("/api/v1/class-teacher/ptm", { token, signal });
}

export function createClassTeacherPtm(token, payload) {
  return apiRequest("/api/v1/class-teacher/ptm", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateClassTeacherPtm(token, meetingId, payload) {
  return apiRequest(`/api/v1/class-teacher/ptm/${encodeURIComponent(meetingId)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchClassTeacherFollowUps(token, signal) {
  return apiRequest("/api/v1/class-teacher/follow-ups", { token, signal });
}

export function fetchParentMessages(token, signal) {
  return apiRequest("/api/v1/parent/messages", { token, signal });
}

export function fetchParentPtms(token, signal) {
  return apiRequest("/api/v1/parent/ptm", { token, signal });
}

export function respondParentPtm(token, meetingId, payload) {
  return apiRequest(`/api/v1/parent/ptm/${encodeURIComponent(meetingId)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}
