import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations");
const read = (name) => fs.readFile(path.join(root, name), "utf8");

test("migration sequence orders composite key dependencies before attendance", async () => {
  const names = (await fs.readdir(root)).filter((name) => name.endsWith(".sql")).sort();
  const academicMigrationOrder = [
    "013_student_placements.sql",
    "014_attendance.sql",
    "015_attendance_portal_access.sql",
    "016_homework_and_notices.sql",
    "017_timetable_and_lessons.sql",
    "018_syllabus_and_lesson_materials.sql",
    "019_assessment_results.sql",
  ];
  const academicMigrationPositions = academicMigrationOrder.map((name) => names.indexOf(name));
  assert.ok(academicMigrationPositions.every((position, index) => position >= 0 && (!index || position > academicMigrationPositions[index - 1])));
  assert.equal(names.at(-1), "025_sync_student_section_placements.sql");
  const m010 = await read("010_admissions_and_students.sql");
  const m011 = await read("011_admissions_workflow.sql");
  const m012 = await read("012_admissions_legacy_compat.sql");
  const m013 = await read("013_student_placements.sql");
  const m014 = await read("014_attendance.sql");
  assert.match(m010, /uq_admission_applications_school_id_id[\s\S]*?ON admission_applications \(school_id, id\)/);
  assert.match(m011, /uq_admission_applications_school_id_id/);
  assert.match(m013, /student_enrolments \(school_id, id\)/);
  assert.match(m014, /attendance_registers \(school_id, id\)/);
  assert.match(m012, /CREATE|ALTER|UPDATE/i);
  assert.match(names.join("\n"), /016_homework_and_notices\.sql/);
  assert.match(names.join("\n"), /017_timetable_and_lessons\.sql/);
});

test("migration runner includes the failing migration filename and database error", async () => {
  const source = await fs.readFile(path.resolve(root, "../src/db/migrate.js"), "utf8");
  assert.match(source, /Migration \$\{file\} failed: \$\{detail\}/);
  assert.match(source, /error instanceof Error \? error\.message : String\(error\)/);
});

test("legacy-only admission and student columns are guarded before use", async () => {
  const sql = await read("011_admissions_workflow.sql");
  assert.match(sql, /column_name = 'previous_class'[\s\S]*?UPDATE admission_applications[\s\S]*?TRIM\(previous_class\)/);
  assert.match(sql, /SET applying_class = 'Unknown'[\s\S]*?ALTER COLUMN applying_class SET NOT NULL/);
  assert.match(sql, /column_name = 'email'[\s\S]*?UPDATE students SET guardian_email = email/);
  assert.match(sql, /column_name = 'phone'[\s\S]*?UPDATE students SET guardian_phone = phone[\s\S]*?SET guardian_phone = 'Phone unavailable'/);
  assert.match(sql, /has_first_name AND has_last_name/);
  assert.match(sql, /ELSIF has_first_name/);
  assert.match(sql, /ELSIF has_last_name/);
  assert.doesNotMatch(sql, /ALTER COLUMN application_id SET NOT NULL/);
});

test("attendance migration declares scoped integrity constraints and nullable-column deletes", async () => {
  const m011 = await read("011_admissions_workflow.sql");
  const m013 = await read("013_student_placements.sql");
  const m014 = await read("014_attendance.sql");
  assert.match(m011, /ON DELETE SET NULL \(approved_by\)/);
  assert.match(m013, /FOREIGN KEY \(school_id, enrolment_id, academic_session_id\)[\s\S]*?REFERENCES student_enrolments \(school_id, id, academic_session_id\)/);
  assert.doesNotMatch(m013, /FOREIGN KEY \(school_id, enrolment_id, academic_session_id, class_id, section_id\)/);
  assert.match(m014, /FOREIGN KEY \(school_id, register_id, academic_session_id, class_id, section_id\)[\s\S]*?REFERENCES attendance_registers/);
  assert.match(m014, /FOREIGN KEY \(school_id, enrolment_id, academic_session_id\)[\s\S]*?REFERENCES student_enrolments \(school_id, id, academic_session_id\)/);
  assert.match(m014, /FOREIGN KEY \(school_id, placement_id, enrolment_id, academic_session_id, class_id, section_id\)[\s\S]*?REFERENCES student_section_placements/);
  assert.match(m014, /FOREIGN KEY \(school_id, attendance_record_id, register_id, enrolment_id\)[\s\S]*?REFERENCES attendance_records/);
  assert.match(m014, /ON DELETE SET NULL \(revoked_by\)/);
});

test("portal link migration scopes identities and requires verification", async () => {
  const sql = await read("015_attendance_portal_access.sql");
  assert.match(sql, /CHECK \(role IN \([^)]*'parent', 'student'\)\)/);
  assert.match(sql, /FOREIGN KEY \(school_id, guardian_app_user_id\)[\s\S]*?REFERENCES app_users\(school_id, id\)/);
  assert.match(sql, /FOREIGN KEY \(school_id, student_id\)[\s\S]*?REFERENCES students\(school_id, id\)/);
  assert.match(sql, /BEFORE INSERT OR UPDATE ON guardian_student_links/);
  assert.match(sql, /BEFORE INSERT OR UPDATE ON student_account_links/);
});

test("academic documents reference scoped private objects and retain syllabus versions", async () => {
  const sql = await read("018_syllabus_and_lesson_materials.sql");
  assert.match(sql, /UNIQUE \(school_id, teacher_assignment_id\)/);
  assert.match(sql, /UNIQUE \(school_id, syllabus_id, version\)/);
  assert.match(sql, /FOREIGN KEY \(school_id, stored_object_id\)[\s\S]*?REFERENCES stored_objects \(school_id, id\)/);
  assert.match(sql, /FOREIGN KEY \(school_id, lesson_plan_id\)[\s\S]*?REFERENCES teacher_lesson_plans/);
  assert.match(sql, /content_type = 'application\/pdf'/);
});

test("merged role constraints preserve portal, department, and recovery roles", async () => {
  const sql = await read("024_user_role_constraints.sql");
  assert.match(sql, /'parent', 'student', 'principal', 'registrar', 'librarian'/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS roles TEXT\[\]/);
  assert.match(sql, /ALTER COLUMN role DROP NOT NULL/);
});

test("assessment migration scopes marks to results, subjects, enrolments, and placements", async () => {
  const sql = await read("019_assessment_results.sql");
  assert.match(sql, /review_status TEXT NOT NULL DEFAULT 'disabled' CHECK \(review_status = 'disabled'\)/);
  assert.match(sql, /publication_status TEXT NOT NULL DEFAULT 'disabled' CHECK \(publication_status = 'disabled'\)/);
  assert.match(sql, /FOREIGN KEY \(school_id, teacher_assignment_id, academic_session_id, class_id, section_id, subject_id\)/);
  assert.match(sql, /FOREIGN KEY \(school_id, placement_id, enrolment_id\)[\s\S]*?REFERENCES student_section_placements/);
  assert.match(sql, /status IN \('missing', 'marked', 'absent'\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS assessment_mark_history/);
});
