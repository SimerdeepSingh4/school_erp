import test from "node:test";
import assert from "node:assert/strict";
import { checkConflicts, patternOf, schemeOf, scoreFor, settingsOf } from "../src/modules/exams/rules.js";

test("a simple test requires neither components nor scheduling", () => {
  const config = settingsOf({ name: "Quiz", classIds: ["primary"], pattern: { mode: "single", max: 20, pass: 7 },
    overrides: [], rooms: true, duties: true });
  assert.equal(config.cards || config.rooms || config.duties || config.schedule, false);
  assert.deepEqual(scoreFor(config.pattern, { marksObtained: 0 }, false), { marksObtained: 0 });
  assert.throws(() => scoreFor(config.pattern, { marksObtained: "" }, false));
  assert.throws(() => scoreFor(config.pattern, { marksObtained: 21 }, false));
});

test("component totals use per-part bounds and grade-only marks have no numerical value", () => {
  const pattern = patternOf({ mode: "parts", parts: [{ name: "Theory", max: 70 }, { name: "Practical", max: 30 }], pass: 40 });
  assert.equal(pattern.max, 100);
  assert.equal(scoreFor(pattern, { scores: [50.1, 20.2] }, false).marksObtained, 70.3);
  assert.throws(() => scoreFor(pattern, { scores: [20, 31] }, false));
  assert.throws(() => scoreFor(pattern, { scores: [50] }, false));
  const grades = patternOf({ mode: "grade", grades: ["Good", "Excellent"] });
  assert.equal(scoreFor(grades, { gradeValue: "Good" }, false).marksObtained, null);
  assert.throws(() => scoreFor(grades, { gradeValue: "D" }, false));
  assert.equal(scoreFor(grades, {}, true).gradeValue, null);
});

test("overlapping bookings and leave days block publication, adjacent periods are allowed", () => {
  const slot = { date: "2026-12-18", start: "09:00", end: "10:00" };
  for (const field of ["sectionId", "roomId", "invigilatorId"]) {
    const row = { ...slot, [field]: "resource" };
    assert.throws(() => checkConflicts([row], [{ ...row }]), { code: "EXAM_CONFLICT" });
    checkConflicts([row, { ...row, start: "10:00", end: "11:00" }]);
  }
  assert.throws(() => checkConflicts([{ ...slot, sectionId: "A" }, { date: slot.date, sectionId: "A", kind: "Holiday" }]));
});

test("annual shares ignore supplied percentages and use full precision", () => {
  const make = n => schemeOf({ name: "Junior", items: Array.from({ length: n }, (_, i) => ({ templateId: String(i), month: 5, weight: 90 })) });
  for (const n of [1, 2, 3, 4, 7]) assert.ok(make(n).items.every(i => i.weight === 100 / n));
  assert.throws(() => make(0));
});

test("periodic tests store raw marks for editing and scale the term contribution once", () => {
  const pattern = patternOf({ mode: "parts", pass: 33, parts: [
    { name: "Written", max: 80 }, { name: "PT", max: 10, rawMax: 40 }, { name: "Activities", max: 10 },
  ] });
  const result = scoreFor(pattern, { scores: [70, 31, 9] }, false);
  assert.deepEqual(result.rawScores, [70,31,9]);
  assert.deepEqual(result.scores, [70,7.75,9]);
  assert.equal(result.marksObtained, 86.75);
  assert.throws(() => scoreFor(pattern, { scores: [70,41,9] }, false));
  assert.throws(() => scoreFor(pattern, { scores: [70,"",9] }, false));
  assert.equal(scoreFor(pattern, { scores: [70,0,9] }, false).marksObtained, 79);
});
