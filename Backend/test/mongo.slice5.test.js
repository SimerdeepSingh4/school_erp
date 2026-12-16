import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import config from "../src/config/config.js";
import { closeMongo, nextId, runMongoMigrations } from "../src/config/db.js";
import {
  AcademicSession,
  AcademicSessionHistory,
  AdmissionApplication,
  AppUser,
  AssessmentRecommendation,
  AuditEvent,
  LibraryCopy,
  LibraryLoan,
  LibraryTitle,
  ProgressionExecution,
  ReleasedProgressionOutcome,
  RoleGrant,
  School,
  SchoolCalendarEvent,
  SchoolClass,
  SchoolServicePolicy,
  Section,
  StaffIdentity,
  Student,
  StudentCertificate,
  StudentEnrolment,
  StudentPlacement,
  TeacherAssignment,
} from "../src/models/index.js";
import { createMongoApp } from "../src/routes/mongoSlice1.js";

describe("MongoDB Phase 3 Slice 5 · Progression, library, certificates, calendar, and management dashboard", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  let schoolId;
  let adminToken;
  let principalToken;
  let teacherToken;
  let librarianToken;
  let registrarToken;
  let teacherStaffId;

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
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }

  before(async () => {
    await runMongoMigrations();
    const pair = await generateKeyPair("EdDSA");
    privateKey = pair.privateKey;
    publicKey = pair.publicKey;

    const app = createMongoApp({
      verifyToken: async (token) => {
        const { payload } = await jwtVerify(token, publicKey, {
          issuer: config.ERP_AUTH_ISSUER,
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

    const tag = crypto.randomBytes(4).toString("hex");
    schoolId = await nextId("schools");
    await School.create({
      id: schoolId,
      code: `slice5-${tag}`,
      name: `Slice5 School ${tag}`,
      createdAt: new Date(),
    });

    const createActor = async ({ role, email, name, jobTitle }) => {
      const appUserId = await nextId("app_users");
      const sub = `sub-s5-${tag}-${role}-${appUserId}`;
      await AppUser.create({
        id: appUserId,
        schoolId,
        neonAuthUserId: sub,
        email,
        fullName: name,
        isActive: true,
        createdAt: new Date(),
      });
      const grantId = await nextId("role_grants");
      await RoleGrant.create({
        id: grantId,
        schoolId,
        appUserId,
        role,
        grantedBy: appUserId,
        createdAt: new Date(),
      });
      let staffId = null;
      if (jobTitle) {
        staffId = await nextId("staff_identities");
        await StaffIdentity.create({
          id: staffId,
          schoolId,
          appUserId,
          employeeCode: `EMP-${staffId}`,
          jobTitle,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
      const token = await signTestJwt(sub, { email, email_verified: true, name });
      return { appUserId, staffId, token };
    };

    const admin = await createActor({
      role: "admin",
      email: `admin-${tag}@school.test`,
      name: "Slice5 Admin",
    });
    const principal = await createActor({
      role: "principal",
      email: `principal-${tag}@school.test`,
      name: "Slice5 Principal",
    });
    const teacher = await createActor({
      role: "teacher",
      email: `teacher-${tag}@school.test`,
      name: "Slice5 Teacher",
      jobTitle: "Class Teacher",
    });
    const librarian = await createActor({
      role: "librarian",
      email: `librarian-${tag}@school.test`,
      name: "Slice5 Librarian",
    });
    const registrar = await createActor({
      role: "registrar",
      email: `registrar-${tag}@school.test`,
      name: "Slice5 Registrar",
    });

    adminToken = admin.token;
    principalToken = principal.token;
    teacherToken = teacher.token;
    librarianToken = librarian.token;
    registrarToken = registrar.token;
    teacherStaffId = teacher.staffId;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (schoolId) {
      await Promise.all([
        AcademicSession.deleteMany({ schoolId }),
        AcademicSessionHistory.deleteMany({ schoolId }),
        SchoolClass.deleteMany({ schoolId }),
        Section.deleteMany({ schoolId }),
        TeacherAssignment.deleteMany({ schoolId }),
        AdmissionApplication.deleteMany({ schoolId }),
        Student.deleteMany({ schoolId }),
        StudentEnrolment.deleteMany({ schoolId }),
        StudentPlacement.deleteMany({ schoolId }),
        AssessmentRecommendation.deleteMany({ schoolId }),
        ReleasedProgressionOutcome.deleteMany({ schoolId }),
        ProgressionExecution.deleteMany({ schoolId }),
        SchoolServicePolicy.deleteMany({ schoolId }),
        LibraryTitle.deleteMany({ schoolId }),
        LibraryCopy.deleteMany({ schoolId }),
        LibraryLoan.deleteMany({ schoolId }),
        StudentCertificate.deleteMany({ schoolId }),
        SchoolCalendarEvent.deleteMany({ schoolId }),
        StaffIdentity.deleteMany({ schoolId }),
        RoleGrant.deleteMany({ schoolId }),
        AppUser.deleteMany({ schoolId }),
        AuditEvent.deleteMany({ schoolId }),
        School.deleteMany({ id: schoolId }),
      ]);
    }
    await closeMongo();
  });

  test("progression, library loans & denials, certificate snapshot immutability, calendar, and dashboard totals", async () => {
    // 1. Setup 2 sessions (2026-2027 source, 2027-2028 target), class, sections, teacher assignment, student
    const ses1 = await api("/api/v1/setup/academic-sessions", {
      token: adminToken,
      method: "POST",
      body: { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", isCurrent: true },
    });
    const ses2 = await api("/api/v1/setup/academic-sessions", {
      token: adminToken,
      method: "POST",
      body: { name: "2027-2028", startDate: "2027-04-01", endDate: "2028-03-31", isCurrent: false },
    });
    const srcSessionId = ses1.body.id;
    const tgtSessionId = ses2.body.id;

    const clsRes = await api("/api/v1/setup/classes/setup", {
      token: adminToken,
      method: "POST",
      body: {
        academicSessionId: srcSessionId,
        name: "Grade 8",
        code: "G8",
        sections: [{ name: "Section A", code: "A", capacity: 10 }],
      },
    });
    const classId = clsRes.body.class.id;
    const srcSecA = clsRes.body.sections[0];

    const tgtSecRes = await api("/api/v1/setup/sections", {
      token: adminToken,
      method: "POST",
      body: { academicSessionId: tgtSessionId, classId, name: "Section A", code: "A", capacity: 5 },
    });
    assert.equal(tgtSecRes.status, 201);
    const tgtSecA = tgtSecRes.body;

    await api("/api/v1/setup/teacher-assignments", {
      token: adminToken,
      method: "POST",
      body: {
        staffIdentityId: teacherStaffId,
        academicSessionId: srcSessionId,
        classId,
        sectionId: srcSecA.id,
      },
    });

    const appRes = await api("/api/v1/admissions/applications", {
      method: "POST",
      body: {
        schoolId,
        studentName: "Original Student Name",
        dateOfBirth: "2012-09-12",
        gender: "female",
        applyingClass: "Grade 8",
        academicSession: "2026-2027",
        guardianName: "Guardian One",
        guardianRelationship: "Mother",
        guardianPhone: "+919777777777",
        address: "99 Elm Street",
      },
    });
    await api(`/api/v1/admissions/applications/${appRes.body.application.id}/status`, {
      token: adminToken,
      method: "PATCH",
      body: { status: "approved" },
    });
    const enrRes = await api(`/api/v1/admissions/applications/${appRes.body.application.id}/enrol`, {
      token: adminToken,
      method: "POST",
      body: { academicSessionId: srcSessionId, classId, sectionId: srcSecA.id, startsOn: "2026-04-01" },
    });
    const studentId = enrRes.body.student.id;
    const srcEnrolmentId = enrRes.body.enrolment.id;

    // 2. Progression: teacher recommends -> principal releases -> execute promotion
    const recRes = await api("/api/v1/progression/recommendations", {
      token: teacherToken,
      method: "POST",
      body: { enrolmentId: srcEnrolmentId, decision: "promote", evidence: "Passed all assessments" },
    });
    assert.equal(recRes.status, 201);
    const recId = recRes.body.id;

    // Admin (non-principal) cannot release recommendation
    const adminReleaseDenied = await api(`/api/v1/progression/recommendations/${recId}/release`, {
      token: adminToken,
      method: "POST",
    });
    assert.equal(adminReleaseDenied.status, 403);

    const releaseRes = await api(`/api/v1/progression/recommendations/${recId}/release`, {
      token: principalToken,
      method: "POST",
    });
    assert.equal(releaseRes.status, 200);

    const previewRes = await api("/api/v1/progression", {
      token: adminToken,
      method: "POST",
      body: { mode: "preview", sourceSessionId: srcSessionId },
    });
    assert.equal(previewRes.status, 200);
    const outcomeId = previewRes.body.outcomes[0].id;

    const execRes = await api("/api/v1/progression", {
      token: adminToken,
      method: "POST",
      body: {
        sourceSessionId: srcSessionId,
        targetSessionId: tgtSessionId,
        targetClassId: classId,
        targetSectionId: tgtSecA.id,
        startsOn: "2027-04-01",
        rows: [{ id: srcEnrolmentId, outcomeId }],
      },
    });
    assert.equal(execRes.status, 201);
    assert.equal(execRes.body.executed, 1);

    // Duplicate progression execution denied (409 ALREADY_PROGRESSED)
    const dupExec = await api("/api/v1/progression", {
      token: adminToken,
      method: "POST",
      body: {
        sourceSessionId: srcSessionId,
        targetSessionId: tgtSessionId,
        targetClassId: classId,
        targetSectionId: tgtSecA.id,
        rows: [{ id: srcEnrolmentId, outcomeId }],
      },
    });
    assert.equal(dupExec.status, 409);

    // 3. Library: role denial, catalogue, loan issue, duplicate copy conflict, return
    const teacherLibDenied = await api("/api/v1/services/library", { token: teacherToken });
    assert.equal(teacherLibDenied.status, 403);

    const copyRes = await api("/api/v1/services/library/copies", {
      token: librarianToken,
      method: "POST",
      body: { title: "Algebra Basics", author: "Euler", accession: "ACC-001", referenceOnly: false },
    });
    assert.equal(copyRes.status, 201);
    const copyId = copyRes.body.copy.id;

    const loanRes = await api("/api/v1/services/library/loans", {
      token: librarianToken,
      method: "POST",
      body: { copyId, studentId },
    });
    assert.equal(loanRes.status, 201);

    const dupLoan = await api("/api/v1/services/library/loans", {
      token: librarianToken,
      method: "POST",
      body: { copyId, studentId },
    });
    assert.equal(dupLoan.status, 409);

    // 4. Certificates: transfer blocked by open library loan -> return loan -> issue -> snapshot survives profile edit
    const issueKey = crypto.randomUUID();
    const blockedCert = await api(`/api/v1/services/students/${studentId}/certificates`, {
      token: registrarToken,
      method: "POST",
      body: { kind: "transfer", issueKey },
    });
    assert.equal(blockedCert.status, 409);
    assert.equal(blockedCert.body.error.code, "LIBRARY_CLEARANCE_REQUIRED");

    const retRes = await api(`/api/v1/services/library/copies/${copyId}/return`, {
      token: librarianToken,
      method: "POST",
    });
    assert.equal(retRes.status, 200);

    const issuedCert = await api(`/api/v1/services/students/${studentId}/certificates`, {
      token: registrarToken,
      method: "POST",
      body: { kind: "transfer", issueKey },
    });
    assert.equal(issuedCert.status, 201);
    assert.equal(issuedCert.body.certificate.snapshot.fullName, "Original Student Name");

    // Mutate student profile name directly -> certificate snapshot & reissue retain original name
    await Student.updateOne({ id: studentId, schoolId }, { $set: { fullName: "Edited Student Name" } });

    const reissueCert = await api(`/api/v1/services/students/${studentId}/certificates`, {
      token: registrarToken,
      method: "POST",
      body: { kind: "transfer", issueKey },
    });
    assert.equal(reissueCert.status, 200);
    assert.equal(reissueCert.body.deduplicated, true);
    assert.equal(reissueCert.body.certificate.snapshot.fullName, "Original Student Name");

    // 5. Calendar & Management Dashboard totals reconciliation
    const calRes = await api("/api/v1/services/calendar", {
      token: adminToken,
      method: "POST",
      body: {
        sessionId: srcSessionId,
        title: "Annual Sports Day",
        date: "2026-11-14",
        kind: "event",
      },
    });
    assert.equal(calRes.status, 201);

    const dashRes = await api("/api/v1/services/dashboard", { token: adminToken });
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.body.summary.totalStudents, 1);
    assert.equal(dashRes.body.summary.activeEnrolments, 2); // source + promoted target enrolment
    assert.equal(dashRes.body.summary.openLibraryLoans, 0);
    assert.equal(dashRes.body.summary.issuedCertificates, 1);
  });
});
