import test from "node:test";
import assert from "node:assert/strict";
import { buildSeatingPlan, interleaveByClass } from "../src/modules/exams/seating.js";

const makeStudents = (classId, className, count) =>
  Array.from({ length: count }, (_, i) => ({
    studentId: `${classId}-s${i + 1}`,
    admissionNumber: `ADM-${classId}-${i + 1}`,
    fullName: `Student ${classId} ${i + 1}`,
    classId,
    className,
    classOrder: Number(classId.replace("c", "")),
    sectionId: `${classId}-a`,
    sectionName: "A",
    rollNumber: String(i + 1),
  }));

test("interleaveByClass avoids placing students from the same class on adjacent seats", () => {
  const students = [
    ...makeStudents("c6", "Class 6", 6),
    ...makeStudents("c8", "Class 8", 6),
  ];
  const ordered = interleaveByClass(students);
  assert.equal(ordered.length, 12);
  for (let i = 1; i < ordered.length; i += 1) {
    assert.notEqual(ordered[i].classId, ordered[i - 1].classId);
  }
});

test("buildSeatingPlan splits across rooms, assigns bench labels, and records unplaced overflow", () => {
  const students = [
    ...makeStudents("c6", "Class 6", 5),
    ...makeStudents("c8", "Class 8", 5),
  ];
  const rooms = [
    { roomId: "r1", roomName: "Room 101", roomCode: "R-101", capacity: 4 },
    { roomId: "r2", roomName: "Room 102", roomCode: "R-102", capacity: 4 },
  ];
  const plan = buildSeatingPlan({ students, rooms, mode: "interleave", seatsPerBench: 2 });
  assert.equal(plan.assignments.length, 8);
  assert.equal(plan.unplaced.length, 2);
  assert.deepEqual(
    plan.assignments.filter((a) => a.roomId === "r1").map((a) => a.benchLabel),
    ["B1-A", "B1-B", "B2-A", "B2-B"],
  );
  const allIds = new Set([...plan.assignments, ...plan.unplaced].map((s) => s.studentId));
  assert.equal(allIds.size, 10);
});

test("buildSeatingPlan sequential mode orders by class/roll and supports 1 seat per bench", () => {
  const students = [
    ...makeStudents("c8", "Class 8", 2),
    ...makeStudents("c6", "Class 6", 2),
  ];
  const rooms = [{ roomId: "r1", roomName: "Hall", roomCode: "H1", capacity: 10 }];
  const plan = buildSeatingPlan({ students, rooms, mode: "sequential", seatsPerBench: 1 });
  assert.deepEqual(
    plan.assignments.map((a) => [a.benchLabel, a.studentId]),
    [
      ["S01", "c6-s1"],
      ["S02", "c6-s2"],
      ["S03", "c8-s1"],
      ["S04", "c8-s2"],
    ],
  );
});
