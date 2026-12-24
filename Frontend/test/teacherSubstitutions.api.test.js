import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchTeacherSubstitutions } from "../src/api/timetable.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("fetchTeacherSubstitutions calls /api/v1/timetable/teacher/substitutions with session filter", async () => {
  let requestedUrl = "";
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return new Response(JSON.stringify({ substitutions: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchTeacherSubstitutions("t-token", "sess-1");
  const url = new URL(requestedUrl, "http://localhost");
  assert.equal(url.pathname, "/api/v1/timetable/teacher/substitutions");
  assert.equal(url.searchParams.get("academicSessionId"), "sess-1");

  await fetchTeacherSubstitutions("t-token");
  const urlAll = new URL(requestedUrl, "http://localhost");
  assert.equal(urlAll.pathname, "/api/v1/timetable/teacher/substitutions");
  assert.equal(urlAll.searchParams.get("academicSessionId"), null);
});
