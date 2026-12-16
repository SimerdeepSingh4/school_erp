import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import { createApp } from "../src/app.js";
import config from "../src/config/config.js";
import { closePool, query } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import {
  CONTRACT_VERSION,
  seedSharedContractFixtures,
} from "./fixtures/sharedContractFixtures.js";

describe(`Stage 1 shared contracts and access revocation (v${CONTRACT_VERSION})`, () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  let fixtures;
  let tokens;

  async function signTestJwt(sub) {
    return new SignJWT({})
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject(sub)
      .setIssuer(config.NEON_AUTH_BASE_URL)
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
    const responseBody = response.status === 204 ? null : await response.json();
    return { response, body: responseBody };
  }

  before(async () => {
    await runMigrations();

    const pair = await generateKeyPair("EdDSA");
    privateKey = pair.privateKey;
    publicKey = pair.publicKey;

    fixtures = await seedSharedContractFixtures();
    tokens = {
      adminA: await signTestJwt(fixtures.users.adminA.authSub),
      activeTeacherA: await signTestJwt(fixtures.users.activeTeacherA.authSub),
      revokedTeacherA: await signTestJwt(fixtures.users.revokedTeacherA.authSub),
      unassignedTeacherA: await signTestJwt(
        fixtures.users.unassignedTeacherA.authSub
      ),
      teacherB: await signTestJwt(fixtures.users.teacherB.authSub),
    };

    const app = createApp({
      verifyToken: async (token) => {
        const { payload } = await jwtVerify(token, publicKey, {
          algorithms: ["EdDSA"],
          issuer: config.NEON_AUTH_BASE_URL,
        });
        return payload;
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
    if (fixtures) {
      await fixtures.cleanup();
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  test("demonstrates allowed read, empty section case, and composite section key isolation", async () => {
    const { activeSessionA } = fixtures.sessions;
    const { classA } = fixtures.classes;
    const { activeSectionAA, emptySectionAB, prevSectionAA } = fixtures.sections;

    // Allowed read: assigned teacher accesses Class 1 · A in active session.
    const allowedRes = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${activeSessionA.id}&classId=${classA.id}&sectionId=${activeSectionAA.id}`,
      { token: tokens.activeTeacherA }
    );
    assert.equal(allowedRes.response.status, 200);
    assert.equal(allowedRes.body.allowed, true);
    assert.equal(allowedRes.body.assignment.sectionId, activeSectionAA.id);
    assert.equal(allowedRes.body.assignment.academicSessionId, activeSessionA.id);

    // Same-name students in fixture remain distinct by ID & admissionNumber.
    assert.equal(fixtures.students.stuAarav1.fullName, "Aarav Sharma");
    assert.equal(fixtures.students.stuAarav2.fullName, "Aarav Sharma");
    assert.notEqual(
      fixtures.students.stuAarav1.id,
      fixtures.students.stuAarav2.id
    );
    assert.notEqual(
      fixtures.students.stuAarav1.admissionNumber,
      fixtures.students.stuAarav2.admissionNumber
    );

    // Empty section case: assigned teacher has access to Class 1 · B which has 0 enrolments.
    const emptySectionAccess = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${activeSessionA.id}&classId=${classA.id}&sectionId=${emptySectionAB.id}`,
      { token: tokens.activeTeacherA }
    );
    assert.equal(emptySectionAccess.response.status, 200);
    assert.equal(emptySectionAccess.body.allowed, true);

    const emptyEnrolments = await query(
      `SELECT id
       FROM student_enrolments
       WHERE school_id = $1 AND academic_session_id = $2 AND class_id = $3 AND section_id = $4`,
      [
        fixtures.schools.schoolA.id,
        activeSessionA.id,
        classA.id,
        emptySectionAB.id,
      ]
    );
    assert.equal(emptyEnrolments.rowCount, 0);

    // Repeated section label "A" in previous closed session cannot be used under active session ID.
    assert.notEqual(prevSectionAA.id, activeSectionAA.id);
    const crossSessionSection = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${activeSessionA.id}&classId=${classA.id}&sectionId=${prevSectionAA.id}`,
      { token: tokens.activeTeacherA }
    );
    assert.equal(crossSessionSection.response.status, 403);
    assert.equal(
      crossSessionSection.body.error.code,
      "TEACHER_ASSIGNMENT_REQUIRED"
    );

    // Reconciled dated roster contract: returns session, section (with academicSessionId & className), revision, and eligible placements only.
    const rosterRes = await api(
      `/api/v1/teacher/sections/${activeSectionAA.id}/roster?academicSessionId=${activeSessionA.id}&date=2026-04-15`,
      { token: tokens.activeTeacherA }
    );
    assert.equal(rosterRes.response.status, 200);
    assert.equal(rosterRes.body.date, "2026-04-15");
    assert.equal(rosterRes.body.revision, 0);
    assert.equal(rosterRes.body.section.id, activeSectionAA.id);
    assert.equal(rosterRes.body.section.academicSessionId, activeSessionA.id);
    assert.equal(rosterRes.body.section.classId, classA.id);
    assert.equal(rosterRes.body.section.className, "Class 1");
    assert.equal(rosterRes.body.students.length, 3);
    assert.equal(
      rosterRes.body.students.filter((s) => s.displayName === "Aarav Sharma").length,
      2
    );
    assert.ok(rosterRes.body.students.every((s) => s.placementId && s.enrolmentId && s.studentId && s.admissionNumber));
    assert.ok(rosterRes.body.students.every((s) => !("guardianPhone" in s) && !("guardianEmail" in s)));

    // Empty eligible section returns 200 with students: [].
    const emptyRosterRes = await api(
      `/api/v1/teacher/sections/${emptySectionAB.id}/roster?academicSessionId=${activeSessionA.id}&date=2026-04-15`,
      { token: tokens.activeTeacherA }
    );
    assert.equal(emptyRosterRes.response.status, 200);
    assert.deepEqual(emptyRosterRes.body.students, []);
  });

  test("denies unassigned, cross-school, and revoked teacher reads and blocks teacher settings writes", async () => {
    const { activeSessionA } = fixtures.sessions;
    const { classA, classB } = fixtures.classes;
    const { activeSectionAA, sectionBA } = fixtures.sections;

    // Unassigned teacher in same school is denied.
    const unassignedRes = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${activeSessionA.id}&classId=${classA.id}&sectionId=${activeSectionAA.id}`,
      { token: tokens.unassignedTeacherA }
    );
    assert.equal(unassignedRes.response.status, 403);
    assert.equal(unassignedRes.body.error.code, "TEACHER_ASSIGNMENT_REQUIRED");

    // Cross-school read with valid School B section ID is denied for School A teacher.
    const crossSchoolRes = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${activeSessionA.id}&classId=${classB.id}&sectionId=${sectionBA.id}`,
      { token: tokens.activeTeacherA }
    );
    assert.equal(crossSchoolRes.response.status, 403);

    // Revoked assignment is denied.
    const revokedAssignRes = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${activeSessionA.id}&classId=${classA.id}&sectionId=${activeSectionAA.id}`,
      { token: tokens.revokedTeacherA }
    );
    assert.equal(revokedAssignRes.response.status, 403);
    assert.equal(
      revokedAssignRes.body.error.code,
      "TEACHER_ASSIGNMENT_REQUIRED"
    );

    // Teacher cannot mutate school settings.
    const teacherSettingsRes = await api("/api/v1/admin/settings", {
      token: tokens.activeTeacherA,
      method: "PATCH",
      body: { name: "Unauthorized Rename" },
    });
    assert.equal(teacherSettingsRes.response.status, 403);
    assert.equal(teacherSettingsRes.body.error.code, "FORBIDDEN");
  });

  test("enforces role, assignment, and account deactivation immediately on the next request", async () => {
    const { activeSessionA } = fixtures.sessions;
    const { classA } = fixtures.classes;
    const { emptySectionAB } = fixtures.sections;
    const emptyAssignId = fixtures.assignments.emptySectionAssignment.id;

    // 1. Mid-session assignment revocation takes effect on the next request.
    const deactivateAssignRes = await api(
      `/api/v1/setup/teacher-assignments/${emptyAssignId}`,
      {
        token: tokens.adminA,
        method: "PATCH",
        body: { isActive: false },
      }
    );
    assert.equal(deactivateAssignRes.response.status, 200);

    const afterRevokeCheck = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${activeSessionA.id}&classId=${classA.id}&sectionId=${emptySectionAB.id}`,
      { token: tokens.activeTeacherA }
    );
    assert.equal(afterRevokeCheck.response.status, 403);
    assert.equal(
      afterRevokeCheck.body.error.code,
      "TEACHER_ASSIGNMENT_REQUIRED"
    );

    // 2. Mid-session role revocation takes effect on the next protected request.
    const revokeRoleRes = await api(
      `/api/v1/admin/users/${fixtures.users.activeTeacherA.id}/roles/teacher`,
      {
        token: tokens.adminA,
        method: "DELETE",
      }
    );
    assert.equal(revokeRoleRes.response.status, 200);

    const afterRoleRevoke = await api("/api/v1/teacher/workspace", {
      token: tokens.activeTeacherA,
    });
    assert.equal(afterRoleRevoke.response.status, 403);
    assert.equal(afterRoleRevoke.body.error.code, "FORBIDDEN");

    // 3. Deactivating an account blocks the same JWT on the next request with 401.
    await query("UPDATE app_users SET is_active = FALSE WHERE id = $1", [
      fixtures.users.unassignedTeacherA.id,
    ]);
    const deactivatedRes = await api("/api/v1/auth/me", {
      token: tokens.unassignedTeacherA,
    });
    assert.equal(deactivatedRes.response.status, 401);
    assert.equal(deactivatedRes.body.error.code, "ACCOUNT_UNAVAILABLE");
  });
});
