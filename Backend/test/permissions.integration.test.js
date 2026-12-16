import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import { createApp } from "../src/app.js";
import config from "../src/config/config.js";
import { closePool, query } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";

describe("Department permissions, two-person safeguards, progression resilience, and certificate snapshots", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  const schoolIds = [];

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
    const responseBody =
      response.status === 204 ? null : await response.json().catch(() => null);
    return { response, body: responseBody };
  }

  async function createUser(schoolId, sub, email, fullName, roles, grantedBy = null) {
    const res = await query(
      `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [schoolId, sub, email, fullName],
    );
    const id = res.rows[0].id;
    for (const role of roles) {
      await query(
        `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
         VALUES ($1, $2, $3, $4)`,
        [schoolId, id, role, grantedBy || id],
      );
    }
    return { id, token: await signTestJwt(sub) };
  }

  before(async () => {
    await runMigrations();

    const pair = await generateKeyPair("EdDSA");
    privateKey = pair.privateKey;
    publicKey = pair.publicKey;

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
    for (const sid of schoolIds) {
      await query("DELETE FROM progression_decisions WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM released_progression_outcomes WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM assessment_recommendations WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM teacher_substitutions WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM timetable_entries WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM attendance_records WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM attendance_registers WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM class_registers WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM academic_certificates WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM guardian_links WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM library_loans WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM library_copies WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM library_titles WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM student_placements WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM student_enrolments WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM students WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM admission_applications WHERE school_id = $1", [sid]).catch(() => {});
      await query("DELETE FROM schools WHERE id = $1", [sid]).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  test("enforces split permissions, two-person admin safeguards, revocation, and cross-school denial", async () => {
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    const schoolA = (
      await query("INSERT INTO schools (code, name) VALUES ($1, $2) RETURNING id", [
        `PRMA_${suffix}`,
        `Perm School A ${suffix}`,
      ])
    ).rows[0].id;
    const schoolB = (
      await query("INSERT INTO schools (code, name) VALUES ($1, $2) RETURNING id", [
        `PRMB_${suffix}`,
        `Perm School B ${suffix}`,
      ])
    ).rows[0].id;
    schoolIds.push(schoolA, schoolB);

    const admin1 = await createUser(schoolA, `adm1_${suffix}`, `adm1_${suffix}@school.test`, "Admin One", ["admin"]);
    const admin2 = await createUser(schoolA, `adm2_${suffix}`, `adm2_${suffix}@school.test`, "Admin Two", ["admin"], admin1.id);
    const registrar = await createUser(schoolA, `reg_${suffix}`, `reg_${suffix}@school.test`, "Registrar Only", ["registrar"], admin1.id);
    const librarian = await createUser(schoolA, `lib_${suffix}`, `lib_${suffix}@school.test`, "Librarian Only", ["librarian"], admin1.id);
    const admissions = await createUser(schoolA, `adms_${suffix}`, `adms_${suffix}@school.test`, "Admissions Only", ["admissions"], admin1.id);
    const principal = await createUser(schoolA, `prin_${suffix}`, `prin_${suffix}@school.test`, "Principal Only", ["principal"], admin1.id);
    const combined = await createUser(
      schoolA,
      `comb_${suffix}`,
      `comb_${suffix}@school.test`,
      "Combined Staff",
      ["admin", "registrar", "librarian"],
      admin1.id,
    );
    const schoolBRegistrar = await createUser(
      schoolB,
      `regb_${suffix}`,
      `regb_${suffix}@school.test`,
      "School B Registrar",
      ["registrar"],
    );

    const today = (await query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today")).rows[0].today;
    const sessionA = (
      await query(
        "INSERT INTO academic_sessions (school_id, name, start_date, end_date, is_current, status) VALUES ($1, '2026-2027', $2::date - 30, $2::date + 200, TRUE, 'active') RETURNING id",
        [schoolA, today],
      )
    ).rows[0].id;
    const classA = (
      await query("INSERT INTO classes (school_id, name, code, sort_order) VALUES ($1, 'Class 1', 'C1', 1) RETURNING id", [schoolA])
    ).rows[0].id;
    const secA1 = (
      await query("INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity) VALUES ($1, $2, $3, 'A', 'A', 10) RETURNING id", [schoolA, sessionA, classA])
    ).rows[0].id;
    const secA2 = (
      await query("INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity) VALUES ($1, $2, $3, 'B', 'B', 10) RETURNING id", [schoolA, sessionA, classA])
    ).rows[0].id;

    // Seed one enrolled student in School A.
    const appA = (
      await query(
        `INSERT INTO admission_applications (
          school_id, application_reference, status, student_name, date_of_birth, gender,
          applying_class, academic_session, guardian_name, guardian_relationship, guardian_phone,
          address, academic_session_id, class_id, section_id
        ) VALUES ($1, $2, 'enrolled', 'Perm Student', '2018-01-10', 'female', 'Class 1', '2026-2027', 'Parent', 'Mother', '+919800000100', '10 Road', $3, $4, $5)
        RETURNING id`,
        [schoolA, `APP-P-${suffix}`, sessionA, classA, secA1],
      )
    ).rows[0].id;
    const studentA = (
      await query(
        `INSERT INTO students (
          school_id, application_id, admission_number, full_name, date_of_birth, gender,
          guardian_name, guardian_relationship, guardian_phone, address
        ) VALUES ($1, $2, $3, 'Perm Student', '2018-01-10', 'female', 'Parent', 'Mother', '+919800000100', '10 Road')
        RETURNING id`,
        [schoolA, appA, `ADM-P-${suffix}`],
      )
    ).rows[0].id;
    const enrolmentA = (
      await query(
        "INSERT INTO student_enrolments (school_id, student_id, application_id, academic_session_id, class_id, section_id, status) VALUES ($1, $2, $3, $4, $5, $6, 'active') RETURNING id",
        [schoolA, studentA, appA, sessionA, classA, secA1],
      )
    ).rows[0].id;
    const placementA = (
      await query(
        "INSERT INTO student_placements (school_id, enrolment_id, session_id, class_id, section_id, starts_on, reason, actor_id) VALUES ($1, $2, $3, $4, $5, $6::date - 10, 'Enrolment', $7) RETURNING id",
        [schoolA, enrolmentA, sessionA, classA, secA1, today, admin1.id],
      )
    ).rows[0].id;

    // 1. Verify Admin-only restrictions (cannot act as admissions officer, registrar-only, or librarian).
    const adminMe = await api("/api/v1/auth/me", { token: admin1.token });
    assert.equal(adminMe.response.status, 200);
    assert.deepEqual(adminMe.body.user.roles, ["admin"]);
    assert.deepEqual(adminMe.body.user.limits, []);

    const adminLibRead = await api("/api/v1/student-services/library", { token: admin1.token });
    assert.equal(adminLibRead.response.status, 403);
    const adminPolicyWrite = await api("/api/v1/student-services/policy", {
      token: admin1.token,
      method: "PUT",
      body: { loan_limit: 3, loan_days: 14, transfer_library_clearance: true, separate_promotion_approval: false },
    });
    assert.equal(adminPolicyWrite.response.status, 200);

    const adminImportDenied = await api("/api/v1/students/import-preview", {
      token: admin1.token,
      method: "POST",
      body: { rows: [{ admissionNumber: "X-1", name: "X", sessionId: String(sessionA), sectionId: String(secA1) }] },
    });
    assert.equal(adminImportDenied.response.status, 403);

    const adminWithdrawDenied = await api(`/api/v1/students/${studentA}/placement`, {
      token: admin1.token,
      method: "POST",
      body: { kind: "withdraw", placementId: String(placementA), date: today, reason: "Test" },
    });
    assert.equal(adminWithdrawDenied.response.status, 403);

    const adminGuardianDenied = await api(`/api/v1/student-services/students/${studentA}/guardians`, {
      token: admin1.token,
      method: "POST",
      body: { verified: true, email: "g@example.test", relationship: "Mother", expiresOn: "2099-12-31" },
    });
    assert.equal(adminGuardianDenied.response.status, 403);

    const adminCertDenied = await api(`/api/v1/student-services/students/${studentA}/certificates`, {
      token: admin1.token,
      method: "POST",
      body: { kind: "bonafide", issueKey: crypto.randomUUID() },
    });
    assert.equal(adminCertDenied.response.status, 403);

    const adminEnrolDenied = await api(`/api/v1/admissions/applications/${appA}/enrol`, {
      token: admin1.token,
      method: "POST",
      body: { academicSessionId: sessionA, classId: classA, sectionId: secA1 },
    });
    assert.equal(adminEnrolDenied.response.status, 403);

    // 2. Verify department-only accounts and split transfer/withdraw/import_preview actions.
    const regImportOk = await api("/api/v1/students/import-preview", {
      token: registrar.token,
      method: "POST",
      body: { rows: [{ admissionNumber: "NEW-1", name: "New Student", sessionId: String(sessionA), sectionId: String(secA1) }] },
    });
    assert.equal(regImportOk.response.status, 200);
    assert.deepEqual(regImportOk.body.rows[0].issues, []);

    const regLibDenied = await api("/api/v1/student-services/library", { token: registrar.token });
    assert.equal(regLibDenied.response.status, 403);

    const libStudentsDenied = await api("/api/v1/students", { token: librarian.token });
    assert.equal(libStudentsDenied.response.status, 403);
    const libCatalogueOk = await api("/api/v1/student-services/library/copies", {
      token: librarian.token,
      method: "POST",
      body: { title: "Perm Book", author: "Author", accession: `ACC-${suffix}` },
    });
    assert.equal(libCatalogueOk.response.status, 201);

    const prinWithdrawDenied = await api(`/api/v1/students/${studentA}/placement`, {
      token: principal.token,
      method: "POST",
      body: { kind: "withdraw", placementId: String(placementA), date: today, reason: "Test" },
    });
    assert.equal(prinWithdrawDenied.response.status, 403);

    const admsStudentDenied = await api(`/api/v1/students/${studentA}/history`, { token: admissions.token });
    assert.equal(admsStudentDenied.response.status, 403);

    // Restrict only students.withdraw and students.import_preview on Registrar; students.transfer remains permitted.
    assert.equal(
      (await api("/api/v1/invitations/permissions/department", {
        token: admin1.token,
        method: "PUT",
        body: { userId: String(registrar.id), action: "students.withdraw", restrict: true },
      })).response.status,
      200,
    );
    assert.equal(
      (await api("/api/v1/invitations/permissions/department", {
        token: admin1.token,
        method: "PUT",
        body: { userId: String(registrar.id), action: "students.import_preview", restrict: true },
      })).response.status,
      200,
    );
    const regMeRestricted = await api("/api/v1/auth/me", { token: registrar.token });
    assert.ok(regMeRestricted.body.user.limits.includes("students.withdraw"));
    assert.ok(regMeRestricted.body.user.limits.includes("students.import_preview"));

    assert.equal(
      (await api("/api/v1/students/import-preview", {
        token: registrar.token,
        method: "POST",
        body: { rows: [{ admissionNumber: "NEW-2", name: "New Two", sessionId: String(sessionA), sectionId: String(secA1) }] },
      })).response.status,
      403,
    );
    assert.equal(
      (await api(`/api/v1/students/${studentA}/placement`, {
        token: registrar.token,
        method: "POST",
        body: { kind: "withdraw", placementId: String(placementA), date: today, reason: "Restricted" },
      })).response.status,
      403,
    );
    // Transfer still allowed for Registrar!
    const regTransferOk = await api(`/api/v1/students/${studentA}/placement`, {
      token: registrar.token,
      method: "POST",
      body: { kind: "transfer", placementId: String(placementA), sectionId: String(secA2), date: today, reason: "Section balance" },
    });
    assert.equal(regTransferOk.response.status, 200);

    // 3. Combined account (admin + registrar + librarian) has combined access, and revocation takes effect immediately.
    const combLibOk = await api("/api/v1/student-services/library", { token: combined.token });
    assert.equal(combLibOk.response.status, 200);
    const combCertOk = await api(`/api/v1/student-services/students/${studentA}/certificates`, {
      token: combined.token,
      method: "POST",
      body: { kind: "bonafide", issueKey: crypto.randomUUID() },
    });
    assert.equal(combCertOk.response.status, 200);

    // Revoke librarian role from combined account -> immediate 403 on next request.
    assert.equal(
      (await api(`/api/v1/admin/users/${combined.id}/roles/librarian`, {
        token: admin1.token,
        method: "DELETE",
      })).response.status,
      200,
    );
    assert.equal((await api("/api/v1/student-services/library", { token: combined.token })).response.status, 403);

    // 4. Two-person safeguard: Admin cannot self-grant sensitive roles, self-invite, lift own limits, or grant self progression execution.
    const selfRoleGrant = await api(`/api/v1/admin/users/${admin1.id}/roles`, {
      token: admin1.token,
      method: "POST",
      body: { role: "registrar" },
    });
    assert.equal(selfRoleGrant.response.status, 403);
    assert.equal(selfRoleGrant.body.error.code, "SELF_ROLE_GRANT_FORBIDDEN");

    const selfInvite = await api("/api/v1/invitations", {
      token: admin1.token,
      method: "POST",
      body: { email: `adm1_${suffix}@school.test`, fullName: "Admin One", role: "registrar" },
    });
    assert.equal(selfInvite.response.status, 403);
    assert.equal(selfInvite.body.error.code, "SELF_INVITATION_FORBIDDEN");

    // Admin2 restricts Admin1 on students.transfer, Admin1 cannot lift it themselves, Admin2 lifts it.
    assert.equal(
      (await api("/api/v1/invitations/permissions/department", {
        token: admin2.token,
        method: "PUT",
        body: { userId: String(admin1.id), action: "students.transfer", restrict: true },
      })).response.status,
      200,
    );
    const selfLift = await api("/api/v1/invitations/permissions/department", {
      token: admin1.token,
      method: "PUT",
      body: { userId: String(admin1.id), action: "students.transfer", restrict: false },
    });
    assert.equal(selfLift.response.status, 403);
    assert.equal(selfLift.body.error.code, "SELF_PERMISSION_FORBIDDEN");
    assert.equal(
      (await api("/api/v1/invitations/permissions/department", {
        token: admin2.token,
        method: "PUT",
        body: { userId: String(admin1.id), action: "students.transfer", restrict: false },
      })).response.status,
      200,
    );

    const selfProgressionGrant = await api("/api/v1/invitations/permissions/session", {
      token: admin1.token,
      method: "PUT",
      body: { userId: String(admin1.id), sessionId: String(sessionA), action: "progression.execute", grant: true },
    });
    assert.equal(selfProgressionGrant.response.status, 403);
    assert.equal(selfProgressionGrant.body.error.code, "SELF_GRANT_FORBIDDEN");
    assert.equal(
      (await api("/api/v1/invitations/permissions/session", {
        token: admin2.token,
        method: "PUT",
        body: { userId: String(admin1.id), sessionId: String(sessionA), action: "progression.execute", grant: true },
      })).response.status,
      200,
    );

    // 5. Cross-school denial: School B Registrar cannot read or mutate School A student records.
    const crossCert = await api(`/api/v1/student-services/students/${studentA}/certificates`, {
      token: schoolBRegistrar.token,
      method: "POST",
      body: { kind: "bonafide", issueKey: crypto.randomUUID() },
    });
    assert.equal(crossCert.response.status, 409);
    const crossHistory = await api(`/api/v1/students/${studentA}/history`, { token: schoolBRegistrar.token });
    assert.equal(crossHistory.response.status, 200);
    assert.deepEqual(crossHistory.body.placements, []);
  });

  test("verifies progression seat conflicts, partial batch retries, prior-session history, and immutable certificate snapshots", async () => {
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    const schoolId = (
      await query("INSERT INTO schools (code, name) VALUES ($1, $2) RETURNING id", [
        `PROG_${suffix}`,
        `Progression School ${suffix}`,
      ])
    ).rows[0].id;
    schoolIds.push(schoolId);

    const admin1 = await createUser(schoolId, `p_adm1_${suffix}`, `p_adm1_${suffix}@school.test`, "Admin 1", ["admin"]);
    const admin2 = await createUser(schoolId, `p_adm2_${suffix}`, `p_adm2_${suffix}@school.test`, "Admin 2", ["admin"], admin1.id);
    const principal = await createUser(schoolId, `p_prin_${suffix}`, `p_prin_${suffix}@school.test`, "Principal", ["principal"], admin1.id);
    const registrar = await createUser(schoolId, `p_reg_${suffix}`, `p_reg_${suffix}@school.test`, "Registrar", ["registrar"], admin1.id);
    const teacher = await createUser(schoolId, `p_tch_${suffix}`, `p_tch_${suffix}@school.test`, "Teacher", ["teacher"], admin1.id);

    const staffId = (
      await query(
        "INSERT INTO staff_identities (school_id, app_user_id, employee_code) VALUES ($1, $2, $3) RETURNING id",
        [schoolId, teacher.id, `TCH-${suffix}`],
      )
    ).rows[0].id;

    const s1 = (
      await query(
        "INSERT INTO academic_sessions (school_id, name, start_date, end_date, is_current, status) VALUES ($1, '2025-2026', '2025-04-01', '2026-03-31', FALSE, 'active') RETURNING id",
        [schoolId],
      )
    ).rows[0].id;
    const s2 = (
      await query(
        "INSERT INTO academic_sessions (school_id, name, start_date, end_date, is_current, status) VALUES ($1, '2026-2027', '2026-04-01', '2027-03-31', TRUE, 'upcoming') RETURNING id",
        [schoolId],
      )
    ).rows[0].id;
    const class1 = (
      await query("INSERT INTO classes (school_id, name, code, sort_order) VALUES ($1, 'Class 1', 'C1', 1) RETURNING id", [schoolId])
    ).rows[0].id;
    const class2 = (
      await query("INSERT INTO classes (school_id, name, code, sort_order) VALUES ($1, 'Class 2', 'C2', 2) RETURNING id", [schoolId])
    ).rows[0].id;
    const sec1 = (
      await query("INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity) VALUES ($1, $2, $3, 'A', 'A', 10) RETURNING id", [schoolId, s1, class1])
    ).rows[0].id;
    const sec2 = (
      await query("INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity) VALUES ($1, $2, $3, 'A', 'A', 1) RETURNING id", [schoolId, s2, class2])
    ).rows[0].id;

    await query(
      "INSERT INTO teacher_assignments (school_id, staff_identity_id, academic_session_id, class_id, section_id) VALUES ($1, $2, $3, $4, $5)",
      [schoolId, staffId, s1, class1, sec1],
    );

    const students = [];
    for (const [idx, name] of ["First Student", "Second Student"].entries()) {
      const appId = (
        await query(
          `INSERT INTO admission_applications (
            school_id, application_reference, status, student_name, date_of_birth, gender,
            applying_class, academic_session, guardian_name, guardian_relationship, guardian_phone,
            address, academic_session_id, class_id, section_id
          ) VALUES ($1, $2, 'enrolled', $3, '2018-02-01', 'other', 'Class 1', '2025-2026', 'Guardian', 'Parent', '+919800000200', '1 Lane', $4, $5, $6)
          RETURNING id`,
          [schoolId, `REF-${idx}-${suffix}`, name, s1, class1, sec1],
        )
      ).rows[0].id;
      const stuId = (
        await query(
          `INSERT INTO students (
            school_id, application_id, admission_number, full_name, date_of_birth, gender,
            guardian_name, guardian_relationship, guardian_phone, address
          ) VALUES ($1, $2, $3, $4, '2018-02-01', 'other', 'Guardian', 'Parent', '+919800000200', '1 Lane')
          RETURNING id`,
          [schoolId, appId, `ADM-${idx}-${suffix}`, name],
        )
      ).rows[0].id;
      const enrId = (
        await query(
          "INSERT INTO student_enrolments (school_id, student_id, application_id, academic_session_id, class_id, section_id, status) VALUES ($1, $2, $3, $4, $5, $6, 'active') RETURNING id",
          [schoolId, stuId, appId, s1, class1, sec1],
        )
      ).rows[0].id;
      const placId = (
        await query(
          "INSERT INTO student_placements (school_id, enrolment_id, session_id, class_id, section_id, starts_on, reason, actor_id) VALUES ($1, $2, $3, $4, $5, '2025-04-01', 'Enrolment', $6) RETURNING id",
          [schoolId, enrId, s1, class1, sec1, admin1.id],
        )
      ).rows[0].id;

      // Teacher submits recommendation, Principal releases it.
      const rec = await api("/api/v1/progression/recommendations", {
        token: teacher.token,
        method: "POST",
        body: { enrolmentId: String(enrId), decision: "promote", evidence: "Passed all term assessments" },
      });
      assert.equal(rec.response.status, 201);
      const rel = await api(`/api/v1/progression/recommendations/${rec.body.id}/release`, {
        token: principal.token,
        method: "POST",
        body: {},
      });
      assert.equal(rel.response.status, 200);
      students.push({ stuId, enrId, placId });
    }

    // Record historical attendance mark in session 1 for student 0.
    const markRes = await api("/api/v1/academics/register", {
      token: teacher.token,
      method: "POST",
      body: {
        sessionId: String(s1),
        sectionId: String(sec1),
        date: "2025-05-15",
        revision: 0,
        operationId: crypto.randomUUID(),
        marks: [{ placementId: String(students[0].placId), mark: "present" }],
      },
    });
    assert.equal(markRes.response.status, 200);

    // Admin2 grants Admin1 progression.execute on session 2.
    assert.equal(
      (await api("/api/v1/invitations/permissions/session", {
        token: admin2.token,
        method: "PUT",
        body: { userId: String(admin1.id), sessionId: String(s2), action: "progression.execute", grant: true },
      })).response.status,
      200,
    );

    const preview1 = await api("/api/v1/progression", {
      token: admin1.token,
      method: "POST",
      body: { mode: "preview", sourceSessionId: String(s1), sectionId: String(sec2) },
    });
    assert.equal(preview1.response.status, 200);
    assert.equal(preview1.body.rows.length, 2);

    // Execute batch of 2 into capacity-1 section -> partial batch: 1 succeeds, 1 hits seat conflict!
    const batchPayload = {
      mode: "execute",
      sourceSessionId: String(s1),
      sectionId: String(sec2),
      rows: preview1.body.rows.map((r) => ({ id: r.id, outcomeId: r.outcome_id })),
    };
    const partial = await api("/api/v1/progression", {
      token: admin1.token,
      method: "POST",
      body: batchPayload,
    });
    assert.equal(partial.response.status, 200);
    assert.ok(partial.body.rows[0].enrolmentId);
    assert.equal(partial.body.rows[1].error, "Destination section is full.");

    // Increase section capacity to 2 and retry the same batch -> first student replays idempotently, second commits!
    await query("UPDATE sections SET capacity = 2 WHERE id = $1", [sec2]);
    const retried = await api("/api/v1/progression", {
      token: admin1.token,
      method: "POST",
      body: batchPayload,
    });
    assert.equal(retried.response.status, 200);
    assert.equal(retried.body.rows[0].enrolmentId, partial.body.rows[0].enrolmentId);
    assert.ok(retried.body.rows[1].enrolmentId);

    // Verify prior-session attendance & placement history remain intact after promotion.
    const priorRoster = await api(
      `/api/v1/teacher/sections/${sec1}/roster?academicSessionId=${s1}&date=2025-05-15`,
      { token: teacher.token },
    );
    assert.equal(priorRoster.response.status, 200);
    assert.equal(priorRoster.body.students[0].mark, "present");

    // Certificate snapshot immutability across profile edit & reissue:
    const issueKey1 = crypto.randomUUID();
    const cert1 = await api(`/api/v1/student-services/students/${students[0].stuId}/certificates`, {
      token: registrar.token,
      method: "POST",
      body: { kind: "bonafide", issueKey: issueKey1 },
    });
    assert.equal(cert1.response.status, 200);
    assert.equal(cert1.body.certificate.snapshot.full_name, "First Student");
    assert.equal(cert1.body.certificate.snapshot.admission_number, `ADM-0-${suffix}`);

    // Mutate student profile, then reissue with a new issueKey and replay original issueKey.
    await query("UPDATE students SET full_name = 'Updated Student Name', admission_number = $2 WHERE id = $1", [
      students[0].stuId,
      `ADM-UPD-${suffix}`,
    ]);
    const certReplay = await api(`/api/v1/student-services/students/${students[0].stuId}/certificates`, {
      token: registrar.token,
      method: "POST",
      body: { kind: "bonafide", issueKey: issueKey1 },
    });
    assert.equal(certReplay.response.status, 200);
    assert.equal(certReplay.body.certificate.id, cert1.body.certificate.id);
    assert.equal(certReplay.body.certificate.snapshot.full_name, "First Student");

    const cert2 = await api(`/api/v1/student-services/students/${students[0].stuId}/certificates`, {
      token: registrar.token,
      method: "POST",
      body: { kind: "bonafide", issueKey: crypto.randomUUID() },
    });
    assert.equal(cert2.response.status, 200);
    assert.notEqual(cert2.body.certificate.id, cert1.body.certificate.id);
    assert.equal(cert2.body.certificate.snapshot.full_name, "Updated Student Name");
    assert.equal(cert2.body.certificate.snapshot.admission_number, `ADM-UPD-${suffix}`);

    const allCerts = await api(`/api/v1/student-services/students/${students[0].stuId}/records`, {
      token: registrar.token,
    });
    assert.equal(allCerts.body.certificates.length, 2);
    assert.equal(allCerts.body.certificates[1].snapshot.full_name, "First Student");
    assert.equal(allCerts.body.certificates[0].snapshot.full_name, "Updated Student Name");
  });

  test("synchronizes student_section_placements across enrolment, Teammate attendance, transfer, and timetable substitutions", async () => {
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    const schoolId = (
      await query("INSERT INTO schools (code, name) VALUES ($1, $2) RETURNING id", [
        `SYNC_${suffix}`,
        `Sync School ${suffix}`,
      ])
    ).rows[0].id;
    schoolIds.push(schoolId);

    const admin = await createUser(schoolId, `sy_adm_${suffix}`, `sy_adm_${suffix}@school.test`, "Sync Admin", ["admin"]);
    const admissions = await createUser(schoolId, `sy_adms_${suffix}`, `sy_adms_${suffix}@school.test`, "Sync Admissions", ["admissions"], admin.id);
    const registrar = await createUser(schoolId, `sy_reg_${suffix}`, `sy_reg_${suffix}@school.test`, "Sync Registrar", ["registrar"], admin.id);
    const classTeacher = await createUser(schoolId, `sy_ct_${suffix}`, `sy_ct_${suffix}@school.test`, "Class Teacher", ["teacher"], admin.id);
    const subTeacher = await createUser(schoolId, `sy_sub_${suffix}`, `sy_sub_${suffix}@school.test`, "Sub Teacher", ["teacher"], admin.id);

    const ctStaffId = (
      await query("INSERT INTO staff_identities (school_id, app_user_id, employee_code) VALUES ($1, $2, $3) RETURNING id", [
        schoolId,
        classTeacher.id,
        `CT-${suffix}`,
      ])
    ).rows[0].id;
    const subStaffId = (
      await query("INSERT INTO staff_identities (school_id, app_user_id, employee_code) VALUES ($1, $2, $3) RETURNING id", [
        schoolId,
        subTeacher.id,
        `SUB-${suffix}`,
      ])
    ).rows[0].id;

    const today = (await query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today")).rows[0].today;
    const sessionId = (
      await query(
        "INSERT INTO academic_sessions (school_id, name, start_date, end_date, is_current, status) VALUES ($1, '2026-2027', $2::date - 10, $2::date + 200, TRUE, 'active') RETURNING id",
        [schoolId, today],
      )
    ).rows[0].id;
    const classId = (
      await query("INSERT INTO classes (school_id, name, code, sort_order) VALUES ($1, 'Class 1', 'C1', 1) RETURNING id", [schoolId])
    ).rows[0].id;
    const secA = (
      await query("INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity) VALUES ($1, $2, $3, 'A', 'A', 10) RETURNING id", [schoolId, sessionId, classId])
    ).rows[0].id;
    const secB = (
      await query("INSERT INTO sections (school_id, academic_session_id, class_id, name, code, capacity) VALUES ($1, $2, $3, 'B', 'B', 10) RETURNING id", [schoolId, sessionId, classId])
    ).rows[0].id;
    const subjectId = (
      await query("INSERT INTO subjects (school_id, name, code) VALUES ($1, 'Math', 'MTH') RETURNING id", [schoolId])
    ).rows[0].id;
    await query(
      "INSERT INTO class_subjects (school_id, academic_session_id, class_id, subject_id) VALUES ($1, $2, $3, $4)",
      [schoolId, sessionId, classId, subjectId],
    );

    // Class teacher assignment (subject_id IS NULL) + subject teacher assignment for timetable entry.
    await query(
      "INSERT INTO teacher_assignments (school_id, staff_identity_id, academic_session_id, class_id, section_id) VALUES ($1, $2, $3, $4, $5)",
      [schoolId, ctStaffId, sessionId, classId, secA],
    );
    const subjAssignId = (
      await query(
        "INSERT INTO teacher_assignments (school_id, staff_identity_id, academic_session_id, class_id, section_id, subject_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
        [schoolId, ctStaffId, sessionId, classId, secA, subjectId],
      )
    ).rows[0].id;

    // 1. Enrol student via Admissions -> automatically creates student_section_placements for Teammate's attendance module.
    const walkIn = await api("/api/v1/admissions/walk-in", {
      token: admissions.token,
      method: "POST",
      body: {
        studentName: "Sync Learner",
        dateOfBirth: "2018-03-01",
        gender: "female",
        applyingClass: "Class 1",
        academicSession: "2026-2027",
        guardianName: "Parent",
        guardianRelationship: "Mother",
        guardianPhone: "+919800000300",
        address: "10 Sync St",
        submissionKey: crypto.randomUUID(),
      },
    });
    assert.equal(walkIn.response.status, 201);
    const appId = walkIn.body.application.id;
    assert.equal(
      (await api(`/api/v1/admissions/applications/${appId}/status`, {
        token: admissions.token,
        method: "PATCH",
        body: { status: "approved" },
      })).response.status,
      200,
    );
    const enrolRes = await api(`/api/v1/admissions/applications/${appId}/enrol`, {
      token: admissions.token,
      method: "POST",
      body: { academicSessionId: sessionId, classId, sectionId: secA },
    });
    assert.equal(enrolRes.response.status, 200);
    const studentId = enrolRes.body.student.id;

    // Teammate's attendance register sees the newly enrolled student immediately.
    const attGet = await api(
      `/api/v1/attendance/register?academicSessionId=${sessionId}&sectionId=${secA}&date=${today}`,
      { token: classTeacher.token },
    );
    assert.equal(attGet.response.status, 200);
    assert.equal(attGet.body.students.length, 1);
    assert.equal(attGet.body.students[0].studentId, String(studentId));

    // Save attendance in Teammate's register -> backdated transfer on `today` must be blocked (409 ATTENDANCE_EXISTS).
    const attSave = await api("/api/v1/attendance/registers/submit", {
      token: classTeacher.token,
      method: "POST",
      body: {
        academicSessionId: sessionId,
        sectionId: secA,
        date: today,
        records: [{ enrolmentId: enrolRes.body.enrolment.id, status: "present" }],
      },
    });
    assert.equal(attSave.response.status, 200);

    const history = await api(`/api/v1/students/${studentId}/history`, { token: registrar.token });
    const placementId = history.body.placements[0].placementId;
    const blockedTransfer = await api(`/api/v1/students/${studentId}/placement`, {
      token: registrar.token,
      method: "POST",
      body: { kind: "transfer", placementId, sectionId: String(secB), date: today, reason: "Same-day move" },
    });
    assert.equal(blockedTransfer.response.status, 409);
    assert.equal(blockedTransfer.body.error.code, "ATTENDANCE_EXISTS");

    // 2. Approved timetable substitution grants roster access on substitution_date.
    const ttEntry = (
      await query(
        `INSERT INTO timetable_entries (
           school_id, teacher_assignment_id, academic_session_id, class_id, section_id, subject_id,
           staff_identity_id, day_of_week, starts_at, ends_at, created_by, updated_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, '09:00', '10:00', $8, $8) RETURNING id`,
        [schoolId, subjAssignId, sessionId, classId, secA, subjectId, ctStaffId, admin.id],
      )
    ).rows[0].id;
    assert.equal(
      (await api(`/api/v1/teacher/sections/${secA}/roster?academicSessionId=${sessionId}&date=${today}`, {
        token: subTeacher.token,
      })).response.status,
      403,
    );
    await query(
      `INSERT INTO teacher_substitutions (
         school_id, timetable_entry_id, substitute_staff_identity_id, substitution_date, starts_at, ends_at, created_by
       ) VALUES ($1, $2, $3, $4, '09:00', '10:00', $5)`,
      [schoolId, ttEntry, subStaffId, today, admin.id],
    );
    const subRoster = await api(`/api/v1/teacher/sections/${secA}/roster?academicSessionId=${sessionId}&date=${today}`, {
      token: subTeacher.token,
    });
    assert.equal(subRoster.response.status, 200);
    assert.equal(subRoster.body.students.length, 1);
  });
});
