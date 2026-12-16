import assert from "node:assert/strict";
import { test } from "node:test";
import { createSchoolUser } from "../src/modules/admin/admin.service.js";

const input = {
  schoolId: 10,
  actorUserId: 20,
  email: "new.teacher@example.test",
  fullName: "Synthetic Teacher",
  password: "synthetic-password",
  role: "teacher",
  employeeCode: "SYN-TEACHER-1",
};

test("Auth signup failure is recorded without storing the submitted password", async () => {
  const databaseCalls = [];
  const result = await createSchoolUser(input, {
    randomUUID: () => "00000000-0000-4000-8000-000000000001",
    query: async (sql, params) => { databaseCalls.push({ sql, params }); return { rowCount: 1, rows: [] }; },
    signUp: async (_url, options) => {
      assert.equal(JSON.parse(options.body).password, input.password);
      return { ok: false, status: 422 };
    },
  }).then(() => assert.fail("Expected Auth signup failure"), (failure) => failure);
  assert.equal(result.statusCode, 409);
  assert.ok(databaseCalls.some(({ params }) => params.includes("auth_signup_rejected")));
  assert.ok(databaseCalls.every(({ params }) => !params.includes(input.password)));
});

test("DB linking failure leaves the known Auth identity in recovery without deleting it", async () => {
  const databaseCalls = [];
  const error = await createSchoolUser(input, {
    randomUUID: () => "00000000-0000-4000-8000-000000000002",
    query: async (sql, params) => { databaseCalls.push({ sql, params }); return { rowCount: 1, rows: [] }; },
    signUp: async () => ({ ok: true, json: async () => ({ user: { id: "neon-auth-synthetic-id" } }) }),
    withTransaction: async () => { throw Object.assign(new Error("synthetic database failure"), { code: "23505" }); },
  }).then(() => assert.fail("Expected school account linking failure"), (failure) => failure);
  assert.equal(error.statusCode, 502);
  assert.equal(error.code, "AUTH_RECOVERY_REQUIRED");
  assert.ok(databaseCalls.some(({ params }) => params.includes("auth_created")));
  assert.ok(databaseCalls.some(({ params }) => params.includes("recovery_required")));
  assert.ok(databaseCalls.every(({ sql }) => !/^\s*DELETE\b/i.test(sql)));
  assert.ok(databaseCalls.every(({ params }) => !params.includes(input.password)));
});
