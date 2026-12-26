import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  confirmOCRTask,
  createOCRTask,
  fetchAIAnalytics,
  fetchAIDashboard,
  fetchAIUsage,
  generateAIContent,
  generateTeacherTool,
  reviewEarlyWarning,
  scanEarlyWarnings,
  sendAIChat,
  sendParentAssistant,
  sendStudentAssistant,
  updateAISettings,
} from "../src/api/ai.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("AI dashboard, chat, teacher, student, parent, and content API helpers call expected endpoints", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchAIDashboard("tok");
  await sendAIChat("tok", { assistantType: "school", prompt: "Total students?" });
  await generateTeacherTool("tok", "lesson-plan", { subject: "Science" });
  await sendStudentAssistant("tok", "tutor", { prompt: "Explain photosynthesis" });
  await sendParentAssistant("tok", { prompt: "Child attendance?", studentId: "st-1" });
  await generateAIContent("tok", { contentType: "Holiday Notice" });

  assert.equal(calls[0].url, "/api/v1/ai/dashboard");
  assert.equal(calls[1].url, "/api/v1/ai/chat");
  assert.equal(calls[2].url, "/api/v1/ai/teacher/lesson-plan");
  assert.equal(calls[3].url, "/api/v1/ai/student/tutor");
  assert.equal(calls[4].url, "/api/v1/ai/parent/assistant");
  assert.equal(calls[5].url, "/api/v1/ai/content/generate");
});

test("AI OCR, early warning, analytics, usage, and settings helpers target expected routes", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await createOCRTask("tok", { documentType: "admission_form", rawText: "Name: Aarav" });
  await confirmOCRTask("tok", "ocr-1", { name: "Aarav" });
  await scanEarlyWarnings("tok");
  await reviewEarlyWarning("tok", "ew-1", { status: "resolved" });
  await fetchAIAnalytics("tok");
  await fetchAIUsage("tok");
  await updateAISettings("tok", { aiEnabled: true });

  assert.equal(calls[0].url, "/api/v1/ai/ocr");
  assert.equal(calls[1].url, "/api/v1/ai/ocr/ocr-1/confirm");
  assert.equal(calls[2].url, "/api/v1/ai/early-warning/scan");
  assert.equal(calls[3].url, "/api/v1/ai/early-warning/ew-1/review");
  assert.equal(calls[3].method, "PATCH");
  assert.equal(calls[4].url, "/api/v1/ai/analytics");
  assert.equal(calls[5].url, "/api/v1/ai/usage");
  assert.equal(calls[6].url, "/api/v1/ai/settings");
  assert.equal(calls[6].method, "PATCH");
});
