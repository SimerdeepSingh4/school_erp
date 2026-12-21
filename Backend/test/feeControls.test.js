import assert from "node:assert/strict";
import { test } from "node:test";
import { capabilities } from "../src/controllers/feePolicy.js";
import { checkDecision } from "../src/controllers/feeControls.js";

test("finance role defaults and additional grants preserve approval authority", () => {
  assert.deepEqual(capabilities(["principal"]), ["approve", "lock", "auditAll", "permissions"]);
  assert.deepEqual(capabilities(["admin"]), ["configure", "assign", "concession", "auditAll"]);
  assert.deepEqual(capabilities(["accounts"]), ["collect", "clear", "assign", "concession", "refund", "cancel"]);
  assert.deepEqual(capabilities(["teacher"], { teacher: ["collect"] }), []);
  const custom = capabilities(["admin"], { admin: ["collect", "approve", "lock"] });
  assert.ok(custom.includes("collect") && !custom.includes("approve") && !custom.includes("lock"));
});

test("financial decisions require independent approval and a separate refund processor", () => {
  const request = { kind: "refund", status: "pending", requestedBy: "maker" };
  const both = capabilities(["accounts", "principal"]);
  assert.throws(() => checkDecision(request, "approve", "maker", both));
  assert.throws(() => checkDecision(request, "process", "maker", both));
  assert.throws(() => checkDecision(request, "approve", "other", capabilities(["admin"])));
  checkDecision(request, "approve", "reviewer", both);
  const approved = { ...request, status: "approved", reviewedBy: "reviewer" };
  assert.throws(() => checkDecision(approved, "process", "reviewer", both));
  assert.throws(() => checkDecision(approved, "approve", "another", both));
  checkDecision(approved, "process", "maker", capabilities(["accounts"]));
  assert.throws(() => checkDecision({ ...approved, status: "completed" }, "process", "maker", both));
});
