import config from "../../config/config.js";
import { randomUUID } from "node:crypto";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

export const VALID_ROLES = [
  "admin",
  "admissions",
  "teacher",
  "accounts",
  "parent",
  "student",
  "principal",
  "registrar",
  "librarian",
];

export async function listAttendanceAccountLinks(schoolId) {
  const result = await query(
    `SELECT l.id::text AS id, l.guardian_app_user_id::text AS "accountId",
            u.full_name AS "accountName", u.email AS "accountEmail",
            l.student_id::text AS "studentId", s.full_name AS "studentName",
            l.relationship, l.is_verified AS "isVerified", l.verified_at AS "verifiedAt"
     FROM guardian_student_links l
     JOIN app_users u ON u.school_id = l.school_id AND u.id = l.guardian_app_user_id
     JOIN students s ON s.school_id = l.school_id AND s.id = l.student_id
     WHERE l.school_id = $1
     ORDER BY l.is_verified, u.full_name, s.full_name`,
    [schoolId],
  );
  return result.rows;
}

export async function manageAttendanceAccountLink({ schoolId, actorUserId, accountId, studentId, relationship, verified }) {
  if (!/^[1-9]\d*$/.test(String(accountId)) || !/^[1-9]\d*$/.test(String(studentId))) {
    throw new AppError(400, "VALIDATION_ERROR", "Valid account and student identifiers are required.");
  }
  const cleanRelationship = typeof relationship === "string" ? relationship.trim() : "";
  if (!cleanRelationship || cleanRelationship.length > 80 || typeof verified !== "boolean") {
    throw new AppError(400, "VALIDATION_ERROR", "Provide a relationship and verification state.");
  }

  return withTransaction(async (client) => {
    if (!verified) {
      const result = await client.query(
        `DELETE FROM guardian_student_links
         WHERE school_id = $1 AND guardian_app_user_id = $2 AND student_id = $3
         RETURNING id::text AS id`,
        [schoolId, accountId, studentId],
      );
      if (!result.rowCount) throw new AppError(404, "LINK_NOT_FOUND", "Parent-student link not found.");
      await client.query(
        `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, 'guardian.link.revoked', 'guardian_student_link', $3, $4::jsonb)`,
        [schoolId, actorUserId, result.rows[0].id, JSON.stringify({ accountId: String(accountId), studentId: String(studentId) })],
      );
      return result.rows[0];
    }

    const account = await client.query(
      `SELECT u.id FROM app_users u JOIN role_grants r
         ON r.school_id = u.school_id AND r.app_user_id = u.id AND r.role = 'parent'
       WHERE u.school_id = $1 AND u.id = $2 AND u.is_active FOR UPDATE`,
      [schoolId, accountId],
    );
    const student = await client.query(
      "SELECT id FROM students WHERE school_id = $1 AND id = $2 FOR UPDATE",
      [schoolId, studentId],
    );
    if (!account.rowCount || !student.rowCount) {
      throw new AppError(404, "LINK_TARGET_NOT_FOUND", "Active parent account or student not found in this school.");
    }

    const result = await client.query(
          `INSERT INTO guardian_student_links
             (school_id, guardian_app_user_id, student_id, relationship, is_verified, verified_by, verified_at)
           VALUES ($1, $2, $3, $4, TRUE, $5, NOW())
           ON CONFLICT (school_id, guardian_app_user_id, student_id)
           DO UPDATE SET relationship = EXCLUDED.relationship, is_verified = TRUE,
                         verified_by = EXCLUDED.verified_by, verified_at = NOW()
           RETURNING id::text AS id, is_verified AS "isVerified", verified_at AS "verifiedAt"`,
          [schoolId, accountId, studentId, cleanRelationship, actorUserId],
        );
    await client.query(
      `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, $3, 'guardian_student_link', $4, $5::jsonb)`,
      [schoolId, actorUserId, "guardian.link.verified", result.rows[0].id,
        JSON.stringify({ accountId: String(accountId), studentId: String(studentId) })],
    );
    return result.rows[0];
  });
}

export async function listLinkableAttendanceAccounts(schoolId) {
  const [accounts, students, studentAccounts, schoolAccounts] = await Promise.all([
    query(`SELECT u.id::text AS id, u.full_name AS name, u.email
           FROM app_users u JOIN role_grants r ON r.school_id = u.school_id AND r.app_user_id = u.id
           WHERE u.school_id = $1 AND u.is_active AND r.role = 'parent' ORDER BY u.full_name`, [schoolId]),
    query("SELECT id::text AS id, full_name AS name, admission_number AS \"admissionNumber\" FROM students WHERE school_id = $1 ORDER BY full_name", [schoolId]),
    query(`SELECT u.id::text AS id, u.full_name AS name, u.email, l.student_id::text AS "studentId",
                  st.full_name AS "studentName"
           FROM app_users u
           LEFT JOIN student_account_links l ON l.school_id = u.school_id AND l.app_user_id = u.id
           LEFT JOIN students st ON st.school_id = l.school_id AND st.id = l.student_id
           WHERE u.school_id = $1 AND (
             (u.is_active AND EXISTS (SELECT 1 FROM role_grants r WHERE r.school_id = u.school_id AND r.app_user_id = u.id AND r.role = 'student'))
             OR l.app_user_id IS NOT NULL
           ) ORDER BY u.full_name`, [schoolId]),
    query(`SELECT u.id::text AS id, u.full_name AS name, u.email,
                  COALESCE(ARRAY_AGG(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL), '{}') AS roles
           FROM app_users u LEFT JOIN role_grants r
             ON r.school_id = u.school_id AND r.app_user_id = u.id
           WHERE u.school_id = $1 AND u.is_active
           GROUP BY u.id ORDER BY u.full_name`, [schoolId]),
  ]);
  return { accounts: accounts.rows, students: students.rows, studentAccounts: studentAccounts.rows, schoolAccounts: schoolAccounts.rows };
}

export async function manageStudentAccountLink({ schoolId, actorUserId, accountId, studentId }) {
  if (!/^[1-9]\d*$/.test(String(accountId)) || !/^[1-9]\d*$/.test(String(studentId))) {
    throw new AppError(400, "VALIDATION_ERROR", "Valid account and student identifiers are required.");
  }
  try {
    return await withTransaction(async (client) => {
    const account = await client.query(
      `SELECT u.id FROM app_users u JOIN role_grants r
         ON r.school_id = u.school_id AND r.app_user_id = u.id AND r.role = 'student'
       WHERE u.school_id = $1 AND u.id = $2 AND u.is_active FOR UPDATE`,
      [schoolId, accountId],
    );
    const student = await client.query("SELECT id FROM students WHERE school_id = $1 AND id = $2 FOR UPDATE", [schoolId, studentId]);
    if (!account.rowCount || !student.rowCount) throw new AppError(404, "LINK_TARGET_NOT_FOUND", "Active student account or student not found in this school.");
    const existing = await client.query(
      `SELECT student_id::text AS "studentId" FROM student_account_links
       WHERE school_id = $1 AND app_user_id = $2 FOR UPDATE`,
      [schoolId, accountId],
    );
    if (existing.rowCount && existing.rows[0].studentId !== String(studentId)) {
      throw new AppError(409, "STUDENT_ACCOUNT_ALREADY_LINKED", "Unlink the existing student record before assigning a different one.");
    }
    const link = await client.query(
      `INSERT INTO student_account_links(school_id, app_user_id, student_id, verified_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (school_id, app_user_id) DO UPDATE SET verified_by = EXCLUDED.verified_by,
         verified_at = NOW()
       RETURNING school_id, app_user_id::text AS "accountId", student_id::text AS "studentId", verified_at AS "verifiedAt"`,
      [schoolId, accountId, studentId, actorUserId],
    );
    await client.query(
      `INSERT INTO audit_events(school_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'student.link.verified', 'student_account_link', $3, $4::jsonb)`,
      [schoolId, actorUserId, `${accountId}:${studentId}`, JSON.stringify({ accountId: String(accountId), studentId: String(studentId) })],
    );
    return link.rows[0];
    });
  } catch (error) {
    if (error?.code === "23505") {
      throw new AppError(409, "STUDENT_ALREADY_LINKED", "This student record is already linked to another student account.");
    }
    throw error;
  }
}

export async function unlinkStudentAccount({ schoolId, actorUserId, accountId, studentId }) {
  if (!/^[1-9]\d*$/.test(String(accountId)) || !/^[1-9]\d*$/.test(String(studentId))) {
    throw new AppError(400, "VALIDATION_ERROR", "Valid account and student identifiers are required.");
  }
  return withTransaction(async (client) => {
    const link = await client.query(
      `DELETE FROM student_account_links
       WHERE school_id = $1 AND app_user_id = $2 AND student_id = $3
       RETURNING app_user_id::text AS "accountId", student_id::text AS "studentId"`,
      [schoolId, accountId, studentId],
    );
    if (!link.rowCount) throw new AppError(404, "LINK_NOT_FOUND", "Student account link not found.");
    await client.query(
      `INSERT INTO audit_events(school_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'student.link.revoked', 'student_account_link', $3, $4::jsonb)`,
      [schoolId, actorUserId, `${accountId}:${studentId}`, JSON.stringify({ accountId: String(accountId), studentId: String(studentId) })],
    );
    return link.rows[0];
  });
}

export async function listAuthProvisioningRecovery(schoolId) {
  const result = await query(
    `SELECT id::text AS id, email, full_name AS "fullName", role, roles, auth_user_id AS "authUserId",
            status, error_code AS "errorCode", created_at AS "createdAt"
     FROM admin_auth_provisioning_attempts
     WHERE school_id = $1 AND status IN ('started', 'auth_created', 'recovery_required')
     ORDER BY created_at DESC`,
    [schoolId],
  );
  return result.rows;
}

async function attachProvisionedUser(client, attempt, schoolId, actorUserId) {
  const roles = Array.isArray(attempt.roles) && attempt.roles.length ? attempt.roles : attempt.role ? [attempt.role] : [];
  const userRes = await client.query(
    `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name, is_active)
     VALUES ($1, $2, $3, $4, TRUE) RETURNING id`,
    [schoolId, attempt.auth_user_id, attempt.email, attempt.full_name],
  );
  const userId = userRes.rows[0].id;
  for (const role of roles) {
    await client.query(
      `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
       VALUES ($1, $2, $3, $4) ON CONFLICT (school_id, app_user_id, role) DO NOTHING`,
      [schoolId, userId, role, actorUserId],
    );
  }
  if (roles.includes("teacher")) {
    await client.query(
      `INSERT INTO staff_identities
         (school_id, app_user_id, employee_code, job_title, department, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)`,
      [schoolId, userId, attempt.employee_code, attempt.job_title, attempt.department],
    );
  }
  await client.query(
    `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
     VALUES ($1, $2, 'user.created', 'app_user', $3, $4::jsonb)`,
    [schoolId, actorUserId, String(userId), JSON.stringify({ roles, recoveryReference: attempt.id })],
  );
  await client.query(
    `UPDATE admin_auth_provisioning_attempts
     SET status = 'completed', error_code = NULL, completed_at = NOW(), updated_at = NOW()
     WHERE school_id = $1 AND id = $2`,
    [schoolId, attempt.id],
  );
  return findSchoolUser(client, schoolId, userId);
}

export async function retryAuthProvisioningRecovery({ schoolId, actorUserId, attemptId }) {
  if (typeof attemptId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attemptId)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid recovery reference.");
  }
  try {
    return await withTransaction(async (client) => {
      const attemptRes = await client.query(
        `SELECT * FROM admin_auth_provisioning_attempts
         WHERE school_id = $1 AND id = $2 FOR UPDATE`,
        [schoolId, attemptId],
      );
      const attempt = attemptRes.rows[0];
      if (!attempt) throw new AppError(404, "RECOVERY_NOT_FOUND", "Provisioning recovery record not found.");
      if (!attempt.auth_user_id || !["auth_created", "recovery_required"].includes(attempt.status)) {
        throw new AppError(409, "RECOVERY_NOT_READY", "This attempt needs manual Neon Auth reconciliation before retrying.");
      }
      return attachProvisionedUser(client, attempt, schoolId, actorUserId);
    });
  } catch (error) {
    if (error?.code === "23505") {
      throw new AppError(409, "RECOVERY_ACCOUNT_CONFLICT", "The Auth identity or email is already linked. Review the account before retrying.");
    }
    throw error;
  }
}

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

export async function createSchoolUser({
  schoolId, actorUserId, email, fullName, password, role,
  roles, employeeCode, jobTitle, department, provisionAuthUser,
}, dependencies = {}) {
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const cleanName = typeof fullName === "string" ? fullName.trim() : "";
  const cleanPassword = typeof password === "string" ? password : "";
  const cleanEmployeeCode =
    typeof employeeCode === "string" ? employeeCode.trim() : "";
  const cleanJobTitle =
    typeof jobTitle === "string" ? jobTitle.trim() : null;
  const cleanDepartment =
    typeof department === "string" ? department.trim() : null;
  const requestedRoles = Array.isArray(roles) ? roles : role ? [role] : [];
  const uniqueRoles = [...new Set(requestedRoles)];

  const fields = [];
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    fields.push({ field: "email", message: "Provide a valid email address." });
  }
  if (!cleanName) {
    fields.push({ field: "fullName", message: "Full name is required." });
  }
  if (cleanPassword.length < 8) {
    fields.push({ field: "password", message: "Password must be at least 8 characters." });
  }
  if (!Array.isArray(requestedRoles) || requestedRoles.some((requestedRole) => !VALID_ROLES.includes(requestedRole))) {
    fields.push({ field: "roles", message: `Roles must be chosen from: ${VALID_ROLES.join(", ")}.` });
  }
  if (uniqueRoles.includes("teacher") && !cleanEmployeeCode) {
    fields.push({
      field: "employeeCode",
      message: "Employee code is required for a teacher account.",
    });
  }
  if (fields.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid user details.", fields);
  }

  const dbQuery = dependencies.query ?? query;
  const transaction = dependencies.withTransaction ?? withTransaction;
  const signUp = dependencies.signUp ?? ((url, options) => fetch(url, options));

  const existingUser = await dbQuery(
    "SELECT id FROM app_users WHERE school_id = $1 AND lower(email) = $2 LIMIT 1",
    [schoolId, cleanEmail],
  );
  if (existingUser.rows?.length > 0) {
    throw new AppError(409, "USER_EMAIL_CONFLICT", "A school user with this email already exists.");
  }
  if (cleanEmployeeCode) {
    const existingStaff = await dbQuery(
      "SELECT id FROM staff_identities WHERE school_id = $1 AND employee_code = $2 LIMIT 1",
      [schoolId, cleanEmployeeCode],
    );
    if (existingStaff.rows?.length > 0) {
      throw new AppError(409, "STAFF_CODE_CONFLICT", "A staff member with this employee code already exists.");
    }
  }

  const attemptId = (dependencies.randomUUID ?? randomUUID)();
  await dbQuery(
    `INSERT INTO admin_auth_provisioning_attempts
       (id, school_id, requested_by, email, full_name, role, roles, employee_code, job_title, department, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'started')`,
    [attemptId, schoolId, actorUserId, cleanEmail, cleanName, uniqueRoles[0] ?? null, uniqueRoles,
      cleanEmployeeCode || null, cleanJobTitle, cleanDepartment],
  );

  const markAttempt = async (status, authUserId = null, errorCode = null) => {
    await dbQuery(
      `UPDATE admin_auth_provisioning_attempts
       SET status = $1, auth_user_id = COALESCE($2, auth_user_id), error_code = $3, updated_at = NOW()
       WHERE school_id = $4 AND id = $5`,
      [status, authUserId, errorCode, schoolId, attemptId],
    );
  };

  let neonAuthUserId;
  if (typeof (provisionAuthUser ?? dependencies.provisionAuthUser) === "function") {
    try {
      neonAuthUserId = await (provisionAuthUser ?? dependencies.provisionAuthUser)({ email: cleanEmail, password: cleanPassword, fullName: cleanName });
    } catch {
      await markAttempt("auth_failed", null, "auth_signup_rejected");
      throw new AppError(502, "AUTH_PROVISION_FAILED", "Could not provision account in Neon Auth.");
    }
  } else {
    const baseUrl = config.NEON_AUTH_BASE_URL.replace(/\/$/, "");
    let signUpRes;
    try {
      signUpRes = await signUp(`${baseUrl}/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: config.CORS_ORIGIN },
        body: JSON.stringify({ email: cleanEmail, password: cleanPassword, name: cleanName }),
      });
    } catch {
      await markAttempt("auth_failed", null, "auth_unavailable");
      throw new AppError(502, "AUTH_PROVISION_FAILED", "Could not provision account in Neon Auth.");
    }
    if (!signUpRes.ok) {
      await markAttempt("auth_failed", null, "auth_signup_rejected");
      throw new AppError(signUpRes.status === 409 || signUpRes.status === 422 ? 409 : 502, "AUTH_PROVISION_FAILED", "Could not provision account in Neon Auth.");
    }
    let signUpBody;
    try { signUpBody = await signUpRes.json(); }
    catch {
      try { await markAttempt("recovery_required", null, "auth_response_invalid"); }
      catch { console.error("Neon Auth signup response requires manual reconciliation.", { recoveryReference: attemptId }); }
      throw new AppError(502, "AUTH_RECOVERY_REQUIRED", `Neon Auth signup response could not be reconciled. Recovery reference: ${attemptId}.`);
    }
    neonAuthUserId = signUpBody?.user?.id;
  }
  if (typeof neonAuthUserId !== "string" || !neonAuthUserId) {
    await markAttempt("recovery_required", null, "auth_user_id_missing");
    throw new AppError(502, "AUTH_RECOVERY_REQUIRED", `Neon Auth responded without a user ID. Recovery reference: ${attemptId}.`);
  }

  try {
    await markAttempt("auth_created", neonAuthUserId, null);
  } catch {
    console.error("Auth account provisioned but its recovery record could not be updated.", { recoveryReference: attemptId });
    throw new AppError(502, "AUTH_RECOVERY_REQUIRED", `Neon Auth account needs reconciliation. Recovery reference: ${attemptId}.`);
  }

  try {
    return await transaction(async (client) => {
      const userRes = await client.query(
        `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name, is_active)
         VALUES ($1, $2, $3, $4, TRUE) RETURNING id`,
        [schoolId, neonAuthUserId, cleanEmail, cleanName],
      );
      const userId = userRes.rows[0].id;
      for (const requestedRole of uniqueRoles) {
        await client.query(
          `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
           VALUES ($1, $2, $3, $4)`,
          [schoolId, userId, requestedRole, actorUserId],
        );
      }
      if (cleanEmployeeCode || uniqueRoles.includes("teacher")) {
        await client.query(
          `INSERT INTO staff_identities
             (school_id, app_user_id, employee_code, job_title, department, is_active)
           VALUES ($1, $2, $3, $4, $5, TRUE)`,
          [schoolId, userId, cleanEmployeeCode, cleanJobTitle, cleanDepartment],
        );
      }
      await client.query(
        `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, 'user.created', 'app_user', $3, $4::jsonb)`,
        [schoolId, actorUserId, String(userId), JSON.stringify({ roles: uniqueRoles })],
      );
      await client.query(
        `UPDATE admin_auth_provisioning_attempts
         SET status = 'completed', completed_at = NOW(), updated_at = NOW()
         WHERE school_id = $1 AND id = $2 AND status = 'auth_created'`,
        [schoolId, attemptId],
      );
      return findSchoolUser(client, schoolId, userId);
    });
  } catch (error) {
    try {
      await markAttempt("recovery_required", neonAuthUserId,
        error?.code === "23505" ? "account_conflict" : "database_link_failed");
    } catch {
      console.error("Auth account requires manual database reconciliation.", { recoveryReference: attemptId });
    }
    throw new AppError(502, "AUTH_RECOVERY_REQUIRED", `Neon Auth account was created but school account linking failed. Recovery reference: ${attemptId}.`);
  }
}

export async function updateUserStatus({ schoolId, actorUserId, targetUserId, isActive }) {
  if (typeof isActive !== "boolean") {
    throw new AppError(400, "VALIDATION_ERROR", "isActive must be a boolean.");
  }
  if (String(actorUserId) === String(targetUserId) && !isActive) {
    throw new AppError(409, "SELF_DEACTIVATE_FORBIDDEN", "You cannot deactivate your own account.");
  }

  return withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT id, is_active FROM app_users WHERE school_id = $1 AND id = $2 FOR UPDATE`,
      [schoolId, targetUserId],
    );
    if (!existing.rowCount) {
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
