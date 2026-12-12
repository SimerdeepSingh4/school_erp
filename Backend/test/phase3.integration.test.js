import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import { createApp } from "../src/app.js";
import config from "../src/config/config.js";
import { closePool, query } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";

describe("Phase 3 academic setup and teacher assignment access", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  let schoolId;
  let otherSchoolId;
  let adminAuthSub;
  let teacherAuthSub;
  let adminToken;
  let teacherToken;
  let sessionOneId;
  let sessionTwoId;
  let classOneId;
  let classTwoId;
  let sectionOneId;
  let sectionOnePreviousId;
  let sectionTwoId;
  let subjectId;
  let otherSubjectId;
  let staffIdentityId;
  let assignmentId;
  let otherClassId;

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
    const responseBody = await response.json();
    return { response, body: responseBody };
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
      [`SETUP_${suffix}`, `Setup Test School ${suffix}`]
    );
    schoolId = schoolRes.rows[0].id;

    const otherSchoolRes = await query(
      `INSERT INTO schools (code, name)
       VALUES ($1, $2)
       RETURNING id`,
      [`OTHER_${suffix}`, `Other Test School ${suffix}`]
    );
    otherSchoolId = otherSchoolRes.rows[0].id;

    adminAuthSub = `setup_admin_${suffix}`;
    teacherAuthSub = `setup_teacher_${suffix}`;

    const adminRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [schoolId, adminAuthSub, `setup_admin_${suffix}@school.test`, "Setup Admin"]
    );
    const teacherRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [
        schoolId,
        teacherAuthSub,
        `setup_teacher_${suffix}@school.test`,
        "Setup Teacher",
      ]
    );
    const adminUserId = adminRes.rows[0].id;
    const teacherUserId = teacherRes.rows[0].id;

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
    });

    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    adminToken = await signTestJwt(adminAuthSub);
    teacherToken = await signTestJwt(teacherAuthSub);

    let result = await api("/api/v1/setup/sessions", {
      token: adminToken,
      method: "POST",
      body: {
        name: "2025-26",
        startDate: "2025-04-01",
        endDate: "2026-03-31",
        isCurrent: true,
      },
    });
    assert.equal(result.response.status, 201);
    sessionOneId = result.body.session.id;

    result = await api("/api/v1/setup/sessions", {
      token: adminToken,
      method: "POST",
      body: {
        name: "2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
      },
    });
    assert.equal(result.response.status, 201);
    sessionTwoId = result.body.session.id;

    result = await api("/api/v1/setup/classes", {
      token: adminToken,
      method: "POST",
      body: { name: "Class 8", code: "C8", sortOrder: 8 },
    });
    assert.equal(result.response.status, 201);
    classOneId = result.body.class.id;

    result = await api("/api/v1/setup/classes", {
      token: adminToken,
      method: "POST",
      body: { name: "Class 9", code: "C9", sortOrder: 9 },
    });
    assert.equal(result.response.status, 201);
    classTwoId = result.body.class.id;

    result = await api("/api/v1/setup/sections", {
      token: adminToken,
      method: "POST",
      body: {
        academicSessionId: sessionTwoId,
        classId: classOneId,
        name: "Section A",
        code: "A",
        capacity: 40,
      },
    });
    assert.equal(result.response.status, 201);
    sectionOneId = result.body.section.id;

    result = await api("/api/v1/setup/sections", {
      token: adminToken,
      method: "POST",
      body: {
        academicSessionId: sessionOneId,
        classId: classOneId,
        name: "Section A",
        code: "A",
        capacity: 30,
      },
    });
    assert.equal(result.response.status, 201);
    sectionOnePreviousId = result.body.section.id;

    result = await api("/api/v1/setup/sections", {
      token: adminToken,
      method: "POST",
      body: {
        academicSessionId: sessionTwoId,
        classId: classTwoId,
        name: "Section B",
        code: "B",
        capacity: 35,
      },
    });
    assert.equal(result.response.status, 201);
    sectionTwoId = result.body.section.id;

    result = await api("/api/v1/setup/subjects", {
      token: adminToken,
      method: "POST",
      body: { name: "Mathematics", code: "MATH" },
    });
    assert.equal(result.response.status, 201);
    subjectId = result.body.subject.id;

    result = await api("/api/v1/setup/subjects", {
      token: adminToken,
      method: "POST",
      body: { name: "Science", code: "SCI" },
    });
    assert.equal(result.response.status, 201);
    otherSubjectId = result.body.subject.id;

    result = await api(`/api/v1/setup/classes/${classOneId}/subjects`, {
      token: adminToken,
      method: "PUT",
      body: {
        academicSessionId: sessionOneId,
        subjectIds: [subjectId],
      },
    });
    assert.equal(result.response.status, 200);

    result = await api(`/api/v1/setup/classes/${classOneId}/subjects`, {
      token: adminToken,
      method: "PUT",
      body: {
        academicSessionId: sessionTwoId,
        subjectIds: [subjectId],
      },
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.body.subjects.length, 1);

    result = await api(`/api/v1/setup/sessions/${sessionTwoId}/current`, {
      token: adminToken,
      method: "POST",
    });
    assert.equal(result.response.status, 200);

    result = await api("/api/v1/setup/rooms", {
      token: adminToken,
      method: "POST",
      body: { name: "Room 101", code: "R101", capacity: 40 },
    });
    assert.equal(result.response.status, 201);

    result = await api("/api/v1/setup/staff-identities", {
      token: adminToken,
      method: "POST",
      body: {
        appUserId: teacherUserId,
        employeeCode: `EMP_${suffix}`,
        jobTitle: "Teacher",
        department: "Academic",
      },
    });
    assert.equal(result.response.status, 201);
    staffIdentityId = result.body.staffIdentity.id;

    result = await api("/api/v1/setup/teacher-assignments", {
      token: adminToken,
      method: "POST",
      body: {
        staffIdentityId,
        academicSessionId: sessionTwoId,
        classId: classOneId,
        sectionId: sectionOneId,
        subjectId,
      },
    });
    assert.equal(result.response.status, 201);
    assignmentId = result.body.assignment.id;

    const otherClassRes = await query(
      `INSERT INTO classes (school_id, name, code)
       VALUES ($1, 'Other Class', 'OTHER')
       RETURNING id`,
      [otherSchoolId]
    );
    otherClassId = otherClassRes.rows[0].id;
  });

  after(async () => {
    if (schoolId) {
      await query("DELETE FROM schools WHERE id = $1", [schoolId]).catch(() => {});
    }
    if (otherSchoolId) {
      await query("DELETE FROM schools WHERE id = $1", [otherSchoolId]).catch(
        () => {}
      );
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  test("preserves session history and sets one current session", async () => {
    const result = await api("/api/v1/setup/sessions", {
      token: adminToken,
    });
    assert.equal(result.response.status, 200);
    const first = result.body.sessions.find((session) => session.id === sessionOneId);
    const second = result.body.sessions.find(
      (session) => session.id === sessionTwoId
    );
    assert.equal(first.isCurrent, false);
    assert.equal(second.isCurrent, true);

    const previousSections = await api(
      `/api/v1/setup/sections?academicSessionId=${sessionOneId}`,
      { token: adminToken }
    );
    assert.equal(previousSections.response.status, 200);
    assert.equal(previousSections.body.sections.length, 1);
    assert.equal(
      previousSections.body.sections[0].id,
      sectionOnePreviousId
    );
    assert.equal(previousSections.body.sections[0].capacity, 30);

    const previousSubjects = await api(
      `/api/v1/setup/classes/${classOneId}/subjects?academicSessionId=${sessionOneId}`,
      { token: adminToken }
    );
    assert.equal(previousSubjects.response.status, 200);
    assert.equal(previousSubjects.body.subjects.length, 1);
    assert.equal(previousSubjects.body.subjects[0].subjectId, subjectId);

    const currentSubjects = await api(
      `/api/v1/setup/classes/${classOneId}/subjects?academicSessionId=${sessionTwoId}`,
      { token: adminToken }
    );
    assert.equal(currentSubjects.response.status, 200);
    assert.equal(currentSubjects.body.subjects.length, 1);
    assert.equal(currentSubjects.body.subjects[0].subjectId, subjectId);
  });

  test("allows the assigned teacher and denies an unassigned class", async () => {
    const assignments = await api(
      `/api/v1/teacher/assignments?academicSessionId=${sessionTwoId}`,
      { token: teacherToken }
    );
    assert.equal(assignments.response.status, 200);
    assert.equal(assignments.body.assignments.length, 1);
    assert.equal(assignments.body.assignments[0].classId, classOneId);

    const assigned = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${sessionTwoId}&classId=${classOneId}&sectionId=${sectionOneId}&subjectId=${subjectId}`,
      { token: teacherToken }
    );
    assert.equal(assigned.response.status, 200);
    assert.equal(assigned.body.allowed, true);

    const unassigned = await api(
      `/api/v1/teacher/assignments/check?academicSessionId=${sessionTwoId}&classId=${classTwoId}&sectionId=${sectionTwoId}`,
      { token: teacherToken }
    );
    assert.equal(unassigned.response.status, 403);
    assert.equal(unassigned.body.error.code, "TEACHER_ASSIGNMENT_REQUIRED");
  });

  test("enforces admin role and school scope", async () => {
    const deniedSetup = await api("/api/v1/setup/classes", {
      token: teacherToken,
    });
    assert.equal(deniedSetup.response.status, 403);

    const crossSchool = await api(
      `/api/v1/setup/classes/${otherClassId}`,
      { token: adminToken }
    );
    assert.equal(crossSchool.response.status, 404);
    assert.equal(crossSchool.body.error.code, "CLASS_NOT_FOUND");

    const deactivate = await api(
      `/api/v1/setup/teacher-assignments/${assignmentId}`,
      {
        token: adminToken,
        method: "PATCH",
        body: { isActive: false },
      }
    );
    assert.equal(deactivate.response.status, 200);
    assert.equal(deactivate.body.assignment.isActive, false);

    const deniedAfterDeactivate = await api(
      `/api/v1/teacher/classes/${classOneId}/sections/${sectionOneId}/access`,
      { token: teacherToken }
    );
    assert.equal(deniedAfterDeactivate.response.status, 403);
  });

  test("reports section capacity without inventing enrollment counts", async () => {
    const summary = await api(
      `/api/v1/setup/sections/capacity-summary?academicSessionId=${sessionTwoId}`,
      { token: adminToken }
    );
    assert.equal(summary.response.status, 200);
    assert.equal(summary.body.summary.length, 2);
    const section = summary.body.summary.find(
      (row) => row.sectionId === sectionOneId
    );
    assert.equal(section.capacity, 40);
    assert.equal(section.enrolledCount, null);
    assert.equal(section.availableSeats, null);
    assert.equal(section.enrollmentStatus, "enrollment_tracking_unavailable");

    const available = await api(
      `/api/v1/setup/sections/available-seats?academicSessionId=${sessionTwoId}`,
      { token: adminToken }
    );
    assert.equal(available.response.status, 200);
    assert.equal(available.body.enrollmentTrackingAvailable, false);
  });

  test("creates bulk assignments and reports workload", async () => {
    const bulk = await api("/api/v1/setup/teacher-assignments/bulk", {
      token: adminToken,
      method: "POST",
      body: {
        assignments: [
          {
            staffIdentityId,
            academicSessionId: sessionTwoId,
            classId: classOneId,
            sectionId: sectionOneId,
          },
        ],
      },
    });
    assert.equal(bulk.response.status, 201);
    assert.equal(bulk.body.createdCount, 1);

    const workload = await api(
      `/api/v1/setup/teacher-assignments/workload?academicSessionId=${sessionTwoId}&staffIdentityId=${staffIdentityId}`,
      { token: adminToken }
    );
    assert.equal(workload.response.status, 200);
    assert.equal(workload.body.workload.length, 1);
    assert.equal(workload.body.workload[0].assignmentCount, 1);
    assert.equal(workload.body.workload[0].sectionCount, 1);
  });

  test("reads assignment history and audit events", async () => {
    const history = await api(
      `/api/v1/setup/teacher-assignments/${assignmentId}/history`,
      { token: adminToken }
    );
    assert.equal(history.response.status, 200);
    assert.ok(
      history.body.history.some(
        (event) => event.action === "teacher_assignment.created"
      )
    );
    assert.ok(
      history.body.history.some(
        (event) => event.action === "teacher_assignment.deactivated"
      )
    );

    const audit = await api(
      `/api/v1/setup/audit-events?targetType=teacher_assignment&targetId=${assignmentId}&limit=20`,
      { token: adminToken }
    );
    assert.equal(audit.response.status, 200);
    assert.ok(audit.body.events.length >= 2);

    const recordHistory = await api(
      `/api/v1/setup/audit-events/records/teacher_assignment/${assignmentId}`,
      { token: adminToken }
    );
    assert.equal(recordHistory.response.status, 200);
    assert.ok(recordHistory.body.events.length >= 2);
  });

  test("closes and activates sessions with lifecycle history", async () => {
    const close = await api(
      `/api/v1/setup/sessions/${sessionTwoId}/close`,
      { token: adminToken, method: "PATCH" }
    );
    assert.equal(close.response.status, 200);
    assert.equal(close.body.session.status, "closed");
    assert.equal(close.body.session.isCurrent, false);

    const activate = await api(
      `/api/v1/setup/sessions/${sessionOneId}/activate`,
      { token: adminToken, method: "PATCH" }
    );
    assert.equal(activate.response.status, 200);
    assert.equal(activate.body.session.status, "active");
    assert.equal(activate.body.session.isCurrent, true);

    const history = await api(
      `/api/v1/setup/sessions/${sessionOneId}/history`,
      { token: adminToken }
    );
    assert.equal(history.response.status, 200);
    assert.ok(
      history.body.history.some(
        (entry) => entry.nextStatus === "active"
      )
    );
  });

  test("rejects subject and section assignments outside their class session", async () => {
    const unconfiguredSubject = await api(
      "/api/v1/setup/teacher-assignments",
      {
        token: adminToken,
        method: "POST",
        body: {
          staffIdentityId,
          academicSessionId: sessionOneId,
          classId: classOneId,
          sectionId: sectionOnePreviousId,
          subjectId: otherSubjectId,
        },
      }
    );
    assert.equal(unconfiguredSubject.response.status, 409);
    assert.equal(
      unconfiguredSubject.body.error.code,
      "SUBJECT_NOT_CONFIGURED"
    );

    const mismatchedSection = await api(
      "/api/v1/setup/teacher-assignments",
      {
        token: adminToken,
        method: "POST",
        body: {
          staffIdentityId,
          academicSessionId: sessionOneId,
          classId: classOneId,
          sectionId: sectionOneId,
        },
      }
    );
    assert.equal(mismatchedSection.response.status, 409);
    assert.equal(
      mismatchedSection.body.error.code,
      "TEACHER_ASSIGNMENT_SCOPE_CONFLICT"
    );
  });

  test("creating a current session closes the previous active session", async () => {
    const created = await api("/api/v1/setup/sessions", {
      token: adminToken,
      method: "POST",
      body: {
        name: "2027-28",
        startDate: "2027-04-01",
        endDate: "2028-03-31",
        isCurrent: true,
      },
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.session.status, "active");

    const previous = await api(
      `/api/v1/setup/sessions/${sessionOneId}`,
      { token: adminToken }
    );
    assert.equal(previous.response.status, 200);
    assert.equal(previous.body.session.status, "closed");
    assert.equal(previous.body.session.isCurrent, false);
  });
});
