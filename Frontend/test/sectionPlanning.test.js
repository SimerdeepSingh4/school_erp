import assert from "node:assert/strict";
import { test } from "node:test";
import { buildClassSetupReview } from "../src/features/school-setup/sectionPlanning.js";
import { compareSchoolClasses, gradesForPreset, schoolGradePresetGroups } from "../src/features/school-setup/schoolGradePresets.js";

const class8 = { key: "8", name: "Class 8" };
const class9 = { key: "9", name: "Class 9" };
const class10 = { key: "10", name: "Class 10" };
const presets = schoolGradePresetGroups.flatMap((group) => group.presets);

const review = (overrides = {}) => buildClassSetupReview({
  grades: [class8],
  capacity: 60,
  sectionCount: 2,
  studentCounts: { 8: "125" },
  namingFormat: "letters",
  classes: [],
  sections: [],
  ...overrides,
});

test("shares the remainder across the first sections of each planned class", () => {
  const [eight, nine] = review({ grades: [class8, class9], studentCounts: { 8: "125", 9: "60" } });
  assert.equal(eight.name, "Class 8");
  assert.deepEqual(eight.sections.map(({ name, plannedStudentCount }) => [name, plannedStudentCount]), [
    ["A", 42], ["B", 42], ["C", 41],
  ]);
  assert.equal(nine.name, "Class 9");
  assert.deepEqual(nine.sections.map(({ plannedStudentCount }) => plannedStudentCount), [60]);
});

test("uses the selected capacity and creates classes without sections for blank or zero counts", () => {
  const [eight, nine, ten] = review({
    capacity: 40, grades: [class8, class9, class10], studentCounts: { 8: "81", 9: "0" },
  });
  assert.deepEqual(eight.sections.map(({ plannedStudentCount }) => plannedStudentCount), [27, 27, 27]);
  assert.deepEqual(nine.sections, []);
  assert.deepEqual(ten.sections, []);
  assert.ok(review({ capacity: 1, studentCounts: { 8: "101" } })[0].error);
});

test("expands the requested school ranges in grade order and includes Nursery when selected", () => {
  for (const [id, first, last, count] of [
    ["lkg-12", "LKG", "Class 12", 14],
    ["lkg-8", "LKG", "Class 8", 10],
    ["1-8", "Class 1", "Class 8", 8],
    ["6-12", "Class 6", "Class 12", 7],
  ]) {
    const preset = presets.find((option) => option.id === id);
    const grades = gradesForPreset(preset, false);
    assert.equal(grades[0].name, first);
    assert.equal(grades.at(-1).name, last);
    assert.equal(grades.length, count);
  }
  const kindergarten = presets.find(({ id }) => id === "lkg-ukg");
  assert.deepEqual(gradesForPreset(kindergarten, true).map(({ name }) => name), ["Nursery", "LKG", "UKG"]);
});

test("reuses matching kindergarten and numbered classes regardless of equivalent labels", () => {
  const preset = presets.find(({ id }) => id === "lkg-8");
  const classes = [{ id: "8", name: "Class VIII" }, { id: "2", name: "Sr. KG" }, { id: "1", name: "Junior KG" }];
  const rows = review({ grades: gradesForPreset(preset, false), classes });
  assert.equal(rows[0].classId, "1");
  assert.equal(rows[1].classId, "2");
  assert.equal(rows.at(-1).classId, "8");
  assert.deepEqual(classes.sort(compareSchoolClasses).map(({ id }) => id), ["1", "2", "8"]);
});

test("keeps existing sections intact in automatic mode and adds missing names in manual mode", () => {
  const existing = { classes: [{ id: "8", name: "Class 8" }], sections: [{ classId: "8", name: "A", capacity: 60 }] };
  assert.equal(review(existing)[0].sections, undefined);
  assert.deepEqual(review({ ...existing, studentCounts: null })[0].sections, [{ name: "B", sortOrder: 2 }]);
});
