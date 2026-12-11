import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

export const VALID_ROLES = [
  "admin",
  "admissions",
  "teacher",
  "accounts",
  "parent",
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
       COALESCE(
         ARRAY_AGG(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL),
         '{}'
       ) AS roles
     FROM app_users u
     LEFT JOIN role_grants r ON r.app_user_id = u.id
     WHERE u.school_id = $1
     GROUP BY u.id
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
       COALESCE(
         ARRAY_AGG(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL),
         '{}'
       ) AS roles
     FROM app_users u
     LEFT JOIN role_grants r ON r.app_user_id = u.id
     WHERE u.school_id = $1 AND u.id = $2
     GROUP BY u.id`,
    [schoolId, userId]
  );

  return result.rows[0] || null;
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
