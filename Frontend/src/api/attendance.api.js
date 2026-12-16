import { apiRequest } from "./client.js";

export function fetchSectionRoster(
  token,
  { sectionId, academicSessionId, date, signal },
) {
  const params = new URLSearchParams();
  if (academicSessionId) params.set("academicSessionId", academicSessionId);
  if (date) params.set("date", date);
  const query = params.toString();
  const path = `/api/v1/teacher/sections/${encodeURIComponent(sectionId)}/roster${query ? `?${query}` : ""}`;
  return apiRequest(path, { token, signal });
}

export function fetchTeacherRegister(
  token,
  { sectionId, academicSessionId, date, signal },
) {
  const params = new URLSearchParams({ sectionId });
  if (academicSessionId) params.set("academicSessionId", academicSessionId);
  if (date) params.set("date", date);
  return apiRequest(`/api/v1/attendance/register?${params.toString()}`, {
    token,
    signal,
  });
}

export function saveAttendanceDraft(
  token,
  { sectionId, academicSessionId, date, entries },
) {
  return apiRequest("/api/v1/attendance/drafts", {
    token,
    method: "PUT",
    body: JSON.stringify({ sectionId, academicSessionId, date, entries }),
  });
}

export function submitTeacherAttendance(
  token,
  { sectionId, academicSessionId, date, records, expectedRevision },
) {
  return apiRequest("/api/v1/attendance/registers/submit", {
    token,
    method: "POST",
    body: JSON.stringify({
      sectionId,
      academicSessionId,
      date,
      records,
      expectedRevision,
    }),
  });
}

export function fetchAdminRegister(
  token,
  { sectionId, academicSessionId, date, signal },
) {
  const normalizedSectionId = String(sectionId ?? "");
  if (!/^[1-9]\d*$/.test(normalizedSectionId)) {
    return Promise.reject(new Error("Choose a valid section before loading attendance."));
  }
  const params = new URLSearchParams({ sectionId: normalizedSectionId });
  if (academicSessionId) params.set("academicSessionId", academicSessionId);
  if (date) params.set("date", date);
  return apiRequest(`/api/v1/attendance/admin/register?${params.toString()}`, {
    token,
    signal,
  });
}

export function submitAdminAttendance(
  token,
  { sectionId, academicSessionId, date, records },
) {
  return apiRequest("/api/v1/attendance/admin/registers/submit", {
    token,
    method: "POST",
    body: JSON.stringify({ sectionId, academicSessionId, date, records }),
  });
}

export function correctAdminAttendance(
  token,
  { registerId, updates, reason },
) {
  return apiRequest(
    `/api/v1/attendance/admin/registers/${encodeURIComponent(registerId)}/correct`,
    {
      token,
      method: "PATCH",
      body: JSON.stringify({ updates, reason }),
    },
  );
}

export function listTeacherPermissions(token, { academicSessionId, signal } = {}) {
  const params = new URLSearchParams();
  if (academicSessionId) params.set("academicSessionId", academicSessionId);
  const query = params.toString();
  return apiRequest(
    `/api/v1/attendance/admin/permissions${query ? `?${query}` : ""}`,
    { token, signal },
  );
}

export function grantTeacherPermission(
  token,
  { academicSessionId, classId, sectionId, date },
) {
  return apiRequest("/api/v1/attendance/admin/permissions", {
    token,
    method: "POST",
    body: JSON.stringify({ academicSessionId, classId, sectionId, date }),
  });
}

export function revokeTeacherPermission(token, permissionId) {
  return apiRequest(
    `/api/v1/attendance/admin/permissions/${encodeURIComponent(permissionId)}`,
    { token, method: "DELETE" },
  );
}

export function fetchDailyAttendanceReport(
  token,
  { academicSessionId, classId, sectionId, date, signal },
) {
  const params = new URLSearchParams();
  if (academicSessionId) params.set("academicSessionId", academicSessionId);
  if (classId) params.set("classId", classId);
  if (sectionId) params.set("sectionId", sectionId);
  if (date) params.set("date", date);
  return apiRequest(`/api/v1/attendance/reports/daily?${params.toString()}`, {
    token,
    signal,
  });
}

export function fetchMonthlyStudentReport(
  token,
  { academicSessionId, sectionId, month, signal },
) {
  const params = new URLSearchParams({ academicSessionId, sectionId, month });
  return apiRequest(
    `/api/v1/attendance/reports/monthly?${params.toString()}`,
    { token, signal },
  );
}

export function fetchPortalAttendance(token, { date, month, signal }) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (month) params.set("month", month);
  return apiRequest(`/api/v1/attendance/portal?${params.toString()}`, { token, signal });
}
