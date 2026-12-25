import test from "node:test";
import assert from "node:assert/strict";
import { assertScope, authorize } from "../src/policy/authorize.js";
import { addExplicitPermissions, permissionsForRoles } from "../src/policy/permissions.js";

const actor = (overrides = {}) => ({
  appUserId: "usr-1",
  schoolId: "school-1",
  isActive: true,
  roles: ["accounts"],
  ...overrides,
});

test("legacy roles resolve to compatible permissions", async () => {
  await assert.doesNotReject(() => authorize(actor(), { permission: "fees.manage" }));
  await assert.rejects(
    () => authorize(actor(), { permission: "payroll.manage" }),
    (error) => error.code === "FORBIDDEN" && error.statusCode === 403,
  );
});

test("identity management keeps the existing admin and HR boundary", async () => {
  await assert.doesNotReject(() => authorize(actor({ roles: ["admin"] }), {
    permission: "identity.account.manage",
  }));
  await assert.doesNotReject(() => authorize(actor({ roles: ["hr"] }), {
    permission: "identity.account.manage",
  }));
  await assert.rejects(
    () => authorize(actor({ roles: ["teacher"] }), { permission: "identity.account.manage" }),
    (error) => error.code === "FORBIDDEN" && error.statusCode === 403,
  );
  await assert.doesNotReject(() => authorize(actor({ roles: ["admin"] }), {
    permission: "school.admin.manage",
  }));
  await assert.rejects(
    () => authorize(actor({ roles: ["hr"] }), { permission: "school.admin.manage" }),
    (error) => error.code === "FORBIDDEN" && error.statusCode === 403,
  );
});

test("authorization rejects records from another school", async () => {
  await assert.rejects(
    () => authorize(actor({ roles: ["admin"] }), {
      permission: "students.manage",
      resource: { schoolId: "school-2" },
    }),
    (error) => error.code === "FORBIDDEN" && error.statusCode === 403,
  );
});

test("explicit permissions and effective grants are supported", async () => {
  await assert.doesNotReject(() => authorize(actor({ roles: [], permissions: ["payroll.manage"] }), {
    permission: "payroll.manage",
  }));
  await assert.rejects(() => authorize(actor({
    roles: [],
    roleGrants: [{ permissions: ["payroll.manage"], startsAt: "2030-01-01T00:00:00.000Z" }],
  }), { permission: "payroll.manage", at: new Date("2029-01-01T00:00:00.000Z") }), /permission/i);
});

test("relationship and approval callbacks can deny an otherwise valid permission", async () => {
  await assert.rejects(
    () => authorize(actor({ roles: ["admin"] }), {
      permission: "students.manage",
      relationship: () => false,
    }),
    (error) => error.code === "FORBIDDEN",
  );
  await assert.rejects(
    () => authorize(actor({ roles: ["admin"] }), {
      permission: "students.manage",
      approval: () => false,
    }),
    (error) => error.code === "FORBIDDEN",
  );
});

test("portal permissions do not expose the staff student directory", () => {
  const studentPermissions = permissionsForRoles(["student"]);
  const parentPermissions = permissionsForRoles(["parent"]);
  assert.ok(studentPermissions.includes("portal.student"));
  assert.ok(parentPermissions.includes("portal.parent"));
  assert.equal(studentPermissions.includes("students.view"), false);
  assert.equal(parentPermissions.includes("students.view"), false);
});

test("custom small-school role permissions can be added without changing legacy roles", () => {
  const permissions = addExplicitPermissions(permissionsForRoles(["accounts"]), [
    "payroll.view_basic", "payroll.prepare", "payroll.disburse", "finance.post",
  ]);
  assert.ok(permissions.includes("fees.manage"));
  assert.ok(permissions.includes("payroll.prepare"));
  assert.ok(permissions.includes("payroll.disburse"));
  assert.equal(permissions.includes("payroll.view_sensitive"), false);
});

test("custom scopes restrict records while school-wide legacy roles remain compatible", async () => {
  const scoped = actor({ roles: ["custom_payroll"], scopes: { employee: ["staff-1"], payroll_period: ["2026-2027:04"] } });
  assert.doesNotThrow(() => assertScope(scoped, "employee", "staff-1"));
  assert.throws(() => assertScope(scoped, "employee", "staff-2"), /scope/i);
  assert.doesNotThrow(() => assertScope(scoped, "payroll_period", ["2026-2027", "2026-2027:04"]));
  await assert.rejects(
    () => authorize(scoped, { permission: "payroll.manage", scope: { type: "employee", id: "staff-2" } }),
    (error) => error.code === "FORBIDDEN" && error.statusCode === 403,
  );
  assert.doesNotThrow(() => assertScope(actor({ roles: ["accounts"], scopes: {} }), "section", "section-2"));
});
