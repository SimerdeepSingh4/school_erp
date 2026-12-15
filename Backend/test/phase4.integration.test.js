import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import { createApp } from "../src/app.js";
import config from "../src/config/config.js";
import { closePool, query } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";

describe("Phase 4 admissions intake, approval conversion, and student link", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  let schoolId;
  let schoolCode;
  let sessionId;
  let classId;
  let sectionId;
  let admissionsToken;
  let teacherToken;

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

    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    schoolCode = `ADM_${suffix}`;

    const schoolRes = await query(
      `INSERT INTO schools (code, name)
       VALUES ($1, $2)
       RETURNING id`,
      [schoolCode, `Admissions Test School ${suffix}`]
    );
    schoolId = schoolRes.rows[0].id;

    const admissionsSub = `adm_clerk_${suffix}`;
    const teacherSub = `adm_teacher_${suffix}`;

    const admissionsUserRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [schoolId, admissionsSub, `admissions_${suffix}@school.test`, "Admissions Clerk"]
    );
    const teacherUserRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [schoolId, teacherSub, `teacher_${suffix}@school.test`, "Class Teacher"]
    );

    await query(
      `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
       VALUES ($1, $2, 'admissions', $2), ($1, $3, 'teacher', $2)`,
      [schoolId, admissionsUserRes.rows[0].id, teacherUserRes.rows[0].id]
    );

    const sessionRes = await query(
      `INSERT INTO academic_sessions (school_id, name, start_date, end_date, is_current, status)
       VALUES ($1, $2, '2026-04-01', '2027-03-31', TRUE, 'active')
       RETURNING id`,
      [schoolId, `2026-2027-${suffix}`]
    );
    sessionId = sessionRes.rows[0].id;

    const classRes = await query(
      `INSERT INTO classes (school_id, name, code, sort_order)
       VALUES ($1, 'Class 1', 'C1', 1)
       RETURNING id`,
      [schoolId]
    );
    classId = classRes.rows[0].id;

    const sectionRes = await query(
      `INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity)
       VALUES ($1, $2, $3, 'A', 'A', 40)
       RETURNING id`,
      [schoolId, sessionId, classId]
    );
    sectionId = sectionRes.rows[0].id;

    admissionsToken = await signTestJwt(admissionsSub);
    teacherToken = await signTestJwt(teacherSub);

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
    if (schoolId) {
      await query("DELETE FROM student_enrolments WHERE school_id = $1", [schoolId]).catch(() => {});
      await query("DELETE FROM students WHERE school_id = $1", [schoolId]).catch(() => {});
      await query("DELETE FROM admission_applications WHERE school_id = $1", [schoolId]).catch(() => {});
      await query("DELETE FROM schools WHERE id = $1", [schoolId]).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  test("submits a public application, enforces role access, converts with applicationId, and retries idempotently", async () => {
    const submitRes = await api("/api/v1/admissions/public/applications", {
      method: "POST",
      body: {
        schoolCode,
        studentName: "Aarav Verma",
        dateOfBirth: "2018-05-14",
        gender: "male",
        applyingClass: "Class 1",
        academicSession: "2026-2027",
        guardianName: "Meera Verma",
        guardianRelationship: "Mother",
        guardianEmail: "meera@example.test",
        guardianPhone: "+919876543210",
        address: "12 Park Road",
      },
    });
    assert.equal(submitRes.response.status, 201);
    const application = submitRes.body.application;
    assert.ok(application.id);
    assert.equal(application.status, "submitted");
    assert.match(application.applicationReference, /^ADM-\d{4}-/);

    const unauthRes = await api("/api/v1/admissions/applications");
    assert.equal(unauthRes.response.status, 401);

    const teacherDeniedRes = await api("/api/v1/admissions/applications", {
      token: teacherToken,
    });
    assert.equal(teacherDeniedRes.response.status, 403);

    const statusRes = await api(
      `/api/v1/admissions/applications/${application.id}/status`,
      {
        method: "PATCH",
        token: admissionsToken,
        body: { status: "under_review" },
      }
    );
    assert.equal(statusRes.response.status, 200);
    assert.equal(statusRes.body.application.status, "under_review");

    const approvePayload = {
      academicSessionId: sessionId,
      classId,
      sectionId,
    };

    const approveRes = await api(
      `/api/v1/admissions/applications/${application.id}/approve`,
      {
        method: "POST",
        token: admissionsToken,
        body: approvePayload,
      }
    );
    assert.equal(approveRes.response.status, 200);
    const {
      application: enrolledApp,
      student,
      enrolment,
    } = approveRes.body;

    assert.equal(enrolledApp.status, "enrolled");
    assert.equal(student.applicationId, application.id);
    assert.equal(enrolment.applicationId, application.id);
    assert.equal(enrolment.studentId, student.id);
    assert.equal(enrolledApp.convertedStudentId, student.id);
    assert.equal(enrolledApp.convertedEnrolmentId, enrolment.id);

    const storedStudentRes = await query(
      `SELECT id::text AS id, application_id::text AS "applicationId"
       FROM students
       WHERE school_id = $1 AND id = $2`,
      [schoolId, student.id]
    );
    assert.equal(storedStudentRes.rowCount, 1);
    assert.equal(storedStudentRes.rows[0].applicationId, application.id);

    // Retrying approval must return the exact same student and enrolment.
    const retryRes = await api(
      `/api/v1/admissions/applications/${application.id}/approve`,
      {
        method: "POST",
        token: admissionsToken,
        body: approvePayload,
      }
    );
    assert.equal(retryRes.response.status, 200);
    assert.equal(retryRes.body.student.id, student.id);
    assert.equal(retryRes.body.enrolment.id, enrolment.id);
  });

  test("rejects approval of a rejected application with 409", async () => {
    const submitRes = await api("/api/v1/admissions/public/applications", {
      method: "POST",
      body: {
        schoolCode,
        studentName: "Diya Sharma",
        dateOfBirth: "2018-09-20",
        gender: "female",
        applyingClass: "Class 1",
        academicSession: "2026-2027",
        guardianName: "Rohan Sharma",
        guardianRelationship: "Father",
        guardianPhone: "+919876543211",
        address: "45 Lake View",
      },
    });
    assert.equal(submitRes.response.status, 201);
    const appId = submitRes.body.application.id;

    const rejectRes = await api(`/api/v1/admissions/applications/${appId}/status`, {
      method: "PATCH",
      token: admissionsToken,
      body: { status: "rejected" },
    });
    assert.equal(rejectRes.response.status, 200);

    const approveRejectedRes = await api(
      `/api/v1/admissions/applications/${appId}/approve`,
      {
        method: "POST",
        token: admissionsToken,
        body: {
          academicSessionId: sessionId,
          classId,
          sectionId,
        },
      }
    );
    assert.equal(approveRejectedRes.response.status, 409);
    assert.equal(approveRejectedRes.body.error.code, "APPLICATION_REJECTED");
  });
});
