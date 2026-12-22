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
  AttendanceDraft,
  AttendanceMark,
  AttendanceMarkHistory,
  AttendanceOperation,
  AuditEvent,
  ClassRegister,
  RoleGrant,
  School,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
  TeacherAssignment,
  TeacherAttendancePermission,
} from "../src/models/index.js";
import { createMongoApp } from "../src/routes/mongoSlice1.js";

describe("MongoDB Phase 3 Slice 3 · Register, drafts, replay, stale edit, corrections, reports, and portal", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  let schoolId;
  let adminToken;
  let teacherToken;
  let teacherUserId;
  let adminUserId;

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
      code: `slice3-${tag}`,
      name: `Slice3 School ${tag}`,
      createdAt: new Date(),
    });

    const createActor = async ({ role, email, name, jobTitle }) => {
      const appUserId = await nextId("app_users");
      const sub = `sub-s3-${tag}-${role}-${appUserId}`;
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
      name: "Slice3 Admin",
    });
    const teacher = await createActor({
      role: "teacher",
      email: `teacher-${tag}@school.test`,
      name: "Slice3 Teacher",
      jobTitle: "Homeroom Teacher",
    });

    adminToken = admin.token;
    adminUserId = admin.appUserId;
    teacherToken = teacher.token;
    teacherUserId = teacher.appUserId;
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
        StudentAccess.deleteMany({ schoolId }),
        ClassRegister.deleteMany({ schoolId }),
        AttendanceMark.deleteMany({ schoolId }),
        AttendanceMarkHistory.deleteMany({ schoolId }),
        AttendanceDraft.deleteMany({ schoolId }),
        AttendanceOperation.deleteMany({ schoolId }),
        TeacherAttendancePermission.deleteMany({ schoolId }),
        StaffIdentity.deleteMany({ schoolId }),
        RoleGrant.deleteMany({ schoolId }),
        AppUser.deleteMany({ schoolId }),
        AuditEvent.deleteMany({ schoolId }),
        School.deleteMany({ id: schoolId }),
      ]);
    }
    await closeMongo();
  });

  test("register save & reload, replay idempotency, stale revision, unrelated enrolment rejection, correction history, reports, and portal reads", async () => {
    // 1. Setup session, class, two sections, teacher assignment, and two enrolled students
    const sesRes = await api("/api/v1/setup/academic-sessions", {
      token: adminToken,
      method: "POST",
      body: {
        name: "2026-2027",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isCurrent: true,
      },
    });
    assert.equal(sesRes.status, 201);
    const sessionId = sesRes.body.id;

    const clsRes = await api("/api/v1/setup/classes/setup", {
      token: adminToken,
      method: "POST",
      body: {
        academicSessionId: sessionId,
        name: "Grade 6",
        code: "G6",
        sections: [
          { name: "Section A", code: "A", capacity: 10 },
          { name: "Section B", code: "B", capacity: 10 },
        ],
      },
    });
    assert.equal(clsRes.status, 201);
    const classId = clsRes.body.class.id;
    const secA = clsRes.body.sections.find((s) => s.code === "A");
    const secB = clsRes.body.sections.find((s) => s.code === "B");

    const staff = await StaffIdentity.findOne({ schoolId, appUserId: teacherUserId }).lean();
    const assignRes = await api("/api/v1/setup/teacher-assignments", {
      token: adminToken,
      method: "POST",
      body: {
        staffIdentityId: staff.id,
        academicSessionId: sessionId,
        classId,
        sectionId: secA.id,
        startsOn: "2026-04-01",
      },
    });
    assert.equal(assignRes.status, 201);

    const enrolStudent = async (name, sectionId) => {
      const subRes = await api("/api/v1/admissions/applications", {
        method: "POST",
        body: {
          schoolId,
          studentName: name,
          dateOfBirth: "2014-03-15",
          gender: "female",
          applyingClass: "Grade 6",
          academicSession: "2026-2027",
          guardianName: "Parent",
          guardianRelationship: "Mother",
          guardianPhone: "+919999999999",
          address: "1 Main St",
        },
      });
      assert.equal(subRes.status, 201);
      const appId = subRes.body.application.id;
      await api(`/api/v1/admissions/applications/${appId}/status`, {
        token: adminToken,
        method: "PATCH",
        body: { status: "approved" },
      });
      const enrRes = await api(`/api/v1/admissions/applications/${appId}/enrol`, {
        token: adminToken,
        method: "POST",
        body: { academicSessionId: sessionId, classId, sectionId, startsOn: "2026-04-01" },
      });
      assert.equal(enrRes.status, 201);
      return enrRes.body;
    };

    const stuA = await enrolStudent("Ananya Rao", secA.id);
    const stuB = await enrolStudent("Kabir Mehta", secB.id); // Unrelated to Section A

    // 2. Past date requires Admin/Principal permission before draft/submit
    const schoolDate = "2026-09-10";
    const blockedSubmit = await api("/api/v1/attendance/registers/submit", {
      token: teacherToken,
      method: "POST",
      body: {
        sectionId: secA.id,
        academicSessionId: sessionId,
        date: schoolDate,
        expectedRevision: 0,
        records: [{ enrolmentId: stuA.enrolment.id, mark: "present" }],
      },
    });
    assert.equal(blockedSubmit.status, 403);
    assert.equal(blockedSubmit.body.error.code, "PAST_DATE_PERMISSION_REQUIRED");

    const permRes = await api("/api/v1/attendance/admin/permissions", {
      token: adminToken,
      method: "POST",
      body: { academicSessionId: sessionId, classId, sectionId: secA.id, date: schoolDate },
    });
    assert.equal(permRes.status, 201);
    const permissionId = permRes.body.permission.id;

    // Save draft + load register
    const draftRes = await api("/api/v1/attendance/drafts", {
      token: teacherToken,
      method: "PUT",
      body: {
        sectionId: secA.id,
        academicSessionId: sessionId,
        date: schoolDate,
        entries: [{ enrolmentId: stuA.enrolment.id, mark: "present", note: "On time" }],
      },
    });
    assert.equal(draftRes.status, 200);
    assert.equal(draftRes.body.draft.entries.length, 1);

    // 3. Submit register with replay key
    const opKey = "submit-op-1";
    const submitPayload = {
      sectionId: secA.id,
      academicSessionId: sessionId,
      date: schoolDate,
      expectedRevision: 0,
      operationKey: opKey,
      records: [{ enrolmentId: stuA.enrolment.id, mark: "present", note: "Morning" }],
    };

    const submit1 = await api("/api/v1/attendance/registers/submit", {
      token: teacherToken,
      method: "POST",
      body: submitPayload,
    });
    assert.equal(submit1.status, 200);
    assert.equal(submit1.body.register.revision, 1);
    assert.equal(submit1.body.deduplicated, false);
    const registerId = submit1.body.register.id;

    // Replay same operationKey + payload -> creates only one operation, revision stays 1
    const replay = await api("/api/v1/attendance/registers/submit", {
      token: teacherToken,
      method: "POST",
      body: submitPayload,
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.deduplicated, true);
    assert.equal(replay.body.register.revision, 1);
    const opCount = await AttendanceOperation.countDocuments({ schoolId, operationKey: opKey });
    assert.equal(opCount, 1);

    // Reload register -> shows saved mark and cleared draft
    const reload = await api(
      `/api/v1/attendance/register?sectionId=${secA.id}&academicSessionId=${sessionId}&date=${schoolDate}`,
      { token: teacherToken },
    );
    assert.equal(reload.status, 200);
    assert.equal(reload.body.register.revision, 1);
    assert.equal(reload.body.students[0].mark, "present");
    assert.equal(reload.body.draft, null);

    // Revoking permission puts submitted register in read-only mode
    const revokeRes = await api(`/api/v1/attendance/admin/permissions/${permissionId}`, {
      token: adminToken,
      method: "DELETE",
    });
    assert.equal(revokeRes.status, 200);

    const readOnlyReload = await api(
      `/api/v1/attendance/register?sectionId=${secA.id}&academicSessionId=${sessionId}&date=${schoolDate}`,
      { token: teacherToken },
    );
    assert.equal(readOnlyReload.status, 200);
    assert.equal(readOnlyReload.body.canEdit, false);

    const blockedEdit = await api("/api/v1/attendance/registers/submit", {
      token: teacherToken,
      method: "POST",
      body: {
        sectionId: secA.id,
        academicSessionId: sessionId,
        date: schoolDate,
        expectedRevision: 1,
        records: [{ enrolmentId: stuA.enrolment.id, mark: "absent" }],
      },
    });
    assert.equal(blockedEdit.status, 403);
    assert.equal(blockedEdit.body.error.code, "EDIT_PERMISSION_REQUIRED");

    // 4. Stale revision conflicts (409 STALE_REVISION)
    const staleRes = await api("/api/v1/attendance/registers/submit", {
      token: teacherToken,
      method: "POST",
      body: {
        sectionId: secA.id,
        academicSessionId: sessionId,
        date: schoolDate,
        expectedRevision: 0,
        records: [{ enrolmentId: stuA.enrolment.id, mark: "late" }],
      },
    });
    assert.equal(staleRes.status, 409);
    assert.equal(staleRes.body.error.code, "STALE_REVISION");

    // 5. One unrelated enrolment rejects the entire save (400 UNRELATED_ENROLMENT)
    const nextDate = "2026-09-11";
    const unrelatedRes = await api("/api/v1/attendance/registers/submit", {
      token: teacherToken,
      method: "POST",
      body: {
        sectionId: secA.id,
        academicSessionId: sessionId,
        date: nextDate,
        expectedRevision: 0,
        records: [
          { enrolmentId: stuA.enrolment.id, mark: "present" },
          { enrolmentId: stuB.enrolment.id, mark: "present" },
        ],
      },
    });
    assert.equal(unrelatedRes.status, 400);
    assert.equal(unrelatedRes.body.error.code, "UNRELATED_ENROLMENT");
    const leakedMarks = await AttendanceMark.countDocuments({ schoolId, schoolDate: nextDate });
    assert.equal(leakedMarks, 0);

    // 5b. Frontend format sync: register is null before submit, status field works for admin submit/correct & map draft
    const adminDate = "2026-09-12";
    const emptyAdminReg = await api(
      `/api/v1/attendance/admin/register?sectionId=${secA.id}&academicSessionId=${sessionId}&date=${adminDate}`,
      { token: adminToken },
    );
    assert.equal(emptyAdminReg.status, 200);
    assert.equal(emptyAdminReg.body.register, null);
    assert.deepEqual(emptyAdminReg.body.records, []);

    const mapDraftRes = await api("/api/v1/attendance/drafts", {
      token: teacherToken,
      method: "PUT",
      body: {
        sectionId: secA.id,
        academicSessionId: sessionId,
        date: adminDate,
        entries: { [stuA.enrolment.id]: true },
      },
    });
    assert.equal(mapDraftRes.status, 200);

    const adminSubmitStatus = await api("/api/v1/attendance/admin/registers/submit", {
      token: adminToken,
      method: "POST",
      body: {
        sectionId: secA.id,
        academicSessionId: sessionId,
        date: adminDate,
        records: [{ enrolmentId: stuA.enrolment.id, status: "present" }],
      },
    });
    assert.equal(adminSubmitStatus.status, 201);

    const adminCorrectStatus = await api(
      `/api/v1/attendance/admin/registers/${adminSubmitStatus.body.register.id}/correct`,
      {
        token: adminToken,
        method: "PATCH",
        body: {
          reason: "Frontend status field sync",
          updates: [{ enrolmentId: stuA.enrolment.id, status: "absent" }],
        },
      },
    );
    assert.equal(adminCorrectStatus.status, 200);
    assert.equal(adminCorrectStatus.body.marks[0].mark, "absent");

    // 6. Correction retains original mark and author in AttendanceMarkHistory
    const correctRes = await api(`/api/v1/attendance/admin/registers/${registerId}/correct`, {
      token: adminToken,
      method: "PATCH",
      body: {
        expectedRevision: 1,
        reason: "Parent provided medical note",
        updates: [{ enrolmentId: stuA.enrolment.id, mark: "excused", note: "Medical" }],
      },
    });
    assert.equal(correctRes.status, 200);
    assert.equal(correctRes.body.register.revision, 2);
    assert.equal(correctRes.body.marks[0].mark, "excused");
    assert.equal(correctRes.body.marks[0].markedBy, teacherUserId); // original author retained
    assert.equal(correctRes.body.marks[0].updatedBy, adminUserId);
    assert.equal(correctRes.body.history[0].previousMark, "present");
    assert.equal(correctRes.body.history[0].previousAuthorId, teacherUserId);
    assert.equal(correctRes.body.history[0].nextMark, "excused");
    assert.equal(correctRes.body.history[0].changedBy, adminUserId);

    // 7. Daily & monthly reports
    const dailyRes = await api(
      `/api/v1/attendance/reports/daily?academicSessionId=${sessionId}&date=${schoolDate}`,
      { token: adminToken },
    );
    assert.equal(dailyRes.status, 200);
    assert.equal(dailyRes.body.rows.length, 1);
    assert.equal(dailyRes.body.rows[0].excused, 1);

    const monthlyRes = await api(
      `/api/v1/attendance/reports/monthly?academicSessionId=${sessionId}&sectionId=${secA.id}&month=2026-09`,
      { token: adminToken },
    );
    assert.equal(monthlyRes.status, 200);
    assert.equal(monthlyRes.body.students.length, 1);
    assert.equal(monthlyRes.body.students[0].excused, 1);
    assert.equal(monthlyRes.body.students[0].absent, 1);
    assert.equal(monthlyRes.body.students[0].totalMarked, 2);

    const emptySectionReport = await api(
      `/api/v1/attendance/reports/monthly?academicSessionId=${sessionId}&sectionId=${secB.id}&month=2026-09`,
      { token: adminToken },
    );
    assert.equal(emptySectionReport.status, 200);
    assert.equal(emptySectionReport.body.students.length, 1);
    assert.equal(emptySectionReport.body.students[0].totalMarked, 0);

    // 8. Student portal reads (/student/me, /student/dashboard, /attendance/portal) & revocation
    const accessRes = await api(`/api/v1/students/${stuA.student.id}/access`, {
      token: adminToken,
      method: "POST",
      body: { email: "ananya.portal@example.com" },
    });
    assert.equal(accessRes.status, 201);
    const stuSub = `sub-stu-s3-${stuA.student.id}`;
    const stuJwt = await signTestJwt(stuSub, {
      email: "ananya.portal@example.com",
      email_verified: true,
    });
    const acceptRes = await api("/api/v1/invitations/accept", {
      token: stuJwt,
      method: "POST",
      body: { kind: "student", code: accessRes.body.invitationCode },
    });
    assert.equal(acceptRes.status, 200);

    const meRes = await api("/api/v1/student/me", { token: stuJwt });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.id, stuA.student.id);

    const dashRes = await api("/api/v1/student/dashboard", { token: stuJwt });
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.body.attendance.length, 2);
    assert.equal(dashRes.body.attendance[0].mark, "absent");

    const portalRes = await api("/api/v1/attendance/portal", { token: stuJwt });
    assert.equal(portalRes.status, 200);
    assert.equal(portalRes.body.items.length, 2);

    // Revoke student access -> 403
    await api(`/api/v1/students/${stuA.student.id}/access`, {
      token: adminToken,
      method: "DELETE",
    });
    const deniedMe = await api("/api/v1/student/me", { token: stuJwt });
    assert.equal(deniedMe.status, 403);
  });
});
