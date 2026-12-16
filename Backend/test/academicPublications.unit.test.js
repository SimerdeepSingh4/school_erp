import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { test } from "node:test";
import { validateAcademicPublicationPayload } from "../src/modules/academics/academics.service.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/modules/academics");

test("academic publication payload accepts a dated section homework draft", () => {
  const result = validateAcademicPublicationPayload({
    type: "homework", audienceType: "section", academicSessionId: "3", classId: "5", sectionId: "9",
    title: "Read chapter 2", body: "Complete questions 1 through 4.", publicationDate: "2026-12-15", dueDate: "2026-12-18",
  });
  assert.deepEqual({ type: result.type, audienceType: result.audienceType, classId: result.classId, sectionId: result.sectionId }, {
    type: "homework", audienceType: "section", classId: "5", sectionId: "9",
  });
});

test("academic publication payload rejects unsupported and invalid audience/date inputs", () => {
  assert.throws(() => validateAcademicPublicationPayload({
    type: "notice", audienceType: "school", academicSessionId: "3", classId: "5", title: "", body: "x",
    publicationDate: "2026-02-30",
  }), (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR");
});

test("student list and detail queries enforce published status, school scope, linked identity and dated placement audience", async () => {
  const service = await fs.readFile(path.join(root, "academics.service.js"), "utf8");
  assert.match(service, /ap\.school_id = \$1 AND ap\.status = 'published'/);
  assert.match(service, /FROM student_account_links sal[\s\S]*?sal\.app_user_id = \$2/);
  assert.match(service, /rg\.role = 'student'/);
  assert.match(service, /rg\.role = 'teacher'/);
  assert.match(service, /JOIN student_enrolments e[\s\S]*?e\.academic_session_id = ap\.academic_session_id/);
  assert.match(service, /JOIN student_section_placements p[\s\S]*?p\.effective_from <= ap\.publication_date/);
  assert.doesNotMatch(service, /e\.academic_session_id = ap\.academic_session_id AND e\.class_id = ap\.class_id/);
  assert.match(service, /publication_date <= \(NOW\(\) AT TIME ZONE 'Asia\/Kolkata'\)::date/);
  assert.match(service, /PUBLICATION_NOT_FOUND/);
});

test("publication migration records immutable snapshots and scoped target references", async () => {
  const migration = await fs.readFile(path.resolve(root, "../../../migrations/016_homework_and_notices.sql"), "utf8");
  assert.match(migration, /FOREIGN KEY \(school_id, academic_session_id, class_id, section_id\)[\s\S]*?REFERENCES sections/);
  assert.match(migration, /FOREIGN KEY \(school_id, academic_session_id, class_id, subject_id\)[\s\S]*?REFERENCES class_subjects/);
  assert.match(migration, /UNIQUE \(school_id, publication_id, version\)/);
  assert.match(migration, /CHECK \(status IN \('draft', 'published'\)\)/);
});
