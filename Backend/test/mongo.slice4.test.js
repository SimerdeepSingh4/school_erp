import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import config from "../src/config/config.js";
import { closeMongo, nextId, runMongoMigrations } from "../src/config/db.js";
import { deleteObject } from "../src/integrations/storage.js";
import {
  AcademicSession,
  AcademicSessionHistory,
  AdmissionApplication,
  AppUser,
  AuditEvent,
  ClassSubject,
  ExamMark,
  ExamResult,
  ExamResultSubject,
  LessonMaterial,
  LessonPlan,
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
  TimetableEntry,
  TimetableDraft,
  TimetablePeriod,
  TimetableSubstitution,
  TeacherSyllabus,
  TeacherSyllabusVersion,
} from "../src/models/index.js";
import { createMongoApp } from "../src/routes/mongoSlice1.js";

describe("MongoDB Phase 3 Slice 4 · Timetable, substitutions, lesson materials, and assessment results", () => {
  let server;
  let baseUrl;
  let privateKey;
  let publicKey;
  let schoolId;
  let adminToken;
  let teacherAToken;
  let teacherBToken;
  let teacherAStaffId;
  let teacherBStaffId;
  const uploadedObjectKeys = [];

  async function signTestJwt(sub, claims = {}) {
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject(sub)
      .setIssuer(config.ERP_AUTH_ISSUER)
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(privateKey);
  }

  async function api(path, { token, method = "GET", body, raw = false, extraHeaders = {} } = {}) {
    const headers = { ...extraHeaders };
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers["content-type"] = raw ? "application/pdf" : "application/json";
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    }
    const buf = Buffer.from(await response.arrayBuffer());
    return { status: response.status, body: buf.toString("utf8") };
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
      code: `slice4-${tag}`,
      name: `Slice4 School ${tag}`,
      createdAt: new Date(),
    });

    const createActor = async ({ role, email, name, jobTitle }) => {
      const appUserId = await nextId("app_users");
      const sub = `sub-s4-${tag}-${role}-${appUserId}`;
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
      name: "Slice4 Admin",
    });
    const teacherA = await createActor({
      role: "teacher",
      email: `teachera-${tag}@school.test`,
      name: "Teacher A",
      jobTitle: "Math Teacher",
    });
    const teacherB = await createActor({
      role: "teacher",
      email: `teacherb-${tag}@school.test`,
      name: "Teacher B",
      jobTitle: "Science Teacher",
    });

    adminToken = admin.token;
    teacherAToken = teacherA.token;
    teacherBToken = teacherB.token;
    teacherAStaffId = teacherA.staffId;
    teacherBStaffId = teacherB.staffId;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    for (const key of uploadedObjectKeys) {
      try {
        await deleteObject(key);
      } catch {
        // Ignore cleanup errors for deleted/missing keys
      }
    }
    if (schoolId) {
      const syllabusObjects = await TeacherSyllabusVersion.find({ schoolId }).select("objectKey").lean();
      for (const item of syllabusObjects) {
        try { await deleteObject(item.objectKey); } catch { /* Ignore cleanup of missing files. */ }
      }
      await Promise.all([
        AcademicSession.deleteMany({ schoolId }),
        AcademicSessionHistory.deleteMany({ schoolId }),
        SchoolClass.deleteMany({ schoolId }),
        Section.deleteMany({ schoolId }),
        Subject.deleteMany({ schoolId }),
        ClassSubject.deleteMany({ schoolId }),
        Room.deleteMany({ schoolId }),
        TeacherAssignment.deleteMany({ schoolId }),
        AdmissionApplication.deleteMany({ schoolId }),
        Student.deleteMany({ schoolId }),
        StudentEnrolment.deleteMany({ schoolId }),
        StudentPlacement.deleteMany({ schoolId }),
        StudentAccess.deleteMany({ schoolId }),
        TimetableEntry.deleteMany({ schoolId }),
        TimetableDraft.deleteMany({ schoolId }),
        TimetablePeriod.deleteMany({ schoolId }),
        TimetableSubstitution.deleteMany({ schoolId }),
        TeacherSyllabus.deleteMany({ schoolId }),
        TeacherSyllabusVersion.deleteMany({ schoolId }),
        LessonPlan.deleteMany({ schoolId }),
        LessonMaterial.deleteMany({ schoolId }),
        ExamResult.deleteMany({ schoolId }),
        ExamResultSubject.deleteMany({ schoolId }),
        ExamMark.deleteMany({ schoolId }),
        StaffIdentity.deleteMany({ schoolId }),
        RoleGrant.deleteMany({ schoolId }),
        AppUser.deleteMany({ schoolId }),
        AuditEvent.deleteMany({ schoolId }),
        School.deleteMany({ id: schoolId }),
      ]);
    }
    await closeMongo();
  });

  test("concurrent booking conflicts, substitutions, eligible lesson materials, and released student results", async () => {
    // 1. Setup session, class, two sections, subject, room, teacher assignments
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
        name: "Grade 7",
        code: "G7",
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

    const subjRes = await api("/api/v1/setup/subjects", {
      token: adminToken,
      method: "POST",
      body: { name: "Physics", code: "PHY", academicSessionId: sessionId, classIds: [classId] },
    });
    assert.equal(subjRes.status, 201);
    const subjectId = subjRes.body.id;

    const roomRes = await api("/api/v1/setup/rooms", {
      token: adminToken,
      method: "POST",
      body: { name: "Lab 1", code: "LAB1", capacity: 30 },
    });
    assert.equal(roomRes.status, 201);
    const roomId = roomRes.body.id;

    await api("/api/v1/setup/teacher-assignments", {
      token: adminToken,
      method: "POST",
      body: {
        staffIdentityId: teacherAStaffId,
        academicSessionId: sessionId,
        classId,
        sectionId: secA.id,
        subjectId,
      },
    });

    const teacherSyllabusRows = await api("/api/v1/timetable/teacher/syllabi", { token: teacherAToken });
    assert.equal(teacherSyllabusRows.status, 200);
    const sectionASyllabusAssignment = teacherSyllabusRows.body.syllabi.find((item) => item.sectionId === secA.id);
    assert.ok(sectionASyllabusAssignment?.teacherAssignmentId);
    const firstSyllabusUpload = await api(`/api/v1/timetable/teacher/syllabi/${sectionASyllabusAssignment.teacherAssignmentId}`, {
      token: teacherAToken,
      method: "POST",
      raw: true,
      body: Buffer.from("%PDF-1.4\nfirst private syllabus"),
      extraHeaders: { "x-file-name": "Physics%20Syllabus.pdf" },
    });
    assert.equal(firstSyllabusUpload.status, 201);
    assert.equal(firstSyllabusUpload.body.syllabus.version, 1);
    assert.equal("objectKey" in firstSyllabusUpload.body.syllabus, false);
    const replacementUpload = await api(`/api/v1/timetable/teacher/syllabi/${sectionASyllabusAssignment.teacherAssignmentId}`, {
      token: teacherAToken,
      method: "POST",
      raw: true,
      body: Buffer.from("%PDF-1.4\nreplacement private syllabus"),
      extraHeaders: { "x-file-name": "Physics%20Syllabus%20Revised.pdf" },
    });
    assert.equal(replacementUpload.status, 201);
    assert.equal(replacementUpload.body.syllabus.version, 2);

    const syllabusHistory = await api(`/api/v1/timetable/teacher/syllabi/${sectionASyllabusAssignment.teacherAssignmentId}/history`, { token: teacherAToken });
    assert.equal(syllabusHistory.status, 200);
    assert.deepEqual(syllabusHistory.body.history.map((item) => item.version), [2, 1]);
    const adminSyllabi = await api("/api/v1/timetable/admin/syllabi", { token: adminToken });
    assert.equal(adminSyllabi.status, 200);
    assert.equal(adminSyllabi.body.syllabi.length, 1);
    assert.equal("objectKey" in adminSyllabi.body.syllabi[0], false);
    const teacherSyllabusDownload = await api(`/api/v1/timetable/syllabi/${replacementUpload.body.syllabus.id}/download`, { token: teacherAToken });
    assert.equal(teacherSyllabusDownload.status, 200);
    assert.match(teacherSyllabusDownload.body, /replacement private syllabus/);
    const invalidSyllabusUpload = await api(`/api/v1/timetable/teacher/syllabi/${sectionASyllabusAssignment.teacherAssignmentId}`, {
      token: teacherAToken, method: "POST", raw: true, body: Buffer.from("not a PDF"), extraHeaders: { "x-file-name": "bad.pdf" },
    });
    assert.equal(invalidSyllabusUpload.status, 400);
    await api("/api/v1/setup/teacher-assignments", {
      token: adminToken,
      method: "POST",
      body: {
        staffIdentityId: teacherAStaffId,
        academicSessionId: sessionId,
        classId,
        sectionId: secB.id,
        subjectId,
      },
    });

    // 2. Concurrent conflicting timetable bookings for Teacher A on Monday 09:00-10:00
    const [book1, book2] = await Promise.all([
      api("/api/v1/timetable/admin/entries", {
        token: adminToken,
        method: "POST",
        body: {
          academicSessionId: sessionId,
          classId,
          sectionId: secA.id,
          subjectId,
          staffIdentityId: teacherAStaffId,
          roomId,
          dayOfWeek: 1,
          startsAt: "09:00",
          endsAt: "10:00",
        },
      }),
      api("/api/v1/timetable/admin/entries", {
        token: adminToken,
        method: "POST",
        body: {
          academicSessionId: sessionId,
          classId,
          sectionId: secB.id,
          subjectId,
          staffIdentityId: teacherAStaffId,
          dayOfWeek: 1,
          startsAt: "09:30",
          endsAt: "10:30",
        },
      }),
    ]);
    const bookingStatuses = [book1.status, book2.status].sort((a, b) => a - b);
    assert.deepEqual(bookingStatuses, [201, 409]);

    const winningEntryId = book1.status === 201 ? book1.body.entry.id : book2.body.entry.id;

    // 2a. Weekly builder periods, private draft, validation and publish
    const periodResponse = await api("/api/v1/timetable/admin/periods", {
      token: adminToken,
      method: "PUT",
      body: { academicSessionId: sessionId, periods: [
        { name: "Period 1", sortOrder: 1, startsAt: "11:00", endsAt: "12:00" },
        { name: "Period 2", sortOrder: 2, startsAt: "12:00", endsAt: "13:00" },
      ] },
    });
    assert.equal(periodResponse.status, 200);
    const periodOne = periodResponse.body.periods[0];
    const draftPayload = {
      academicSessionId: sessionId,
      classId,
      sectionId: secA.id,
      entries: [{ periodId: periodOne.id, dayOfWeek: 1, subjectId, staffIdentityId: teacherAStaffId, roomId }],
    };
    const savedWeekDraft = await api("/api/v1/timetable/admin/weekly/draft", {
      token: adminToken, method: "PUT", body: draftPayload,
    });
    assert.equal(savedWeekDraft.status, 200);
    assert.equal(savedWeekDraft.body.draft.status, "draft");

    const teacherBeforePublish = await api(`/api/v1/timetable/teacher/entries?academicSessionId=${sessionId}`, { token: teacherAToken });
    assert.equal(teacherBeforePublish.status, 200);
    assert.equal(teacherBeforePublish.body.entries.some((entry) => entry.periodId === periodOne.id), false);

    const invalidAssignment = await api("/api/v1/timetable/admin/weekly/draft", {
      token: adminToken,
      method: "PUT",
      body: { ...draftPayload, entries: [{ ...draftPayload.entries[0], periodId: periodResponse.body.periods[1].id, staffIdentityId: teacherBStaffId }] },
    });
    assert.equal(invalidAssignment.status, 409);

    const publishedWeek = await api("/api/v1/timetable/admin/weekly/publish", {
      token: adminToken, method: "POST", body: { academicSessionId: sessionId, classId, sectionId: secA.id },
    });
    assert.equal(publishedWeek.status, 200);
    assert.equal(publishedWeek.body.entries.length, 1);
    assert.equal(publishedWeek.body.entries[0].periodId, periodOne.id);

    const removePeriodInUse = await api("/api/v1/timetable/admin/periods", {
      token: adminToken,
      method: "PUT",
      body: { academicSessionId: sessionId, periods: [
        { ...periodResponse.body.periods[1], name: "Period 2", sortOrder: 1 },
      ] },
    });
    assert.equal(removePeriodInUse.status, 409);
    assert.equal(removePeriodInUse.body.error.code, "PERIOD_IN_USE");

    const teacherAfterPublish = await api(`/api/v1/timetable/teacher/entries?academicSessionId=${sessionId}`, { token: teacherAToken });
    assert.equal(teacherAfterPublish.body.entries.some((entry) => entry.id === publishedWeek.body.entries[0].id), true);

    const crossSectionConflict = await api("/api/v1/timetable/admin/weekly/draft", {
      token: adminToken,
      method: "PUT",
      body: { ...draftPayload, sectionId: secB.id },
    });
    assert.equal(crossSectionConflict.status, 409);

    // 2b. A Class Teacher can manage only their own section using the shared weekly models.
    await TeacherAssignment.create({
      id: await nextId("teacher_assignments"), schoolId, staffIdentityId: teacherAStaffId,
      academicSessionId: sessionId, classId, sectionId: secA.id, subjectId: null,
      startsOn: "2026-04-01", endsOn: null, isActive: true, createdAt: new Date(), updatedAt: new Date(),
    });
    await TeacherAssignment.create({
      id: await nextId("teacher_assignments"), schoolId, staffIdentityId: teacherBStaffId,
      academicSessionId: sessionId, classId, sectionId: secA.id, subjectId,
      startsOn: "2026-04-01", endsOn: null, isActive: true, createdAt: new Date(), updatedAt: new Date(),
    });
    const teacherContext = await api(`/api/v1/timetable/teacher/class-timetable/context?academicSessionId=${sessionId}`, { token: teacherAToken });
    assert.equal(teacherContext.status, 200);
    assert.equal(teacherContext.body.classTeacherSections.length, 1);
    assert.equal(teacherContext.body.classTeacherSections[0].id, secA.id);
    const teacherOwnWeek = await api(`/api/v1/timetable/teacher/class-timetable?academicSessionId=${sessionId}&sectionId=${secA.id}`, { token: teacherAToken });
    assert.equal(teacherOwnWeek.status, 200);
    const deniedOtherSection = await api(`/api/v1/timetable/teacher/class-timetable?academicSessionId=${sessionId}&sectionId=${secB.id}`, { token: teacherAToken });
    assert.equal(deniedOtherSection.status, 403);
    const teacherDraftPayload = {
      academicSessionId: sessionId, classId, sectionId: secA.id,
      entries: [{ periodId: periodResponse.body.periods[1].id, dayOfWeek: 2, subjectId, staffIdentityId: teacherBStaffId, roomId: null }],
    };
    const subjectTeacherDenied = await api("/api/v1/timetable/teacher/class-timetable/draft", {
      token: teacherBToken, method: "PUT", body: teacherDraftPayload,
    });
    assert.equal(subjectTeacherDenied.status, 403);
    const teacherWeekDraft = await api("/api/v1/timetable/teacher/class-timetable/draft", {
      token: teacherAToken, method: "PUT", body: teacherDraftPayload,
    });
    assert.equal(teacherWeekDraft.status, 200);
    assert.equal(teacherWeekDraft.body.draft.status, "draft");
    const teacherCannotScheduleUnconfiguredSubject = await api("/api/v1/timetable/teacher/class-timetable/draft", {
      token: teacherAToken, method: "PUT",
      body: { ...teacherDraftPayload, entries: [{ ...teacherDraftPayload.entries[0], subjectId: "999999" }] },
    });
    assert.equal(teacherCannotScheduleUnconfiguredSubject.status, 409);

    const overlappingPeriods = await api("/api/v1/timetable/admin/periods", {
      token: adminToken,
      method: "PUT",
      body: { academicSessionId: sessionId, periods: [
        { name: "Overlap A", sortOrder: 1, startsAt: "09:00", endsAt: "10:15" },
        { name: "Overlap B", sortOrder: 2, startsAt: "10:00", endsAt: "11:00" },
      ] },
    });
    assert.equal(overlappingPeriods.status, 400);

    // 3. Substitution + conflict check
    const subRes = await api("/api/v1/timetable/admin/substitutions", {
      token: adminToken,
      method: "POST",
      body: {
        timetableEntryId: winningEntryId,
        substituteStaffIdentityId: teacherBStaffId,
        date: "2026-09-14",
      },
    });
    assert.equal(subRes.status, 201);

    // 4. Enrol two students (Student A in Section A, Student B in Section B)
    const enrolStudent = async (name, sectionId, email) => {
      const appRes = await api("/api/v1/admissions/applications", {
        method: "POST",
        body: {
          schoolId,
          studentName: name,
          dateOfBirth: "2013-07-01",
          gender: "male",
          applyingClass: "Grade 7",
          academicSession: "2026-2027",
          guardianName: "Parent",
          guardianRelationship: "Father",
          guardianPhone: "+919888888888",
          address: "22 Lake View",
        },
      });
      const appId = appRes.body.application.id;
      await api(`/api/v1/admissions/applications/${appId}/status`, {
        token: adminToken,
        method: "PATCH",
        body: { status: "approved" },
      });
      const enr = await api(`/api/v1/admissions/applications/${appId}/enrol`, {
        token: adminToken,
        method: "POST",
        body: { academicSessionId: sessionId, classId, sectionId, startsOn: "2026-04-01" },
      });
      const access = await api(`/api/v1/students/${enr.body.student.id}/access`, {
        token: adminToken,
        method: "POST",
        body: { email },
      });
      const jwt = await signTestJwt(`sub-s4-stu-${enr.body.student.id}`, {
        email,
        email_verified: true,
      });
      await api("/api/v1/invitations/accept", {
        token: jwt,
        method: "POST",
        body: { kind: "student", code: access.body.invitationCode },
      });
      return { studentId: enr.body.student.id, jwt };
    };

    const studentA = await enrolStudent("Rohan Das", secA.id, "rohan.s4@example.com");
    const studentB = await enrolStudent("Mira Nair", secB.id, "mira.s4@example.com");

    const studentAOwnTimetableBeforePublish = await api("/api/v1/timetable/student/entries", { token: studentA.jwt });
    assert.equal(studentAOwnTimetableBeforePublish.status, 200);
    assert.equal(studentAOwnTimetableBeforePublish.body.section.id, secA.id);
    assert.equal(studentAOwnTimetableBeforePublish.body.entries.some((entry) => entry.periodId === periodResponse.body.periods[1].id), false);
    const studentBOwnTimetableBeforePublish = await api(`/api/v1/timetable/student/entries?sectionId=${secA.id}`, { token: studentB.jwt });
    assert.equal(studentBOwnTimetableBeforePublish.status, 200);
    assert.equal(studentBOwnTimetableBeforePublish.body.section.id, secB.id);
    assert.equal(studentBOwnTimetableBeforePublish.body.entries.some((entry) => entry.sectionId === secA.id), false);

    const teacherWeekPublished = await api("/api/v1/timetable/teacher/class-timetable/publish", {
      token: teacherAToken, method: "POST", body: { academicSessionId: sessionId, classId, sectionId: secA.id },
    });
    assert.equal(teacherWeekPublished.status, 200);
    assert.equal(teacherWeekPublished.body.entries.length, 1);
    const studentAAfterPublish = await api("/api/v1/timetable/student/entries", { token: studentA.jwt });
    assert.equal(studentAAfterPublish.body.entries.length, 1);
    assert.equal(studentAAfterPublish.body.entries[0].periodId, periodResponse.body.periods[1].id);
    const studentBAfterPublish = await api("/api/v1/timetable/student/entries", { token: studentB.jwt });
    assert.equal(studentBAfterPublish.body.entries.some((entry) => entry.periodId === periodResponse.body.periods[1].id && entry.sectionId === secA.id), false);

    const updatedTeacherDraft = await api("/api/v1/timetable/teacher/class-timetable/draft", {
      token: teacherAToken, method: "PUT", body: { ...teacherDraftPayload,
        entries: [{ periodId: periodOne.id, dayOfWeek: 3, subjectId, staffIdentityId: teacherAStaffId, roomId: null }],
      },
    });
    assert.equal(updatedTeacherDraft.status, 200);
    const studentDuringUpdatedDraft = await api("/api/v1/timetable/student/entries", { token: studentA.jwt });
    assert.equal(studentDuringUpdatedDraft.body.entries[0].periodId, periodResponse.body.periods[1].id);
    const republishedTeacherWeek = await api("/api/v1/timetable/teacher/class-timetable/publish", {
      token: teacherAToken, method: "POST", body: { academicSessionId: sessionId, classId, sectionId: secA.id },
    });
    assert.equal(republishedTeacherWeek.status, 200);
    const studentAfterRepublish = await api("/api/v1/timetable/student/entries", { token: studentA.jwt });
    assert.equal(studentAfterRepublish.body.entries.length, 1);
    assert.equal(studentAfterRepublish.body.entries[0].periodId, periodOne.id);
    assert.equal(studentAfterRepublish.body.entries[0].dayOfWeek, 3);
    const studentCannotSaveTimetable = await api("/api/v1/timetable/teacher/class-timetable/draft", {
      token: studentA.jwt, method: "PUT", body: teacherDraftPayload,
    });
    assert.equal(studentCannotSaveTimetable.status, 403);

    // Students see and download only the syllabus for their current section placement.
    const studentASyllabi = await api("/api/v1/timetable/student/syllabi", { token: studentA.jwt });
    assert.equal(studentASyllabi.status, 200);
    assert.equal(studentASyllabi.body.syllabi.length, 1);
    assert.equal(studentASyllabi.body.syllabi[0].id, replacementUpload.body.syllabus.id);
    const studentBSyllabi = await api("/api/v1/timetable/student/syllabi", { token: studentB.jwt });
    assert.equal(studentBSyllabi.status, 200);
    assert.equal(studentBSyllabi.body.syllabi.length, 0);
    const studentSyllabusDownload = await api(`/api/v1/timetable/syllabi/${replacementUpload.body.syllabus.id}/download`, { token: studentA.jwt });
    assert.equal(studentSyllabusDownload.status, 200);
    const wrongStudentDownload = await api(`/api/v1/timetable/syllabi/${replacementUpload.body.syllabus.id}/download`, { token: studentB.jwt });
    assert.equal(wrongStudentDownload.status, 403);
    const disabledSyllabus = await api(`/api/v1/timetable/admin/syllabi/${replacementUpload.body.syllabus.id}/status`, {
      token: adminToken, method: "PATCH", body: { isActive: false },
    });
    assert.equal(disabledSyllabus.status, 200);
    assert.equal(disabledSyllabus.body.syllabus.isActive, false);
    const studentAfterDisable = await api("/api/v1/timetable/student/syllabi", { token: studentA.jwt });
    assert.equal(studentAfterDisable.body.syllabi.length, 0);

    // 5. Lesson materials: upload Section A published PDF and Section B published PDF
    const matARes = await api("/api/v1/timetable/teacher/materials", {
      token: teacherAToken,
      method: "POST",
      body: {
        sessionId,
        classId,
        sectionId: secA.id,
        subjectId,
        title: "Section A Kinematics",
        fileName: "sec-a-kinematics.pdf",
        content: "Section A PDF bytes",
        isPublished: true,
      },
    });
    assert.equal(matARes.status, 201);
    uploadedObjectKeys.push(matARes.body.material.objectKey);

    const matBRes = await api("/api/v1/timetable/teacher/materials", {
      token: teacherAToken,
      method: "POST",
      body: {
        sessionId,
        classId,
        sectionId: secB.id,
        subjectId,
        title: "Section B Optics",
        fileName: "sec-b-optics.pdf",
        content: "Section B PDF bytes",
        isPublished: true,
      },
    });
    assert.equal(matBRes.status, 201);
    uploadedObjectKeys.push(matBRes.body.material.objectKey);

    // Student A sees only Section A material and is denied Section B download
    const stuAMats = await api("/api/v1/student/materials", { token: studentA.jwt });
    assert.equal(stuAMats.status, 200);
    assert.equal(stuAMats.body.materials.length, 1);
    assert.equal(stuAMats.body.materials[0].id, matARes.body.material.id);

    const dlA = await api(`/api/v1/timetable/student/materials/${matARes.body.material.id}/download`, {
      token: studentA.jwt,
    });
    assert.equal(dlA.status, 200);
    assert.equal(dlA.body, "Section A PDF bytes");

    const dlB = await api(`/api/v1/timetable/student/materials/${matBRes.body.material.id}/download`, {
      token: studentA.jwt,
    });
    assert.equal(dlB.status, 403);

    // 6. Assessment: create result, draft marks (hidden from student), submit, release, student sees only own released marks
    const resCreate = await api("/api/v1/assessment/admin/results", {
      token: adminToken,
      method: "POST",
      body: {
        academicSessionId: sessionId,
        title: "Midterm Exam",
        examCode: "MID-2026",
        subjects: [
          { classId, sectionId: secA.id, subjectId, staffIdentityId: teacherAStaffId, maxMarks: 100 },
          { classId, sectionId: secB.id, subjectId, staffIdentityId: teacherAStaffId, maxMarks: 100 },
        ],
      },
    });
    assert.equal(resCreate.status, 201);
    const resultId = resCreate.body.result.id;
    const subTaskA = resCreate.body.result.subjects.find((s) => s.sectionId === secA.id);
    const subTaskB = resCreate.body.result.subjects.find((s) => s.sectionId === secB.id);

    // Teacher saves draft for Student A -> Student A still sees []
    const draftSave = await api(`/api/v1/assessment/teacher/tasks/${subTaskA.id}/draft`, {
      token: teacherAToken,
      method: "PUT",
      body: { entries: [{ studentId: studentA.studentId, marksObtained: 88, remarks: "Draft" }] },
    });
    assert.equal(draftSave.status, 200);

    const beforeRelease = await api("/api/v1/student/results", { token: studentA.jwt });
    assert.equal(beforeRelease.status, 200);
    assert.deepEqual(beforeRelease.body.results, []);

    // Teacher submits marks for both sections
    const subA = await api(`/api/v1/assessment/teacher/tasks/${subTaskA.id}/submit`, {
      token: teacherAToken,
      method: "POST",
      body: { entries: [{ studentId: studentA.studentId, marksObtained: 91, remarks: "Great" }] },
    });
    assert.equal(subA.status, 200);

    const subB = await api(`/api/v1/assessment/teacher/tasks/${subTaskB.id}/submit`, {
      token: teacherAToken,
      method: "POST",
      body: { entries: [{ studentId: studentB.studentId, marksObtained: 77, remarks: "Good" }] },
    });
    assert.equal(subB.status, 200);

    // Admin releases result -> Student A sees only Student A's mark (91), Student B sees only Student B's (77)
    const releaseRes = await api(`/api/v1/assessment/admin/results/${resultId}/release`, {
      token: adminToken,
      method: "POST",
    });
    assert.equal(releaseRes.status, 200);
    assert.equal(releaseRes.body.result.status, "released");

    const stuAResults = await api("/api/v1/student/results", { token: studentA.jwt });
    assert.equal(stuAResults.status, 200);
    assert.equal(stuAResults.body.results.length, 1);
    assert.equal(stuAResults.body.results[0].marks.length, 1);
    assert.equal(stuAResults.body.results[0].marks[0].studentId, studentA.studentId);
    assert.equal(stuAResults.body.results[0].marks[0].marksObtained, 91);

    const stuBResults = await api("/api/v1/student/results", { token: studentB.jwt });
    assert.equal(stuBResults.status, 200);
    assert.equal(stuBResults.body.results.length, 1);
    assert.equal(stuBResults.body.results[0].marks.length, 1);
    assert.equal(stuBResults.body.results[0].marks[0].studentId, studentB.studentId);
    assert.equal(stuBResults.body.results[0].marks[0].marksObtained, 77);
  });
});
