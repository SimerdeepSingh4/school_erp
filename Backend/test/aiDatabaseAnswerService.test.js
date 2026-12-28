import test from "node:test";
import assert from "node:assert/strict";
import {
  detectDatabaseIntents,
  tryAnswerWithMongoAggregator,
} from "../src/services/ai/aiDatabaseAnswerService.js";
import {
  AcademicSession,
  AttendanceMark,
  ClassRegister,
  ExamMark,
  ExamResult,
  ExamResultSubject,
  FeeObligation,
  FeePayment,
  InventoryItem,
  LeaveRequest,
  SchoolClass,
  SchoolExpense,
  Section,
  Student,
  StudentEnrolment,
  StudentTransportAllocation,
  TeacherAttendance,
  TransportVehicle,
} from "../src/models/index.js";

function leanStub(value) {
  return {
    sort() { return this; },
    select() { return this; },
    limit() { return this; },
    lean: async () => value,
  };
}

test("detectDatabaseIntents matches internal ERP questions", () => {
  assert.deepEqual(
    detectDatabaseIntents("How many students are currently enrolled?", { assistantType: "school" }),
    ["students"],
  );
  assert.deepEqual(
    detectDatabaseIntents("What is today's attendance?", { assistantType: "school" }),
    ["attendance"],
  );
  assert.deepEqual(
    detectDatabaseIntents("Show pending fees and overdue dues", { assistantType: "school" }),
    ["fees"],
  );
  assert.deepEqual(
    detectDatabaseIntents("This month's expenses and net balance", { assistantType: "school" }),
    ["expenses"],
  );
  assert.deepEqual(
    detectDatabaseIntents("Which inventory items are low stock?", { assistantType: "school" }),
    ["inventory"],
  );
  assert.deepEqual(
    detectDatabaseIntents("Give me a school overview", { assistantType: "analytics" }),
    ["overview"],
  );
  assert.deepEqual(
    detectDatabaseIntents("kitne bacche enrolled hai", { assistantType: "school" }),
    ["students"],
  );
});

test("detectDatabaseIntents skips creative/AI-generation prompts and tool requests", () => {
  assert.deepEqual(
    detectDatabaseIntents("Explain photosynthesis in simple Hindi", { assistantType: "student" }),
    [],
  );
  assert.deepEqual(
    detectDatabaseIntents("Draft a holiday notice for parents", { assistantType: "content" }),
    [],
  );
  assert.deepEqual(
    detectDatabaseIntents("Generate a lesson plan for Class 8 Science", { assistantType: "teacher" }),
    [],
  );
  assert.deepEqual(
    detectDatabaseIntents("Give me 10 practice MCQs on force", { assistantType: "student" }),
    [],
  );
  assert.deepEqual(
    detectDatabaseIntents("How many students are enrolled?", {
      assistantType: "teacher",
      extraContext: { tool: "lesson_plan" },
    }),
    [],
  );
});

test("tryAnswerWithMongoAggregator formats live student enrolment Markdown with 0 tokens", async () => {
  const originals = {
    sessionFind: AcademicSession.find,
    enrolAgg: StudentEnrolment.aggregate,
    studentAgg: Student.aggregate,
  };
  let enrolPipelineCalled = false;

  AcademicSession.find = () =>
    leanStub([{ id: "sess-1", name: "2026-27", isCurrent: true, status: "active" }]);
  StudentEnrolment.aggregate = async (pipeline) => {
    enrolPipelineCalled = true;
    assert.equal(pipeline[0].$match.schoolId, "sch-1");
    if (pipeline.some((s) => s.$lookup)) {
      return [
        { classId: "c1", className: "Class 1", count: 32 },
        { classId: "c2", className: "Class 2", count: 28 },
      ];
    }
    return [
      { _id: "active", count: 60 },
      { _id: "withdrawn", count: 2 },
    ];
  };
  Student.aggregate = async (pipeline) => {
    assert.equal(pipeline[0].$match.schoolId, "sch-1");
    return [
      {
        total: [{ count: 62 }],
        byGender: [
          { _id: "female", count: 30 },
          { _id: "male", count: 32 },
        ],
      },
    ];
  };

  try {
    const res = await tryAnswerWithMongoAggregator({
      actor: { schoolId: "sch-1", appUserId: "u1", roles: ["principal"] },
      assistantType: "school",
      prompt: "How many students are currently enrolled?",
    });

    assert.equal(enrolPipelineCalled, true);
    assert.ok(res);
    assert.equal(res.provider, "mongodb-aggregator");
    assert.equal(res.usage.totalTokens, 0);
    assert.match(res.content, /\*\*60 active enrolled students\*\*/);
    assert.match(res.content, /\| Class 1 \| 32 \|/);
    assert.match(res.content, /\| Class 2 \| 28 \|/);
  } finally {
    AcademicSession.find = originals.sessionFind;
    StudentEnrolment.aggregate = originals.enrolAgg;
    Student.aggregate = originals.studentAgg;
  }
});

test("tryAnswerWithMongoAggregator enforces accounts-only role scope", async () => {
  const originals = {
    sessionFind: AcademicSession.find,
    vehicleAgg: TransportVehicle.aggregate,
  };
  let vehicleQueried = false;

  AcademicSession.find = () =>
    leanStub([{ id: "sess-1", name: "2026-27", isCurrent: true }]);
  TransportVehicle.aggregate = async () => {
    vehicleQueried = true;
    return [];
  };

  try {
    const res = await tryAnswerWithMongoAggregator({
      actor: { schoolId: "sch-1", appUserId: "u2", roles: ["accounts"] },
      assistantType: "school",
      prompt: "How many transport buses are active?",
    });
    assert.equal(vehicleQueried, false);
    assert.equal(res.provider, "mongodb-aggregator");
    assert.match(res.content, /Accounts/);
    assert.equal(res.usage.totalTokens, 0);
  } finally {
    AcademicSession.find = originals.sessionFind;
    TransportVehicle.aggregate = originals.vehicleAgg;
  }
});

test("tryAnswerWithMongoAggregator returns full school overview table", async () => {
  const originals = {
    sessionFind: AcademicSession.find,
    enrolAgg: StudentEnrolment.aggregate,
    studentAgg: Student.aggregate,
    attAgg: AttendanceMark.aggregate,
    regAgg: ClassRegister.aggregate,
    tAttAgg: TeacherAttendance.aggregate,
    secAgg: Section.aggregate,
    payAgg: FeePayment.aggregate,
    obAgg: FeeObligation.aggregate,
    expAgg: SchoolExpense.aggregate,
    leaveAgg: LeaveRequest.aggregate,
    invAgg: InventoryItem.aggregate,
    vehAgg: TransportVehicle.aggregate,
    allocAgg: StudentTransportAllocation.aggregate,
    examAgg: ExamResult.aggregate,
    examSubAgg: ExamResultSubject.aggregate,
    markAgg: ExamMark.aggregate,
    clsFind: SchoolClass.find,
  };

  AcademicSession.find = () => leanStub([{ id: "sess-1", name: "2026-27", isCurrent: true }]);
  StudentEnrolment.aggregate = async (p) => (p.some((s) => s.$lookup) ? [] : [{ _id: "active", count: 120 }]);
  Student.aggregate = async () => [{ total: [{ count: 125 }], byGender: [] }];
  AttendanceMark.aggregate = async () => [{ _id: "present", count: 108 }, { _id: "absent", count: 12 }];
  ClassRegister.aggregate = async () => [{ count: 4 }];
  TeacherAttendance.aggregate = async () => [{ _id: "present", count: 10 }];
  Section.aggregate = async () => [{ count: 5 }];
  FeePayment.aggregate = async (p) => {
    if (p.some((s) => s.$facet)) {
      return [{ today: [{ amountPaise: 500000, count: 1 }], thisMonth: [{ amountPaise: 25000000, count: 50 }], sessionTotal: [{ amountPaise: 100000000, count: 200 }], byMethodThisMonth: [] }];
    }
    return [{ amountPaise: 100000, count: 1 }];
  };
  FeeObligation.aggregate = async () => [
    {
      totals: [{ _id: "pending", amountPaise: 4000000, concessionPaise: 0, lateFeePaise: 0, count: 12 }],
      overdue: [{ amountPaise: 1500000, count: 4 }],
      defaulters: [{ count: 9 }],
    },
  ];
  SchoolExpense.aggregate = async () => [
    {
      totals: [{ totalAmount: 80000, paidAmount: 50000, remainingAmount: 30000, count: 5 }],
      byKind: [{ _id: "salary", totalAmount: 60000, count: 2 }, { _id: "general", totalAmount: 20000, count: 3 }],
      byCategory: [],
      pendingApproval: [{ count: 1 }],
    },
  ];
  LeaveRequest.aggregate = async () => [{ _id: { status: "pending", applicantType: "teacher" }, count: 2 }];
  InventoryItem.aggregate = async () => [{ summary: [{ totalItems: 40, totalUnits: 500, stockValue: 75000 }], lowStock: [], lowStockCount: [{ count: 3 }] }];
  TransportVehicle.aggregate = async () => [{ byStatus: [{ _id: "active", count: 4 }], capacity: [{ totalVehicles: 4, totalCapacity: 160 }] }];
  StudentTransportAllocation.aggregate = async () => [{ count: 110 }];
  ExamResult.aggregate = async () => [{ _id: "released", count: 2 }];
  ExamResultSubject.aggregate = async () => [{ _id: "submitted", count: 10 }];
  ExamMark.aggregate = async () => [{ totalEntries: 100, absentCount: 2, appearedCount: 98, passedCount: 88, totalObtained: 7200, totalMax: 9800 }];

  try {
    const res = await tryAnswerWithMongoAggregator({
      actor: { schoolId: "sch-1", appUserId: "u1", roles: ["admin"] },
      assistantType: "school",
      prompt: "Give me a school summary",
    });

    assert.equal(res.provider, "mongodb-aggregator");
    assert.match(res.content, /# School Snapshot — 2026-27/);
    assert.match(res.content, /\*\*120\*\*/);
    assert.match(res.content, /\*\*90%\*\*/);
    assert.match(res.content, /\*\*₹2,50,000\.00\*\*/);
    assert.match(res.content, /\*\*₹80,000\.00\*\*/);
    assert.match(res.content, /\*\*₹1,70,000\.00\*\*/);
    assert.match(res.content, /\*\*3\*\*/);
    assert.match(res.content, /\*\*89\.8%\*\*/);
  } finally {
    AcademicSession.find = originals.sessionFind;
    StudentEnrolment.aggregate = originals.enrolAgg;
    Student.aggregate = originals.studentAgg;
    AttendanceMark.aggregate = originals.attAgg;
    ClassRegister.aggregate = originals.regAgg;
    TeacherAttendance.aggregate = originals.tAttAgg;
    Section.aggregate = originals.secAgg;
    FeePayment.aggregate = originals.payAgg;
    FeeObligation.aggregate = originals.obAgg;
    SchoolExpense.aggregate = originals.expAgg;
    LeaveRequest.aggregate = originals.leaveAgg;
    InventoryItem.aggregate = originals.invAgg;
    TransportVehicle.aggregate = originals.vehAgg;
    StudentTransportAllocation.aggregate = originals.allocAgg;
    ExamResult.aggregate = originals.examAgg;
    ExamResultSubject.aggregate = originals.examSubAgg;
    ExamMark.aggregate = originals.markAgg;
    SchoolClass.find = originals.clsFind;
  }
});
