import { apiRequest } from "./client.js";

export function getMyTeacherAttendance(token, params = {}, signal) {
  const query = new URLSearchParams(params);
  return apiRequest(`/api/v1/attendance/teacher-self${query.size ? `?${query}` : ""}`, { token, signal });
}
export function submitMyTeacherAttendance(token, payload) {
  return apiRequest("/api/v1/attendance/teacher-self", { method: "POST", token, body: JSON.stringify(payload) });
}
export function markStaffAttendance(token, payload) {
  return apiRequest("/api/v1/attendance/staff/mark", { method: "POST", token, body: JSON.stringify(payload) });
}
export function getSchoolTeacherAttendance(token, params = {}, signal, role = "principal") {
  const query = new URLSearchParams(params);
  const base = role === "admin" ? "/api/v1/attendance/admin/teachers" : "/api/v1/attendance/principal/teachers";
  return apiRequest(`${base}${query.size ? `?${query}` : ""}`, { token, signal });
}
export function reviewTeacherAttendance(token, id, decision, remarks = "") {
  return apiRequest(`/api/v1/attendance/principal/${encodeURIComponent(id)}/${decision}`, { method: "PATCH", token, body: JSON.stringify({ remarks }) });
}
export function bulkApproveTeacherAttendance(token, ids) {
  return apiRequest("/api/v1/attendance/principal/bulk-approve", { method: "PATCH", token, body: JSON.stringify({ ids }) });
}
export function getTeacherAttendanceAudit(token, id, signal) {
  return apiRequest(`/api/v1/attendance/principal/${encodeURIComponent(id)}/audit`, { token, signal });
}
