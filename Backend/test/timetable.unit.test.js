import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { validateTimetableEntry } from "../src/modules/timetable/timetable.service.js";

const servicePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/modules/timetable/timetable.service.js");

test("timetable entry validation preserves IDs and permits an optional room", () => {
  assert.deepEqual(validateTimetableEntry({
    teacherAssignmentId: "9007199254740993",
    roomId: "",
    dayOfWeek: "5",
    startsAt: "09:00",
    endsAt: "09:45",
  }), {
    teacherAssignmentId: "9007199254740993",
    roomId: null,
    dayOfWeek: 5,
    startsAt: "09:00",
    endsAt: "09:45",
  });
});

test("timetable entry validation rejects malformed IDs, weekdays and overlapping periods", () => {
  const valid = { teacherAssignmentId: "12", dayOfWeek: 1, startsAt: "09:00", endsAt: "09:45" };
  for (const payload of [
    { ...valid, teacherAssignmentId: "0" },
    { ...valid, roomId: "-2" },
    { ...valid, dayOfWeek: 8 },
    { ...valid, startsAt: "25:00" },
    { ...valid, endsAt: "09:00" },
  ]) {
    assert.throws(() => validateTimetableEntry(payload), (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR");
  }
});

test("timetable persistence rechecks school scope, interval conflicts and lesson ownership", async () => {
  const service = await fs.readFile(servicePath, "utf8");
  assert.match(service, /WHERE te\.school_id = \$1 AND te\.academic_session_id = \$2 AND te\.day_of_week = \$3/);
  assert.match(service, /te\.starts_at < \$6::time AND te\.ends_at > \$5::time/);
  assert.match(service, /WHERE school_id = \$1 AND id = \$2 AND owner_app_user_id = \$3 FOR UPDATE/);
  assert.match(service, /expectedVersion !== existing\.rows\[0\]\.version/);
  assert.match(service, /ts\.substitution_date = \(NOW\(\) AT TIME ZONE 'Asia\/Kolkata'\)::date/);
});
