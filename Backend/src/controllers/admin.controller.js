import bcrypt from "bcrypt";
import { assertValidPassword } from "./auth.controller.js";
import { randomUUID } from "node:crypto";
import config from "../config/config.js";
import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AdminAuthProvisioningAttempt,
  AppUser,
  AuthCredential,
  AuditEvent,
  RoleGrant,
  School,
  StaffIdentity,
} from "../models/index.js";

export const VALID_ROLES = [
  "admin",
  "admissions",
  "teacher",
  "class_teacher",
  "subject_teacher",
  "examination_controller",
  "academic_coordinator",
  "accounts",
  "hr",
  "principal",
  "registrar",
  "librarian",
  "transport_manager",
  "driver",
  "conductor",
];

export const GRANTABLE_ROLES = [...VALID_ROLES, "parent", "student"];

function formatSchool(doc) {
  if (!doc) return null;
  return { id: doc.id, code: doc.code, name: doc.name, created_at: doc.createdAt };
}

async function formatSchoolUser(schoolId, userId, session = null) {
  const user = await AppUser.findOne(
    { schoolId, id: userId },
    null,
    session ? { session } : {},
  ).lean();
  if (!user) return null;
  const [grants, staff] = await Promise.all([
    RoleGrant.find({ schoolId, appUserId: userId }, null, session ? { session } : {}).lean(),
    StaffIdentity.findOne({ schoolId, appUserId: userId }, null, session ? { session } : {}).lean(),
  ]);
  return {
    id: user.id,
    school_id: user.schoolId,
    neon_auth_user_id: user.neonAuthUserId,
    email: user.email,
    full_name: user.fullName,
    is_active: user.isActive,
    created_at: user.createdAt,
    roles: grants.map((g) => g.role).sort(),
    employee_code: staff?.employeeCode ?? null,
    staff_job_title: staff?.jobTitle ?? null,
  };
}

export async function getSchoolSettings(schoolId) {
  await connectMongo();
  const school = await School.findOne({ id: schoolId }).lean();
  if (!school) throw new AppError(404, "SCHOOL_NOT_FOUND", "School not found.");
  return formatSchool(school);
}

export async function updateSchoolSettings({ schoolId, actorUserId, code, name }) {
  const cleanCode = typeof code === "string" ? code.trim().toUpperCase() : "";
  const cleanName = typeof name === "string" ? name.trim() : "";
  const fields = [];
  if (!cleanCode || cleanCode.length > 32) {
    fields.push({ field: "code", message: "School code must be 1 to 32 characters." });
  }
  if (!cleanName) {
    fields.push({ field: "name", message: "School name is required." });
  }
  if (fields.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid school settings.", fields);
  }

  return withMongoTransaction(async (session) => {
    const conflict = await School.findOne({
      id: { $ne: schoolId },
      code: { $regex: `^${cleanCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    })
      .session(session)
      .lean();
    if (conflict) {
      throw new AppError(409, "SCHOOL_CODE_CONFLICT", "A school with this code already exists.");
    }

    const updated = await School.findOneAndUpdate(
      { id: schoolId },
      { $set: { code: cleanCode, name: cleanName } },
      { session, returnDocument: "after" },
    ).lean();
    if (!updated) throw new AppError(404, "SCHOOL_NOT_FOUND", "School not found.");

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId,
          action: "school.updated",
          targetType: "school",
          targetId: schoolId,
          metadata: { code: updated.code, name: updated.name },
        },
      ],
      { session },
    );

    return formatSchool(updated);
  });
}

export async function listUsersWithRoles(schoolId) {
  await connectMongo();
  const [users, grants, staffList] = await Promise.all([
    AppUser.find({ schoolId }).sort({ createdAt: 1, id: 1 }).lean(),
    RoleGrant.find({ schoolId }).lean(),
    StaffIdentity.find({ schoolId }).lean(),
  ]);
  const roleMap = new Map();
  for (const g of grants) {
    if (!roleMap.has(g.appUserId)) roleMap.set(g.appUserId, []);
    roleMap.get(g.appUserId).push(g.role);
  }
  const staffMap = new Map(staffList.map((s) => [s.appUserId, s]));
  return users.map((u) => {
    const staff = staffMap.get(u.id);
    return {
      id: u.id,
      school_id: u.schoolId,
      neon_auth_user_id: u.neonAuthUserId,
      email: u.email,
      full_name: u.fullName,
      is_active: u.isActive,
      created_at: u.createdAt,
      roles: (roleMap.get(u.id) || []).sort(),
      employee_code: staff?.employeeCode ?? null,
      staff_job_title: staff?.jobTitle ?? null,
    };
  });
}

export async function createSchoolUser(
  {
    schoolId,
    actorUserId,
    email,
    fullName,
    password,
    role,
    roles,
    employeeCode,
    jobTitle,
    department,
    phone,
    joiningDate,
    employmentType,
    qualification,
    address,
    notes,
    provisionAuthUser,
  },
  dependencies = {},
) {
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const cleanName = typeof fullName === "string" ? fullName.trim() : "";
  const cleanPassword = typeof password === "string" ? password : "";
  const cleanEmployeeCode = typeof employeeCode === "string" ? employeeCode.trim() : "";
  const cleanJobTitle = typeof jobTitle === "string" ? jobTitle.trim() : null;
  const cleanDepartment = typeof department === "string" ? department.trim() : null;
  const requestedRoles = Array.isArray(roles) ? roles : role ? [role] : [];
  const uniqueRoles = [...new Set(requestedRoles)];

  const fields = [];
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    fields.push({ field: "email", message: "Provide a valid email address." });
  }
  if (!cleanName) fields.push({ field: "fullName", message: "Full name is required." });
  if (cleanPassword.length < 8)
    fields.push({ field: "password", message: "Password must be at least 8 characters." });
  if (!Array.isArray(requestedRoles) || requestedRoles.some((r) => !VALID_ROLES.includes(r))) {
    fields.push({
      field: "roles",
      message: `Roles must be chosen from: ${VALID_ROLES.join(", ")}.`,
    });
  }
  if (uniqueRoles.includes("teacher") && !cleanEmployeeCode) {
    fields.push({
      field: "employeeCode",
      message: "Employee code is required for a teacher account.",
    });
  }
  if (fields.length > 0)
    throw new AppError(400, "VALIDATION_ERROR", "Invalid user details.", fields);

  await connectMongo();
  const existingEmail = await AppUser.findOne({ schoolId, email: cleanEmail }).lean();
  if (existingEmail) {
    throw new AppError(409, "USER_EMAIL_CONFLICT", "A school user with this email already exists.");
  }
  if (cleanEmployeeCode) {
    const existingStaff = await StaffIdentity.findOne({
      schoolId,
      employeeCode: cleanEmployeeCode,
    }).lean();
    if (existingStaff) {
      throw new AppError(
        409,
        "STAFF_CODE_CONFLICT",
        "A staff member with this employee code already exists.",
      );
    }
  }

  assertValidPassword(cleanPassword);
  const passwordHash = await bcrypt.hash(cleanPassword, config.BCRYPT_COST);
  const attemptId = randomUUID();
  await AdminAuthProvisioningAttempt.create({
    id: attemptId,
    schoolId,
    requestedBy: actorUserId,
    email: cleanEmail,
    fullName: cleanName,
    role: uniqueRoles[0] ?? null,
    roles: uniqueRoles,
    employeeCode: cleanEmployeeCode || null,
    jobTitle: cleanJobTitle,
    department: cleanDepartment,
    status: "started",
  });

  let neonAuthUserId;
  const authFn = provisionAuthUser ?? dependencies.provisionAuthUser;
  if (authFn) {
    try {
      neonAuthUserId = await authFn({
        email: cleanEmail,
        password: cleanPassword,
        fullName: cleanName,
      });
    } catch {
      await AdminAuthProvisioningAttempt.updateOne(
        { id: attemptId },
        {
          $set: { status: "auth_failed", errorCode: "auth_signup_rejected", updatedAt: new Date() },
        },
      );
      throw new AppError(502, "AUTH_PROVISION_FAILED", "Could not provision account in the identity service.");
    }
  } else {
    neonAuthUserId = randomUUID();
  }

  if (typeof neonAuthUserId !== "string" || !neonAuthUserId) {
    await AdminAuthProvisioningAttempt.updateOne(
      { id: attemptId },
      {
        $set: {
          status: "recovery_required",
          errorCode: "auth_user_id_missing",
          updatedAt: new Date(),
        },
      },
    );
    throw new AppError(
      502,
      "AUTH_RECOVERY_REQUIRED",
      `the identity service responded without a user ID. Recovery reference: ${attemptId}.`,
    );
  }

  await AdminAuthProvisioningAttempt.updateOne(
    { id: attemptId },
    { $set: { status: "auth_created", authUserId: neonAuthUserId, updatedAt: new Date() } },
  );

  try {
    const txRunner = dependencies.withTransaction ?? withMongoTransaction;
    return await txRunner(async (session) => {
      await AuthCredential.create([{ id: await nextId("auth_credentials", session), subject: neonAuthUserId, email: cleanEmail, passwordHash, emailVerified: false }], { session });
      const userId = await nextId("app_users", session);
      await AppUser.create(
        [
          {
            id: userId,
            schoolId,
            neonAuthUserId,
            email: cleanEmail,
            fullName: cleanName,
            isActive: true,
          },
        ],
        { session },
      );
      for (const requestedRole of uniqueRoles) {
        const grantId = await nextId("role_grants", session);
        await RoleGrant.create(
          [
            {
              id: grantId,
              schoolId,
              appUserId: userId,
              role: requestedRole,
              grantedBy: actorUserId,
            },
          ],
          { session },
        );
      }
      const isStaffUser = uniqueRoles.some((r) => r !== "student" && r !== "parent");
      if (cleanEmployeeCode || isStaffUser) {
        const staffId = await nextId("staff_identities", session);
        await StaffIdentity.create(
          [
            {
              id: staffId,
              schoolId,
              appUserId: userId,
              employeeCode: cleanEmployeeCode || `EMP-${userId}`,
              jobTitle: cleanJobTitle,
              department: cleanDepartment,
              phone: typeof phone === "string" && phone.trim() ? phone.trim() : null,
              joiningDate: typeof joiningDate === "string" && joiningDate.trim() ? joiningDate.trim() : null,
              employmentType: typeof employmentType === "string" && employmentType.trim() ? employmentType.trim() : null,
              qualification: typeof qualification === "string" && qualification.trim() ? qualification.trim() : null,
              address: typeof address === "string" && address.trim() ? address.trim() : null,
              notes: typeof notes === "string" && notes.trim() ? notes.trim() : null,
              isActive: true,
            },
          ],
          { session },
        );
      }
      const auditId = await nextId("audit_events", session);
      await AuditEvent.create(
        [
          {
            id: auditId,
            schoolId,
            actorUserId,
            action: "user.created",
            targetType: "app_user",
            targetId: userId,
            metadata: { roles: uniqueRoles },
          },
        ],
        { session },
      );
      await AdminAuthProvisioningAttempt.updateOne(
        { id: attemptId, schoolId, status: "auth_created" },
        { $set: { status: "completed", completedAt: new Date(), updatedAt: new Date() } },
        { session },
      );
      return formatSchoolUser(schoolId, userId, session);
    });
  } catch (error) {
    await AdminAuthProvisioningAttempt.updateOne(
      { id: attemptId },
      {
        $set: {
          status: "recovery_required",
          authUserId: neonAuthUserId,
          errorCode: error?.code === 11000 ? "account_conflict" : "database_link_failed",
          updatedAt: new Date(),
        },
      },
    ).catch(() => {});
    throw new AppError(
      502,
      "AUTH_RECOVERY_REQUIRED",
      `the identity service account was created but school account linking failed. Recovery reference: ${attemptId}.`,
    );
  }
}

export async function listProvisioningAttempts(schoolId) {
  await connectMongo();
  return AdminAuthProvisioningAttempt.find({
    schoolId,
    status: { $in: ["started", "auth_created", "recovery_required"] },
  })
    .sort({ createdAt: -1 })
    .lean();
}

export async function grantRole({ schoolId, actorUserId, targetUserId, role }) {
  if (!GRANTABLE_ROLES.includes(role)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid role.", [
      { field: "role", message: `Role must be one of: ${GRANTABLE_ROLES.join(", ")}.` },
    ]);
  }
  if (String(actorUserId) === String(targetUserId)) {
    throw new AppError(
      403,
      "SELF_ROLE_GRANT_FORBIDDEN",
      "Another authorised administrator must grant roles to your account.",
    );
  }

  return withMongoTransaction(async (session) => {
    const user = await AppUser.findOne({ schoolId, id: String(targetUserId) })
      .session(session)
      .lean();
    if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found.");

    const existing = await RoleGrant.findOne({ schoolId, appUserId: user.id, role })
      .session(session)
      .lean();
    if (!existing) {
      const grantId = await nextId("role_grants", session);
      await RoleGrant.create(
        [{ id: grantId, schoolId, appUserId: user.id, role, grantedBy: actorUserId }],
        { session },
      );
      const auditId = await nextId("audit_events", session);
      await AuditEvent.create(
        [
          {
            id: auditId,
            schoolId,
            actorUserId,
            action: "role.granted",
            targetType: "app_user",
            targetId: user.id,
            metadata: { role },
          },
        ],
        { session },
      );
    }
    return formatSchoolUser(schoolId, user.id, session);
  });
}

export async function revokeRole({ schoolId, actorUserId, targetUserId, role }) {
  if (!GRANTABLE_ROLES.includes(role)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid role.", [
      { field: "role", message: `Role must be one of: ${GRANTABLE_ROLES.join(", ")}.` },
    ]);
  }
  if (String(actorUserId) === String(targetUserId) && role === "admin") {
    throw new AppError(
      409,
      "SELF_ADMIN_REVOKE_FORBIDDEN",
      "You cannot revoke your own admin role.",
    );
  }

  return withMongoTransaction(async (session) => {
    const user = await AppUser.findOne({ schoolId, id: String(targetUserId) })
      .session(session)
      .lean();
    if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found.");

    const deleted = await RoleGrant.deleteOne({ schoolId, appUserId: user.id, role }, { session });
    if (deleted.deletedCount > 0) {
      const auditId = await nextId("audit_events", session);
      await AuditEvent.create(
        [
          {
            id: auditId,
            schoolId,
            actorUserId,
            action: "role.revoked",
            targetType: "app_user",
            targetId: user.id,
            metadata: { role },
          },
        ],
        { session },
      );
    }
    return formatSchoolUser(schoolId, user.id, session);
  });
}

export async function updateUserStatus({ schoolId, actorUserId, targetUserId, isActive }) {
  if (typeof isActive !== "boolean") {
    throw new AppError(400, "VALIDATION_ERROR", "isActive must be a boolean.");
  }
  if (String(actorUserId) === String(targetUserId) && !isActive) {
    throw new AppError(409, "SELF_DEACTIVATE_FORBIDDEN", "You cannot deactivate your own account.");
  }

  return withMongoTransaction(async (session) => {
    const updated = await AppUser.findOneAndUpdate(
      { schoolId, id: String(targetUserId) },
      { $set: { isActive, updatedAt: new Date() } },
      { session, returnDocument: "after" },
    ).lean();
    if (!updated) throw new AppError(404, "USER_NOT_FOUND", "User not found.");

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId,
          actorUserId,
          action: isActive ? "user.reactivated" : "user.deactivated",
          targetType: "app_user",
          targetId: updated.id,
          metadata: { isActive },
        },
      ],
      { session },
    );
    return formatSchoolUser(schoolId, updated.id, session);
  });
}
