import test from "node:test";
import assert from "node:assert/strict";
import { annualResults } from "../src/features/assessment/annualResults.js";

test("annual totals require complete, distinct releases in the same scheme and session", () => {
  const first = { templateId: "a", sessionId: "s", schemeId: "junior", weight: 50, expectedPapers: 1,
    marks: [{ maximumMarks: 20, marksObtained: 15 }] };
  const last = { ...first, templateId: "b", marks: [{ maximumMarks: 100, marksObtained: 80 }] };
  assert.equal(annualResults([first, last])[0].score, "77.50");
  for (const patch of [{ templateId: "a" }, { sessionId: "new" }, { schemeId: "other" }, { expectedPapers: 2 }]) {
    assert.ok(annualResults([first, { ...last, ...patch }]).every(group => group.score === null));
  }
  assert.equal(annualResults([first, { ...last, marks: [{ maximumMarks: 100, isAbsent: true }] }])[0].score, "37.50");
});
