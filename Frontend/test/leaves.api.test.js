import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  cancelStudentLeave,
  fetchLeaveRequests,
  fetchMyTeacherLeaves,
  fetchStudentLeaves,
  fetchTeacherLeaveInbox,
  reviewLeaveRequest,
  submitStudentLeave,
  submitTeacherLeave,
} from "../src/api/leaves.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("teacher leave API calls target /mine for submit and history", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ leaves: [], leave: { id: "lv-1" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchMyTeacherLeaves("t-token");
  await submitTeacherLeave("t-token", {
    startDate: "2026-12-24",
    endDate: "2026-12-24",
    leaveType: "medical",
    reason: "Fever",
    attachment: { fileName: "note.pdf", contentType: "application/pdf", contentBase64: "JVBERi0=" },
  });

  assert.equal(calls[0].url, "/api/v1/leaves/mine");
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[1].url, "/api/v1/leaves/mine");
  assert.equal(calls[1].method, "POST");
  assert.equal(JSON.parse(calls[1].body).leaveType, "medical");
  assert.equal(JSON.parse(calls[1].body).attachment.fileName, "note.pdf");
});

test("principal and class teacher review endpoints carry filters and remarks", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ leaves: [], leave: { id: "lv-2", status: "rejected" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchTeacherLeaveInbox("p-token");
  await fetchLeaveRequests("ct-token", { status: "pending", classId: "c1", sectionId: "s1" });
  await reviewLeaveRequest("ct-token", "lv-2", { status: "rejected", decisionNote: "Exam scheduled" });

  assert.equal(calls[0].url, "/api/v1/leaves/teacher-inbox");
  const inboxUrl = new URL(calls[1].url, "http://localhost");
  assert.equal(inboxUrl.pathname, "/api/v1/leaves");
  assert.equal(inboxUrl.searchParams.get("status"), "pending");
  assert.equal(inboxUrl.searchParams.get("classId"), "c1");
  assert.equal(inboxUrl.searchParams.get("sectionId"), "s1");
  assert.equal(calls[2].url, "/api/v1/leaves/lv-2");
  assert.equal(calls[2].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[2].body), { status: "rejected", decisionNote: "Exam scheduled" });
});

test("student leave API calls use /student/mine and cancel routes", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ leaves: [], leave: { id: "lv-3" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchStudentLeaves("s-token");
  await submitStudentLeave("s-token", {
    startDate: "2026-12-25",
    endDate: "2026-12-26",
    leaveType: "family",
    reason: "Family wedding",
  });
  await cancelStudentLeave("s-token", "lv-3");

  assert.equal(calls[0].url, "/api/v1/leaves/student/mine");
  assert.equal(calls[1].url, "/api/v1/leaves/student/mine");
  assert.equal(calls[1].method, "POST");
  assert.equal(calls[2].url, "/api/v1/leaves/student/lv-3/cancel");
  assert.equal(calls[2].method, "PATCH");
});
