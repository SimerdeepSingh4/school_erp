import assert from "node:assert/strict";
import { test } from "node:test";
import {
  filterRosterStudents,
  getClassTeacherSections,
  getStudentRollLabel,
  summarizeAttendance,
} from "../src/features/attendance/attendanceRoster.js";

test("getClassTeacherSections keeps only Class Teacher sections for the active session", () => {
  const assignments = [
    {
      academicSessionId: "10",
      sectionId: "101",
      classId: "1",
      className: "Class 5",
      sectionName: "A",
      sectionCapacity: 40,
      subjectId: null,
    },
    {
      academicSessionId: "10",
      sectionId: "101",
      classId: "1",
      className: "Class 5",
      sectionName: "A",
      sectionCapacity: 40,
      subjectId: "55",
    },
    {
      academicSessionId: "10",
      sectionId: "102",
      classId: "1",
      className: "Class 5",
      sectionName: "B",
      sectionCapacity: 40,
      subjectId: "55",
    },
    {
      academicSessionId: "9",
      sectionId: "99",
      classId: "1",
      className: "Class 4",
      sectionName: "A",
      sectionCapacity: 40,
      subjectId: null,
    },
  ];

  const result = getClassTeacherSections(assignments, "10");
  assert.equal(result.length, 1);
  assert.deepEqual(result[0], {
    id: "101",
    sectionId: "101",
    classId: "1",
    className: "Class 5",
    sectionName: "A",
    label: "Class 5 · A",
    capacity: 40,
  });
});

test("filterRosterStudents matches by displayName, rollNumber, or admissionNumber", () => {
  const students = [
    {
      enrolmentId: "1",
      displayName: "Aarav Sharma",
      rollNumber: "12",
      admissionNumber: "STU-ADM-2026-001",
    },
    {
      enrolmentId: "2",
      displayName: "Aarav Sharma",
      rollNumber: null,
      admissionNumber: "STU-ADM-2026-002",
    },
    {
      enrolmentId: "3",
      displayName: "Meera Nair",
      rollNumber: "05",
      admissionNumber: "STU-ADM-2026-003",
    },
  ];

  assert.equal(filterRosterStudents(students, "").length, 3);
  assert.equal(filterRosterStudents(students, "meera").length, 1);
  assert.equal(filterRosterStudents(students, "12")[0].enrolmentId, "1");
  assert.equal(filterRosterStudents(students, "002")[0].enrolmentId, "2");
  assert.equal(getStudentRollLabel(students[0]), "12");
  assert.equal(getStudentRollLabel(students[1]), "STU-ADM-2026-002");
});

test("summarizeAttendance counts checked as Present and unchecked as Absent", () => {
  const students = [
    { enrolmentId: "1", displayName: "Aarav", rollNumber: "1" },
    { enrolmentId: "2", displayName: "Diya", rollNumber: "2" },
    { enrolmentId: "3", displayName: "Kabir", rollNumber: "3" },
  ];

  const summary = summarizeAttendance(students, { 1: true, 3: true });
  assert.equal(summary.total, 3);
  assert.equal(summary.presentCount, 2);
  assert.equal(summary.absentCount, 1);
  assert.deepEqual(summary.absentStudents, [students[1]]);
});
