import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("assessment UI exposes admin result setup and teacher marks entry only", async () => {
  const workspace = await fs.readFile(path.join(root, "src/features/workspace/pages/WorkspacePage.jsx"), "utf8");
  const page = await fs.readFile(path.join(root, "src/features/assessment/ResultsPage.jsx"), "utf8");
  assert.match(workspace, /results: \{ label: "Results & marks"/);
  assert.match(page, /Create result/);
  assert.match(page, /Save draft/);
  assert.match(page, /Submit for review/);
  assert.match(page, /Results remain private/);
  assert.doesNotMatch(page, /Approve result|Publish result|Return for correction/);
});

test("assessment client exposes no student result API while release is disabled", async () => {
  const api = await fs.readFile(path.join(root, "src/api/assessment.api.js"), "utf8");
  assert.match(api, /\/admin\/results/);
  assert.match(api, /\/teacher\/tasks/);
  assert.doesNotMatch(api, /\/student\/results|\/publish|\/review/);
});
