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
  let adminToken;
  let admissionsToken;
  let teacherToken;

  async function signTestJwt(sub, claims = {}) {
    return new SignJWT(claims)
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
      [schoolCode, `Admissions Test School ${suffix}`],
    );
    schoolId = schoolRes.rows[0].id;

    const admissionsSub = `adm_clerk_${suffix}`;
    const teacherSub = `adm_teacher_${suffix}`;

    const adminSub = "admin_" + suffix;
    await query(
      `WITH account AS (
         INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
         VALUES ($1, $2, $3, 'School Admin') RETURNING id, school_id
       ) INSERT INTO role_grants(school_id, app_user_id, role)
         SELECT school_id, id, 'admin' FROM account`,
      [schoolId, adminSub, adminSub + "@school.test"],
    );
    adminToken = await signTestJwt(adminSub);

    const admissionsUserRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [schoolId, admissionsSub, `admissions_${suffix}@school.test`, "Admissions Clerk"],
    );
    const teacherUserRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [schoolId, teacherSub, `teacher_${suffix}@school.test`, "Class Teacher"],
    );

    await query(
      `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
       VALUES ($1, $2, 'admissions', $2), ($1, $3, 'teacher', $2)`,
      [schoolId, admissionsUserRes.rows[0].id, teacherUserRes.rows[0].id],
    );

    const sessionRes = await query(
      `INSERT INTO academic_sessions (school_id, name, start_date, end_date, is_current, status)
       VALUES ($1, $2, '2026-04-01', '2027-03-31', TRUE, 'active')
       RETURNING id`,
      [schoolId, "2026-2027"],
    );
    sessionId = sessionRes.rows[0].id;

    const classRes = await query(
      `INSERT INTO classes (school_id, name, code, sort_order)
       VALUES ($1, 'Class 1', 'C1', 1)
       RETURNING id`,
      [schoolId],
    );
    classId = classRes.rows[0].id;

    const sectionRes = await query(
      `INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity)
       VALUES ($1, $2, $3, 'A', 'A', 40)
       RETURNING id`,
      [schoolId, sessionId, classId],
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
      for (const table of [
        "progression_decisions",
        "released_progression_outcomes",
        "assessment_recommendations",
        "class_registers",
        "guardian_links",
        "academic_certificates",
        "library_loans",
        "library_copies",
        "library_titles",
        "school_calendar_events",
        "teacher_assignments",
        "staff_identities",
      ]) {
        await query("DELETE FROM " + table + " WHERE school_id=$1", [schoolId]);
      }
      await query("DELETE FROM student_enrolments WHERE school_id = $1", [schoolId]).catch(() => {});
      await query("DELETE FROM students WHERE school_id = $1", [schoolId]).catch(() => {});
      await query("DELETE FROM admission_applications WHERE school_id = $1", [schoolId]).catch(() => {});
      await query("DELETE FROM admission_intakes WHERE school_id=$1", [schoolId]);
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

    const base = "/api/v1/admissions";
    const path = base + "/applications/" + application.id;
    for (const [method, url, body] of [
      ["POST", base + "/walk-in", {}],
      ...["submitted", "under_review", "documents_pending", "test_scheduled"].map(
        (status) => ["PATCH", path + "/status", { status }],
      ),
      ["POST", path + "/test-completion", { reason: "Completed" }],
    ]) {
      const denied = await api(url, { method, token: adminToken, body });
      assert.equal(denied.response.status, 403, method + " " + url);
    }
    for (const action of ["enrol", "approve"]) {
      const adminDenied = await api(path + "/" + action, {
        method: "POST",
        token: adminToken,
        body: {},
      });
      assert.equal(adminDenied.response.status, 403, "admin-only " + action + " requires admissions role");
      const result = await api(path + "/" + action, {
        method: "POST",
        token: admissionsToken,
        body: {},
      });
      assert.equal(result.response.status, 400, "admissions " + action + " passes role and action checks");
    }
    const overview = await api(path + "/review", { token: adminToken });
    assert.equal(overview.response.status, 200);
    assert.ok(Array.isArray(overview.body.history));
    assert.equal(overview.body.matches, undefined);
    const officerReview = await api(path + "/review", { token: admissionsToken });
    assert.ok(Array.isArray(officerReview.body.matches));
    const waitlist = await api(path + "/status", {
      method: "PATCH", token: adminToken, body: { status: "waitlisted", reason: "Awaiting seat" },
    });
    assert.equal(waitlist.response.status, 200);

    const statusRes = await api(`/api/v1/admissions/applications/${application.id}/status`, {
      method: "PATCH",
      token: admissionsToken,
      body: { status: "under_review" },
    });
    assert.equal(statusRes.response.status, 200);
    assert.equal(statusRes.body.application.status, "under_review");

    const approvePayload = {
      academicSessionId: sessionId,
      classId,
      sectionId,
    };

    const premature = await api(`/api/v1/admissions/applications/${application.id}/approve`, {
      method: "POST",
      token: admissionsToken,
      body: approvePayload,
    });
    assert.equal(premature.body.error.code, "APPROVAL_REQUIRED");
    await api(`/api/v1/admissions/applications/${application.id}/status`, {
      method: "PATCH",
      token: admissionsToken,
      body: { status: "approved" },
    });
    const approveRes = await api(`/api/v1/admissions/applications/${application.id}/approve`, {
      method: "POST",
      token: admissionsToken,
      body: approvePayload,
    });
    assert.equal(approveRes.response.status, 200);
    const { application: enrolledApp, student, enrolment } = approveRes.body;

    assert.equal(enrolledApp.status, "enrolled");
    assert.equal(student.applicationId, application.id);
    assert.equal(enrolment.applicationId, application.id);
    assert.equal(enrolment.studentId, student.id);
    assert.equal(enrolledApp.convertedStudentId, student.id);
    assert.equal(enrolledApp.convertedEnrolmentId, enrolment.id);

    const reloaded = await api(path, { token: admissionsToken });
    assert.equal(reloaded.body.application.admissionNumber, student.admissionNumber);
    const queue = await api(base + "/applications", { token: admissionsToken });
    assert.equal(queue.body.applications.find((item) => item.id === application.id).admissionNumber, student.admissionNumber);
    const directoryPath = "/api/v1/students?studentId=" + student.id;
    assert.equal((await api(directoryPath, { token: admissionsToken })).response.status, 403);
    const record = await api(directoryPath, { token: adminToken });
    assert.deepEqual(record.body.students.map((row) => row.studentId), [student.id]);
    assert.equal(record.body.students[0].admissionNumber, student.admissionNumber);

    const storedStudentRes = await query(
      `SELECT id::text AS id, application_id::text AS "applicationId"
       FROM students
       WHERE school_id = $1 AND id = $2`,
      [schoolId, student.id],
    );
    assert.equal(storedStudentRes.rowCount, 1);
    assert.equal(storedStudentRes.rows[0].applicationId, application.id);

    // Retrying approval must return the exact same student and enrolment.
    const retryRes = await api(`/api/v1/admissions/applications/${application.id}/approve`, {
      method: "POST",
      token: admissionsToken,
      body: approvePayload,
    });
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

    const approveRejectedRes = await api(`/api/v1/admissions/applications/${appId}/approve`, {
      method: "POST",
      token: admissionsToken,
      body: {
        academicSessionId: sessionId,
        classId,
        sectionId,
      },
    });
    assert.equal(approveRejectedRes.response.status, 409);
    assert.equal(approveRejectedRes.body.error.code, "APPLICATION_REJECTED");
  });

  test("walk-in, register, loans, guardian, certificate and rollover use one school identity", async () => {
    const testSuffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    const registrarSub = `reg_${testSuffix}`;
    const librarianSub = `lib_${testSuffix}`;
    const registrarUserRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, 'School Registrar') RETURNING id`,
      [schoolId, registrarSub, `registrar_${testSuffix}@school.test`],
    );
    const librarianUserRes = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, 'School Librarian') RETURNING id`,
      [schoolId, librarianSub, `librarian_${testSuffix}@school.test`],
    );
    await query(
      `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
       VALUES ($1, $2, 'registrar', $2), ($1, $3, 'librarian', $3)`,
      [schoolId, registrarUserRes.rows[0].id, librarianUserRes.rows[0].id],
    );
    const registrarToken = await signTestJwt(registrarSub);
    const librarianToken = await signTestJwt(librarianSub);

    const admin = (
      await query("SELECT id FROM app_users WHERE school_id=$1 AND full_name='Admissions Clerk'", [schoolId])
    ).rows[0].id;
    await query(
      "INSERT INTO role_grants(school_id,app_user_id,role) VALUES($1,$2,'admin'),($1,$2,'principal')",
      [schoolId, admin],
    );
    const staff = (
      await query(
        "INSERT INTO staff_identities(school_id,app_user_id,employee_code) SELECT school_id,id,'TR1' FROM app_users WHERE school_id=$1 AND full_name='Class Teacher' RETURNING id",
        [schoolId],
      )
    ).rows[0].id;
    await query(
      "INSERT INTO teacher_assignments(school_id,staff_identity_id,academic_session_id,class_id,section_id) VALUES($1,$2,$3,$4,$5)",
      [schoolId, staff, sessionId, classId, sectionId],
    );
    const today = (await query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today")).rows[0]
      .today;
    await query("UPDATE academic_sessions SET start_date=$1::date-100,end_date=$1::date+100 WHERE id=$2", [
      today,
      sessionId,
    ]);
    async function call(path, body, token = admissionsToken, method = body ? "POST" : "GET") {
      const result = await api("/api/v1/" + path, { body: body ?? undefined, token, method });
      assert.ok(result.response.ok, path + " " + JSON.stringify(result.body?.error));
      return result.body;
    }
    const payload = {
      studentName: "Test Learner",
      gender: "other",
      dateOfBirth: "2017-01-01",
      academicSession: "2026-2027",
      applyingClass: "Class 1",
      guardianName: "Synthetic adult",
      guardianRelationship: "Parent",
      guardianPhone: "0000000000",
      address: "Synthetic address",
      submissionKey: crypto.randomUUID(),
    };
    const intake = {
      sessionId,
      classId,
      opensOn: "2001-01-01",
      closesOn: "2099-12-31",
      open: true,
      documents: "",
      payment: true,
      principal: false,
      test: false,
    };
    await call("admissions/intakes", intake, admissionsToken, "PUT");
    assert.equal((await call("admissions/intakes")).intakes.length, 1);
    const limit = { userId: admin, action: "admissions.intake", restrict: true };
    await call("invitations/permissions/department", limit, adminToken, "PUT");
    const restricted = await api("/api/v1/admissions/walk-in", {
      token: admissionsToken,
      method: "POST",
      body: payload,
    });
    assert.equal(restricted.response.status, 403);
    const selfUnrestrict = await api("/api/v1/invitations/permissions/department", {
      token: admissionsToken,
      method: "PUT",
      body: { ...limit, restrict: false },
    });
    assert.equal(selfUnrestrict.response.status, 403);
    assert.equal(selfUnrestrict.body.error.code, "SELF_PERMISSION_FORBIDDEN");
    await call("invitations/permissions/department", { ...limit, restrict: false }, adminToken, "PUT");
    const id = (await call("admissions/walk-in", payload)).application.id;
    assert.equal((await call("admissions/walk-in", payload)).application.id, id);
    const path = "admissions/applications/" + id;
    await call(path + "/status", { status: "approved", reason: "Reviewed" }, admissionsToken, "PATCH");
    const blocked = await api("/api/v1/" + path + "/enrol", {
      method: "POST",
      token: admissionsToken,
      body: { academicSessionId: sessionId, classId, sectionId },
    });
    assert.equal(blocked.body.error.code, "PROOF_REQUIRED");
    await call("admissions/intakes", { ...intake, payment: false }, admissionsToken, "PUT");
    const [first, second] = await Promise.all(
      [1, 2].map(() => call(path + "/approve", { academicSessionId: sessionId, classId, sectionId })),
    );
    assert.equal(first.student.id, second.student.id);
    const student = first.student;
    const records = "student-services/students/" + student.id;
    await call(path + "/review");
    const access = await call(path + "/status-access", { verified: true });
    const status = await call("admissions/public/status", {
      reference: first.application.applicationReference,
      accessCode: access.code,
    });
    assert.equal(status.status, "enrolled");
    const denied = await api("/api/v1/students", { token: teacherToken });
    assert.equal(denied.response.status, 403);
    await call("students?q=Test");
    await call("students/" + student.id + "/history");
    const rosterPath =
      "teacher/sections/" + sectionId + "/roster?academicSessionId=" + sessionId + "&date=" + today;
    const entry = (await call(rosterPath, null, teacherToken)).students.find(
      (s) => s.studentId === student.id,
    );
    assert.equal(entry.mark, null);
    const marks = {
      sessionId,
      sectionId,
      date: today,
      revision: 0,
      operationId: crypto.randomUUID(),
      marks: [{ placementId: entry.placementId, mark: "present" }],
    };
    await call("academics/register", marks, teacherToken);
    await call("academics/register", marks, teacherToken);
    assert.equal((await call(rosterPath, null, teacherToken)).revision, 1);
    await call("academics/reports?sessionId=" + sessionId + "&date=" + today);
    await call("academics/calendar", { sessionId, title: "Synthetic event", date: today, kind: "event" });
    const period = {
      sessionId,
      title: "Mathematics",
      date: today,
      kind: "period",
      sectionId,
      teacherId: staff,
      startsAt: "09:00",
      endsAt: "10:00",
    };
    await call("academics/calendar", period);
    assert.equal(
      (await call("academics/calendar?sessionId=" + sessionId, null, teacherToken)).events.length,
      1,
    );
    const overlap = await api("/api/v1/academics/calendar", {
      token: admissionsToken,
      method: "POST",
      body: period,
    });
    assert.equal(overlap.response.status, 409);
    const adminLibDenied = await api("/api/v1/student-services/library", { token: adminToken });
    assert.equal(adminLibDenied.response.status, 403);
    await call(
      "student-services/library/copies",
      { title: "Synthetic book", author: "Synthetic author", accession: "TEST" },
      librarianToken,
    );
    const copy = (await call("student-services/library", null, librarianToken)).copies[0];
    const attempts = await Promise.all(
      [1, 2].map(() =>
        api("/api/v1/student-services/library/" + copy.id + "/issue", {
          token: librarianToken,
          method: "POST",
          body: { admissionNumber: student.admissionNumber },
        }),
      ),
    );
    assert.deepEqual(attempts.map((r) => r.response.status).sort(), [201, 409]);
    const loan = attempts.find((r) => r.response.ok).body;
    const studentInvite = await call(
      records + "/access",
      { email: "student@example.test", verified: true },
      registrarToken,
    );
    const studentToken = await signTestJwt("student-" + schoolId, {
      email: "student@example.test",
      email_verified: true,
    });
    await call("invitations/accept", { kind: "student", code: studentInvite.invitation }, studentToken);
    const notice = { sessionId, date: today, kind: "notice" };
    await call("academics/calendar", { ...notice, title: "Staff meeting" });
    await call("academics/calendar", { ...notice, title: "School assembly", visibleToStudents: true });
    const studentProfile = (await call("student/me", null, studentToken)).user;
    assert.equal(studentProfile.id, student.id);
    const dashboard = await call("student/dashboard?studentId=999999", null, studentToken);
    assert.equal(dashboard.student.id, student.id);
    assert.deepEqual(dashboard.attendance, [{ date: today, mark: "present" }]);
    assert.deepEqual(dashboard.timetable.map((row) => row.title), [period.title]);
    assert.deepEqual(dashboard.notices.map((row) => row.title), ["School assembly"]);
    assert.equal(dashboard.results, null);
    assert.equal((await call("invitations/my-loans", null, studentToken)).loans[0].accession, "TEST");
    assert.deepEqual((await call("invitations/my-loans", null, teacherToken)).loans, []);
    await call("student-services/loans/" + loan.id + "/return", {}, librarianToken);
    const invitation = await call(
      records + "/guardians",
      {
        verified: true,
        email: "synthetic@example.test",
        relationship: "Parent",
        expiresOn: "2099-12-31",
      },
      registrarToken,
    );
    const guardianToken = await signTestJwt("guardian-" + schoolId, {
      email: "synthetic@example.test",
      email_verified: true,
    });
    await call("invitations/accept", { kind: "guardian", code: invitation.invitation }, guardianToken);
    for (const token of [guardianToken, teacherToken]) {
      const denied = await api("/api/v1/student/dashboard", { token });
      assert.equal(denied.response.status, 403);
    }
    assert.equal((await call("invitations/children", null, guardianToken)).children[0].id, student.id);
    const staffAccounts = (await call("admin/users", null, adminToken)).users;
    assert.ok(staffAccounts.some((account) => account.id === registrarUserRes.rows[0].id));
    for (const email of ["student@example.test", "synthetic@example.test"]) {
      assert.ok(!staffAccounts.some((account) => account.email === email));
    }
    for (const token of [studentToken, guardianToken]) {
      for (const endpoint of ["auth/me", "admin/users", "admissions/applications", "students"]) {
        const denied = await api("/api/v1/" + endpoint, { token });
        assert.equal(denied.response.status, 401, endpoint);
        assert.equal(denied.body.error.code, "ACCOUNT_UNAVAILABLE");
      }
    }
    const guardian = (await call(records + "/records", null, registrarToken)).guardians[0];
    await call(records + "/access", {}, registrarToken, "DELETE");
    assert.equal((await api("/api/v1/student/dashboard", { token: studentToken })).response.status, 403);
    await call("student-services/guardian-links/" + guardian.id + "/revoke", {}, registrarToken);
    assert.deepEqual((await call("invitations/children", null, guardianToken)).children, []);
    await call(records + "/certificates", { kind: "bonafide", issueKey: crypto.randomUUID() }, registrarToken);
    assert.equal((await call(records + "/records", null, registrarToken)).certificates.length, 1);
    const recommendation = await call(
      "progression/recommendations",
      { decision: "retain", evidence: "Synthetic assessments", enrolmentId: entry.enrolmentId },
      teacherToken,
    );
    await call("progression/recommendations/" + recommendation.id + "/release", {});
    const next = (
      await query(
        "INSERT INTO academic_sessions(school_id,name,start_date,end_date,status) VALUES($1,'Next',$2::date+101,$2::date+465,'upcoming') RETURNING id",
        [schoolId, today],
      )
    ).rows[0].id;
    const target = (
      await query(
        "INSERT INTO sections(school_id,academic_session_id,class_id,name,code,capacity) VALUES($1,$2,$3,'A','A',10) RETURNING id",
        [schoolId, next, classId],
      )
    ).rows[0].id;
    const selfGrant = await api("/api/v1/invitations/permissions/session", {
      token: admissionsToken,
      method: "PUT",
      body: { userId: admin, sessionId: next, action: "progression.execute", grant: true },
    });
    assert.equal(selfGrant.response.status, 403);
    assert.equal(selfGrant.body.error.code, "SELF_GRANT_FORBIDDEN");
    await call(
      "invitations/permissions/session",
      { userId: admin, sessionId: next, action: "progression.execute", grant: true },
      adminToken,
      "PUT",
    );
    const request = { sourceSessionId: sessionId, sectionId: target };
    const preview = await call("progression", { ...request, mode: "preview" });
    const row = preview.rows.find((r) => r.id === entry.enrolmentId);
    const execute = { ...request, mode: "execute", rows: [{ id: row.id, outcomeId: row.outcome_id }] };
    const outcome = (await call("progression", execute)).rows[0];
    assert.ok(outcome.enrolmentId, outcome.error);
    assert.equal((await call("progression", execute)).rows[0].enrolmentId, outcome.enrolmentId);
    const walkIn = await call("admissions/walk-in", {
      ...payload,
      studentName: "Transfer Student",
      submissionKey: crypto.randomUUID(),
    });
    const transferPath = "admissions/applications/" + walkIn.application.id;
    await call(transferPath + "/status", { status: "approved" }, admissionsToken, "PATCH");
    const transferStudent = (
      await call(transferPath + "/enrol", { academicSessionId: sessionId, classId, sectionId })
    ).student;
    const destination = (
      await query(
        "INSERT INTO sections(school_id,academic_session_id,class_id,name,code,capacity) VALUES($1,$2,$3,'B','B',10) RETURNING id",
        [schoolId, sessionId, classId],
      )
    ).rows[0].id;
    const studentPath = "students/" + transferStudent.id;
    const secondEmail = "second-student@example.test";
    const otherInvite = await call("student-services/" + studentPath + "/access", { email: secondEmail, verified: true }, registrarToken);
    const otherToken = await signTestJwt("second-student-" + schoolId, { email: secondEmail, email_verified: true });
    await call("invitations/accept", { kind: "student", code: otherInvite.invitation }, otherToken);
    const otherDashboard = await call("student/dashboard?studentId=" + student.id, null, otherToken);
    assert.equal(otherDashboard.student.id, transferStudent.id);
    assert.deepEqual(otherDashboard.attendance, [{ date: today, mark: null }]);
    const original = (await call(studentPath + "/history")).placements[0];
    await call(studentPath + "/placement", {
      kind: "transfer",
      placementId: original.placementId,
      sectionId: destination,
      date: today,
      reason: "Review",
    });
    const moved = (await call(studentPath + "/history")).placements;
    assert.equal(moved.length, 2);
    assert.equal(moved[0].enrolmentId, original.enrolmentId);
    const afterTransfer = await call("student/dashboard", null, otherToken);
    assert.equal(afterTransfer.student.section, "B");
    assert.deepEqual(afterTransfer.timetable, []);
    await call(
      studentPath + "/placement",
      {
        kind: "withdraw",
        placementId: moved[0].placementId,
        date: today,
        reason: "Relocation",
      },
      registrarToken,
    );
    assert.equal((await api("/api/v1/student/me", { token: otherToken })).response.status, 403);
    await call(
      "student-services/students/" + transferStudent.id + "/certificates",
      {
        kind: "transfer",
        issueKey: crypto.randomUUID(),
      },
      registrarToken,
    );
  });

  test("returns session-scoped admission options and enforces section capacity and closed sessions", async () => {
    const optionsRes = await api("/api/v1/admissions/options", {
      token: admissionsToken,
    });
    assert.equal(optionsRes.response.status, 200);
    const matchedSection = optionsRes.body.sections.find((item) => item.id === sectionId);
    assert.ok(matchedSection);
    assert.equal(matchedSection.academicSessionId, sessionId);
    assert.equal(typeof matchedSection.enrolledCount, "number");

    const fullSectionRes = await query(
      `INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity)
       VALUES ($1, $2, $3, 'C', 'C', 1)
       RETURNING id`,
      [schoolId, sessionId, classId],
    );
    const fullSectionId = fullSectionRes.rows[0].id;

    const app1Res = await api("/api/v1/admissions/public/applications", {
      method: "POST",
      body: {
        schoolCode,
        studentName: "Kabir Singh",
        dateOfBirth: "2018-04-01",
        gender: "male",
        applyingClass: "Class 1",
        academicSession: "2026-2027",
        guardianName: "Suman Singh",
        guardianRelationship: "Mother",
        guardianPhone: "+919876543212",
        address: "18 Rose Lane",
      },
    });
    const app2Res = await api("/api/v1/admissions/public/applications", {
      method: "POST",
      body: {
        schoolCode,
        studentName: "Ananya Rao",
        dateOfBirth: "2018-06-11",
        gender: "female",
        applyingClass: "Class 1",
        academicSession: "2026-2027",
        guardianName: "Kiran Rao",
        guardianRelationship: "Father",
        guardianPhone: "+919876543213",
        address: "22 Hill Street",
      },
    });
    assert.equal(app1Res.response.status, 201);
    assert.equal(app2Res.response.status, 201);

    const ids = [app1Res, app2Res].map((result) => result.body.application.id);
    await Promise.all(
      ids.map((id) =>
        api(`/api/v1/admissions/applications/${id}/status`, {
          method: "PATCH",
          token: admissionsToken,
          body: { status: "approved" },
        }),
      ),
    );
    const results = await Promise.all(
      ids.map((id) =>
        api(`/api/v1/admissions/applications/${id}/approve`, {
          method: "POST",
          token: admissionsToken,
          body: { academicSessionId: sessionId, classId, sectionId: fullSectionId },
        }),
      ),
    );
    assert.deepEqual(results.map((r) => r.response.status).sort(), [200, 409]);
    assert.equal(results.find((r) => r.response.status === 409).body.error.code, "SECTION_CAPACITY_FULL");
  });
});
