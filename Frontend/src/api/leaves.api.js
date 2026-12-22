
import { apiDownload, apiRequest } from "./client.js";

// Student: own leave history
export function fetchStudentLeaves(token, signal) {
  return apiRequest("/api/v1/leaves/student/mine", { token, signal });
}

// Student: apply for leave
export function submitStudentLeave(token, payload) {
  return apiRequest("/api/v1/leaves/student/mine", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

// Student: cancel pending leave
export function cancelStudentLeave(token, leaveId) {
  return apiRequest(
    `/api/v1/leaves/student/${encodeURIComponent(leaveId)}/cancel`,
    {
      method: "PATCH",
      token,
    },
  );
}

// Principal / Class Teacher: student leave inbox
export function fetchLeaveRequests(
  token,
  { status, sessionId, classId, sectionId } = {},
  signal,
) {
  const params = new URLSearchParams();

  if (status) params.set("status", status);
  if (sessionId) params.set("sessionId", sessionId);
  if (classId) params.set("classId", classId);
  if (sectionId) params.set("sectionId", sectionId);

  const query = params.toString();

  return apiRequest(
    `/api/v1/leaves${query ? `?${query}` : ""}`,
    { token, signal },
  );
}

// Teacher: own leave history
export function fetchMyTeacherLeaves(token, signal) {
  return apiRequest("/api/v1/leaves/mine", { token, signal });
}

// Teacher: submit leave
export function submitTeacherLeave(token, payload) {
  return apiRequest("/api/v1/leaves/mine", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

// Principal: teacher leave inbox
export function fetchTeacherLeaveInbox(token, signal) {
  return apiRequest("/api/v1/leaves/teacher-inbox", {
    token,
    signal,
  });
}

// Principal / Class Teacher: approve or reject leave
export function reviewLeaveRequest(token, leaveId, payload) {
  return apiRequest(
    `/api/v1/leaves/${encodeURIComponent(leaveId)}`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(payload),
    },
  );
}

// Student: download own attachment
export function downloadStudentLeaveAttachment(token, leaveId, signal) {
  return apiDownload(
    `/api/v1/leaves/student/${encodeURIComponent(leaveId)}/attachment`,
    { token, signal },
  );
}

// Principal / Class Teacher: download student attachment
// Principal: download teacher attachment
export function downloadLeaveAttachment(token, leaveId, signal) {
  return apiDownload(
    `/api/v1/leaves/${encodeURIComponent(leaveId)}/attachment`,
    { token, signal },
  );
}
