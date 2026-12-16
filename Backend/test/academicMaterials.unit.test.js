import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { validateAcademicPdf } from "../src/modules/timetable/materials.service.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFile(path.join(root, file), "utf8");

function pdfBytes() {
  return Buffer.from("%PDF-1.7\nsynthetic test document\n%%EOF\n");
}

test("syllabus and lesson materials accept bounded PDF content only", () => {
  assert.equal(validateAcademicPdf({ bytes: pdfBytes(), contentType: "application/pdf", fileName: "syllabus.pdf" }), "syllabus.pdf");
  for (const input of [
    { bytes: Buffer.from("not a PDF"), contentType: "application/pdf", fileName: "bad.pdf" },
    { bytes: pdfBytes(), contentType: "text/plain", fileName: "bad.pdf" },
    { bytes: Buffer.alloc(0), contentType: "application/pdf", fileName: "empty.pdf" },
  ]) {
    assert.throws(() => validateAcademicPdf(input), (error) => error.statusCode >= 400);
  }
  assert.equal(validateAcademicPdf({ bytes: pdfBytes(), contentType: "application/pdf", fileName: "../unsafe.pdf" }), ".._unsafe.pdf");
  assert.throws(() => validateAcademicPdf({ bytes: Buffer.alloc(10 * 1024 * 1024 + 1), contentType: "application/pdf", fileName: "large.pdf" }),
    (error) => error.statusCode === 413);
});

test("syllabus history is per school and assignment and records each replacement", async () => {
  const sql = await read("migrations/018_syllabus_and_lesson_materials.sql");
  assert.match(sql, /UNIQUE \(school_id, teacher_assignment_id\)/);
  assert.match(sql, /UNIQUE \(school_id, syllabus_id, version\)/);
  assert.match(sql, /is_active BOOLEAN NOT NULL DEFAULT TRUE/);
  assert.match(sql, /managed_by BIGINT/);
  assert.match(sql, /FOREIGN KEY \(school_id, stored_object_id\)[\s\S]*?REFERENCES stored_objects \(school_id, id\)/);
  const service = await read("src/modules/timetable/materials.service.js");
  assert.match(service, /current_version = \$1/);
  assert.match(service, /INSERT INTO teacher_syllabus_versions/);
  assert.match(service, /WHERE ta\.school_id = \$1 AND si\.app_user_id = \$2 AND ta\.id = \$3 AND ta\.is_active/);
});

test("student document access resolves linked identity, active placement and school scope on each download", async () => {
  const service = await read("src/modules/timetable/materials.service.js");
  assert.match(service, /FROM student_account_links sal[\s\S]*?sal\.school_id = ta\.school_id AND sal\.app_user_id = \$4/);
  assert.match(service, /e\.status = 'active'/);
  assert.match(service, /p\.effective_from <= \(NOW\(\) AT TIME ZONE 'Asia\/Kolkata'\)::date/);
  assert.match(service, /p\.class_id = ta\.class_id AND p\.section_id = ta\.section_id/);
  assert.match(service, /so\.audience = 'private' AND NOT so\.published/);
  assert.doesNotMatch(service, /getPresignedObjectUrl/);
  assert.match(service, /await downloadObject\(result\.rows\[0\]\.objectKey\)/);
});

test("lesson materials stay attached to owned lesson plans and current student placement", async () => {
  const service = await read("src/modules/timetable/materials.service.js");
  const migration = await read("migrations/018_syllabus_and_lesson_materials.sql");
  assert.match(service, /lp\.owner_app_user_id = \$3 AND si\.app_user_id = \$3/);
  assert.match(migration, /FOREIGN KEY \(school_id, lesson_plan_id\)[\s\S]*?REFERENCES teacher_lesson_plans/);
  assert.match(service, /JOIN teacher_lesson_plans lp[\s\S]*?lp\.class_id = p\.class_id AND lp\.section_id = p\.section_id/);
});
