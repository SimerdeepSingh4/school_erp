import { apiRequest } from "./client.js";

export function fetchAdminResults(token, academicSessionId, signal) {
  const query = academicSessionId ? `?academicSessionId=${encodeURIComponent(academicSessionId)}` : "";
  return apiRequest(`/api/v1/assessment/admin/results${query}`, { token, signal });
}

export function createAdminResult(token, payload) {
  return apiRequest("/api/v1/assessment/admin/results", { token, method: "POST", body: JSON.stringify(payload) });
}

export function releaseAdminResult(token, resultId) {
  return apiRequest(`/api/v1/assessment/admin/results/${encodeURIComponent(resultId)}/release`, { token, method: "POST" });
}

export function unreleaseAdminResult(token, resultId) {
  return apiRequest(`/api/v1/assessment/admin/results/${encodeURIComponent(resultId)}/unrelease`, { token, method: "POST" });
}

export function toggleAdminResultWindow(token, resultId, isWindowOpen) {
  return apiRequest(`/api/v1/assessment/admin/results/${encodeURIComponent(resultId)}/window`, {
    token,
    method: "POST",
    body: JSON.stringify({ isWindowOpen }),
  });
}

export function fetchAdminResultMarksheet(token, resultId, signal) {
  return apiRequest(`/api/v1/assessment/admin/results/${encodeURIComponent(resultId)}/marksheet`, { token, signal });
}

export function reopenAdminResultSubject(token, resultSubjectId) {
  return apiRequest(`/api/v1/assessment/admin/subjects/${encodeURIComponent(resultSubjectId)}/reopen`, { token, method: "POST" });
}

export function fetchTeacherResultTasks(token, academicSessionId, signal) {
  const query = academicSessionId ? `?academicSessionId=${encodeURIComponent(academicSessionId)}` : "";
  return apiRequest(`/api/v1/assessment/teacher/tasks${query}`, { token, signal });
}

export function createTeacherResult(token, payload) {
  return apiRequest("/api/v1/assessment/teacher/results", { token, method: "POST", body: JSON.stringify(payload) });
}

export function fetchTeacherResultTask(token, resultSubjectId, signal) {
  return apiRequest(`/api/v1/assessment/teacher/tasks/${encodeURIComponent(resultSubjectId)}`, { token, signal });
}

export function fetchPeriodicTestSuggestions(token, resultSubjectId, { mode = "average", targetMax } = {}, signal) {
  const params = new URLSearchParams({ mode });
  if (targetMax) params.set("targetMax", String(targetMax));
  return apiRequest(`/api/v1/assessment/teacher/tasks/${encodeURIComponent(resultSubjectId)}/periodic-marks?${params.toString()}`, { token, signal });
}

export function saveTeacherResultDraft(token, resultSubjectId, entries) {
  return apiRequest(`/api/v1/assessment/teacher/tasks/${encodeURIComponent(resultSubjectId)}/draft`, {
    token, method: "PUT", body: JSON.stringify({ entries }),
  });
}

export function submitTeacherResultMarks(token, resultSubjectId) {
  return apiRequest(`/api/v1/assessment/teacher/tasks/${encodeURIComponent(resultSubjectId)}/submit`, { token, method: "POST" });
}
