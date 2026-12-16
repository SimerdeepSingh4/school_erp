import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { validateMarksAgainstMaximum, validateMarksEntries, validateResultPayload } from "../src/modules/assessment/assessment.service.js";
import { hasAssessmentPermission, RESULTS_PUBLISH_PERMISSION, RESULTS_REVIEW_PERMISSION } from "../src/modules/assessment/assessment.permissions.js";

const sourcePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/modules/assessment/assessment.service.js");

test("result setup validates subject assignments and marks thresholds", () => {
  const payload = validateResultPayload({
    academicSessionId: "98", classId: "12", sectionId: "18", name: "Half Yearly", resultDate: "2026-12-16",
    subjects: [{ subjectId: "3", teacherAssignmentId: "9007199254740993", maximumMarks: "100", passingMarks: "33" }],
  });
  assert.equal(payload.subjects[0].teacherAssignmentId, "9007199254740993");
  for (const subject of [
    { subjectId: "3", teacherAssignmentId: "4", maximumMarks: 0, passingMarks: 0 },
    { subjectId: "3", teacherAssignmentId: "4", maximumMarks: 10, passingMarks: 11 },
  ]) {
    assert.throws(() => validateResultPayload({ name: "Unit Test", academicSessionId: "1", classId: "1", sectionId: "1", resultDate: "2026-12-16", subjects: [subject] }), (error) => error.statusCode === 400);
  }
});

test("marks distinguish zero, absent, and missing and reject invalid or duplicate inputs", () => {
  assert.deepEqual(validateMarksEntries([
    { enrolmentId: "1", status: "marked", marksObtained: 0 },
    { enrolmentId: "2", status: "absent" },
    { enrolmentId: "3", status: "missing" },
  ]).map(({ status, marksObtained }) => [status, marksObtained]), [["marked", 0], ["absent", null], ["missing", null]]);
  assert.throws(() => validateMarksEntries([{ enrolmentId: "1", status: "marked", marksObtained: -1 }]), (error) => error.statusCode === 400);
  assert.throws(() => validateMarksEntries([{ enrolmentId: "1", status: "marked", marksObtained: "" }]), (error) => error.statusCode === 400);
  assert.throws(() => validateMarksEntries([{ enrolmentId: "1", status: "absent" }, { enrolmentId: "1", status: "marked", marksObtained: 0 }]), (error) => error.statusCode === 400);
  assert.throws(() => validateMarksAgainstMaximum([{ enrolmentId: "1", status: "marked", marksObtained: 10.01 }], "10"), (error) => error.code === "MARKS_EXCEED_MAXIMUM");
});

test("teacher task reads and writes are bound to the authenticated assigned teacher", async () => {
  const source = await fs.readFile(sourcePath, "utf8");
  assert.match(source, /si\.app_user_id = \$2 AND si\.is_active AND ta\.is_active/);
  assert.match(source, /si\.app_user_id = \$3/);
  assert.match(source, /STUDENT_PLACEMENT_INVALID/);
  assert.match(source, /MARKS_EXCEED_MAXIMUM/);
  assert.match(source, /RESULT_MARKS_INCOMPLETE/);
  assert.match(source, /RESULT_SUBMITTED/);
});

test("result review, publication, and student result delivery remain inactive", async () => {
  const routesPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/modules/assessment/assessment.routes.js");
  const routes = await fs.readFile(routesPath, "utf8");
  assert.doesNotMatch(routes, /router\.(post|patch|put)\("\/(admin\/results\/.*(review|publish)|student)/);
  assert.match(routes, /results\.review and results\.publish/);
});

test("review and publish permissions are independent and role grants do not imply either", () => {
  assert.notEqual(RESULTS_REVIEW_PERMISSION, RESULTS_PUBLISH_PERMISSION);
  assert.equal(hasAssessmentPermission({ roles: ["admin"] }, RESULTS_REVIEW_PERMISSION), false);
  assert.equal(hasAssessmentPermission({ permissions: [RESULTS_REVIEW_PERMISSION] }, RESULTS_PUBLISH_PERMISSION), false);
  assert.equal(hasAssessmentPermission({ permissions: [RESULTS_PUBLISH_PERMISSION] }, RESULTS_REVIEW_PERMISSION), false);
});
