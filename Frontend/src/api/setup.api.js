import { apiRequest } from "./client.js";

export async function loadSchoolSetup(token, teacherView, signal) {
  const path = teacherView
    ? "/api/v1/teacher/workspace"
    : "/api/v1/setup/workspace";
  const data = await apiRequest(path, { token, signal });
  if (teacherView) return data;
  return {
    ...data,
    sections: data.sections.map((section) => ({
      ...section,
      sessionId: section.academicSessionId,
    })),
    staff: data.staff.map((person) => ({ ...person, name: person.fullName })),
    assignments: data.assignments.map((assignment) => ({
      ...assignment,
      staffId: assignment.staffIdentityId,
      subjectId: assignment.subjectId ?? "",
    })),
  };
}

export function writeSchoolSetup(token, path, body, method = "POST") {
  return apiRequest(`/api/v1/setup${path}`, {
    token,
    method,
    body: JSON.stringify(body),
  });
}

export function setupCode(name) {
  const label = String(name ?? "")
    .normalize("NFKD")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 23);
  return `${label || "SETUP"}-${crypto.randomUUID().slice(0, 12)}`;
}
