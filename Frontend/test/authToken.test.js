import assert from "node:assert/strict";
import { test } from "node:test";
import { apiRequest } from "../src/api/client.js";

test("rejects 200 non-JSON responses instead of returning null silently", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response("<!DOCTYPE html><html></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });

  try {
    await assert.rejects(
      () => apiRequest("/api/v1/auth/me", { token: "jwt" }),
      (error) => error.code === "INVALID_API_RESPONSE"
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
