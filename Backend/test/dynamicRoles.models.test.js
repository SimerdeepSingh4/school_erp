import test from "node:test";
import assert from "node:assert/strict";
import { RoleDefinition } from "../src/models/RoleDefinition.js";
import { RolePermission } from "../src/models/RolePermission.js";
import { UserRoleAssignment } from "../src/models/UserRoleAssignment.js";
import { RoleScopeAssignment } from "../src/models/RoleScopeAssignment.js";
import { RoleChangeAudit } from "../src/models/RoleChangeAudit.js";

test("dynamic role models expose the required records", () => {
  const definition = new RoleDefinition({ id: "role-1", schoolId: "school-1", key: "payroll_accountant", name: "Payroll Accountant", kind: "custom" });
  const permission = new RolePermission({ id: "permission-1", schoolId: "school-1", roleDefinitionId: "role-1", permission: "payroll.disburse" });
  const assignment = new UserRoleAssignment({ id: "assignment-1", schoolId: "school-1", appUserId: "user-1", roleDefinitionId: "role-1" });
  const scope = new RoleScopeAssignment({ id: "scope-1", schoolId: "school-1", userRoleAssignmentId: "assignment-1", scopeType: "school" });
  const audit = new RoleChangeAudit({ id: "audit-1", schoolId: "school-1", actorUserId: "admin-1", action: "role.assigned" });

  assert.equal(definition.collection.name, "role_definitions");
  assert.equal(permission.collection.name, "role_permissions");
  assert.equal(assignment.collection.name, "user_role_assignments");
  assert.equal(scope.collection.name, "role_scope_assignments");
  assert.equal(audit.collection.name, "role_change_audits");
  assert.equal(definition.validateSync(), undefined);
  assert.equal(permission.validateSync(), undefined);
  assert.equal(assignment.validateSync(), undefined);
  assert.equal(scope.validateSync(), undefined);
  assert.equal(audit.validateSync(), undefined);
});

test("role assignments default to immediately effective and are revocable", () => {
  const assignment = new UserRoleAssignment({ id: "assignment-1", schoolId: "school-1", appUserId: "user-1", roleDefinitionId: "role-1" });
  assert.equal(assignment.startsAt.getTime(), 0);
  assert.equal(assignment.endsAt, null);
  assert.equal(assignment.revokedAt, null);
});
