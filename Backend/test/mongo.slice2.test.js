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
  AdmissionIntake,
  AppUser,
  AuditEvent,
  ClassSubject,
  DepartmentActionLimit,
  GuardianLink,
  RoleGrant,
  Room,
  School,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
  Subject,
  TeacherAssignment,
} from "../src/models/index.js";
import { createMongoApp } from "../src/routes/mongoSlice1.js";

describe("MongoDB Phase 3 Slice 2 · Setup, admissions, students, placements, dated roster, and links", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  let schoolId;
  let adminToken;
  let teacherAToken;
  let teacherBToken;
  let withdrawStaffToken;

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
      code: `slice2-${tag}`,
      name: `Slice2 School ${tag}`,
      createdAt: new Date(),
    });

    const createActor = async ({ role, email, name, staffRoleTitle, departmentActions }) => {
      const appUserId = await nextId("app_users");
      const sub = `sub-s2-${tag}-${role}-${appUserId}`;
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
      if (staffRoleTitle) {
        staffId = await nextId("staff_identities");
        await StaffIdentity.create({
          id: staffId,
          schoolId,
          appUserId,
          employeeCode: `EMP-${staffId}`,
          jobTitle: staffRoleTitle,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
      if (Array.isArray(departmentActions)) {
        for (const action of departmentActions) {
          await DepartmentActionLimit.create({
            schoolId,
            userId: appUserId,
            action,
          });
        }
      }
      const token = await signTestJwt(sub, { email, email_verified: true, name });
      return { appUserId, staffId, token };
    };

    const admin = await createActor({
      role: "admin",
      email: `admin-${tag}@school.test`,
      name: "Slice2 Admin",
    });
    const teacherA = await createActor({
      role: "teacher",
      email: `teachera-${tag}@school.test`,
      name: "Teacher A",
      staffRoleTitle: "Class Teacher",
    });
    const teacherB = await createActor({
      role: "teacher",
      email: `teacherb-${tag}@school.test`,
      name: "Teacher B",
      staffRoleTitle: "Other Teacher",
    });
    const withdrawStaff = await createActor({
      role: "registrar",
      email: `registrar-${tag}@school.test`,
      name: "Withdraw Registrar",
      departmentActions: ["students.transfer"],
    });

    adminToken = admin.token;
    teacherAToken = teacherA.token;
    teacherBToken = teacherB.token;
    withdrawStaffToken = withdrawStaff.token;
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
        Subject.deleteMany({ schoolId }),
        ClassSubject.deleteMany({ schoolId }),
        Room.deleteMany({ schoolId }),
        TeacherAssignment.deleteMany({ schoolId }),
        AdmissionIntake.deleteMany({ schoolId }),
        AdmissionApplication.deleteMany({ schoolId }),
        Student.deleteMany({ schoolId }),
        StudentEnrolment.deleteMany({ schoolId }),
        StudentPlacement.deleteMany({ schoolId }),
        StudentAccess.deleteMany({ schoolId }),
        GuardianLink.deleteMany({ schoolId }),
        DepartmentActionLimit.deleteMany({ schoolId }),
        StaffIdentity.deleteMany({ schoolId }),
        RoleGrant.deleteMany({ schoolId }),
        AppUser.deleteMany({ schoolId }),
        AuditEvent.deleteMany({ schoolId }),
        School.deleteMany({ id: schoolId }),
      ]);
    }
    await closeMongo();
  });

  test("setup -> idempotent admission -> last-seat contention -> atomic transfer -> dated roster -> student/guardian links", async () => {
    // 1. Academic session + class + sections (Sec-A cap 1, Sec-B cap 2)
    const sessionRes = await api("/api/v1/setup/academic-sessions", {
      token: adminToken,
      method: "POST",
      body: {
        name: "2026-2027",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isCurrent: true,
      },
    });
    assert.equal(sessionRes.status, 201);
    const sessionId = sessionRes.body.id;

    const classRes = await api("/api/v1/setup/classes/setup", {
      token: adminToken,
      method: "POST",
      body: {
        academicSessionId: sessionId,
        name: "Grade 5",
        code: "G5",
        sections: [
          { name: "Section A", code: "A", capacity: 1 },
          { name: "Section B", code: "B", capacity: 2 },
        ],
      },
    });
    assert.equal(classRes.status, 201);
    const classId = classRes.body.class.id;
    const secA = classRes.body.sections.find((s) => s.code === "A");
    const secB = classRes.body.sections.find((s) => s.code === "B");
    assert.ok(secA && secB);

    const subjRes = await api("/api/v1/setup/subjects", {
      token: adminToken,
      method: "POST",
      body: { name: "Mathematics", code: "MATH", academicSessionId: sessionId, classIds: [classId] },
    });
    assert.equal(subjRes.status, 201);

    const roomRes = await api("/api/v1/setup/rooms", {
      token: adminToken,
      method: "POST",
      body: { name: "Room 101", code: "R101", capacity: 30 },
    });
    assert.equal(roomRes.status, 201);

    // Assign Teacher A to Section A
    const teacherAStaff = await StaffIdentity.findOne({ schoolId, jobTitle: "Class Teacher" }).lean();
    const assignRes = await api("/api/v1/setup/teacher-assignments", {
      token: adminToken,
      method: "POST",
      body: {
        staffIdentityId: teacherAStaff.id,
        academicSessionId: sessionId,
        classId,
        sectionId: secA.id,
        subjectId: subjRes.body.id,
        startsOn: "2026-04-01",
      },
    });
    assert.equal(assignRes.status, 201);

    // 2. Idempotent application submission
    const appPayload = {
      schoolId,
      submissionKey: "idem-app-1",
      studentName: "Aarav Sharma",
      dateOfBirth: "2015-05-10",
      gender: "male",
      applyingClass: "Grade 5",
      academicSession: "2026-2027",
      guardianName: "Meera Sharma",
      guardianRelationship: "Mother",
      guardianEmail: "meera.sharma@example.com",
      guardianPhone: "+919876543210",
      address: "12 Park Road",
    };

    const submit1 = await api("/api/v1/admissions/applications", {
      method: "POST",
      body: appPayload,
    });
    assert.equal(submit1.status, 201);
    const app1Id = submit1.body.application.id;

    const submitDup = await api("/api/v1/admissions/applications", {
      method: "POST",
      body: appPayload,
    });
    assert.equal(submitDup.status, 200);
    assert.equal(submitDup.body.deduplicated, true);
    assert.equal(submitDup.body.application.id, app1Id);

    const submitConflict = await api("/api/v1/admissions/applications", {
      method: "POST",
      body: { ...appPayload, studentName: "Different Child" },
    });
    assert.equal(submitConflict.status, 409);
    assert.equal(submitConflict.body.error.code, "IDEMPOTENCY_CONFLICT");

    // Submit second application for last-seat contention test
    const submit2 = await api("/api/v1/admissions/applications", {
      method: "POST",
      body: { ...appPayload, submissionKey: "idem-app-2", studentName: "Diya Verma" },
    });
    assert.equal(submit2.status, 201);
    const app2Id = submit2.body.application.id;

    // Approve both applications
    for (const id of [app1Id, app2Id]) {
      const approve = await api(`/api/v1/admissions/applications/${id}/status`, {
        token: adminToken,
        method: "PATCH",
        body: { status: "approved" },
      });
      assert.equal(approve.status, 200);
    }

    // 3. Last-seat contention on Section A (capacity 1)
    const [enrolA, enrolB] = await Promise.all([
      api(`/api/v1/admissions/applications/${app1Id}/enrol`, {
        token: adminToken,
        method: "POST",
        body: { academicSessionId: sessionId, classId, sectionId: secA.id, startsOn: "2026-08-01" },
      }),
      api(`/api/v1/admissions/applications/${app2Id}/enrol`, {
        token: adminToken,
        method: "POST",
        body: { academicSessionId: sessionId, classId, sectionId: secA.id, startsOn: "2026-08-01" },
      }),
    ]);

    const statuses = [enrolA.status, enrolB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const winner = enrolA.status === 201 ? enrolA.body : enrolB.body;
    const winnerAppId = winner.application.id;
    const studentId = winner.student.id;

    // Exact-once conversion check on already enrolled application
    const repeatEnrol = await api(`/api/v1/admissions/applications/${winnerAppId}/enrol`, {
      token: adminToken,
      method: "POST",
      body: { academicSessionId: sessionId, classId, sectionId: secB.id, startsOn: "2026-08-01" },
    });
    assert.equal(repeatEnrol.status, 409);
    assert.equal(repeatEnrol.body.error.code, "ALREADY_ENROLLED");

    // Verify section capacity cannot be reduced below active occupancy (1)
    const shrinkFail = await api(`/api/v1/setup/sections/${secA.id}`, {
      token: adminToken,
      method: "PATCH",
      body: { capacity: 0 },
    });
    assert.equal(shrinkFail.status, 409);
    assert.equal(shrinkFail.body.error.code, "CAPACITY_CONFLICT");

    // 4. Atomic transfer from Section A to Section B on 2026-08-15
    // First check split permissions: withdraw-only registrar is denied transfer (403)
    const deniedTransfer = await api(`/api/v1/students/${studentId}/transfer`, {
      token: withdrawStaffToken,
      method: "POST",
      body: { classId, sectionId: secB.id, effectiveDate: "2026-08-15" },
    });
    assert.equal(deniedTransfer.status, 403);

    const transferRes = await api(`/api/v1/students/${studentId}/transfer`, {
      token: adminToken,
      method: "POST",
      body: { classId, sectionId: secB.id, effectiveDate: "2026-08-15", reason: "balance" },
    });
    assert.equal(transferRes.status, 200);
    assert.equal(transferRes.body.closedPlacement.endsBefore, "2026-08-15");
    assert.equal(transferRes.body.newPlacement.startsOn, "2026-08-15");
    assert.equal(transferRes.body.newPlacement.sectionId, secB.id);

    // Dated roster checks on both sides of 2026-08-15
    const rosterBefore = await api(
      `/api/v1/teacher/sections/${secA.id}/roster?date=2026-08-14`,
      { token: teacherAToken },
    );
    assert.equal(rosterBefore.status, 200);
    assert.equal(rosterBefore.body.students.length, 1);
    assert.equal(rosterBefore.body.students[0].studentId, studentId);
    // Guardian contacts must be excluded from teacher roster
    assert.equal(rosterBefore.body.students[0].guardianPhone, undefined);
    assert.equal(rosterBefore.body.students[0].guardianEmail, undefined);

    // Empty eligible section returns 200 []
    const rosterAfterSecA = await api(
      `/api/v1/teacher/sections/${secA.id}/roster?date=2026-08-15`,
      { token: teacherAToken },
    );
    assert.equal(rosterAfterSecA.status, 200);
    assert.deepEqual(rosterAfterSecA.body.students, []);

    // New section on 2026-08-15 has the student
    const rosterAfterSecB = await api(
      `/api/v1/students/sections/${secB.id}/roster?date=2026-08-15`,
      { token: adminToken },
    );
    assert.equal(rosterAfterSecB.status, 200);
    assert.equal(rosterAfterSecB.body.students.length, 1);
    assert.equal(rosterAfterSecB.body.students[0].studentId, studentId);

    // Unassigned Teacher B gets 403 ROSTER_DENIED
    const deniedRoster = await api(
      `/api/v1/teacher/sections/${secA.id}/roster?date=2026-08-14`,
      { token: teacherBToken },
    );
    assert.equal(deniedRoster.status, 403);
    assert.equal(deniedRoster.body.error.code, "ROSTER_DENIED");

    // 5. Student access & guardian links + invitation acceptance + revocation
    const stuAccessRes = await api(`/api/v1/students/${studentId}/access`, {
      token: adminToken,
      method: "POST",
      body: { email: "student.portal@example.com" },
    });
    assert.equal(stuAccessRes.status, 201);
    const stuCode = stuAccessRes.body.invitationCode;

    const studentJwt = await signTestJwt(`sub-stu-${studentId}`, {
      email: "student.portal@example.com",
      email_verified: true,
    });
    const acceptStu = await api("/api/v1/invitations/accept", {
      token: studentJwt,
      method: "POST",
      body: { kind: "student", code: stuCode },
    });
    assert.equal(acceptStu.status, 200);
    assert.equal(acceptStu.body.activated, true);

    const revokeStu = await api(`/api/v1/students/${studentId}/access`, {
      token: adminToken,
      method: "DELETE",
    });
    assert.equal(revokeStu.status, 200);
    assert.ok(revokeStu.body.access.revokedAt);

    const guardianRes = await api(`/api/v1/students/${studentId}/guardian-links`, {
      token: adminToken,
      method: "POST",
      body: { email: "guardian.portal@example.com", relationship: "Mother" },
    });
    assert.equal(guardianRes.status, 201);
    const guardianCode = guardianRes.body.invitationCode;
    const linkId = guardianRes.body.link.id;

    const guardianJwt = await signTestJwt(`sub-guard-${linkId}`, {
      email: "guardian.portal@example.com",
      email_verified: true,
    });
    const acceptGuard = await api("/api/v1/invitations/accept", {
      token: guardianJwt,
      method: "POST",
      body: { kind: "guardian", code: guardianCode },
    });
    assert.equal(acceptGuard.status, 200);
    assert.equal(acceptGuard.body.activated, true);

    const revokeGuard = await api(`/api/v1/students/guardian-links/${linkId}`, {
      token: adminToken,
      method: "DELETE",
    });
    assert.equal(revokeGuard.status, 200);
    assert.ok(revokeGuard.body.link.revokedAt);
  });
});
