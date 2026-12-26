import { withMongoTransaction, nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AcademicSession,
  AdminConfig,
  AppUser,
  PayrollBatch,
  RoleChangeAudit,
  RoleDefinition,
  RoleGrant,
  RolePermission,
  RoleScopeAssignment,
  SchoolClass,
  Section,
  StaffIdentity,
  Subject,
  UserRoleAssignment,
} from "../models/index.js";
import {
  BUILT_IN_ROLE_KEYS,
  BUILT_IN_ROLE_LABELS,
  isKnownPermission,
  permissionsForRoles,
  POLICY_PERMISSION_CATALOG,
  STAFF_SELF_SERVICE_PERMISSIONS,
} from "../policy/permissions.js";

const SELF_SERVICE_SET = new Set(STAFF_SELF_SERVICE_PERMISSIONS);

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
  res.set("Cache-Control", "no-store").json({
    roles: result,
    permissions: POLICY_PERMISSION_CATALOG.filter((permission) => !SELF_SERVICE_SET.has(permission.key)),
  });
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
  if (role.kind === "built_in" && role.key === "admin" && req.body?.isActive === false) {
    throw new AppError(400, "ADMIN_ROLE_LOCKED", "School Administrator role cannot be disabled.");
  }
  const isActive = typeof req.body?.isActive === "boolean" ? req.body.isActive : role.isActive;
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
      { $set: { name, description, isActive, ...(req.body?.permissions !== undefined ? { permissionsConfigured: true } : {}), updatedBy: req.actor.appUserId, updatedAt: new Date() } },
      { session },
    );
    if (req.body?.permissions !== undefined) {
      await RolePermission.deleteMany({ schoolId, roleDefinitionId: role.id }, { session });
      if (selected.length) await RolePermission.insertMany(selected.map((permission) => ({ id: `${role.id}:${permission}`, schoolId, roleDefinitionId: role.id, permission, grantedBy: req.actor.appUserId })), { session });
    }
    await audit(session, req.actor.appUserId, schoolId, req.body?.permissions === undefined ? "role.updated" : "role.permission_changed", { roleDefinitionId: role.id, before: { name: role.name, description: role.description, isActive: role.isActive, permissions: current.permissions }, after: { name, description, isActive, permissions: selected } });
  });
  res.json({ role: await roleWithPermissions(schoolId, await RoleDefinition.findOne({ schoolId, id: role.id }).lean()) });
}

export async function deleteCustomRole(req, res) {
  const schoolId = req.actor.schoolId;
  const role = await RoleDefinition.findOne({ schoolId, id: req.params.roleId }).lean();
  if (!role) throw new AppError(404, "ROLE_NOT_FOUND", "Role not found.");
  if (role.kind !== "custom") {
    throw new AppError(400, "BUILT_IN_ROLE", "Built-in role templates cannot be deleted.");
  }
  const activeCount = await UserRoleAssignment.countDocuments({ schoolId, roleDefinitionId: role.id, revokedAt: null });
  if (activeCount > 0) {
    throw new AppError(409, "ROLE_IN_USE", `Revoke ${activeCount} active assignment(s) before deleting this custom role.`);
  }
  await withMongoTransaction(async (session) => {
    const assignmentIds = (await UserRoleAssignment.find({ schoolId, roleDefinitionId: role.id }).session(session).select("id").lean()).map((row) => row.id);
    if (assignmentIds.length) {
      await RoleScopeAssignment.deleteMany({ schoolId, userRoleAssignmentId: { $in: assignmentIds } }, { session });
    }
    await UserRoleAssignment.deleteMany({ schoolId, roleDefinitionId: role.id }, { session });
    await RolePermission.deleteMany({ schoolId, roleDefinitionId: role.id }, { session });
    await RoleDefinition.deleteOne({ schoolId, id: role.id }, { session });
    await audit(session, req.actor.appUserId, schoolId, "role.deleted", {
      roleDefinitionId: role.id,
      before: { key: role.key, name: role.name, isActive: role.isActive },
    });
  });
  res.json({ deleted: true, roleId: role.id });
}

export async function previewUserEffectiveAccess(req, res) {
  const schoolId = req.actor.schoolId;
  const appUserId = text(req.params?.userId, "userId", 120);
  const user = await AppUser.findOne({ schoolId, id: appUserId }).select("id fullName email isActive").lean();
  if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found.");

  const now = new Date();
  const [grantDocs, adminConfig, roleAssignments] = await Promise.all([
    RoleGrant.find({ schoolId, appUserId }).select("role").lean(),
    AdminConfig.findOne({ schoolId }).select("rolePermissions").lean(),
    UserRoleAssignment.find({
      schoolId,
      appUserId,
      revokedAt: null,
      startsAt: { $lte: now },
      $or: [{ endsAt: null }, { endsAt: { $gt: now } }],
    }).lean(),
  ]);

  const builtInRoles = grantDocs.map((g) => g.role);
  const assignedIds = roleAssignments.map((a) => a.roleDefinitionId);
  const [assignedDefs, builtInDefs, scopeAssignments] = await Promise.all([
    assignedIds.length
      ? RoleDefinition.find({ schoolId, id: { $in: assignedIds }, isActive: true }).lean()
      : Promise.resolve([]),
    builtInRoles.length
      ? RoleDefinition.find({ schoolId, key: { $in: builtInRoles }, kind: "built_in", isActive: true }).lean()
      : Promise.resolve([]),
    roleAssignments.length
      ? RoleScopeAssignment.find({
          schoolId,
          userRoleAssignmentId: { $in: roleAssignments.map((a) => a.id) },
          startsAt: { $lte: now },
          $or: [{ endsAt: null }, { endsAt: { $gt: now } }],
        }).lean()
      : Promise.resolve([]),
  ]);

  const defMap = new Map();
  for (const def of [...builtInDefs, ...assignedDefs]) defMap.set(def.id, def);
  const allDefs = [...defMap.values()];
  const permRows = allDefs.length
    ? await RolePermission.find({ schoolId, roleDefinitionId: { $in: allDefs.map((d) => d.id) } }).lean()
    : [];

  const overrides = {};
  for (const def of allDefs) {
    if (def.kind === "custom" || def.permissionsConfigured === true) overrides[def.key] = [];
  }
  for (const row of permRows) {
    const def = defMap.get(row.roleDefinitionId);
    if (def && Object.prototype.hasOwnProperty.call(overrides, def.key)) {
      overrides[def.key].push(row.permission);
    }
  }

  const customRoles = assignedDefs.map((d) => d.key);
  const effectivePermissions = permissionsForRoles(
    [...builtInRoles, ...customRoles],
    { ...(adminConfig?.rolePermissions ?? {}), ...overrides },
  );
  const labelMap = new Map(POLICY_PERMISSION_CATALOG.map((p) => [p.key, p.label]));

  const schoolWideLegacy = builtInRoles.some((role) => [
    "admin", "principal", "accounts", "hr", "registrar", "admissions",
    "librarian", "academic_coordinator", "examination_controller",
  ].includes(role));
  const scopes = schoolWideLegacy ? { school: ["school"] } : {};
  for (const scope of scopeAssignments) {
    scopes[scope.scopeType] = [...new Set([...(scopes[scope.scopeType] ?? []), scope.scopeId ?? scope.scopeType])];
  }

  res.set("Cache-Control", "no-store").json({
    user,
    builtInRoles: [...new Set(builtInRoles)].sort(),
    customRoles: [...new Set(customRoles)].sort(),
    allRoles: [...new Set([...builtInRoles, ...customRoles])].sort(),
    permissions: effectivePermissions
      .sort()
      .map((key) => ({ key, label: labelMap.get(key) ?? key })),
    scopes,
  });
}

export async function listRoleChangeAudits(req, res) {
  const schoolId = req.actor.schoolId;
  const [audits, users, roles] = await Promise.all([
    RoleChangeAudit.find({ schoolId }).sort({ createdAt: -1 }).limit(100).lean(),
    AppUser.find({ schoolId }).select("id fullName email").lean(),
    RoleDefinition.find({ schoolId }).select("id name key").lean(),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u.fullName || u.email]));
  const roleMap = new Map(roles.map((r) => [r.id, r.name || r.key]));
  res.set("Cache-Control", "no-store").json({
    audits: audits.map((entry) => ({
      id: entry.id,
      action: entry.action,
      actorName: userMap.get(entry.actorUserId) || entry.actorUserId || "System",
      targetUserName: entry.targetUserId ? (userMap.get(entry.targetUserId) || entry.targetUserId) : "—",
      roleName: entry.roleDefinitionId
        ? (roleMap.get(entry.roleDefinitionId) || entry.before?.name || entry.after?.name || entry.roleDefinitionId)
        : "—",
      createdAt: entry.createdAt,
    })),
  });
}

export async function getRoleScopeOptions(req, res) {
  const { schoolId } = req.actor;
  const [sessions, classes, sections, subjects, staff, users, batches] = await Promise.all([
    AcademicSession.find({ schoolId }).sort({ startDate: -1 }).select("id name").lean(),
    SchoolClass.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).select("id name").lean(),
    Section.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).select("id classId name").lean(),
    Subject.find({ schoolId }).sort({ name: 1 }).select("id name").lean(),
    StaffIdentity.find({ schoolId, isActive: true }).sort({ employeeCode: 1 }).select("id appUserId employeeCode department").lean(),
    AppUser.find({ schoolId }).select("id fullName").lean(),
    PayrollBatch.find({ schoolId }).sort({ year: -1, month: -1 }).limit(24).select("id salaryMonth").lean(),
  ]);

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const userMap = new Map(users.map((u) => [u.id, u.fullName]));
  const departments = [...new Set(staff.map((s) => String(s.department || "").trim()).filter(Boolean))].sort();
  const sessionOptions = sessions.map((s) => ({ id: s.id, label: s.name }));

  res.set("Cache-Control", "no-store").json({
    options: {
      academic_session: sessionOptions,
      session: sessionOptions,
      class: classes.map((c) => ({ id: c.id, label: c.name })),
      section: sections.map((s) => ({
        id: s.id,
        label: [classMap.get(s.classId), s.name].filter(Boolean).join(" · ") || s.name,
      })),
      subject: subjects.map((s) => ({ id: s.id, label: s.name })),
      department: departments.map((dept) => ({ id: dept, label: dept })),
      employee: staff.map((s) => ({
        id: s.id,
        label: `${userMap.get(s.appUserId) || s.employeeCode} (${s.employeeCode})`,
      })),
      payroll_period: batches.map((b) => ({ id: b.id, label: b.salaryMonth })),
    },
  });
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
  if (assignment.appUserId === req.actor.appUserId) {
    throw new AppError(403, "SELF_ROLE_REVOKE_FORBIDDEN", "Another administrator must revoke roles from your account.");
  }
  const role = await RoleDefinition.findOne({ schoolId: req.actor.schoolId, id: assignment.roleDefinitionId }).lean();
  if (role && role.kind !== "custom") {
    throw new AppError(400, "BUILT_IN_ROLE_ASSIGNMENT", "Built-in roles are managed from Users & access.");
  }
  await UserRoleAssignment.updateOne({ schoolId: req.actor.schoolId, id: assignment.id, revokedAt: null }, { $set: { revokedAt: new Date(), revokedBy: req.actor.appUserId, updatedAt: new Date() } });
  await RoleChangeAudit.create({ id: await nextId("role_change_audits"), schoolId: req.actor.schoolId, actorUserId: req.actor.appUserId, targetUserId: assignment.appUserId, roleDefinitionId: assignment.roleDefinitionId, userRoleAssignmentId: assignment.id, action: "role.revoked", before: assignment, after: { revokedBy: req.actor.appUserId } });
  res.json({ revoked: true, assignmentId: assignment.id });
}
