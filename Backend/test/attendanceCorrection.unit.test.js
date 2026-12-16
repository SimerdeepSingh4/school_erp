import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { correctAdminAttendance, validateAttendanceRows, validateDraftEntries } from "../src/modules/attendance/attendance.service.js";

const attendanceServicePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/modules/attendance/attendance.service.js");

test("attendance submission validates payload structure, IDs, statuses and duplicates", () => {
  assert.throws(() => validateAttendanceRows([{ enrolmentId: "2", status: "present" }, { enrolmentId: 2, status: "absent" }]),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR");
  assert.throws(() => validateAttendanceRows([null]),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR");
  assert.throws(() => validateAttendanceRows([{ enrolmentId: "2", status: "late" }]),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR");
});

test("attendance draft validates IDs and boolean values", () => {
  assert.deepEqual(validateDraftEntries({ "21": true, "22": false }), { "21": true, "22": false });
  assert.throws(() => validateDraftEntries({ "0": true }),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR");
  assert.throws(() => validateDraftEntries({ "21": "present" }),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR");
});

test("attendance authorization rechecks active class-teacher grant and current portal link in SQL", async () => {
  const service = await fs.readFile(attendanceServicePath, "utf8");
  assert.match(service, /role_grants rg[\s\S]*?rg\.role = 'teacher'/);
  assert.match(service, /SELECT si\.id::text AS id[\s\S]*?FROM staff_identities si/);
  assert.match(service, /SELECT ta\.id::text AS id[\s\S]*?FROM teacher_assignments ta/);
  assert.match(service, /\$5 = 'student' AND EXISTS \([\s\S]*?l\.student_id = e\.student_id/);
  assert.match(service, /\$5 = 'parent' AND EXISTS \([\s\S]*?l\.is_verified = TRUE/);
  assert.match(service, /student_section_placements p[\s\S]*?effective_from <= \$4::date/);
});

test("Admin attendance correction rejects duplicate enrolments before opening a transaction", async () => {
  await assert.rejects(
    correctAdminAttendance({
      schoolId: 1,
      appUserId: 2,
      registerId: 3,
      reason: "Correcting a data entry error",
      updates: [
        { enrolmentId: "41", status: "present" },
        { enrolmentId: 41, status: "absent" },
      ],
    }),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR",
  );
});

test("Admin attendance correction rejects malformed enrolment IDs before opening a transaction", async () => {
  await assert.rejects(
    correctAdminAttendance({
      schoolId: 1,
      appUserId: 2,
      registerId: 3,
      reason: "Correcting a data entry error",
      updates: [{ enrolmentId: "0", status: "present" }],
    }),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR",
  );
});
