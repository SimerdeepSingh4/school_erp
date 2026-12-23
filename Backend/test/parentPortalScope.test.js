import assert from "node:assert/strict";
import test from "node:test";
import {
  AcademicSession,
  AttendanceMark,
  FeeObligation,
  FeePayment,
  GuardianLink,
  LeaveRequest,
  NotificationRead,
  School,
  SchoolAnnouncement,
  SchoolClass,
  Section,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
} from "../src/models/index.js";
import {
  getParentChildren,
  getParentFees,
  markParentNotificationsRead,
} from "../src/controllers/parent.controller.js";
import {
  isGuardianLinkActive,
  resolvePortalStudentScope,
  resolveSchoolToday,
} from "../src/utils/portalScope.js";

const TODAY = resolveSchoolToday();
const FUTURE_DATE = "2099-12-31";
const PAST_DATE = "2020-01-01";
const SCHOOL_ID = "school-1";

function mockChain(result) {
  const obj = {
    sort: () => obj,
    limit: () => obj,
    select: () => obj,
    lean: async () => result,
  };
  return obj;
}

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    set(key, val) {
      this.headers[key] = val;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function createFixture() {
  const guardianLinks = [
    {
      id: "gl-a",
      schoolId: SCHOOL_ID,
      studentId: "stu-a",
      email: "parent@family.test",
      relationship: "parent",
      authSubject: "parent-sub-1",
      accessScope: "full",
      activatedAt: new Date("2026-01-01T00:00:00Z"),
      revokedAt: null,
      expiresOn: FUTURE_DATE,
    },
    {
      id: "gl-b",
      schoolId: SCHOOL_ID,
      studentId: "stu-b",
      email: "parent@family.test",
      relationship: "parent",
      authSubject: "parent-sub-1",
      accessScope: "full",
      activatedAt: new Date("2026-01-01T00:00:00Z"),
      revokedAt: null,
      expiresOn: FUTURE_DATE,
    },
    {
      id: "gl-revoked",
      schoolId: SCHOOL_ID,
      studentId: "stu-revoked",
      email: "parent@family.test",
      relationship: "parent",
      authSubject: "parent-sub-1",
      accessScope: "full",
      activatedAt: new Date("2026-01-01T00:00:00Z"),
      revokedAt: new Date("2026-02-01T00:00:00Z"),
      expiresOn: FUTURE_DATE,
    },
    {
      id: "gl-expired",
      schoolId: SCHOOL_ID,
      studentId: "stu-expired",
      email: "parent@family.test",
      relationship: "parent",
      authSubject: "parent-sub-1",
      accessScope: "full",
      activatedAt: new Date("2026-01-01T00:00:00Z"),
      revokedAt: null,
      expiresOn: PAST_DATE,
    },
    {
      id: "gl-single",
      schoolId: SCHOOL_ID,
      studentId: "stu-a",
      email: "single@family.test",
      relationship: "parent",
      authSubject: "single-parent-sub",
      accessScope: "full",
      activatedAt: new Date("2026-01-01T00:00:00Z"),
      revokedAt: null,
      expiresOn: FUTURE_DATE,
    },
  ];

  const students = new Map([
    ["stu-a", { id: "stu-a", schoolId: SCHOOL_ID, fullName: "Aarav Sharma", admissionNumber: "ADM-101" }],
    ["stu-b", { id: "stu-b", schoolId: SCHOOL_ID, fullName: "Ananya Sharma", admissionNumber: "ADM-102" }],
    ["stu-c", { id: "stu-c", schoolId: SCHOOL_ID, fullName: "Other Kid", admissionNumber: "ADM-999" }],
    ["stu-revoked", { id: "stu-revoked", schoolId: SCHOOL_ID, fullName: "Revoked Kid", admissionNumber: "ADM-201" }],
    ["stu-expired", { id: "stu-expired", schoolId: SCHOOL_ID, fullName: "Expired Kid", admissionNumber: "ADM-202" }],
  ]);

  const studentAccesses = [
    {
      schoolId: SCHOOL_ID,
      studentId: "stu-c",
      authSubject: "student-c-sub",
      activatedAt: new Date("2026-01-01T00:00:00Z"),
      revokedAt: null,
    },
  ];

  const readWrites = [];

  const originals = {
    glFind: GuardianLink.find,
    saFindOne: StudentAccess.findOne,
    stFindOne: Student.findOne,
    enFindOne: StudentEnrolment.findOne,
    plFindOne: StudentPlacement.findOne,
    scFindOne: School.findOne,
    ssFindOne: AcademicSession.findOne,
    clFindOne: SchoolClass.findOne,
    seFindOne: Section.findOne,
    amFindOne: AttendanceMark.findOne,
    lrFind: LeaveRequest.find,
    anFind: SchoolAnnouncement.find,
    foFind: FeeObligation.find,
    fpFind: FeePayment.find,
    nrFind: NotificationRead.find,
    nrBulkWrite: NotificationRead.bulkWrite,
  };

  GuardianLink.find = (filter) =>
    mockChain(
      guardianLinks.filter(
        (gl) =>
          gl.authSubject === filter.authSubject &&
          gl.activatedAt != null &&
          gl.revokedAt === null,
      ),
    );

  StudentAccess.findOne = (filter) =>
    mockChain(
      studentAccesses.find(
        (sa) =>
          sa.authSubject === filter.authSubject &&
          sa.activatedAt != null &&
          sa.revokedAt === null,
      ) ?? null,
    );

  Student.findOne = (filter) => mockChain(students.get(filter.id) ?? null);
  StudentEnrolment.findOne = (filter) =>
    mockChain({ id: `enr-${filter.studentId}`, schoolId: filter.schoolId, studentId: filter.studentId, status: "active" });
  StudentPlacement.findOne = (filter) => {
    const isB = filter.enrolmentId === "enr-stu-b";
    return mockChain({
      id: `plc-${filter.enrolmentId}`,
      schoolId: filter.schoolId,
      enrolmentId: filter.enrolmentId,
      sessionId: "sess-1",
      classId: isB ? "cls-2" : "cls-5",
      sectionId: isB ? "sec-b" : "sec-a",
      endsBefore: null,
    });
  };
  School.findOne = () => mockChain({ id: SCHOOL_ID, name: "Greenwood School" });
  AcademicSession.findOne = () => mockChain({ id: "sess-1", name: "2026-27" });
  SchoolClass.findOne = (filter) =>
    mockChain({ id: filter.id, name: filter.id === "cls-2" ? "Class 2" : "Class 5" });
  Section.findOne = (filter) =>
    mockChain({ id: filter.id, name: filter.id === "sec-b" ? "B" : "A" });

  // stu-a has ONLY an overdue fee (must NOT be highlighted!)
  // stu-b is marked absent today + has 1 urgent notice + 1 approved leave
  AttendanceMark.findOne = (filter) =>
    mockChain(
      filter.studentId === "stu-b" && filter.schoolDate === TODAY
        ? { mark: "absent", note: "Fever" }
        : { mark: "present", note: "" },
    );

  LeaveRequest.find = (filter) =>
    mockChain(
      filter.studentId === "stu-b"
        ? [{ id: "lv-1", status: "approved", startDate: TODAY, endDate: TODAY, decisionNote: "Get well soon", reviewedAt: new Date() }]
        : [],
    );

  SchoolAnnouncement.find = (filter) => {
    const isClass2 = JSON.stringify(filter).includes("cls-2");
    return mockChain(
      isClass2
        ? [{ id: "ann-2", title: "Urgent trip update", priority: "urgent", publishedAt: new Date() }]
        : [],
    );
  };

  FeeObligation.find = (filter) => {
    if (filter.studentId === "stu-a") {
      return mockChain([
        { id: "ob-a1", feeHeadName: "Tuition", installmentName: "Term 1", frequency: "quarterly", amount: 500000, dueDate: PAST_DATE, status: "pending" },
      ]);
    }
    if (filter.studentId === "stu-b") {
      return mockChain([
        { id: "ob-b1", feeHeadName: "Tuition", installmentName: "Term 1", frequency: "quarterly", amount: 300000, dueDate: FUTURE_DATE, status: "pending" },
      ]);
    }
    return mockChain([]);
  };

  FeePayment.find = (filter) => {
    if (filter.studentId === "stu-b") {
      return mockChain([
        { id: "pay-b1", obligationId: "ob-b0", amount: 200000, method: "online", status: "confirmed", paymentDate: TODAY, receiptNumber: "RCP-001", createdAt: new Date() },
      ]);
    }
    return mockChain([]);
  };

  NotificationRead.find = () => mockChain([]);
  NotificationRead.bulkWrite = async (ops) => {
    readWrites.push(...ops);
    return { ok: 1 };
  };

  return {
    readWrites,
    restore() {
      GuardianLink.find = originals.glFind;
      StudentAccess.findOne = originals.saFindOne;
      Student.findOne = originals.stFindOne;
      StudentEnrolment.findOne = originals.enFindOne;
      StudentPlacement.findOne = originals.plFindOne;
      School.findOne = originals.scFindOne;
      AcademicSession.findOne = originals.ssFindOne;
      SchoolClass.findOne = originals.clFindOne;
      Section.findOne = originals.seFindOne;
      AttendanceMark.findOne = originals.amFindOne;
      LeaveRequest.find = originals.lrFind;
      SchoolAnnouncement.find = originals.anFind;
      FeeObligation.find = originals.foFind;
      FeePayment.find = originals.fpFind;
      NotificationRead.find = originals.nrFind;
      NotificationRead.bulkWrite = originals.nrBulkWrite;
    },
  };
}

test("isGuardianLinkActive rejects null, unactivated, revoked, and expired links", () => {
  assert.equal(isGuardianLinkActive(null, TODAY), false);
  assert.equal(isGuardianLinkActive({ activatedAt: null, revokedAt: null, expiresOn: FUTURE_DATE }, TODAY), false);
  assert.equal(isGuardianLinkActive({ activatedAt: new Date(), revokedAt: new Date(), expiresOn: FUTURE_DATE }, TODAY), false);
  assert.equal(isGuardianLinkActive({ activatedAt: new Date(), revokedAt: null, expiresOn: PAST_DATE }, TODAY), false);
  assert.equal(isGuardianLinkActive({ activatedAt: new Date(), revokedAt: null, expiresOn: FUTURE_DATE }, TODAY), true);
});

test("negative access: unlinked, revoked, and expired child IDs are denied with 403", async () => {
  const fx = createFixture();
  try {
    for (const badId of ["stu-c", "stu-revoked", "stu-expired"]) {
      await assert.rejects(
        () =>
          resolvePortalStudentScope({
            identity: { subject: "parent-sub-1" },
            headers: { "x-student-id": badId },
          }),
        (err) => err.statusCode === 403 && err.code === "STUDENT_ACCESS_DENIED",
      );
    }
  } finally {
    fx.restore();
  }
});

test("parent with 2+ children must specify a child ID; 1-child parent auto-selects", async () => {
  const fx = createFixture();
  try {
    await assert.rejects(
      () => resolvePortalStudentScope({ identity: { subject: "parent-sub-1" }, headers: {} }),
      (err) => err.statusCode === 400 && err.code === "CHILD_SELECTION_REQUIRED",
    );

    const single = await resolvePortalStudentScope({
      identity: { subject: "single-parent-sub" },
      headers: {},
    });
    assert.equal(single.actorType, "parent");
    assert.equal(single.student.id, "stu-a");
  } finally {
    fx.restore();
  }
});

test("sibling switching returns distinct contexts with zero cross-talk", async () => {
  const fx = createFixture();
  try {
    const scopeA = await resolvePortalStudentScope({
      identity: { subject: "parent-sub-1" },
      headers: { "x-student-id": "stu-a" },
    });
    const scopeB = await resolvePortalStudentScope({
      identity: { subject: "parent-sub-1" },
      headers: { "x-student-id": "stu-b" },
    });

    assert.equal(scopeA.student.id, "stu-a");
    assert.equal(scopeA.cls.name, "Class 5");
    assert.equal(scopeB.student.id, "stu-b");
    assert.equal(scopeB.cls.name, "Class 2");
  } finally {
    fx.restore();
  }
});

test("student actor cannot switch identity via X-Student-Id header", async () => {
  const fx = createFixture();
  try {
    const scope = await resolvePortalStudentScope({
      identity: { subject: "student-c-sub" },
      headers: { "x-student-id": "stu-a" },
    });
    assert.equal(scope.actorType, "student");
    assert.equal(scope.student.id, "stu-c");
  } finally {
    fx.restore();
  }
});

test("getParentChildren excludes revoked/expired kids and does NOT highlight overdue fees", async () => {
  const fx = createFixture();
  try {
    const res = makeRes();
    await getParentChildren({ identity: { subject: "parent-sub-1" } }, res);
    assert.equal(res.body.totalChildren, 2);
    assert.equal(res.body.highlightedCount, 1);

    const kidA = res.body.children.find((c) => c.studentId === "stu-a");
    const kidB = res.body.children.find((c) => c.studentId === "stu-b");

    // stu-a has an overdue fee (500000 paise) but must NOT be highlighted.
    assert.equal(kidA.pendingFeeTotal, 500000);
    assert.equal(kidA.highlight.isHighlighted, false);
    assert.deepEqual(kidA.highlight.reasons, []);

    // stu-b is absent today + urgent notice + approved leave.
    assert.equal(kidB.highlight.isHighlighted, true);
    assert.equal(kidB.highlight.absentToday, true);
    assert.equal(kidB.highlight.hasUrgentNotice, true);
    assert.equal(kidB.highlight.hasRecentLeaveUpdate, true);
  } finally {
    fx.restore();
  }
});

test("getParentFees groups obligations/payments per child with exact family totals", async () => {
  const fx = createFixture();
  try {
    const res = makeRes();
    await getParentFees({ identity: { subject: "parent-sub-1" } }, res);
    assert.equal(res.body.familySummary.childCount, 2);
    assert.equal(res.body.familySummary.totalPending, 800000);
    assert.equal(res.body.familySummary.totalPaid, 200000);

    const kidA = res.body.children.find((c) => c.studentId === "stu-a");
    const kidB = res.body.children.find((c) => c.studentId === "stu-b");
    assert.equal(kidA.obligations[0].isOverdue, true);
    assert.equal(kidB.obligations[0].isOverdue, false);
    assert.equal(kidB.payments.length, 1);
  } finally {
    fx.restore();
  }
});

test("markParentNotificationsRead rejects unlinked child ID and upserts for linked child", async () => {
  const fx = createFixture();
  try {
    await assert.rejects(
      () =>
        markParentNotificationsRead(
          {
            identity: { subject: "parent-sub-1" },
            body: { studentId: "stu-c", notificationIds: ["ann-1"] },
          },
          makeRes(),
        ),
      (err) => err.statusCode === 403 && err.code === "STUDENT_ACCESS_DENIED",
    );

    const res = makeRes();
    await markParentNotificationsRead(
      {
        identity: { subject: "parent-sub-1" },
        body: { studentId: "stu-b", notificationIds: ["ann-2", "leave-lv-1", "ann-2"] },
      },
      res,
    );
    assert.equal(res.body.updated, true);
    assert.equal(res.body.markedCount, 2);
    assert.equal(fx.readWrites.length, 2);
  } finally {
    fx.restore();
  }
});
