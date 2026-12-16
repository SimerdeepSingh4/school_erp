import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { closeMongo, nextId, runMongoMigrations } from "../src/config/db.js";
import { issueAuthActionToken } from "../src/controllers/auth.controller.js";
import {
  AppUser,
  AuditEvent,
  AuthActionToken,
  AuthCredential,
  AuthSession,
  RoleGrant,
  School,
} from "../src/models/index.js";
import { createMongoApp } from "../src/routes/mongoSlice1.js";

describe("MongoDB Phase 6 · ERP-owned bcrypt + JWT authentication, refresh rotation, reuse detection, and recovery", () => {
  let server;
  let baseUrl;
  let schoolId;
  let adminSub;
  let adminEmail;
  let lastResetToken = null;

  async function api(path, { token, cookie, method = "GET", body } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get("set-cookie");
    const text = await response.text();
    return {
      status: response.status,
      setCookie,
      body: text ? JSON.parse(text) : null,
    };
  }

  function extractRefreshCookie(setCookieHeader) {
    if (!setCookieHeader) return null;
    const match = /erp_refresh=([^;]+)/.exec(setCookieHeader);
    return match ? `erp_refresh=${match[1]}` : null;
  }

  before(async () => {
    await runMongoMigrations();
    const app = createMongoApp({
      onResetTokenIssued: ({ token }) => {
        lastResetToken = token;
      },
    });

    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const tag = crypto.randomBytes(4).toString("hex");
    schoolId = await nextId("schools");
    await School.create({
      id: schoolId,
      code: `p6-${tag}`,
      name: `Phase6 School ${tag}`,
      createdAt: new Date(),
    });

    const userId = await nextId("app_users");
    adminSub = `local-sub-p6-${tag}`;
    adminEmail = `admin-p6-${tag}@school.test`;
    await AppUser.create({
      id: userId,
      schoolId,
      neonAuthUserId: adminSub,
      email: adminEmail,
      fullName: "Phase6 Admin",
      isActive: true,
      createdAt: new Date(),
    });
    const grantId = await nextId("role_grants");
    await RoleGrant.create({
      id: grantId,
      schoolId,
      appUserId: userId,
      role: "admin",
      grantedBy: userId,
      createdAt: new Date(),
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (schoolId) {
      await Promise.all([
        AuthActionToken.deleteMany({ email: adminEmail }),
        AuthCredential.deleteMany({ subject: adminSub }),
        AuthSession.deleteMany({ subject: adminSub }),
        RoleGrant.deleteMany({ schoolId }),
        AppUser.deleteMany({ schoolId }),
        AuditEvent.deleteMany({ schoolId }),
        School.deleteMany({ id: schoolId }),
      ]);
    }
    await closeMongo();
  });

  test("activation enforces 72-byte limit, login + refresh rotation + reuse detection, forgot/reset password, logout, and disablement", async () => {
    // 1. Issue activation token
    const actToken = await issueAuthActionToken({
      subject: adminSub,
      email: adminEmail,
      purpose: "activate",
      ttlMinutes: 30,
    });

    // Reject > 72 UTF-8 byte password
    const tooLongRes = await api("/api/v1/auth/activate", {
      method: "POST",
      body: { token: actToken, password: "a".repeat(73) },
    });
    assert.equal(tooLongRes.status, 400);
    assert.equal(tooLongRes.body.error.code, "PASSWORD_TOO_LONG");

    // Valid activation succeeds and consumes single-use token
    const actRes = await api("/api/v1/auth/activate", {
      method: "POST",
      body: { token: actToken, password: "StrongPassword123!" },
    });
    assert.equal(actRes.status, 200);
    assert.equal(actRes.body.activated, true);

    const replayAct = await api("/api/v1/auth/activate", {
      method: "POST",
      body: { token: actToken, password: "StrongPassword123!" },
    });
    assert.equal(replayAct.status, 400);

    // 2. Login + /auth/me
    const loginRes = await api("/api/v1/auth/login", {
      method: "POST",
      body: { email: adminEmail, password: "StrongPassword123!" },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    const cookie1 = extractRefreshCookie(loginRes.setCookie);
    assert.ok(cookie1);

    const meRes = await api("/api/v1/auth/me", { token: loginRes.body.token });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.email, adminEmail);

    // 3. Refresh rotation + reuse detection
    const refreshRes = await api("/api/v1/auth/refresh", {
      method: "POST",
      cookie: cookie1,
    });
    assert.equal(refreshRes.status, 200);
    const rotatedAccessToken = refreshRes.body.token;
    const cookie2 = extractRefreshCookie(refreshRes.setCookie);
    assert.ok(cookie2 && cookie2 !== cookie1);

    // Replaying cookie1 detects reuse and revokes the entire session family
    const reuseRes = await api("/api/v1/auth/refresh", {
      method: "POST",
      cookie: cookie1,
    });
    assert.equal(reuseRes.status, 401);
    assert.equal(reuseRes.body.error.code, "TOKEN_REUSE_DETECTED");

    const revokedMe = await api("/api/v1/auth/me", { token: rotatedAccessToken });
    assert.equal(revokedMe.status, 401);

    // 4. Forgot password returns identical 200 for unknown and known emails; reset invalidates active sessions
    const unknownForgot = await api("/api/v1/auth/forgot-password", {
      method: "POST",
      body: { email: "nobody@unknown.test" },
    });
    assert.equal(unknownForgot.status, 200);
    assert.deepEqual(unknownForgot.body, { sent: true });

    const knownForgot = await api("/api/v1/auth/forgot-password", {
      method: "POST",
      body: { email: adminEmail },
    });
    assert.equal(knownForgot.status, 200);
    assert.deepEqual(knownForgot.body, { sent: true });
    assert.ok(lastResetToken);

    const loginBeforeReset = await api("/api/v1/auth/login", {
      method: "POST",
      body: { email: adminEmail, password: "StrongPassword123!" },
    });
    assert.equal(loginBeforeReset.status, 200);

    const resetRes = await api("/api/v1/auth/reset-password", {
      method: "POST",
      body: { token: lastResetToken, password: "NewPassword456!" },
    });
    assert.equal(resetRes.status, 200);

    // Session issued before reset is immediately invalidated
    const staleAfterReset = await api("/api/v1/auth/me", { token: loginBeforeReset.body.token });
    assert.equal(staleAfterReset.status, 401);

    // 5. Login with new password + logout immediately invalidates access token
    const loginNew = await api("/api/v1/auth/login", {
      method: "POST",
      body: { email: adminEmail, password: "NewPassword456!" },
    });
    assert.equal(loginNew.status, 200);
    const cookieNew = extractRefreshCookie(loginNew.setCookie);

    const logoutRes = await api("/api/v1/auth/logout", {
      method: "POST",
      token: loginNew.body.token,
      cookie: cookieNew,
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutMe = await api("/api/v1/auth/me", { token: loginNew.body.token });
    assert.equal(afterLogoutMe.status, 401);

    // 6. Disabled account is denied on login
    await AppUser.updateOne({ schoolId, neonAuthUserId: adminSub }, { $set: { isActive: false } });
    const disabledLogin = await api("/api/v1/auth/login", {
      method: "POST",
      body: { email: adminEmail, password: "NewPassword456!" },
    });
    assert.equal(disabledLogin.status, 401);
  });
});
