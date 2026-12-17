import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  copyTimetableDay,
  copyTimetableWeek,
  moveTimetableEntry,
  timetableCompletion,
  timetableConflict,
} from "../src/features/timetable/timetableBuilder.js";
import {
  fetchTeacherWeeklyTimetable,
  fetchTeacherWeeklyTimetableContext,
  publishAdminWeeklyTimetable,
  publishTeacherWeeklyTimetable,
  saveAdminWeeklyDraft,
  saveTeacherWeeklyDraft,
} from "../src/api/timetable.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const firstEntry = {
  id: "one", sectionId: "section-a", dayOfWeek: 1, periodId: "p1",
  startsAt: "09:00", endsAt: "09:45", staffIdentityId: "teacher-a", roomId: "room-a", isActive: true,
};

test("move and drop logic rejects section, teacher, and room conflicts", () => {
  const other = { ...firstEntry, id: "two", sectionId: "section-b" };
  assert.equal(timetableConflict([firstEntry], { ...firstEntry, staffIdentityId: "teacher-b" }, { sectionId: "section-a" }).code, "SECTION_BOOKING_CONFLICT");
  assert.equal(timetableConflict([other], { ...firstEntry, sectionId: "section-a" }, { sectionId: "section-a" }).code, "TEACHER_BOOKING_CONFLICT");
  assert.equal(timetableConflict([{ ...other, staffIdentityId: "teacher-b" }], { ...firstEntry, staffIdentityId: "teacher-a" }, { sectionId: "section-a" }).code, "ROOM_BOOKING_CONFLICT");
  const moved = moveTimetableEntry([firstEntry], "one", { dayOfWeek: 2 }, { sectionId: "section-a" });
  assert.equal(moved.error, null);
  assert.equal(moved.entries[0].dayOfWeek, 2);
});

test("copy one day and a full class week produce independent draft entries", () => {
  const copyDay = copyTimetableDay([firstEntry], 1, 3, () => "day-copy");
  assert.equal(copyDay[1].dayOfWeek, 3);
  assert.equal(copyDay[1].id, "day-copy");
  assert.equal(copyDay[1].isDraft, true);
  const copyWeek = copyTimetableWeek([firstEntry], "section-b", () => "week-copy");
  assert.equal(copyWeek[0].sectionId, "section-b");
  assert.equal(copyWeek[0].id, "week-copy");
  assert.equal(copyWeek[0].isDraft, true);
});

test("completion reports filled and free periods", () => {
  assert.deepEqual(timetableCompletion([{ id: "p1" }, { id: "p2" }], [firstEntry]), {
    total: 12, assigned: 1, free: 11, percentage: 8,
  });
});

test("draft save and publish call their separate API actions", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { status: 200, ok: true, headers: { get: () => "application/json" }, json: async () => ({ ok: true }) };
  };
  const payload = { academicSessionId: "98", classId: "7", sectionId: "A", entries: [] };
  await saveAdminWeeklyDraft("token", payload);
  await publishAdminWeeklyTimetable("token", payload);
  assert.equal(calls[0].url, "/api/v1/timetable/admin/weekly/draft");
  assert.equal(calls[0].options.method, "PUT");
  assert.equal(JSON.parse(calls[0].options.body).sectionId, "A");
  assert.equal(calls[1].url, "/api/v1/timetable/admin/weekly/publish");
  assert.equal(calls[1].options.method, "POST");
});

test("Class Teacher timetable uses the scoped Mongo-backed timetable API routes", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { status: 200, ok: true, headers: { get: () => "application/json" }, json: async () => ({ ok: true }) };
  };
  const payload = { academicSessionId: "98", classId: "7", sectionId: "A", entries: [] };
  await fetchTeacherWeeklyTimetableContext("token", "98");
  await fetchTeacherWeeklyTimetable("token", "98", "A");
  await saveTeacherWeeklyDraft("token", payload);
  await publishTeacherWeeklyTimetable("token", payload);
  assert.equal(calls[0].url, "/api/v1/timetable/teacher/class-timetable/context?academicSessionId=98");
  assert.equal(calls[1].url, "/api/v1/timetable/teacher/class-timetable?academicSessionId=98&sectionId=A");
  assert.equal(calls[2].url, "/api/v1/timetable/teacher/class-timetable/draft");
  assert.equal(calls[2].options.method, "PUT");
  assert.equal(calls[3].url, "/api/v1/timetable/teacher/class-timetable/publish");
  assert.equal(calls[3].options.method, "POST");
});
