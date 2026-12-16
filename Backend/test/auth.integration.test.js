import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import { createApp } from "../src/app.js";
import config from "../src/config/config.js";
import { closePool, query } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";

describe("Phase 2 authentication, roles, and admin settings", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  let schoolId;
  let adminUserId;
  let teacherUserId;
  let adminAuthSub;
  let teacherAuthSub;

  async function signTestJwt(sub, { expiresIn = "10m", customPrivateKey = privateKey } = {}) {
    return new SignJWT({})
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject(sub)
      .setIssuer(config.NEON_AUTH_BASE_URL)
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(customPrivateKey);
  }

  before(async () => {
    await runMigrations();

    const pair = await generateKeyPair("EdDSA");
    privateKey = pair.privateKey;
    publicKey = pair.publicKey;

    const suffix = crypto.randomUUID().slice(0, 8);
    const schoolRes = await query(
      `INSERT INTO schools (code, name)
       VALUES ($1, $2)
       RETURNING id`,
      [`AUTH_${suffix}`, `Auth Test School ${suffix}`]
    );
    schoolId = schoolRes.rows[0].id;

    adminAuthSub = `auth_admin_${suffix}`;
    teacherAuthSub = `auth_teacher_${suffix}`;

    const adminRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [schoolId, adminAuthSub, `admin_${suffix}@school.test`, "Test Admin"]
    );
    adminUserId = adminRes.rows[0].id;

    const teacherRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [schoolId, teacherAuthSub, `teacher_${suffix}@school.test`, "Test Teacher"]
    );
    teacherUserId = teacherRes.rows[0].id;

    await query(
      `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
       VALUES ($1, $2, 'admin', $2), ($1, $3, 'teacher', $2)`,
      [schoolId, adminUserId, teacherUserId]
    );

    const app = createApp({
      verifyToken: async (token) => {
        const { payload } = await jwtVerify(token, publicKey, {
          algorithms: ["EdDSA"],
          issuer: config.NEON_AUTH_BASE_URL,
        });
        return payload;
      },
      provisionAuthUser: async ({ email }) =>
        `auth_${email.replace(/[^a-z0-9]/gi, "_")}_${crypto.randomUUID().slice(0, 6)}`,
    });

    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (schoolId) {
      await query("DELETE FROM schools WHERE id = $1", [schoolId]).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  test("rejects signed-out, invalid, and expired sessions with 401", async () => {
    const noTokenRes = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert.equal(noTokenRes.status, 401);
    const noTokenBody = await noTokenRes.json();
    assert.equal(noTokenBody.error.code, "UNAUTHORIZED");

    const adminNoTokenRes = await fetch(`${baseUrl}/api/v1/admin/settings`);
    assert.equal(adminNoTokenRes.status, 401);

    const expiredToken = await signTestJwt(adminAuthSub, { expiresIn: "-5m" });
    const expiredRes = await fetch(`${baseUrl}/api/v1/admin/settings`, {
      headers: { authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expiredRes.status, 401);
    const expiredBody = await expiredRes.json();
    assert.equal(expiredBody.error.code, "INVALID_SESSION");

    const otherPair = await generateKeyPair("EdDSA");
    const wrongSigToken = await signTestJwt(adminAuthSub, {
      customPrivateKey: otherPair.privateKey,
    });
    const wrongSigRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${wrongSigToken}` },
    });
    assert.equal(wrongSigRes.status, 401);
  });

  test("allows teacher on /auth/me and denies teacher on admin routes with 403", async () => {
    const teacherToken = await signTestJwt(teacherAuthSub);

    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${teacherToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.id, teacherUserId);
    assert.deepEqual(meBody.user.roles, ["teacher"]);
    assert.equal(meBody.school, undefined);

    const settingsRes = await fetch(`${baseUrl}/api/v1/admin/settings`, {
      headers: { authorization: `Bearer ${teacherToken}` },
    });
    assert.equal(settingsRes.status, 403);
    const settingsBody = await settingsRes.json();
    assert.equal(settingsBody.error.code, "FORBIDDEN");
  });

  test("allows admin to read/update school settings, manage roles, and record audit events", async () => {
    const adminToken = await signTestJwt(adminAuthSub);

    const getRes = await fetch(`${baseUrl}/api/v1/admin/settings`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.school.id, schoolId);
    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(meRes.status, 200);
    const { school } = await meRes.json();
    assert.equal(school.id, getBody.school.id);
    assert.equal(school.name, getBody.school.name);
    assert.equal(school.code, getBody.school.code);

    const patchRes = await fetch(`${baseUrl}/api/v1/admin/settings`, {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${adminToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "Updated School Name" }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.school.name, "Updated School Name");

    const listUsersRes = await fetch(`${baseUrl}/api/v1/admin/users`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listUsersRes.status, 200);
    const listUsersBody = await listUsersRes.json();
    assert.equal(listUsersBody.users.length, 2);

    const grantRes = await fetch(
      `${baseUrl}/api/v1/admin/users/${teacherUserId}/roles`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${adminToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ role: "admissions" }),
      }
    );
    assert.equal(grantRes.status, 200);
    const grantBody = await grantRes.json();
    assert.deepEqual(grantBody.user.roles, ["admissions", "teacher"]);

    const revokeRes = await fetch(
      `${baseUrl}/api/v1/admin/users/${teacherUserId}/roles/admissions`,
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${adminToken}` },
      }
    );
    assert.equal(revokeRes.status, 200);
    const revokeBody = await revokeRes.json();
    assert.deepEqual(revokeBody.user.roles, ["teacher"]);

    const selfRevokeRes = await fetch(
      `${baseUrl}/api/v1/admin/users/${adminUserId}/roles/admin`,
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${adminToken}` },
      }
    );
    assert.equal(selfRevokeRes.status, 409);

    const auditRes = await query(
      `SELECT action
       FROM audit_events
       WHERE school_id = $1
       ORDER BY id ASC`,
      [schoolId]
    );
    assert.deepEqual(
      auditRes.rows.map((r) => r.action),
      ["school.settings.updated", "role.granted", "role.revoked"]
    );
  });

  test("allows admin to deactivate/reactivate another user, blocks self-deactivation, and denies inactive accounts", async () => {
    const adminToken = await signTestJwt(adminAuthSub);
    const teacherToken = await signTestJwt(teacherAuthSub);

    const selfDeactivateRes = await fetch(
      `${baseUrl}/api/v1/admin/users/${adminUserId}/status`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${adminToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ isActive: false }),
      }
    );
    assert.equal(selfDeactivateRes.status, 409);
    const selfDeactivateBody = await selfDeactivateRes.json();
    assert.equal(selfDeactivateBody.error.code, "SELF_DEACTIVATE_FORBIDDEN");

    const deactivateRes = await fetch(
      `${baseUrl}/api/v1/admin/users/${teacherUserId}/status`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${adminToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ isActive: false }),
      }
    );
    assert.equal(deactivateRes.status, 200);
    const deactivateBody = await deactivateRes.json();
    assert.equal(deactivateBody.user.is_active, false);

    const inactiveMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${teacherToken}` },
    });
    assert.equal(inactiveMeRes.status, 401);

    const reactivateRes = await fetch(
      `${baseUrl}/api/v1/admin/users/${teacherUserId}/status`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${adminToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ isActive: true }),
      }
    );
    assert.equal(reactivateRes.status, 200);
    const reactivateBody = await reactivateRes.json();
    assert.equal(reactivateBody.user.is_active, true);

    const activeMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${teacherToken}` },
    });
    assert.equal(activeMeRes.status, 200);
  });

  test("allows admin to create a new staff account with roles and staff profile, and rejects duplicates", async () => {
    const adminToken = await signTestJwt(adminAuthSub);
    const staffEmail = `newstaff_${crypto.randomUUID().slice(0, 6)}@school.test`;

    const createRes = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${adminToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fullName: "Priya Nair",
        email: staffEmail,
        password: "TempPassword123",
        roles: ["teacher", "admissions"],
        employeeCode: "EMP-901",
        jobTitle: "Mathematics Teacher",
        department: "Academics",
      }),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    assert.equal(createBody.user.full_name, "Priya Nair");
    assert.equal(createBody.user.email, staffEmail);
    assert.equal(createBody.user.employee_code, "EMP-901");
    assert.deepEqual(createBody.user.roles, ["admissions", "teacher"]);

    const dupEmailRes = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${adminToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fullName: "Duplicate Email",
        email: staffEmail,
        password: "TempPassword123",
        employeeCode: "EMP-902",
      }),
    });
    assert.equal(dupEmailRes.status, 409);
    assert.equal((await dupEmailRes.json()).error.code, "USER_EMAIL_CONFLICT");

    const dupCodeRes = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${adminToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fullName: "Duplicate Code",
        email: `other_${staffEmail}`,
        password: "TempPassword123",
        employeeCode: "EMP-901",
      }),
    });
    assert.equal(dupCodeRes.status, 409);
    assert.equal((await dupCodeRes.json()).error.code, "STAFF_CODE_CONFLICT");
  });
});
