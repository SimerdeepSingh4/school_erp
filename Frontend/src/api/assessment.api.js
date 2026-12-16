import { apiRequest } from "./client.js";

export function fetchAdminResults(token, academicSessionId, signal) {
  const query = academicSessionId ? `?academicSessionId=${encodeURIComponent(academicSessionId)}` : "";
  return apiRequest(`/api/v1/assessment/admin/results${query}`, { token, signal });
}

export function createAdminResult(token, payload) {
  return apiRequest("/api/v1/assessment/admin/results", { token, method: "POST", body: JSON.stringify(payload) });
}

export function fetchTeacherResultTasks(token, academicSessionId, signal) {
  const query = academicSessionId ? `?academicSessionId=${encodeURIComponent(academicSessionId)}` : "";
  return apiRequest(`/api/v1/assessment/teacher/tasks${query}`, { token, signal });
}

export function fetchTeacherResultTask(token, resultSubjectId, signal) {
  return apiRequest(`/api/v1/assessment/teacher/tasks/${encodeURIComponent(resultSubjectId)}`, { token, signal });
}

export function saveTeacherResultDraft(token, resultSubjectId, entries) {
  return apiRequest(`/api/v1/assessment/teacher/tasks/${encodeURIComponent(resultSubjectId)}/draft`, {
    token, method: "PUT", body: JSON.stringify({ entries }),
  });
}

export function submitTeacherResultMarks(token, resultSubjectId) {
  return apiRequest(`/api/v1/assessment/teacher/tasks/${encodeURIComponent(resultSubjectId)}/submit`, { token, method: "POST" });
}
