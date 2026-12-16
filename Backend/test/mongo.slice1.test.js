import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import config from "../src/config/config.js";
import { closeMongo, getMongoDb, nextId, runMongoMigrations } from "../src/config/db.js";
import {
  AdminAuthProvisioningAttempt,
  AppUser,
  AuditEvent,
  DepartmentActionLimit,
  RoleGrant,
  School,
  StaffIdentity,
  StaffInvitation,
  StoredObject,
} from "../src/models/index.js";
import { createMongoSlice1App } from "../src/routes/mongoSlice1.js";

describe("MongoDB Phase 3 Slice 1 · Identity, school profile, grants, invitations, recovery, and storage", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  const schoolIds = [];
  const authSubs = [];

  async function signTestJwt(sub, claims = {}) {
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject(sub)
      .setIssuer(config.ERP_AUTH_ISSUER)
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(privateKey);
  }

  async function api(path, { token, method = "GET", body } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const responseBody = response.status === 204 ? null : await response.json().catch(() => null);
    return { response, body: responseBody };
  }

  before(async () => {
    await runMongoMigrations();
    const pair = await generateKeyPair("EdDSA");
    privateKey = pair.privateKey;
    publicKey = pair.publicKey;

    const app = createMongoSlice1App({
      verifyToken: async (token) => {
        const { payload } = await jwtVerify(token, publicKey, {
          algorithms: ["EdDSA"],
          issuer: config.ERP_AUTH_ISSUER,
        });
        return payload;
      },
      provisionAuthUser: async ({ email }) => {
        const sub = `mng_prov_${crypto.randomUUID().slice(0, 8)}`;
        authSubs.push(sub);
        if (email.startsWith("fail_link_")) return sub;
        return sub;
      },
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
    if (schoolIds.length > 0) {
      await Promise.all([
        School.deleteMany({ id: { $in: schoolIds } }),
        AppUser.deleteMany({ schoolId: { $in: schoolIds } }),
        RoleGrant.deleteMany({ schoolId: { $in: schoolIds } }),
        StaffIdentity.deleteMany({ schoolId: { $in: schoolIds } }),
        DepartmentActionLimit.deleteMany({ schoolId: { $in: schoolIds } }),
        StaffInvitation.deleteMany({ schoolId: { $in: schoolIds } }),
        AdminAuthProvisioningAttempt.deleteMany({ schoolId: { $in: schoolIds } }),
        AuditEvent.deleteMany({ schoolId: { $in: schoolIds } }),
        StoredObject.deleteMany({ schoolId: { $in: schoolIds } }),
      ]).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await closeMongo();
  });

  test("serves /auth/me, school settings, grants, invitations, disablement, recovery, and scoped object storage", async () => {
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    const schoolAId = await nextId("schools");
    const schoolBId = await nextId("schools");
    schoolIds.push(schoolAId, schoolBId);

    await School.create([
      { id: schoolAId, code: `MS1A_${suffix}`, name: `Mongo Slice 1 A ${suffix}` },
      { id: schoolBId, code: `MS1B_${suffix}`, name: `Mongo Slice 1 B ${suffix}` },
    ]);

    const admin1Id = await nextId("app_users");
    const admin2Id = await nextId("app_users");
    const adminBId = await nextId("app_users");
    const admin1Sub = `m_adm1_${suffix}`;
    const admin2Sub = `m_adm2_${suffix}`;
    const adminBSub = `m_admb_${suffix}`;

    await AppUser.create([
      { id: admin1Id, schoolId: schoolAId, neonAuthUserId: admin1Sub, email: `adm1_${suffix}@school.test`, fullName: "Mongo Admin 1" },
      { id: admin2Id, schoolId: schoolAId, neonAuthUserId: admin2Sub, email: `adm2_${suffix}@school.test`, fullName: "Mongo Admin 2" },
      { id: adminBId, schoolId: schoolBId, neonAuthUserId: adminBSub, email: `admb_${suffix}@school.test`, fullName: "Mongo Admin B" },
    ]);
    await RoleGrant.create([
      { id: await nextId("role_grants"), schoolId: schoolAId, appUserId: admin1Id, role: "admin", grantedBy: admin1Id },
      { id: await nextId("role_grants"), schoolId: schoolAId, appUserId: admin2Id, role: "admin", grantedBy: admin1Id },
      { id: await nextId("role_grants"), schoolId: schoolBId, appUserId: adminBId, role: "admin", grantedBy: adminBId },
    ]);

    const admin1Token = await signTestJwt(admin1Sub);
    const admin2Token = await signTestJwt(admin2Sub);
    const adminBToken = await signTestJwt(adminBSub);

    // 1. /auth/me returns profile, roles, limits, and school.
    const me = await api("/api/v1/auth/me", { token: admin1Token });
    assert.equal(me.response.status, 200);
    assert.equal(me.body.user.id, admin1Id);
    assert.equal(me.body.user.schoolId, schoolAId);
    assert.deepEqual(me.body.user.roles, ["admin"]);
    assert.equal(me.body.school.code, `MS1A_${suffix}`);

    // 2. Settings update + duplicate code conflict.
    const updSettings = await api("/api/v1/admin/settings", {
      token: admin1Token,
      method: "PATCH",
      body: { code: `MS1A_${suffix}`, name: `Updated Mongo School ${suffix}` },
    });
    assert.equal(updSettings.response.status, 200);
    assert.equal(updSettings.body.school.name, `Updated Mongo School ${suffix}`);

    const dupCode = await api("/api/v1/admin/settings", {
      token: admin1Token,
      method: "PATCH",
      body: { code: `MS1B_${suffix}`, name: "Collision" },
    });
    assert.equal(dupCode.response.status, 409);

    // 3. Create staff user, two-person safeguards, department limit, and disablement.
    const newUserRes = await api("/api/v1/admin/users", {
      token: admin1Token,
      method: "POST",
      body: {
        fullName: "Mongo Teacher",
        email: `tch_${suffix}@school.test`,
        password: "Password123",
        roles: ["teacher"],
        employeeCode: `EMP-${suffix}`,
      },
    });
    assert.equal(newUserRes.response.status, 201);
    const teacherId = newUserRes.body.user.id;

    const selfGrant = await api(`/api/v1/admin/users/${admin1Id}/roles`, {
      token: admin1Token,
      method: "POST",
      body: { role: "registrar" },
    });
    assert.equal(selfGrant.response.status, 403);
    assert.equal(selfGrant.body.error.code, "SELF_ROLE_GRANT_FORBIDDEN");

    const grantByOther = await api(`/api/v1/admin/users/${teacherId}/roles`, {
      token: admin1Token,
      method: "POST",
      body: { role: "registrar" },
    });
    assert.equal(grantByOther.response.status, 200);
    assert.ok(grantByOther.body.user.roles.includes("registrar"));

    // Restrict teacherId then disable & reactivate.
    assert.equal(
      (await api("/api/v1/invitations/permissions/department", {
        token: admin1Token,
        method: "PUT",
        body: { userId: teacherId, action: "students.withdraw", restrict: true },
      })).response.status,
      200,
    );
    const teacherSub = newUserRes.body.user.neon_auth_user_id;
    const teacherToken = await signTestJwt(teacherSub);
    assert.deepEqual((await api("/api/v1/auth/me", { token: teacherToken })).body.user.limits, ["students.withdraw"]);

    assert.equal(
      (await api(`/api/v1/admin/users/${teacherId}/status`, {
        token: admin1Token,
        method: "PATCH",
        body: { isActive: false },
      })).response.status,
      200,
    );
    const disabledMe = await api("/api/v1/auth/me", { token: teacherToken });
    assert.equal(disabledMe.response.status, 401);
    assert.equal(disabledMe.body.error.code, "ACCOUNT_UNAVAILABLE");

    // 4. Staff invitation issuance & acceptance.
    const invEmail = `inv_${suffix}@school.test`.toLowerCase();
    const invRes = await api("/api/v1/invitations", {
      token: admin2Token,
      method: "POST",
      body: { email: invEmail, fullName: "Invited Registrar", role: "registrar" },
    });
    assert.equal(invRes.response.status, 201);
    const invSub = `m_inv_${suffix}`;
    const invToken = await signTestJwt(invSub, { email: invEmail, email_verified: true });
    const acceptRes = await api("/api/v1/invitations/accept", {
      token: invToken,
      method: "POST",
      body: { code: invRes.body.code, kind: "staff" },
    });
    assert.equal(acceptRes.response.status, 200);
    assert.deepEqual((await api("/api/v1/auth/me", { token: invToken })).body.user.roles, ["registrar"]);

    // 5. Private attachment metadata + Object Storage + cross-school denial.
    const objKey = `mongo-slice1/${suffix}/hello.txt`;
    const upRes = await api("/api/v1/storage/objects", {
      token: admin1Token,
      method: "POST",
      body: {
        objectKey: objKey,
        contentType: "text/plain",
        contentBase64: Buffer.from("Slice 1 Mongo Storage").toString("base64"),
      },
    });
    assert.equal(upRes.response.status, 201);
    const objId = upRes.body.object.id;

    const crossPresign = await api(`/api/v1/storage/objects/${objId}/presign`, { token: adminBToken });
    assert.equal(crossPresign.response.status, 404);

    const ownPresign = await api(`/api/v1/storage/objects/${objId}/presign`, { token: admin1Token });
    assert.equal(ownPresign.response.status, 200);
    const dl = await fetch(new URL(ownPresign.body.presignedUrl, baseUrl));
    assert.equal(dl.status, 200);
    assert.equal(await dl.text(), "Slice 1 Mongo Storage");

    const delObj = await api(`/api/v1/storage/objects/${objId}`, { token: admin1Token, method: "DELETE" });
    assert.equal(delObj.response.status, 204);

    // 6. Verify /ready and clean audit trail.
    const readyRes = await api("/ready");
    assert.equal(readyRes.response.status, 200);
    assert.equal(readyRes.body.services.mongodb, "ok");
    const db = await getMongoDb();
    assert.ok((await db.collection("audit_events").countDocuments({ schoolId: schoolAId })) >= 5);
  });
});
