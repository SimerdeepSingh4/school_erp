import { withMongoTransaction, nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AdminConfig,
  AppUser,
  RoleChangeAudit,
  RoleDefinition,
  RoleGrant,
  RolePermission,
  RoleScopeAssignment,
  UserRoleAssignment,
} from "../models/index.js";
import {
  BUILT_IN_ROLE_KEYS,
  BUILT_IN_ROLE_LABELS,
  isKnownPermission,
  permissionsForRoles,
  POLICY_PERMISSION_CATALOG,
} from "../policy/permissions.js";

const SCOPE_TYPES = new Set(["school", "academic_session", "session", "class", "section", "subject", "department", "employee", "payroll_period", "own", "linked_children"]);
const SCOPELESS_TYPES = new Set(["school", "own", "linked_children"]);
const RESERVED_ROLE_KEYS = new Set(BUILT_IN_ROLE_KEYS);
const ADMIN_LOCKOUT_PERMISSIONS = ["school.admin.manage", "roles.manage"];

function text(value, field, max = 160) {
  const result = typeof value === "string" ? value.trim() : "";
  if (!result || result.length > max) throw new AppError(400, "VALIDATION_ERROR", `Enter a valid ${field}.`, [{ field, message: `Must be 1-${max} characters.` }]);
  return result;
}

function roleKey(value) {
  const key = String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (!key || key.length > 80) throw new AppError(400, "VALIDATION_ERROR", "Enter a valid role key.");
  return key;
}

function permissions(input) {
  if (!Array.isArray(input)) throw new AppError(400, "VALIDATION_ERROR", "Permissions must be an array.");
  const unique = [...new Set(input.map((value) => String(value).trim()).filter(Boolean))];
  if (unique.some((permission) => !isKnownPermission(permission))) {
    throw new AppError(400, "UNKNOWN_PERMISSION", "One or more permissions are not available.");
  }
  return unique;
}

function dates(body) {
  const startsAt = body?.startsAt ? new Date(body.startsAt) : new Date(0);
  const endsAt = body?.endsAt ? new Date(body.endsAt) : null;
  if (Number.isNaN(startsAt.getTime()) || (endsAt && Number.isNaN(endsAt.getTime())) || (endsAt && endsAt <= startsAt)) {
    throw new AppError(400, "VALIDATION_ERROR", "Role assignment dates are invalid.");
  }
  return { startsAt, endsAt };
}

function scopes(input, schoolId, createdBy) {
  if (input === undefined) return [];
  if (!Array.isArray(input)) throw new AppError(400, "VALIDATION_ERROR", "Scopes must be an array.");
  return input.map((item) => {
    const scopeType = String(item?.scopeType ?? "").trim();
    if (!SCOPE_TYPES.has(scopeType)) throw new AppError(400, "VALIDATION_ERROR", "Invalid role scope.");
    const scopeId = SCOPELESS_TYPES.has(scopeType)
      ? null
      : text(item?.scopeId, "scopeId", 120);
    const startsAt = item?.startsAt ? new Date(item.startsAt) : new Date(0);
    const endsAt = item?.endsAt ? new Date(item.endsAt) : null;
    if (Number.isNaN(startsAt.getTime()) || (endsAt && Number.isNaN(endsAt.getTime())) || (endsAt && endsAt <= startsAt)) {
      throw new AppError(400, "VALIDATION_ERROR", "Role scope dates are invalid.");
    }
    return { schoolId, scopeType, scopeId, startsAt, endsAt, createdBy };
  });
}

async function ensureBuiltInDefinitions(schoolId) {
  const existingKeys = new Set(
    (await RoleDefinition.find({ schoolId, kind: "built_in" }).select("key").lean()).map((row) => row.key),
  );
  const missing = BUILT_IN_ROLE_KEYS.filter((key) => !existingKeys.has(key));
  if (!missing.length) return;
  const now = new Date();
  await RoleDefinition.bulkWrite(missing.map((key) => ({
    updateOne: {
      filter: { schoolId, key },
      update: {
        $setOnInsert: {
          id: `builtin:${schoolId}:${key}`,
          schoolId,
          key,
          name: BUILT_IN_ROLE_LABELS[key] ?? key,
          description: "System-provided role template retained for compatibility.",
          kind: "built_in",
          isActive: true,
          permissionsConfigured: false,
          createdBy: null,
          updatedBy: null,
          createdAt: now,
          updatedAt: now,
        },
      },
      upsert: true,
    },
  })));
}

async function audit(session, actorUserId, schoolId, action, data) {
  await RoleChangeAudit.create([{
    id: await nextId("role_change_audits", session), schoolId, actorUserId, action,
    targetUserId: data.targetUserId ?? null, roleDefinitionId: data.roleDefinitionId ?? null,
    userRoleAssignmentId: data.userRoleAssignmentId ?? null, before: data.before ?? null, after: data.after ?? null,
  }], { session });
}

async function roleWithPermissions(schoolId, role, configuredRolePermissions = {}) {
  const rows = await RolePermission.find({ schoolId, roleDefinitionId: role.id }).sort({ permission: 1 }).lean();
  const storedPermissions = rows.map((row) => row.permission);
  const hasExplicitPermissions = role.kind === "custom" || role.permissionsConfigured === true || storedPermissions.length > 0;
  return {
    ...role,
    permissions: hasExplicitPermissions
      ? storedPermissions
      : permissionsForRoles([role.key], configuredRolePermissions),
  };
}

export async function listCustomRoles(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureBuiltInDefinitions(schoolId);
  const [roles, adminConfig] = await Promise.all([
    RoleDefinition.find({ schoolId }).sort({ kind: 1, name: 1 }).lean(),
    AdminConfig.findOne({ schoolId }).select("rolePermissions").lean(),
  ]);
  const configured = adminConfig?.rolePermissions ?? {};
  const result = await Promise.all(roles.map((role) => roleWithPermissions(schoolId, role, configured)));
  res.set("Cache-Control", "no-store").json({ roles: result, permissions: POLICY_PERMISSION_CATALOG });
}

export async function createCustomRole(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureBuiltInDefinitions(schoolId);
  const key = roleKey(req.body?.key || req.body?.name);
  if (RESERVED_ROLE_KEYS.has(key)) {
    throw new AppError(409, "ROLE_KEY_RESERVED", "This key belongs to a built-in role. Choose a different key.");
  }
  const name = text(req.body?.name, "name");
  const description = typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 500) : "";
  const selected = permissions(req.body?.permissions ?? []);
  const id = await nextId("role_definitions");
  await withMongoTransaction(async (session) => {
    if (await RoleDefinition.exists({ schoolId, key }).session(session)) throw new AppError(409, "ROLE_EXISTS", "A role with this key already exists.");
    await RoleDefinition.create([{ id, schoolId, key, name, description, kind: "custom", isActive: true, permissionsConfigured: true, createdBy: req.actor.appUserId, updatedBy: req.actor.appUserId }], { session });
    if (selected.length) {
      await RolePermission.insertMany(selected.map((permission) => ({ id: `${id}:${permission}`, schoolId, roleDefinitionId: id, permission, grantedBy: req.actor.appUserId })), { session });
    }
    await audit(session, req.actor.appUserId, schoolId, "role.created", { roleDefinitionId: id, after: { key, name, permissions: selected } });
  });
  res.status(201).json({ role: await roleWithPermissions(schoolId, await RoleDefinition.findOne({ schoolId, id }).lean()) });
}

export async function updateCustomRole(req, res) {
  const schoolId = req.actor.schoolId;
  const role = await RoleDefinition.findOne({ schoolId, id: req.params.roleId }).lean();
  if (!role) throw new AppError(404, "ROLE_NOT_FOUND", "Role not found.");
  const adminConfig = await AdminConfig.findOne({ schoolId }).select("rolePermissions").lean();
  const current = await roleWithPermissions(schoolId, role, adminConfig?.rolePermissions ?? {});
  const name = text(req.body?.name ?? role.name, "name");
  const description = typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 500) : role.description;
  let selected = req.body?.permissions === undefined ? current.permissions : permissions(req.body.permissions);
  if (role.kind === "built_in" && role.key === "admin" && req.body?.permissions !== undefined) {
    const missingRequired = ADMIN_LOCKOUT_PERMISSIONS.filter((permission) => !selected.includes(permission));
    if (missingRequired.length) {
      throw new AppError(400, "ADMIN_PERMISSION_REQUIRED", "School Administrator must keep admin and role management permissions.");
    }
  }
  await withMongoTransaction(async (session) => {
    await RoleDefinition.updateOne(
      { schoolId, id: role.id },
      { $set: { name, description, ...(req.body?.permissions !== undefined ? { permissionsConfigured: true } : {}), updatedBy: req.actor.appUserId, updatedAt: new Date() } },
      { session },
    );
    if (req.body?.permissions !== undefined) {
      await RolePermission.deleteMany({ schoolId, roleDefinitionId: role.id }, { session });
      if (selected.length) await RolePermission.insertMany(selected.map((permission) => ({ id: `${role.id}:${permission}`, schoolId, roleDefinitionId: role.id, permission, grantedBy: req.actor.appUserId })), { session });
    }
    await audit(session, req.actor.appUserId, schoolId, req.body?.permissions === undefined ? "role.updated" : "role.permission_changed", { roleDefinitionId: role.id, before: { name: role.name, description: role.description, permissions: current.permissions }, after: { name, description, permissions: selected } });
  });
  res.json({ role: await roleWithPermissions(schoolId, await RoleDefinition.findOne({ schoolId, id: role.id }).lean()) });
}

export async function listRoleAssignments(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureBuiltInDefinitions(schoolId);
  const [assignments, roles, users, scopes, allGrants] = await Promise.all([
    UserRoleAssignment.find({ schoolId }).sort({ createdAt: -1 }).lean(),
    RoleDefinition.find({ schoolId }).lean(),
    AppUser.find({ schoolId }).select("id fullName email isActive").sort({ fullName: 1 }).lean(),
    RoleScopeAssignment.find({ schoolId }).lean(),
    RoleGrant.find({ schoolId }).select("appUserId role").lean(),
  ]);
  const rolesByUser = new Map();
  const portalUserIds = new Set();
  for (const grant of allGrants) {
    if (grant.role === "student" || grant.role === "parent") portalUserIds.add(grant.appUserId);
    const list = rolesByUser.get(grant.appUserId) ?? [];
    list.push(grant.role);
    rolesByUser.set(grant.appUserId, list);
  }
  const roleMap = new Map(roles.map((role) => [role.id, role]));
  const userMap = new Map(users.map((user) => [user.id, { ...user, roles: (rolesByUser.get(user.id) ?? []).sort() }]));
  const staffUsers = users
    .filter((user) => !portalUserIds.has(user.id))
    .map((user) => userMap.get(user.id));
  // Only return custom role assignments so admins do not accidentally revoke
  // legacy built-in RoleGrant shadow rows from this panel.
  const customAssignments = assignments.filter((assignment) => {
    const role = roleMap.get(assignment.roleDefinitionId);
    return role?.kind === "custom" && !portalUserIds.has(assignment.appUserId);
  });
  const scopeMap = new Map();
  for (const scope of scopes) scopeMap.set(scope.userRoleAssignmentId, [...(scopeMap.get(scope.userRoleAssignmentId) ?? []), scope]);
  res.set("Cache-Control", "no-store").json({
    assignments: customAssignments.map((assignment) => ({
      ...assignment,
      role: roleMap.get(assignment.roleDefinitionId) ?? null,
      user: userMap.get(assignment.appUserId) ?? null,
      scopes: scopeMap.get(assignment.id) ?? [],
    })),
    users: staffUsers,
    roles,
  });
}

export async function assignCustomRole(req, res) {
  const schoolId = req.actor.schoolId;
  const appUserId = text(req.body?.appUserId, "appUserId", 120);
  if (appUserId === req.actor.appUserId) throw new AppError(403, "SELF_ROLE_ASSIGNMENT_FORBIDDEN", "Another administrator must assign roles to your account.");
  const role = await RoleDefinition.findOne({ schoolId, id: text(req.body?.roleDefinitionId, "roleDefinitionId", 120), kind: "custom", isActive: true }).lean();
  if (!role) throw new AppError(404, "ROLE_NOT_FOUND", "Custom role not found.");
  if (!await AppUser.exists({ schoolId, id: appUserId })) throw new AppError(404, "USER_NOT_FOUND", "User not found.");
  if (await RoleGrant.exists({ schoolId, appUserId, role: { $in: ["student", "parent"] } })) {
    throw new AppError(403, "PORTAL_ACCOUNT_ROLE_FORBIDDEN", "Student and parent portal accounts cannot receive custom staff roles.");
  }
  const { startsAt, endsAt } = dates(req.body);
  const scopeRows = scopes(req.body?.scopes, schoolId, req.actor.appUserId);
  const now = new Date();
  let assignmentId;
  await withMongoTransaction(async (session) => {
    const existing = await UserRoleAssignment.findOne({ schoolId, appUserId, roleDefinitionId: role.id }).session(session).lean();
    if (existing && !existing.revokedAt) {
      throw new AppError(409, "ROLE_ALREADY_ASSIGNED", "This role is already assigned to the user.");
    }
    if (existing) {
      assignmentId = existing.id;
      await UserRoleAssignment.updateOne(
        { schoolId, id: assignmentId },
        { $set: { grantedBy: req.actor.appUserId, startsAt, endsAt, revokedAt: null, revokedBy: null, updatedAt: now } },
        { session },
      );
      await RoleScopeAssignment.deleteMany({ schoolId, userRoleAssignmentId: assignmentId }, { session });
    } else {
      assignmentId = await nextId("user_role_assignments", session);
      await UserRoleAssignment.create([{ id: assignmentId, schoolId, appUserId, roleDefinitionId: role.id, grantedBy: req.actor.appUserId, startsAt, endsAt, createdAt: now, updatedAt: now }], { session });
    }
    if (scopeRows.length) {
      await RoleScopeAssignment.insertMany(scopeRows.map((scope) => ({
        ...scope,
        id: `${assignmentId}:${scope.scopeType}:${scope.scopeId ?? "all"}`,
        userRoleAssignmentId: assignmentId,
      })), { session });
    }
    await audit(session, req.actor.appUserId, schoolId, existing ? "role.reassigned" : "role.assigned", {
      targetUserId: appUserId,
      roleDefinitionId: role.id,
      userRoleAssignmentId: assignmentId,
      before: existing ? { revokedAt: existing.revokedAt, revokedBy: existing.revokedBy } : null,
      after: { startsAt, endsAt, scopes: scopeRows },
    });
  });
  res.status(201).json({ assignmentId, status: "active" });
}

export async function revokeCustomRole(req, res) {
  const assignment = await UserRoleAssignment.findOne({ schoolId: req.actor.schoolId, id: req.params.assignmentId, revokedAt: null }).lean();
  if (!assignment) throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "Role assignment not found.");
  const role = await RoleDefinition.findOne({ schoolId: req.actor.schoolId, id: assignment.roleDefinitionId }).lean();
  if (role && role.kind !== "custom") {
    throw new AppError(400, "BUILT_IN_ROLE_ASSIGNMENT", "Built-in roles are managed from Users & access.");
  }
  await UserRoleAssignment.updateOne({ schoolId: req.actor.schoolId, id: assignment.id, revokedAt: null }, { $set: { revokedAt: new Date(), revokedBy: req.actor.appUserId, updatedAt: new Date() } });
  await RoleChangeAudit.create({ id: await nextId("role_change_audits"), schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId, targetUserId: assignment.appUserId, roleDefinitionId: assignment.roleDefinitionId, userRoleAssignmentId: assignment.id, action: "role.revoked", before: assignment, after: { revokedBy: req.actor.appUserId } });
  res.json({ revoked: true, assignmentId: assignment.id });
}
