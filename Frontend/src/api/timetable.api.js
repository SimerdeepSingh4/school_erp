import { apiDownload, apiRequest } from "./client.js";

const root = "/api/v1/timetable";

export function fetchAdminTimetable(token, filters = {}, signal) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const query = params.toString();
  return apiRequest(`${root}/admin/entries${query ? `?${query}` : ""}`, { token, signal });
}

export function fetchAdminWeeklyTimetable(token, academicSessionId, sectionId, signal) {
  const params = new URLSearchParams({ academicSessionId, sectionId });
  return apiRequest(`${root}/admin/weekly?${params}`, { token, signal });
}

export function fetchAdminTimetablePeriods(token, academicSessionId, signal, classId = "") {
  const params = new URLSearchParams({ academicSessionId });
  if (classId) params.set("classId", classId);
  return apiRequest(`${root}/admin/periods?${params}`, { token, signal });
}

export function saveAdminTimetablePeriods(token, academicSessionId, periods, classTarget = "") {
  const payload = Array.isArray(classTarget)
    ? { academicSessionId, classIds: classTarget, periods }
    : { academicSessionId, classId: classTarget || null, periods };
  return apiRequest(`${root}/admin/periods`, {
    token,
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function saveAdminTeacherDailyLimit(token, maxTeacherPeriodsPerDay) {
  return apiRequest(`${root}/admin/teacher-limit`, {
    token,
    method: "PUT",
    body: JSON.stringify({
      maxTeacherPeriodsPerDay: maxTeacherPeriodsPerDay === "" || maxTeacherPeriodsPerDay == null
        ? null
        : Number(maxTeacherPeriodsPerDay),
    }),
  });
}

export function saveAdminWeeklyDraft(token, payload) {
  return apiRequest(`${root}/admin/weekly/draft`, { token, method: "PUT", body: JSON.stringify(payload) });
}

export function publishAdminWeeklyTimetable(token, payload) {
  return apiRequest(`${root}/admin/weekly/publish`, { token, method: "POST", body: JSON.stringify(payload) });
}

export function fetchTeacherWeeklyTimetableContext(token, academicSessionId, signal) {
  const query = new URLSearchParams({ academicSessionId });
  return apiRequest(`${root}/teacher/class-timetable/context?${query}`, { token, signal });
}

export function fetchTeacherWeeklyTimetable(token, academicSessionId, sectionId, signal) {
  const query = new URLSearchParams({ academicSessionId, sectionId });
  return apiRequest(`${root}/teacher/class-timetable?${query}`, { token, signal });
}

export function saveTeacherWeeklyDraft(token, payload) {
  return apiRequest(`${root}/teacher/class-timetable/draft`, { token, method: "PUT", body: JSON.stringify(payload) });
}

export function publishTeacherWeeklyTimetable(token, payload) {
  return apiRequest(`${root}/teacher/class-timetable/publish`, { token, method: "POST", body: JSON.stringify(payload) });
}

export function saveAdminTimetableEntry(token, payload, entryId) {
  return apiRequest(`${root}/admin/entries${entryId ? `/${encodeURIComponent(entryId)}` : ""}`, {
    token, method: entryId ? "PUT" : "POST", body: JSON.stringify(payload),
  });
}

export function removeAdminTimetableEntry(token, entryId) {
  return apiRequest(`${root}/admin/entries/${encodeURIComponent(entryId)}`, { token, method: "DELETE" });
}

export function fetchAdminSubstitutions(token, academicSessionId, signal) {
  const query = academicSessionId ? `?academicSessionId=${encodeURIComponent(academicSessionId)}` : "";
  return apiRequest(`${root}/admin/substitutions${query}`, { token, signal });
}

export function saveAdminSubstitution(token, payload) {
  return apiRequest(`${root}/admin/substitutions`, { token, method: "POST", body: JSON.stringify(payload) });
}

export function revokeAdminSubstitution(token, substitutionId) {
  return apiRequest(`${root}/admin/substitutions/${encodeURIComponent(substitutionId)}`, { token, method: "DELETE" });
}

export function fetchTeacherTimetable(token, academicSessionId, date, signal) {
  const params = new URLSearchParams({ date });
  if (academicSessionId) params.set("academicSessionId", academicSessionId);
  return apiRequest(`${root}/teacher/entries?${params}`, { token, signal });
}

export function fetchTeacherSubstitutions(token, academicSessionId, signal) {
  const query = academicSessionId ? `?academicSessionId=${encodeURIComponent(academicSessionId)}` : "";
  return apiRequest(`${root}/teacher/substitutions${query}`, { token, signal });
}

export function fetchTeacherLessonPlans(token, date, signal) {
  const query = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiRequest(`${root}/teacher/lesson-plans${query}`, { token, signal });
}

export function saveTeacherLessonPlan(token, payload, planId) {
  return apiRequest(`${root}/teacher/lesson-plans${planId ? `/${encodeURIComponent(planId)}` : ""}`, {
    token, method: planId ? "PUT" : "POST", body: JSON.stringify(payload),
  });
}

export function fetchTeacherLessonPlanHistory(token, planId, signal) {
  return apiRequest(`${root}/teacher/lesson-plans/${encodeURIComponent(planId)}/history`, { token, signal });
}

export function fetchStudentTimetable(token, signal) {
  return apiRequest(`${root}/student/entries`, { token, signal });
}

export function fetchTeacherSyllabi(token, signal) {
  return apiRequest(`${root}/teacher/syllabi`, { token, signal });
}

export function fetchTeacherSyllabusHistory(token, teacherAssignmentId, signal) {
  return apiRequest(`${root}/teacher/syllabi/${encodeURIComponent(teacherAssignmentId)}/history`, { token, signal });
}

export function fetchTeacherLessonMaterials(token, lessonPlanId, signal) {
  return apiRequest(`${root}/teacher/lesson-plans/${encodeURIComponent(lessonPlanId)}/materials`, { token, signal });
}

export function fetchAdminSyllabi(token, signal) {
  return apiRequest(`${root}/admin/syllabi`, { token, signal });
}

export function setAdminSyllabusActive(token, syllabusId, isActive) {
  return apiRequest(`${root}/admin/syllabi/${encodeURIComponent(syllabusId)}/status`, {
    token, method: "PATCH", body: JSON.stringify({ isActive }),
  });
}

export function uploadTeacherSyllabus(token, teacherAssignmentId, file) {
  return apiRequest(`${root}/teacher/syllabi/${encodeURIComponent(teacherAssignmentId)}`, {
    token,
    method: "POST",
    headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) },
    body: file,
  });
}

export function uploadLessonMaterial(token, lessonPlanId, file) {
  return apiRequest(`${root}/teacher/lesson-plans/${encodeURIComponent(lessonPlanId)}/materials`, {
    token,
    method: "POST",
    headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) },
    body: file,
  });
}

export function fetchStudentSyllabi(token, signal) {
  return apiRequest(`${root}/student/syllabi`, { token, signal });
}

export function fetchStudentLessonMaterials(token, signal) {
  return apiRequest(`${root}/student/lesson-materials`, { token, signal });
}

export async function downloadAcademicDocument(token, kind, documentId, fileName, asStudent = false) {
  const path = kind === "syllabus"
    ? `${root}/${asStudent ? "student/" : ""}syllabi/${encodeURIComponent(documentId)}/download`
    : `${root}/${asStudent ? "student/" : ""}lesson-materials/${encodeURIComponent(documentId)}/download`;
  const objectUrl = URL.createObjectURL(await apiDownload(path, { token }));
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
