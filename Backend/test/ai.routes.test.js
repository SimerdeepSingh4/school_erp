import assert from "node:assert/strict";
import http from "node:http";
import { after, afterEach, before, test } from "node:test";
import express from "express";
import { createMongoAIRouter } from "../src/routes/ai.routes.js";
import { normalizeAIProviderError, BILLING_UNAVAILABLE_MESSAGE } from "../src/services/ai/aiErrorHandler.js";
import { resetAIProviderForTests, setAIProviderForTests } from "../src/services/ai/aiProvider.js";

let server;
let baseUrl;

function buildTestApp() {
  const app = express();
  app.use(express.json({ limit: "5mb" }));

  const requireAuth = (req, res, next) => {
    const roleHeader = req.headers["x-test-roles"];
    if (!roleHeader) {
      return res.status(401).json({ error: { code: "UNAUTHORIZED" } });
    }
    req.actor = {
      schoolId: req.headers["x-test-school"] || "sch-1",
      appUserId: req.headers["x-test-user"] || "usr-1",
      fullName: "Test User",
      roles: String(roleHeader).split(","),
    };
    return next();
  };

  app.use("/api/v1/ai", createMongoAIRouter({ requireAuth }));
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ error: { code: err.code || "ERROR", message: err.message } });
  });
  return app;
}

before(async () => {
  const app = buildTestApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterEach(() => {
  resetAIProviderForTests();
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("unauthenticated requests to AI routes return 401", async () => {
  const res = await fetch(`${baseUrl}/api/v1/ai/dashboard`);
  assert.equal(res.status, 401);
});

test("unauthorized roles receive 403 on restricted AI endpoints", async () => {
  const resDriver = await fetch(`${baseUrl}/api/v1/ai/dashboard`, {
    headers: { "x-test-roles": "driver" },
  });
  assert.equal(resDriver.status, 403);

  const resStudentSchool = await fetch(`${baseUrl}/api/v1/ai/school-assistant`, {
    method: "POST",
    headers: { "x-test-roles": "student", "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Total fees?" }),
  });
  assert.equal(resStudentSchool.status, 403);

  const resParentTeacher = await fetch(`${baseUrl}/api/v1/ai/teacher/lesson-plan`, {
    method: "POST",
    headers: { "x-test-roles": "parent", "content-type": "application/json" },
    body: JSON.stringify({ subject: "Science" }),
  });
  assert.equal(resParentTeacher.status, 403);

  const resTeacherSettings = await fetch(`${baseUrl}/api/v1/ai/settings`, {
    headers: { "x-test-roles": "teacher" },
  });
  assert.equal(resTeacherSettings.status, 403);

  const resPrincipalUsage = await fetch(`${baseUrl}/api/v1/ai/usage`, {
    headers: { "x-test-roles": "principal" },
  });
  assert.equal(resPrincipalUsage.status, 403);

  const resAccountsStudent = await fetch(`${baseUrl}/api/v1/ai/student/tutor`, {
    method: "POST",
    headers: { "x-test-roles": "accounts", "content-type": "application/json" },
    body: JSON.stringify({ prompt: "Help" }),
  });
  assert.equal(resAccountsStudent.status, 403);
});

test("teacher question paper validates positive totalMarks", async () => {
  const res = await fetch(`${baseUrl}/api/v1/ai/teacher/question-paper`, {
    method: "POST",
    headers: { "x-test-roles": "teacher", "content-type": "application/json" },
    body: JSON.stringify({ subject: "Science", totalMarks: 0 }),
  });
  assert.equal(res.status, 400);
});

test("OCR rejects unsupported file MIME types", async () => {
  const res = await fetch(`${baseUrl}/api/v1/ai/ocr`, {
    method: "POST",
    headers: { "x-test-roles": "admin", "content-type": "application/json" },
    body: JSON.stringify({
      documentType: "admission_form",
      fileName: "malware.exe",
      mimeType: "application/x-msdownload",
      rawText: "test",
    }),
  });
  assert.equal(res.status, 400);
});

test("normalizeAIProviderError handles missing key, billing/credits, invalid key, rate limit, and timeout", () => {
  const missing = normalizeAIProviderError({ code: "ai_key_missing" });
  assert.equal(missing.statusCode, 503);
  assert.equal(missing.code, "AI_KEY_MISSING");

  const billing = normalizeAIProviderError({ status: 429, code: "insufficient_quota", message: "You exceeded your current quota" });
  assert.equal(billing.statusCode, 503);
  assert.equal(billing.code, "AI_BILLING_UNAVAILABLE");
  assert.equal(billing.message, BILLING_UNAVAILABLE_MESSAGE);

  const invalidKey = normalizeAIProviderError({ status: 401, code: "invalid_api_key" });
  assert.equal(invalidKey.statusCode, 503);
  assert.equal(invalidKey.code, "AI_INVALID_KEY");

  const rateLimit = normalizeAIProviderError({ status: 429, code: "rate_limit_exceeded" });
  assert.equal(rateLimit.statusCode, 429);
  assert.equal(rateLimit.code, "AI_RATE_LIMITED");

  const timeout = normalizeAIProviderError({ name: "APIConnectionTimeoutError", message: "Request timed out" });
  assert.equal(timeout.statusCode, 504);
  assert.equal(timeout.code, "AI_TIMEOUT");

  const unsupported = normalizeAIProviderError({ status: 400, code: "model_not_found" });
  assert.equal(unsupported.code, "AI_UNSUPPORTED_MODEL");

  for (const error of [missing, billing, invalidKey, rateLimit, timeout, unsupported]) {
    assert.doesNotMatch(error.message, /gemini|openai|model|provider/i);
  }
});

test("mock provider override works for automated tests without exposing secrets", async () => {
  setAIProviderForTests({
    async generateCompletion({ model }) {
      return {
        provider: "openai",
        model,
        content: "Mocked explanation",
        usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
      };
    },
  });
  const { generateCompletion } = await import("../src/services/ai/aiProvider.js");
  const out = await generateCompletion({ messages: [{ role: "user", content: "hi" }] });
  assert.equal(out.content, "Mocked explanation");
  assert.equal(out.usage.totalTokens, 30);
});

test("toLangChainMessages converts roles and multimodal OCR blocks to LangChain message instances", async () => {
  const { SystemMessage, HumanMessage, AIMessage } = await import("@langchain/core/messages");
  const { toLangChainMessages } = await import("../src/services/ai/aiProvider.js");

  const msgs = toLangChainMessages([
    { role: "system", content: "Be concise." },
    { role: "user", content: "Hello" },
    { role: "assistant", content: "Hi there!" },
    { role: "user", content: [{ type: "text", text: "Read this" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] },
  ]);

  assert.equal(msgs.length, 4);
  assert.ok(msgs[0] instanceof SystemMessage);
  assert.ok(msgs[1] instanceof HumanMessage);
  assert.ok(msgs[2] instanceof AIMessage);
  assert.ok(msgs[3] instanceof HumanMessage);
  assert.equal(msgs[3].content.length, 2);
});
