import test from "node:test";
import assert from "node:assert/strict";
import { suggestSplit, termPattern, splits } from "../src/features/assessment/termPatterns.js";
import { annualResults } from "../src/features/assessment/annualResults.js";

test("suggestions use class and subject together", () => {
  for (const [name, subject, expected] of [
    ["Grade 5", "Math", "primary"], ["VI", "Science", "core"], ["Class 8", "Computer Applications", "skill"],
    ["9th", "IT", "lab"], ["Class XI", "Physics", "lab"], ["11", "English", "core"],
  ]) assert.equal(suggestSplit({ name }, subject), expected);
});

test("all splits total 100 with either periodic test variant", () => {
  for (const split of Object.keys(splits)) for (const pt of [5,10]) for (const written of [50,55,60]) {
    const { parts } = termPattern(split, { pt, written });
    assert.equal(parts.reduce((total, part) => total + part.max, 0), 100);
  }
});

test("three terms contribute equally and mismatched plans cannot finalize", () => {
  const expectedTemplates = ["a","b","c"];
  const exams = expectedTemplates.map((templateId,i) => ({ templateId, expectedTemplates, weight: 100 / 3,
    expectedPapers: 1, marks: [{ maximumMarks: 100, marksObtained: [90,70,80][i] }] }));
  assert.equal(annualResults(exams)[0].score, "80.00");
  exams[0].templateId = "d";
  assert.equal(annualResults(exams)[0].score, null);
});
