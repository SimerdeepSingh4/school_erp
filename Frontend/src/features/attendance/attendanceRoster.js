/**
 * Return unique sections where the signed-in teacher is the Class Teacher (subjectId == null)
 * for the selected academic session.
 */
export function getClassTeacherSections(assignments = [], sessionId) {
  if (!sessionId) return [];
  const seen = new Map();
  for (const assignment of assignments) {
    if (assignment.academicSessionId !== sessionId) continue;
    if (assignment.subjectId != null && assignment.subjectId !== "") continue;
    if (seen.has(assignment.sectionId)) continue;
    seen.set(assignment.sectionId, {
      id: assignment.sectionId,
      sectionId: assignment.sectionId,
      classId: assignment.classId,
      className: assignment.className,
      sectionName: assignment.sectionName,
      label: `${assignment.className} · ${assignment.sectionName}`,
      capacity: assignment.sectionCapacity ?? null,
    });
  }
  return Array.from(seen.values());
}

/**
 * Display rollNumber when assigned, falling back to admissionNumber.
 */
export function getStudentRollLabel(student) {
  return student?.rollNumber || student?.admissionNumber || "—";
}

/**
 * Filter roster students by name, roll number, or admission number.
 */
export function filterRosterStudents(students = [], query = "") {
  const term = query.trim().toLowerCase();
  if (!term) return students;
  return students.filter((student) => {
    const searchable = `${student.displayName ?? ""} ${student.rollNumber ?? ""} ${student.admissionNumber ?? ""}`.toLowerCase();
    return searchable.includes(term);
  });
}

/**
 * Summarize Present (checked) and Absent (unchecked) counts and list absent students.
 */
export function summarizeAttendance(students = [], presentMap = {}) {
  const absentStudents = [];
  let presentCount = 0;

  for (const student of students) {
    if (presentMap[student.enrolmentId]) {
      presentCount += 1;
    } else {
      absentStudents.push(student);
    }
  }

  return {
    total: students.length,
    presentCount,
    absentCount: absentStudents.length,
    absentStudents,
  };
}
