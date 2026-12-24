import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  createClassTeacherPtm,
  createStudentRemark,
  fetchClassTeacherFollowUps,
  fetchClassTeacherStudents,
  fetchParentMessages,
  fetchStudentQuickView,
  respondParentPtm,
  sendParentMessage,
} from "../src/api/classTeacher.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("class-teacher API adapters call expected endpoints and payloads", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ students: [], ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchClassTeacherStudents("t-tok", { academicSessionId: "s1", sectionId: "sec1", q: "Ria" });
  await fetchStudentQuickView("t-tok", "stu-1");
  await createStudentRemark("t-tok", "stu-1", { category: "Achievement", title: "Math quiz", description: "1st place" });
  await sendParentMessage("t-tok", { studentId: "stu-1", category: "General Information", message: "Hello" });
  await createClassTeacherPtm("t-tok", { studentId: "stu-1", meetingDate: "2026-12-26", startTime: "10:00", endTime: "10:30" });
  await fetchClassTeacherFollowUps("t-tok");
  await fetchParentMessages("p-tok");
  await respondParentPtm("p-tok", "ptm-1", { action: "confirm", note: "Will attend" });

  assert.equal(calls[0].url, "/api/v1/class-teacher/students?academicSessionId=s1&sectionId=sec1&q=Ria");
  assert.equal(calls[1].url, "/api/v1/class-teacher/students/stu-1/quick-view");
  assert.equal(calls[2].url, "/api/v1/class-teacher/students/stu-1/remarks");
  assert.equal(calls[2].method, "POST");
  assert.equal(calls[3].url, "/api/v1/class-teacher/messages");
  assert.equal(calls[4].url, "/api/v1/class-teacher/ptm");
  assert.equal(calls[5].url, "/api/v1/class-teacher/follow-ups");
  assert.equal(calls[6].url, "/api/v1/parent/messages");
  assert.equal(calls[7].url, "/api/v1/parent/ptm/ptm-1");
  assert.equal(calls[7].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[7].body), { action: "confirm", note: "Will attend" });
});
