import config from "../../config/config.js";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

export const VALID_ROLES = [
  "admin",
  "admissions",
  "teacher",
  "accounts",
  "principal",
  "registrar",
  "librarian",
];

/**
 * Fetch the active school's settings.
 * @param {number|string} schoolId
 */
export async function getSchoolSettings(schoolId) {
  const result = await query(
    `SELECT id, code, name, created_at
     FROM schools
     WHERE id = $1`,
    [schoolId]
  );

  if (result.rowCount === 0) {
    throw new AppError(404, "SCHOOL_NOT_FOUND", "School record not found.");
  }

  return result.rows[0];
}

/**
 * Update school settings and write an audit event inside one transaction.
 * @param {{ schoolId: number|string, actorUserId: number|string, code?: string, name?: string }} params
 */
export async function updateSchoolSettings({
  schoolId,
  actorUserId,
  code,
  name,
}) {
  const fields = [];
  const nextCode = typeof code === "string" ? code.trim() : undefined;
  const nextName = typeof name === "string" ? name.trim() : undefined;

  if (nextCode !== undefined && !nextCode) {
    fields.push({ field: "code", message: "School code cannot be empty." });
  }
  if (nextName !== undefined && !nextName) {
    fields.push({ field: "name", message: "School name cannot be empty." });
  }
  if (nextCode === undefined && nextName === undefined) {
    fields.push({
      field: "name",
      message: "Provide at least one setting (name or code) to update.",
    });
  }
  if (fields.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid school settings.", fields);
  }

  try {
    return await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT id, code, name, created_at
         FROM schools
         WHERE id = $1
         FOR UPDATE`,
        [schoolId]
      );

      if (existing.rowCount === 0) {
        throw new AppError(404, "SCHOOL_NOT_FOUND", "School record not found.");
      }

      const current = existing.rows[0];
      const updatedResult = await client.query(
        `UPDATE schools
         SET code = $1,
             name = $2
         WHERE id = $3
         RETURNING id, code, name, created_at`,
        [
          nextCode !== undefined ? nextCode : current.code,
          nextName !== undefined ? nextName : current.name,
          schoolId,
        ]
      );

      const updated = updatedResult.rows[0];
      await client.query(
        `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          schoolId,
          actorUserId,
          "school.settings.updated",
          "school",
          String(schoolId),
          JSON.stringify({
            previous: { code: current.code, name: current.name },
            next: { code: updated.code, name: updated.name },
          }),
        ]
      );

      return updated;
    });
  } catch (error) {
    if (error && typeof error === "object" && error.code === "23505") {
      throw new AppError(
        409,
        "SCHOOL_CODE_CONFLICT",
        "Another school already uses that code."
      );
    }
    throw error;
  }
}

/**
 * List school users and their granted roles.
 * @param {number|string} schoolId
 */
export async function listUsersWithRoles(schoolId) {
  const result = await query(
    `SELECT
       u.id,
       u.school_id,
       u.email,
       u.full_name,
       u.is_active,
       u.created_at,
       si.id AS staff_id,
       si.employee_code,
       si.job_title AS staff_job_title,
       si.department AS staff_department,
       si.is_active AS staff_is_active,
       COALESCE(
         ARRAY_AGG(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL),
         '{}'
       ) AS roles
     FROM app_users u
     LEFT JOIN role_grants r ON r.app_user_id = u.id
     LEFT JOIN staff_identities si
       ON si.school_id = u.school_id AND si.app_user_id = u.id
     WHERE u.school_id = $1
     GROUP BY u.id, si.id
     ORDER BY u.id ASC
     LIMIT 200`,
    [schoolId]
  );

  return result.rows;
}

/**
 * Load one user and their roles scoped to the school.
 * @param {import("pg").PoolClient} client
 * @param {number|string} schoolId
 * @param {number|string} userId
 */
async function findSchoolUser(client, schoolId, userId) {
  const result = await client.query(
    `SELECT
       u.id,
       u.school_id,
       u.email,
       u.full_name,
       u.is_active,
       u.created_at,
       si.id AS staff_id,
       si.employee_code,
       si.job_title AS staff_job_title,
       si.department AS staff_department,
       si.is_active AS staff_is_active,
       COALESCE(
         ARRAY_AGG(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL),
         '{}'
       ) AS roles
     FROM app_users u
     LEFT JOIN role_grants r ON r.app_user_id = u.id
     LEFT JOIN staff_identities si
       ON si.school_id = u.school_id AND si.app_user_id = u.id
     WHERE u.school_id = $1 AND u.id = $2
     GROUP BY u.id, si.id`,
    [schoolId, userId]
  );

  return result.rows[0] || null;
}

async function provisionNeonAuthUser({ email, password, fullName }) {
  const baseUrl = config.NEON_AUTH_BASE_URL.replace(/\/$/, "");
  let response;
  try {
    response = await fetch(`${baseUrl}/sign-up/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.CORS_ORIGIN,
      },
      body: JSON.stringify({ email, password, name: fullName }),
    });
  } catch {
    throw new AppError(
      502,
      "AUTH_PROVISION_FAILED",
      "Could not reach the authentication service."
    );
  }

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const message = typeof body?.message === "string" ? body.message : "";
    if (
      response.status === 409 ||
      response.status === 422 ||
      /exist|already/i.test(message)
    ) {
      throw new AppError(
        409,
        "AUTH_ACCOUNT_EXISTS",
        "An authentication account with this email already exists."
      );
    }
    throw new AppError(
      502,
      "AUTH_PROVISION_FAILED",
      message || "Could not create authentication account."
    );
  }

  const authUserId = typeof body?.user?.id === "string" ? body.user.id : "";
  if (!authUserId) {
    throw new AppError(
      502,
      "AUTH_PROVISION_FAILED",
      "Authentication service did not return a user ID."
    );
  }
  return authUserId;
}

/**
 * Provision a new school account (with optional staff profile and roles).
 * @param {{
 *   schoolId: number|string,
 *   actorUserId: number|string,
 *   fullName: string,
 *   email: string,
 *   password: string,
 *   roles?: string[],
 *   employeeCode?: string,
 *   jobTitle?: string,
 *   department?: string,
 *   provisionAuthUser?: (input: { email: string, password: string, fullName: string }) => Promise<string>
 * }} params
 */
export async function createSchoolUser({
  schoolId,
  actorUserId,
  fullName,
  email,
  password,
  roles = [],
  employeeCode,
  jobTitle,
  department,
  provisionAuthUser,
}) {
  const fields = [];
  const cleanName = typeof fullName === "string" ? fullName.trim() : "";
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const cleanPassword = typeof password === "string" ? password : "";
  const cleanEmployeeCode =
    typeof employeeCode === "string" ? employeeCode.trim() : "";
  const cleanJobTitle = typeof jobTitle === "string" ? jobTitle.trim() : "";
  const cleanDepartment =
    typeof department === "string" ? department.trim() : "";

  if (!cleanName || cleanName.length > 120) {
    fields.push({
      field: "fullName",
      message: "Full name is required (1–120 characters).",
    });
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    fields.push({
      field: "email",
      message: "Enter a valid email address.",
    });
  }
  if (cleanPassword.length < 8 || cleanPassword.length > 128) {
    fields.push({
      field: "password",
      message: "Temporary password must be 8–128 characters.",
    });
  }
  if (!Array.isArray(roles) || roles.some((role) => !VALID_ROLES.includes(role))) {
    fields.push({
      field: "roles",
      message: `Roles must be chosen from: ${VALID_ROLES.join(", ")}.`,
    });
  }
  if ((cleanJobTitle || cleanDepartment) && !cleanEmployeeCode) {
    fields.push({
      field: "employeeCode",
      message: "Employee code is required when adding staff profile details.",
    });
  }
  if (cleanEmployeeCode && cleanEmployeeCode.length > 40) {
    fields.push({
      field: "employeeCode",
      message: "Employee code must be at most 40 characters.",
    });
  }
  if (cleanJobTitle.length > 120) {
    fields.push({
      field: "jobTitle",
      message: "Job title must be at most 120 characters.",
    });
  }
  if (cleanDepartment.length > 120) {
    fields.push({
      field: "department",
      message: "Department must be at most 120 characters.",
    });
  }
  if (fields.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid staff account payload.", fields);
  }

  const existingUser = await query(
    `SELECT id
     FROM app_users
     WHERE school_id = $1 AND LOWER(email) = LOWER($2)`,
    [schoolId, cleanEmail]
  );
  if (existingUser.rowCount > 0) {
    throw new AppError(
      409,
      "USER_EMAIL_CONFLICT",
      "A school account with this email already exists."
    );
  }

  if (cleanEmployeeCode) {
    const existingStaff = await query(
      `SELECT id
       FROM staff_identities
       WHERE school_id = $1 AND employee_code = $2`,
      [schoolId, cleanEmployeeCode]
    );
    if (existingStaff.rowCount > 0) {
      throw new AppError(
        409,
        "STAFF_CODE_CONFLICT",
        "Another staff member already uses this employee code."
      );
    }
  }

  const neonAuthUserId = await (provisionAuthUser || provisionNeonAuthUser)({
    email: cleanEmail,
    password: cleanPassword,
    fullName: cleanName,
  });

  const uniqueRoles = [...new Set(roles)];

  try {
    return await withTransaction(async (client) => {
      const userInsert = await client.query(
        `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id`,
        [schoolId, neonAuthUserId, cleanEmail, cleanName]
      );
      const newUserId = userInsert.rows[0].id;

      if (uniqueRoles.length > 0) {
        const granted = await client.query(
          `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
           SELECT $1, $2, role, $3 FROM unnest($4::text[]) AS requested(role)
           ON CONFLICT (school_id, app_user_id, role) DO NOTHING
           RETURNING role`,
          [schoolId, newUserId, actorUserId, uniqueRoles]
        );
        for (const row of granted.rows) {
          await client.query(
            `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              schoolId,
              actorUserId,
              "role.granted",
              "app_user",
              String(newUserId),
              JSON.stringify({ role: row.role }),
            ]
          );
        }
      }

      let staffId = null;
      if (cleanEmployeeCode) {
        const staffInsert = await client.query(
          `INSERT INTO staff_identities
             (school_id, app_user_id, employee_code, job_title, department, is_active)
           VALUES ($1, $2, $3, $4, $5, TRUE)
           RETURNING id`,
          [
            schoolId,
            newUserId,
            cleanEmployeeCode,
            cleanJobTitle || null,
            cleanDepartment || null,
          ]
        );
        staffId = staffInsert.rows[0].id;
      }

      await client.query(
        `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          schoolId,
          actorUserId,
          "user.created",
          "app_user",
          String(newUserId),
          JSON.stringify({
            email: cleanEmail,
            roles: uniqueRoles,
            staffId: staffId ? String(staffId) : null,
            employeeCode: cleanEmployeeCode || null,
          }),
        ]
      );

      return findSchoolUser(client, schoolId, newUserId);
    });
  } catch (error) {
    if (error && typeof error === "object" && error.code === "23505") {
      throw new AppError(
        409,
        "USER_CONFLICT",
        "A school user with this email, auth identity, or employee code already exists."
      );
    }
    throw error;
  }
}

/**
 * Grant a role to a user in the same school and record an audit event.
 * @param {{ schoolId: number|string, actorUserId: number|string, targetUserId: number, role: string }} params
 */
export async function grantRole({ schoolId, actorUserId, targetUserId, role }) {
  if (!VALID_ROLES.includes(role)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid role.", [
      {
        field: "role",
        message: `Role must be one of: ${VALID_ROLES.join(", ")}.`,
      },
    ]);
  }

  if (String(actorUserId) === String(targetUserId)) {
    throw new AppError(
      403,
      "SELF_ROLE_GRANT_FORBIDDEN",
      "Another authorised administrator must grant roles to your account."
    );
  }

  return withTransaction(async (client) => {
    const user = await findSchoolUser(client, schoolId, targetUserId);
    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    }

    const inserted = await client.query(
      `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (school_id, app_user_id, role) DO NOTHING
       RETURNING id`,
      [schoolId, targetUserId, role, actorUserId]
    );

    if (inserted.rowCount > 0) {
      await client.query(
        `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          schoolId,
          actorUserId,
          "role.granted",
          "app_user",
          String(targetUserId),
          JSON.stringify({ role }),
        ]
      );
    }

    return findSchoolUser(client, schoolId, targetUserId);
  });
}

/**
 * Revoke a role from a user in the same school and record an audit event.
 * @param {{ schoolId: number|string, actorUserId: number|string, targetUserId: number, role: string }} params
 */
export async function revokeRole({ schoolId, actorUserId, targetUserId, role }) {
  if (!VALID_ROLES.includes(role)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid role.", [
      {
        field: "role",
        message: `Role must be one of: ${VALID_ROLES.join(", ")}.`,
      },
    ]);
  }

  if (String(actorUserId) === String(targetUserId) && role === "admin") {
    throw new AppError(
      409,
      "SELF_ADMIN_REVOKE_FORBIDDEN",
      "You cannot revoke your own admin role."
    );
  }

  return withTransaction(async (client) => {
    const user = await findSchoolUser(client, schoolId, targetUserId);
    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    }

    const deleted = await client.query(
      `DELETE FROM role_grants
       WHERE school_id = $1 AND app_user_id = $2 AND role = $3
       RETURNING id`,
      [schoolId, targetUserId, role]
    );

    if (deleted.rowCount > 0) {
      await client.query(
        `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          schoolId,
          actorUserId,
          "role.revoked",
          "app_user",
          String(targetUserId),
          JSON.stringify({ role }),
        ]
      );
    }

    return findSchoolUser(client, schoolId, targetUserId);
  });
}

/**
 * Activate or deactivate a school user account and record an audit event.
 * @param {{ schoolId: number|string, actorUserId: number|string, targetUserId: number, isActive: boolean }} params
 */
export async function updateUserStatus({
  schoolId,
  actorUserId,
  targetUserId,
  isActive,
}) {
  if (typeof isActive !== "boolean") {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid account status.", [
      { field: "isActive", message: "Must be true or false." },
    ]);
  }

  if (String(actorUserId) === String(targetUserId) && isActive === false) {
    throw new AppError(
      409,
      "SELF_DEACTIVATE_FORBIDDEN",
      "You cannot deactivate your own account."
    );
  }

  return withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT id, is_active
       FROM app_users
       WHERE school_id = $1 AND id = $2
       FOR UPDATE`,
      [schoolId, targetUserId]
    );

    if (existing.rowCount === 0) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    }

    const previousActive = Boolean(existing.rows[0].is_active);
    if (previousActive !== isActive) {
      await client.query(
        `UPDATE app_users
         SET is_active = $3, updated_at = NOW()
         WHERE school_id = $1 AND id = $2`,
        [schoolId, targetUserId, isActive]
      );

      await client.query(
        `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          schoolId,
          actorUserId,
          isActive ? "user.activated" : "user.deactivated",
          "app_user",
          String(targetUserId),
          JSON.stringify({ previousActive, isActive }),
        ]
      );
    }

    return findSchoolUser(client, schoolId, targetUserId);
  });
}
