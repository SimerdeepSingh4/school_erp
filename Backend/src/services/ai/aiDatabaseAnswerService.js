import {
  AcademicSession,
  AdmissionApplication,
  AttendanceMark,
  ClassRegister,
  ExamMark,
  ExamResult,
  ExamResultSubject,
  FeeObligation,
  FeePayment,
  InventoryItem,
  LeaveRequest,
  LibraryCopy,
  LibraryLoan,
  SchoolAnnouncement,
  School,
  SchoolClass,
  SchoolExpense,
  Section,
  StaffIdentity,
  Student,
  StudentEnrolment,
  StudentTransportAllocation,
  Subject,
  TeacherAssignment,
  TeacherAttendance,
  TransportVehicle,
} from "../../models/index.js";
import {
  resolveParentLinkedStudentIds,
  resolveStudentSelfId,
  resolveTeacherAcademicScope,
} from "./aiPermissionService.js";

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString("en-IN");
}

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatPct(part, total) {
  if (!total || total <= 0) return "0.0%";
  return `${((Number(part || 0) / Number(total)) * 100).toFixed(1)}%`;
}

// Creative / generative prompts must still go to the AI model (or mock AI preview).
const GENERATIVE_INTENT_RE =
  /\b(explain|teach|lesson plan|question paper|mcq|multiple choice|worksheet|rubric|quiz|homework draft|draft|write a|compose|essay|story|poem|translate|summarize chapter|study plan|define|difference between|what is photosynthesis|how does|why does|solve|formula|theorem|example of)\b/i;

const INTENT_RULES = [
  {
    key: "school_info",
    re: /\b(school name|name of (?:the|our) school|which school|school code|academic session|current session|academic year)\b/i,
  },
  {
    key: "overview",
    re: /\b(overview|summary|dashboard|kpi|snapshot|school status|how is the school|report|everything|all metrics|highlights)\b/i,
  },
  {
    key: "students",
    re: /\b(students?|enrolled|enrollment|enrolment|admissions? count|total kids|pupils?|class[- ]?wise strength|strength|gender|boys|girls|bacche|withdrawn)\b/i,
  },
  {
    key: "attendance",
    re: /\b(attendance|present|absent|late|excused|register|unmarked|haziri|teacher attendance|staff attendance|on leave today)\b/i,
  },
  {
    key: "fees",
    re: /\b(fees?|dues?|pending fee|overdue|collection|collected|paid|defaulters?|concession|late fee|razorpay|receipt|revenue|income)\b/i,
  },
  {
    key: "expenses",
    re: /\b(expenses?|spending|spent|salary|salaries|payroll|bills?|vendor|kharcha|budget|net balance|profit|deficit|cashflow|cash flow)\b/i,
  },
  {
    key: "admissions",
    re: /\b(admissions?|applicants?|applications?|inquiries?|waitlisted|under review|enrolled this month)\b/i,
  },
  {
    key: "leaves",
    re: /\b(leaves?|chutti|leave requests?|pending leave|approved leave|sick leave)\b/i,
  },
  {
    key: "staff",
    re: /\b(staff|teachers?|employees?|faculty|departments?|how many teachers|total staff)\b/i,
  },
  {
    key: "inventory",
    re: /\b(inventory|stock|low stock|reorder|items?|supplies|assets?|store)\b/i,
  },
  {
    key: "transport",
    re: /\b(transport|bus|buses|vehicles?|routes?|fleet|seating|capacity)\b/i,
  },
  {
    key: "library",
    re: /\b(library|books?|copies|loans?|borrowed|issued|overdue books?|kitab)\b/i,
  },
  {
    key: "exams",
    re: /\b(exams?|results?|marks?|scores?|grades?|passed|failed|pass rate|report card|released)\b/i,
  },
  {
    key: "announcements",
    re: /\b(announcements?|notices?|circulars?|latest news)\b/i,
  },
  {
    key: "assignments",
    re: /\b(my classes|my sections|my subjects|assigned|assignments?|what do i teach|timetable)\b/i,
  },
];

export function detectDatabaseIntents(prompt, { assistantType = "school", extraContext = null } = {}) {
  // Never intercept explicit AI generation tools (lesson plan, question paper, content draft, OCR, etc.)
  if (extraContext?.tool || extraContext?.mode === "quiz" || extraContext?.contentType) {
    return [];
  }
  if (!["school", "analytics", "teacher", "student", "parent"].includes(assistantType)) {
    return [];
  }

  const text = String(prompt ?? "").trim();
  if (!text) return [];
  if (GENERATIVE_INTENT_RE.test(text)) return [];

  const matched = [];
  for (const rule of INTENT_RULES) {
    if (rule.re.test(text)) matched.push(rule.key);
  }

  // Fallback for short count/lookup questions like "how many?" in school/analytics
  if (matched.length === 0 && /\b(how many|total|count|kitne|show|list|status|stats|statistics|number of)\b/i.test(text)) {
    return ["overview"];
  }

  // Deduplicate keeping order
  const unique = [...new Set(matched)];
  // Avoid redundant students + admissions when asking "how many students enrolled"
  if (unique.includes("students") && unique.includes("admissions") && /\b(students?|enrolled|enrolment|enrollment)\b/i.test(text) && !/\b(applications?|applicants?|waitlisted|under review)\b/i.test(text)) {
    return unique.filter((k) => k !== "admissions");
  }
  return unique;
}

async function resolveCurrentSession(schoolId, requestedSessionId = null) {
  const sessions = await AcademicSession.find({ schoolId })
    .sort({ isCurrent: -1, startDate: -1 })
    .select("id name status isCurrent startDate endDate")
    .lean();
  if (requestedSessionId) {
    return sessions.find((s) => s.id === requestedSessionId) || sessions[0] || null;
  }
  return sessions.find((s) => s.isCurrent) || sessions[0] || null;
}

// ---------------------------------------------------------------------------
// SCHOOL / ANALYTICS MONGODB AGGREGATIONS
// ---------------------------------------------------------------------------

async function aggregateStudents(schoolId, sessionId) {
  const enrolMatch = { schoolId, ...(sessionId ? { academicSessionId: sessionId } : {}) };
  const [enrolFacet, studentTotalFacet, classBreakdown] = await Promise.all([
    StudentEnrolment.aggregate([
      { $match: enrolMatch },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]),
    Student.aggregate([
      { $match: { schoolId } },
      {
        $facet: {
          total: [{ $count: "count" }],
          byGender: [
            { $group: { _id: { $ifNull: ["$gender", "unspecified"] }, count: { $sum: 1 } } },
            { $sort: { count: -1 } },
          ],
        },
      },
    ]),
    StudentEnrolment.aggregate([
      { $match: { ...enrolMatch, status: "active" } },
      { $group: { _id: "$classId", count: { $sum: 1 } } },
      {
        $lookup: {
          from: SchoolClass.collection.name,
          let: { cid: "$_id" },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ["$schoolId", schoolId] }, { $eq: ["$id", "$$cid"] }] } } },
            { $project: { _id: 0, name: 1, sortOrder: 1 } },
          ],
          as: "cls",
        },
      },
      {
        $project: {
          _id: 0,
          classId: "$_id",
          className: { $ifNull: [{ $arrayElemAt: ["$cls.name", 0] }, "Unassigned"] },
          sortOrder: { $ifNull: [{ $arrayElemAt: ["$cls.sortOrder", 0] }, 999] },
          count: 1,
        },
      },
      { $sort: { sortOrder: 1, className: 1 } },
    ]),
  ]);

  const statusMap = Object.fromEntries(enrolFacet.map((r) => [r._id, r.count]));
  const totalStudents = studentTotalFacet[0]?.total?.[0]?.count ?? 0;
  const byGender = studentTotalFacet[0]?.byGender ?? [];
  const activeCount = statusMap.active ?? 0;
  const withdrawnCount = statusMap.withdrawn ?? 0;

  return { totalStudents, activeCount, withdrawnCount, byGender, classBreakdown };
}

async function aggregateAttendance(schoolId, sessionId, today) {
  const [studentAgg, registerAgg, teacherAgg, totalSectionsAgg] = await Promise.all([
    AttendanceMark.aggregate([
      { $match: { schoolId, schoolDate: today, ...(sessionId ? { sessionId } : {}) } },
      { $group: { _id: "$mark", count: { $sum: 1 } } },
    ]),
    ClassRegister.aggregate([
      { $match: { schoolId, schoolDate: today, ...(sessionId ? { sessionId } : {}) } },
      { $count: "count" },
    ]),
    TeacherAttendance.aggregate([
      { $match: { schoolId, date: today } },
      { $group: { _id: "$attendanceStatus", count: { $sum: 1 } } },
    ]),
    Section.aggregate([
      { $match: { schoolId, ...(sessionId ? { academicSessionId: sessionId } : {}) } },
      { $count: "count" },
    ]),
  ]);

  const stuMap = Object.fromEntries(studentAgg.map((r) => [r._id, r.count]));
  const present = stuMap.present ?? 0;
  const absent = stuMap.absent ?? 0;
  const late = stuMap.late ?? 0;
  const excused = stuMap.excused ?? 0;
  const markedTotal = present + absent + late + excused;
  const registersSubmitted = registerAgg[0]?.count ?? 0;
  const totalSections = totalSectionsAgg[0]?.count ?? 0;

  const tMap = Object.fromEntries(teacherAgg.map((r) => [r._id, r.count]));
  const teacherPresent = tMap.present ?? 0;
  const teacherAbsent = tMap.absent ?? 0;
  const teacherHalfDay = tMap.half_day ?? 0;
  const teacherLeave = tMap.leave ?? 0;
  const teacherTotal = teacherPresent + teacherAbsent + teacherHalfDay + teacherLeave;

  return {
    today,
    markedTotal,
    present,
    absent,
    late,
    excused,
    attendanceRatePct: markedTotal ? round2(((present + late) / markedTotal) * 100) : null,
    registersSubmitted,
    totalSections,
    unmarkedSections: Math.max(0, totalSections - registersSubmitted),
    teacher: {
      total: teacherTotal,
      present: teacherPresent,
      absent: teacherAbsent,
      halfDay: teacherHalfDay,
      leave: teacherLeave,
    },
  };
}

async function aggregateFees(schoolId, sessionId, today) {
  const monthPrefix = today.slice(0, 7);
  const payMatch = {
    schoolId,
    status: "confirmed",
    ...(sessionId ? { sessionId } : {}),
  };
  const obMatch = {
    schoolId,
    ...(sessionId ? { sessionId } : {}),
    status: { $in: ["pending", "paid", "waived"] },
  };

  const [paymentFacet, obligationFacet] = await Promise.all([
    FeePayment.aggregate([
      { $match: payMatch },
      {
        $facet: {
          today: [
            { $match: { paymentDate: today } },
            { $group: { _id: null, amountPaise: { $sum: "$amount" }, count: { $sum: 1 } } },
          ],
          thisMonth: [
            { $match: { paymentDate: { $gte: `${monthPrefix}-01`, $lte: `${monthPrefix}-31` } } },
            { $group: { _id: null, amountPaise: { $sum: "$amount" }, count: { $sum: 1 } } },
          ],
          sessionTotal: [
            { $group: { _id: null, amountPaise: { $sum: "$amount" }, count: { $sum: 1 } } },
          ],
          byMethodThisMonth: [
            { $match: { paymentDate: { $gte: `${monthPrefix}-01`, $lte: `${monthPrefix}-31` } } },
            { $group: { _id: "$method", amountPaise: { $sum: "$amount" }, count: { $sum: 1 } } },
            { $sort: { amountPaise: -1 } },
          ],
        },
      },
    ]),
    FeeObligation.aggregate([
      { $match: obMatch },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: "$status",
                amountPaise: { $sum: "$amount" },
                concessionPaise: { $sum: { $ifNull: ["$concessionAmount", { $ifNull: ["$concession", 0] }] } },
                lateFeePaise: { $sum: { $ifNull: ["$lateFeeAmount", 0] } },
                count: { $sum: 1 },
              },
            },
          ],
          overdue: [
            { $match: { status: "pending", dueDate: { $lt: today } } },
            { $group: { _id: null, amountPaise: { $sum: "$amount" }, count: { $sum: 1 } } },
          ],
          defaulters: [
            { $match: { status: "pending" } },
            { $group: { _id: "$studentId" } },
            { $count: "count" },
          ],
        },
      },
    ]),
  ]);

  const pendingChequeAgg = await FeePayment.aggregate([
    { $match: { schoolId, ...(sessionId ? { sessionId } : {}), method: "cheque", status: "pending-clearance" } },
    { $group: { _id: null, amountPaise: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);

  const pf = paymentFacet[0] || {};
  const of = obligationFacet[0] || {};
  const byStatus = Object.fromEntries((of.totals || []).map((r) => [r._id, r]));

  const pendingPaise = byStatus.pending?.amountPaise ?? 0;
  const paidObPaise = byStatus.paid?.amountPaise ?? 0;
  const waivedPaise = byStatus.waived?.amountPaise ?? 0;
  const totalConcessionPaise = (of.totals || []).reduce((s, r) => s + Number(r.concessionPaise || 0), 0);
  const totalLateFeePaise = (of.totals || []).reduce((s, r) => s + Number(r.lateFeePaise || 0), 0);

  return {
    today,
    month: monthPrefix,
    collectedTodayInr: round2((pf.today?.[0]?.amountPaise ?? 0) / 100),
    collectedTodayCount: pf.today?.[0]?.count ?? 0,
    collectedMonthInr: round2((pf.thisMonth?.[0]?.amountPaise ?? 0) / 100),
    collectedMonthCount: pf.thisMonth?.[0]?.count ?? 0,
    collectedSessionInr: round2((pf.sessionTotal?.[0]?.amountPaise ?? 0) / 100),
    byMethodThisMonth: (pf.byMethodThisMonth || []).map((m) => ({
      method: m._id || "other",
      amountInr: round2(m.amountPaise / 100),
      count: m.count,
    })),
    pendingInr: round2(pendingPaise / 100),
    pendingInstallments: byStatus.pending?.count ?? 0,
    overdueInr: round2((of.overdue?.[0]?.amountPaise ?? 0) / 100),
    overdueInstallments: of.overdue?.[0]?.count ?? 0,
    defaulterStudents: of.defaulters?.[0]?.count ?? 0,
    paidObligationsInr: round2(paidObPaise / 100),
    waivedInr: round2(waivedPaise / 100),
    concessionInr: round2(totalConcessionPaise / 100),
    lateFeeInr: round2(totalLateFeePaise / 100),
    pendingChequeInr: round2((pendingChequeAgg[0]?.amountPaise ?? 0) / 100),
    pendingChequeCount: pendingChequeAgg[0]?.count ?? 0,
  };
}

async function aggregateExpenses(schoolId, today) {
  const monthPrefix = today.slice(0, 7);
  const [facet] = await SchoolExpense.aggregate([
    {
      $match: {
        schoolId,
        expenseDate: { $gte: `${monthPrefix}-01`, $lte: `${monthPrefix}-31` },
        status: { $nin: ["cancelled", "rejected"] },
      },
    },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalAmount: { $sum: { $cond: [{ $gt: ["$finalAmount", 0] }, "$finalAmount", "$amount"] } },
              paidAmount: { $sum: { $ifNull: ["$paidAmount", 0] } },
              remainingAmount: { $sum: { $ifNull: ["$remainingAmount", 0] } },
              count: { $sum: 1 },
            },
          },
        ],
        byKind: [
          {
            $group: {
              _id: { $ifNull: ["$expenseKind", "general"] },
              totalAmount: { $sum: { $cond: [{ $gt: ["$finalAmount", 0] }, "$finalAmount", "$amount"] } },
              count: { $sum: 1 },
            },
          },
        ],
        byCategory: [
          {
            $group: {
              _id: { $ifNull: ["$categoryName", "Uncategorized"] },
              totalAmount: { $sum: { $cond: [{ $gt: ["$finalAmount", 0] }, "$finalAmount", "$amount"] } },
              count: { $sum: 1 },
            },
          },
          { $sort: { totalAmount: -1 } },
          { $limit: 6 },
        ],
        pendingApproval: [
          { $match: { status: { $in: ["pending_approval", "recorded"] } } },
          { $count: "count" },
        ],
      },
    },
  ]);

  const t = facet?.totals?.[0] || {};
  const byKindMap = Object.fromEntries((facet?.byKind || []).map((k) => [k._id, round2(k.totalAmount)]));

  return {
    month: monthPrefix,
    count: t.count ?? 0,
    totalInr: round2(t.totalAmount ?? 0),
    paidInr: round2(t.paidAmount ?? 0),
    remainingInr: round2(t.remainingAmount ?? 0),
    salaryInr: byKindMap.salary ?? 0,
    generalInr: byKindMap.general ?? 0,
    pendingApprovalCount: facet?.pendingApproval?.[0]?.count ?? 0,
    topCategories: (facet?.byCategory || []).map((c) => ({
      category: c._id || "Uncategorized",
      amountInr: round2(c.totalAmount),
      count: c.count,
    })),
  };
}

async function aggregateAdmissions(schoolId, today) {
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
  const [facet] = await AdmissionApplication.aggregate([
    { $match: { schoolId } },
    {
      $facet: {
        byStatus: [
          { $group: { _id: "$status", count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ],
        enrolledThisMonth: [
          { $match: { status: "enrolled", updatedAt: { $gte: monthStart } } },
          { $count: "count" },
        ],
        total: [{ $count: "count" }],
      },
    },
  ]);

  const statusMap = Object.fromEntries((facet?.byStatus || []).map((r) => [r._id, r.count]));
  const pendingCount =
    (statusMap.submitted ?? 0) +
    (statusMap.under_review ?? 0) +
    (statusMap.documents_pending ?? 0) +
    (statusMap.test_scheduled ?? 0) +
    (statusMap.waitlisted ?? 0);

  return {
    total: facet?.total?.[0]?.count ?? 0,
    pendingCount,
    enrolledThisMonth: facet?.enrolledThisMonth?.[0]?.count ?? 0,
    byStatus: facet?.byStatus || [],
  };
}

async function aggregateLeaves(schoolId) {
  const rows = await LeaveRequest.aggregate([
    { $match: { schoolId } },
    {
      $group: {
        _id: { status: "$status", applicantType: { $ifNull: ["$applicantType", "student"] } },
        count: { $sum: 1 },
      },
    },
  ]);

  let pendingStudent = 0;
  let pendingTeacher = 0;
  let approvedTotal = 0;
  let rejectedTotal = 0;
  for (const r of rows) {
    if (r._id.status === "pending") {
      if (r._id.applicantType === "teacher") pendingTeacher += r.count;
      else pendingStudent += r.count;
    } else if (r._id.status === "approved") {
      approvedTotal += r.count;
    } else if (r._id.status === "rejected") {
      rejectedTotal += r.count;
    }
  }

  return {
    pendingTotal: pendingStudent + pendingTeacher,
    pendingStudent,
    pendingTeacher,
    approvedTotal,
    rejectedTotal,
  };
}

async function aggregateStaff(schoolId) {
  const [facet] = await StaffIdentity.aggregate([
    { $match: { schoolId } },
    {
      $facet: {
        byActive: [{ $group: { _id: "$isActive", count: { $sum: 1 } } }],
        byDepartment: [
          { $match: { isActive: true } },
          { $group: { _id: { $ifNull: ["$department", "Unassigned"] }, count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ],
      },
    },
  ]);

  const activeMap = new Map((facet?.byActive || []).map((r) => [Boolean(r._id), r.count]));
  const activeCount = activeMap.get(true) ?? 0;
  const inactiveCount = activeMap.get(false) ?? 0;

  return {
    total: activeCount + inactiveCount,
    activeCount,
    inactiveCount,
    byDepartment: facet?.byDepartment || [],
  };
}

async function aggregateInventory(schoolId) {
  const [facet] = await InventoryItem.aggregate([
    { $match: { schoolId, isActive: true } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalItems: { $sum: 1 },
              totalUnits: { $sum: { $ifNull: ["$currentQuantity", 0] } },
              stockValue: {
                $sum: {
                  $multiply: [
                    { $ifNull: ["$currentQuantity", 0] },
                    { $ifNull: ["$unitPrice", 0] },
                  ],
                },
              },
            },
          },
        ],
        lowStock: [
          {
            $match: {
              $expr: { $lte: [{ $ifNull: ["$currentQuantity", 0] }, { $ifNull: ["$minStockLevel", 0] }] },
            },
          },
          { $project: { _id: 0, name: 1, sku: 1, currentQuantity: 1, minStockLevel: 1, unit: 1 } },
          { $sort: { currentQuantity: 1 } },
          { $limit: 10 },
        ],
        lowStockCount: [
          {
            $match: {
              $expr: { $lte: [{ $ifNull: ["$currentQuantity", 0] }, { $ifNull: ["$minStockLevel", 0] }] },
            },
          },
          { $count: "count" },
        ],
      },
    },
  ]);

  const s = facet?.summary?.[0] || {};
  return {
    totalItems: s.totalItems ?? 0,
    totalUnits: s.totalUnits ?? 0,
    stockValueInr: round2(s.stockValue ?? 0),
    lowStockCount: facet?.lowStockCount?.[0]?.count ?? 0,
    lowStockItems: facet?.lowStock || [],
  };
}

async function aggregateTransport(schoolId) {
  const [vehicleFacet, allocAgg] = await Promise.all([
    TransportVehicle.aggregate([
      { $match: { schoolId } },
      {
        $facet: {
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          capacity: [
            {
              $group: {
                _id: null,
                totalVehicles: { $sum: 1 },
                totalCapacity: { $sum: { $ifNull: ["$seatingCapacity", 0] } },
              },
            },
          ],
        },
      },
    ]),
    StudentTransportAllocation.aggregate([
      { $match: { schoolId, status: { $in: ["active", "approved"] } } },
      { $count: "count" },
    ]),
  ]);

  const cap = vehicleFacet[0]?.capacity?.[0] || {};
  const statusMap = Object.fromEntries((vehicleFacet[0]?.byStatus || []).map((r) => [r._id, r.count]));
  const activeVehicles = (statusMap.active ?? 0) + (statusMap.available ?? 0) + (statusMap.assigned ?? 0);

  return {
    totalVehicles: cap.totalVehicles ?? 0,
    activeVehicles,
    underMaintenance: statusMap.under_maintenance ?? 0,
    totalCapacity: cap.totalCapacity ?? 0,
    allocatedStudents: allocAgg[0]?.count ?? 0,
  };
}

async function aggregateLibrary(schoolId, today) {
  const [copyFacet, loanFacet] = await Promise.all([
    LibraryCopy.aggregate([
      { $match: { schoolId } },
      {
        $group: {
          _id: null,
          totalCopies: { $sum: 1 },
          referenceOnly: { $sum: { $cond: ["$referenceOnly", 1, 0] } },
        },
      },
    ]),
    LibraryLoan.aggregate([
      { $match: { schoolId, returnedAt: null } },
      {
        $facet: {
          openCount: [{ $count: "count" }],
          overdueCount: [{ $match: { dueOn: { $lt: today } } }, { $count: "count" }],
        },
      },
    ]),
  ]);

  return {
    totalCopies: copyFacet[0]?.totalCopies ?? 0,
    referenceOnly: copyFacet[0]?.referenceOnly ?? 0,
    openLoans: loanFacet[0]?.openCount?.[0]?.count ?? 0,
    overdueLoans: loanFacet[0]?.overdueCount?.[0]?.count ?? 0,
  };
}

async function aggregateExams(schoolId, sessionId) {
  const match = { schoolId, ...(sessionId ? { sessionId } : {}) };
  const [examRows, subjectRows, markStats] = await Promise.all([
    ExamResult.aggregate([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    ExamResultSubject.aggregate([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    ExamMark.aggregate([
      { $match: { ...match, isDraft: false } },
      {
        $lookup: {
          from: ExamResultSubject.collection.name,
          let: { rsid: "$resultSubjectId" },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ["$schoolId", schoolId] }, { $eq: ["$id", "$$rsid"] }] } } },
            { $project: { _id: 0, maxMarks: 1, passingMarks: 1 } },
          ],
          as: "subj",
        },
      },
      {
        $project: {
          marksObtained: 1,
          isAbsent: 1,
          maxMarks: { $ifNull: [{ $arrayElemAt: ["$subj.maxMarks", 0] }, 100] },
          passingMarks: { $ifNull: [{ $arrayElemAt: ["$subj.passingMarks", 0] }, 33] },
        },
      },
      {
        $group: {
          _id: null,
          totalEntries: { $sum: 1 },
          absentCount: { $sum: { $cond: ["$isAbsent", 1, 0] } },
          appearedCount: { $sum: { $cond: ["$isAbsent", 0, 1] } },
          passedCount: {
            $sum: {
              $cond: [
                { $and: [{ $not: ["$isAbsent"] }, { $gte: ["$marksObtained", "$passingMarks"] }] },
                1,
                0,
              ],
            },
          },
          totalObtained: { $sum: { $cond: ["$isAbsent", 0, { $ifNull: ["$marksObtained", 0] }] } },
          totalMax: { $sum: { $cond: ["$isAbsent", 0, "$maxMarks"] } },
        },
      },
    ]),
  ]);

  const eMap = Object.fromEntries(examRows.map((r) => [r._id, r.count]));
  const sMap = Object.fromEntries(subjectRows.map((r) => [r._id, r.count]));
  const ms = markStats[0] || {};
  const appeared = ms.appearedCount ?? 0;

  return {
    releasedExams: eMap.released ?? 0,
    draftExams: eMap.draft ?? 0,
    submittedSheets: sMap.submitted ?? 0,
    pendingSheets: sMap.pending ?? 0,
    totalMarksEntries: ms.totalEntries ?? 0,
    appearedCount: appeared,
    absentCount: ms.absentCount ?? 0,
    passRatePct: appeared > 0 ? round2(((ms.passedCount ?? 0) / appeared) * 100) : null,
    averagePct: ms.totalMax > 0 ? round2(((ms.totalObtained ?? 0) / ms.totalMax) * 100) : null,
  };
}

// ---------------------------------------------------------------------------
// MARKDOWN FORMATTERS (AI-STYLE)
// ---------------------------------------------------------------------------

function formatStudentsSection(d, sessionName) {
  const lines = [
    `## Student Enrolment (${sessionName})`,
    `There are currently **${formatNumber(d.activeCount)} active enrolled students** in the **${sessionName}** session (out of **${formatNumber(d.totalStudents)}** total student records).`,
    "",
    "| Metric | Count |",
    "| --- | --- |",
    `| Active Enrolments | **${formatNumber(d.activeCount)}** |`,
    `| Withdrawn | ${formatNumber(d.withdrawnCount)} |`,
    `| Total Student Records | ${formatNumber(d.totalStudents)} |`,
  ];
  if (d.byGender.length) {
    lines.push("", "**Gender Breakdown:** " + d.byGender.map((g) => `${g._id}: **${formatNumber(g.count)}**`).join(" · "));
  }
  if (d.classBreakdown.length) {
    lines.push("", "### Class-wise Active Students", "| Class | Active Students |", "| --- | --- |");
    for (const c of d.classBreakdown) {
      lines.push(`| ${c.className} | ${formatNumber(c.count)} |`);
    }
  }
  return lines.join("\n");
}

function formatAttendanceSection(d) {
  const rateText = d.attendanceRatePct !== null ? `**${d.attendanceRatePct}%**` : "N/A";
  const lines = [
    `## Attendance Snapshot (${d.today})`,
    d.markedTotal > 0
      ? `Today's recorded student attendance rate is ${rateText} (**${formatNumber(d.present + d.late)}** present/late out of **${formatNumber(d.markedTotal)}** marked).`
      : `No student attendance marks have been recorded yet for **${d.today}**.`,
    "",
    "| Category | Count |",
    "| --- | --- |",
    `| Present | **${formatNumber(d.present)}** |`,
    `| Absent | ${formatNumber(d.absent)} |`,
    `| Late | ${formatNumber(d.late)} |`,
    `| Excused | ${formatNumber(d.excused)} |`,
    `| Sections Submitted | ${formatNumber(d.registersSubmitted)} / ${formatNumber(d.totalSections)} |`,
  ];
  if (d.unmarkedSections > 0) {
    lines.push("", `- **Heads-up:** ${formatNumber(d.unmarkedSections)} section register(s) are still unmarked today.`);
  }
  lines.push(
    "",
    `**Staff / Teacher Attendance:** ${formatNumber(d.teacher.present)} present · ${formatNumber(d.teacher.absent)} absent · ${formatNumber(d.teacher.halfDay)} half-day · ${formatNumber(d.teacher.leave)} on leave`,
  );
  return lines.join("\n");
}

function formatFeesSection(d, sessionName) {
  const lines = [
    `## Fee Collection & Dues (${sessionName})`,
    `This month (**${d.month}**), confirmed collections total **${formatInr(d.collectedMonthInr)}** across **${formatNumber(d.collectedMonthCount)}** payment(s). Outstanding pending dues stand at **${formatInr(d.pendingInr)}** across **${formatNumber(d.defaulterStudents)}** student(s).`,
    "",
    "| Metric | Amount | Details |",
    "| --- | --- | --- |",
    `| Collected Today (${d.today}) | **${formatInr(d.collectedTodayInr)}** | ${formatNumber(d.collectedTodayCount)} payment(s) |`,
    `| Collected This Month | **${formatInr(d.collectedMonthInr)}** | ${formatNumber(d.collectedMonthCount)} payment(s) |`,
    `| Session Total Collected | ${formatInr(d.collectedSessionInr)} | Confirmed receipts |`,
    `| Pending Dues | **${formatInr(d.pendingInr)}** | ${formatNumber(d.pendingInstallments)} installment(s) |`,
    `| Overdue Dues | ${formatInr(d.overdueInr)} | ${formatNumber(d.overdueInstallments)} past due |`,
    `| Pending Cheques | ${formatInr(d.pendingChequeInr)} | ${formatNumber(d.pendingChequeCount)} awaiting clearance |`,
  ];
  if (d.concessionInr > 0 || d.lateFeeInr > 0) {
    lines.push("", `- **Concessions recorded:** ${formatInr(d.concessionInr)} · **Late fees applied:** ${formatInr(d.lateFeeInr)}`);
  }
  if (d.byMethodThisMonth.length) {
    lines.push("", "### Collections by Mode This Month", "| Mode | Amount | Payments |", "| --- | --- | --- |");
    for (const m of d.byMethodThisMonth) {
      lines.push(`| ${m.method} | ${formatInr(m.amountInr)} | ${formatNumber(m.count)} |`);
    }
  }
  return lines.join("\n");
}

function formatExpensesSection(d, feesMonthInr = null) {
  const lines = [
    `## Expenses Summary (${d.month})`,
    `Active school expenses for **${d.month}** total **${formatInr(d.totalInr)}** across **${formatNumber(d.count)}** record(s) (**${formatInr(d.paidInr)}** paid, **${formatInr(d.remainingInr)}** remaining unpaid).`,
    "",
    "| Breakdown | Amount |",
    "| --- | --- |",
    `| Total Active Expenses | **${formatInr(d.totalInr)}** |`,
    `| Salary / Payroll | ${formatInr(d.salaryInr)} |`,
    `| General / Operational | ${formatInr(d.generalInr)} |`,
    `| Paid | ${formatInr(d.paidInr)} |`,
    `| Unpaid / Remaining | ${formatInr(d.remainingInr)} |`,
    `| Pending Approval | ${formatNumber(d.pendingApprovalCount)} item(s) |`,
  ];
  if (feesMonthInr !== null) {
    const net = round2(feesMonthInr - d.totalInr);
    lines.push(`| **Net Monthly Balance** (Fees − Expenses) | **${formatInr(net)}** |`);
  }
  if (d.topCategories.length) {
    lines.push("", "### Top Expense Categories", "| Category | Amount | Records |", "| --- | --- | --- |");
    for (const c of d.topCategories) {
      lines.push(`| ${c.category} | ${formatInr(c.amountInr)} | ${formatNumber(c.count)} |`);
    }
  }
  return lines.join("\n");
}

function formatAdmissionsSection(d) {
  const lines = [
    "## Admissions Pipeline",
    `There are **${formatNumber(d.pendingCount)} active applications in progress** out of **${formatNumber(d.total)}** total applications, with **${formatNumber(d.enrolledThisMonth)}** enrolled this month.`,
    "",
    "| Status | Count |",
    "| --- | --- |",
  ];
  for (const row of d.byStatus) {
    lines.push(`| ${String(row._id || "unknown").replaceAll("_", " ")} | ${formatNumber(row.count)} |`);
  }
  return lines.join("\n");
}

function formatLeavesSection(d) {
  return [
    "## Leave Requests",
    `There are **${formatNumber(d.pendingTotal)} pending leave request(s)** awaiting review (**${formatNumber(d.pendingStudent)}** student · **${formatNumber(d.pendingTeacher)}** staff).`,
    "",
    `- **Approved (all-time):** ${formatNumber(d.approvedTotal)}`,
    `- **Rejected (all-time):** ${formatNumber(d.rejectedTotal)}`,
  ].join("\n");
}

function formatStaffSection(d) {
  const lines = [
    "## Staff Overview",
    `The school has **${formatNumber(d.activeCount)} active staff profiles** (**${formatNumber(d.inactiveCount)}** inactive).`,
  ];
  if (d.byDepartment.length) {
    lines.push("", "| Department | Active Staff |", "| --- | --- |");
    for (const dep of d.byDepartment) {
      lines.push(`| ${dep._id} | ${formatNumber(dep.count)} |`);
    }
  }
  return lines.join("\n");
}

function formatInventorySection(d) {
  const lines = [
    "## Inventory & Stock Status",
    `You have **${formatNumber(d.totalItems)} active inventory items** (**${formatNumber(d.totalUnits)}** total units, estimated stock value **${formatInr(d.stockValueInr)}**). **${formatNumber(d.lowStockCount)} item(s)** are at or below minimum stock level.`,
  ];
  if (d.lowStockItems.length) {
    lines.push("", "### Low Stock Items", "| Item | SKU | Current | Min Level |", "| --- | --- | --- | --- |");
    for (const item of d.lowStockItems) {
      lines.push(`| ${item.name} | ${item.sku} | ${item.currentQuantity} ${item.unit || ""} | ${item.minStockLevel} |`);
    }
  }
  return lines.join("\n");
}

function formatTransportSection(d) {
  return [
    "## Transport Summary",
    `There are **${formatNumber(d.activeVehicles)} active vehicles** (of **${formatNumber(d.totalVehicles)}** total, **${formatNumber(d.underMaintenance)}** under maintenance) serving **${formatNumber(d.allocatedStudents)} allocated students**.`,
    "",
    `- **Total Seating Capacity:** ${formatNumber(d.totalCapacity)}`,
    `- **Seat Occupancy:** ${formatPct(d.allocatedStudents, d.totalCapacity)}`,
  ].join("\n");
}

function formatLibrarySection(d) {
  return [
    "## Library Overview",
    `The library holds **${formatNumber(d.totalCopies)} copies** (**${formatNumber(d.referenceOnly)}** reference-only). Currently **${formatNumber(d.openLoans)} book(s)** are on loan (**${formatNumber(d.overdueLoans)} overdue**).`,
  ].join("\n");
}

function formatExamsSection(d, sessionName) {
  return [
    `## Examination Results (${sessionName})`,
    `There are **${formatNumber(d.releasedExams)} released** and **${formatNumber(d.draftExams)} draft** exam(s) in **${sessionName}**.`,
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Subject Mark Sheets | ${formatNumber(d.submittedSheets)} submitted / ${formatNumber(d.pendingSheets)} pending |`,
    `| Published Mark Entries | ${formatNumber(d.totalMarksEntries)} (${formatNumber(d.absentCount)} absent) |`,
    `| Overall Pass Rate | ${d.passRatePct !== null ? `**${d.passRatePct}%**` : "N/A"} |`,
    `| Average Score | ${d.averagePct !== null ? `**${d.averagePct}%**` : "N/A"} |`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// TEACHER / STUDENT / PARENT SCOPED AGGREGATIONS
// ---------------------------------------------------------------------------

async function answerTeacherQuery(actor, intents, session, today) {
  const schoolId = actor.schoolId;
  const scope = await resolveTeacherAcademicScope(actor);
  if (scope.isManager) {
    return null; // Let managers fall through to full school aggregations
  }

  const sectionIds = scope.subjectSectionIds || [];
  const assignments = scope.staffId
    ? await TeacherAssignment.find({ schoolId, staffIdentityId: scope.staffId, isActive: true }).lean()
    : [];
  const classIds = [...new Set(assignments.map((a) => a.classId).filter(Boolean))];
  const subjectIds = [...new Set(assignments.map((a) => a.subjectId).filter(Boolean))];

  const [classes, sections, subjects, studentAgg, attAgg, leaveAgg] = await Promise.all([
    classIds.length ? SchoolClass.find({ schoolId, id: { $in: classIds } }).select("id name").lean() : [],
    sectionIds.length ? Section.find({ schoolId, id: { $in: sectionIds } }).select("id name classId").lean() : [],
    subjectIds.length ? Subject.find({ schoolId, id: { $in: subjectIds } }).select("id name").lean() : [],
    sectionIds.length
      ? StudentEnrolment.aggregate([
          { $match: { schoolId, sectionId: { $in: sectionIds }, status: "active", ...(session?.id ? { academicSessionId: session.id } : {}) } },
          { $group: { _id: "$sectionId", count: { $sum: 1 } } },
        ])
      : [],
    sectionIds.length
      ? AttendanceMark.aggregate([
          { $match: { schoolId, sectionId: { $in: sectionIds }, schoolDate: today } },
          { $group: { _id: "$mark", count: { $sum: 1 } } },
        ])
      : [],
    scope.classTeacherSectionIds?.length
      ? LeaveRequest.aggregate([
          { $match: { schoolId, sectionId: { $in: scope.classTeacherSectionIds }, applicantType: "student", status: "pending" } },
          { $count: "count" },
        ])
      : [],
  ]);

  const clsMap = new Map(classes.map((c) => [c.id, c.name]));
  const stuCountMap = new Map(studentAgg.map((r) => [r._id, r.count]));
  const totalStudents = studentAgg.reduce((s, r) => s + r.count, 0);
  const attMap = Object.fromEntries(attAgg.map((r) => [r._id, r.count]));
  const pendingLeaves = leaveAgg[0]?.count ?? 0;

  const parts = [];
  if (intents.includes("students") || intents.includes("assignments") || intents.includes("overview")) {
    const lines = [
      `## Your Assigned Classes & Students`,
      `You have **${formatNumber(assignments.length)} active assignment(s)** across **${formatNumber(sectionIds.length)} section(s)** with **${formatNumber(totalStudents)} active student(s)**.`,
    ];
    if (sections.length) {
      lines.push("", "| Class / Section | Active Students |", "| --- | --- |");
      for (const s of sections) {
        lines.push(`| ${clsMap.get(s.classId) || ""} ${s.name} | ${formatNumber(stuCountMap.get(s.id) ?? 0)} |`);
      }
    }
    if (subjects.length) {
      lines.push("", `**Subjects:** ${subjects.map((s) => s.name).join(", ")}`);
    }
    parts.push(lines.join("\n"));
  }
  if (intents.includes("attendance") || intents.includes("overview")) {
    const p = attMap.present ?? 0;
    const a = attMap.absent ?? 0;
    const l = attMap.late ?? 0;
    const e = attMap.excused ?? 0;
    const total = p + a + l + e;
    parts.push(
      [
        `## Today's Attendance in Your Sections (${today})`,
        total > 0
          ? `**${formatNumber(p + l)} / ${formatNumber(total)}** marked present/late (**${formatPct(p + l, total)}**).`
          : `No attendance marks recorded yet today in your assigned sections.`,
        `- Present: **${p}** · Absent: **${a}** · Late: **${l}** · Excused: **${e}**`,
      ].join("\n"),
    );
  }
  if (intents.includes("leaves") || intents.includes("overview")) {
    parts.push(`## Pending Student Leaves\nYou have **${formatNumber(pendingLeaves)} pending leave request(s)** in your class-teacher section(s).`);
  }
  if (!parts.length) return null;
  return parts.join("\n\n");
}

async function answerStudentQuery(actor, intents, session, today) {
  const schoolId = actor.schoolId;
  const studentId = await resolveStudentSelfId(actor);
  const enrolment = await StudentEnrolment.findOne({
    schoolId,
    studentId,
    status: "active",
    ...(session?.id ? { academicSessionId: session.id } : {}),
  }).lean();
  const audienceOr = [
    { audience: { $in: ["all", "students"] } },
    ...(enrolment?.classId ? [{ audience: "class", classId: enrolment.classId }] : []),
  ];
  const [attAgg, feeAgg, loanAgg, annDocs] = await Promise.all([
    AttendanceMark.aggregate([
      { $match: { schoolId, studentId, ...(session?.id ? { sessionId: session.id } : {}) } },
      { $group: { _id: "$mark", count: { $sum: 1 } } },
    ]),
    FeeObligation.aggregate([
      { $match: { schoolId, studentId, status: { $in: ["pending", "paid"] }, ...(session?.id ? { sessionId: session.id } : {}) } },
      { $group: { _id: "$status", amountPaise: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    LibraryLoan.aggregate([
      { $match: { schoolId, studentId, returnedAt: null } },
      { $count: "count" },
    ]),
    SchoolAnnouncement.find({
      schoolId,
      $and: [
        { $or: audienceOr },
        { $or: [{ expiresOn: null }, { expiresOn: { $gte: today } }] },
      ],
    })
      .sort({ publishedAt: -1 })
      .limit(5)
      .select("title publishedAt")
      .lean(),
  ]);

  const attMap = Object.fromEntries(attAgg.map((r) => [r._id, r.count]));
  const p = attMap.present ?? 0;
  const a = attMap.absent ?? 0;
  const l = attMap.late ?? 0;
  const e = attMap.excused ?? 0;
  const attTotal = p + a + l + e;
  const feeMap = Object.fromEntries(feeAgg.map((r) => [r._id, r]));
  const pendingInr = round2((feeMap.pending?.amountPaise ?? 0) / 100);
  const paidInr = round2((feeMap.paid?.amountPaise ?? 0) / 100);
  const openLoans = loanAgg[0]?.count ?? 0;

  const parts = [];
  if (intents.includes("attendance") || intents.includes("overview")) {
    parts.push(
      `## Your Attendance\nYou have **${formatPct(p + l, attTotal)}** attendance (**${p}** present, **${l}** late, **${a}** absent, **${e}** excused out of **${attTotal}** recorded days).`,
    );
  }
  if (intents.includes("fees") || intents.includes("overview")) {
    parts.push(
      `## Your Fee Summary\n- **Pending dues:** **${formatInr(pendingInr)}** (${feeMap.pending?.count ?? 0} installment(s))\n- **Paid so far:** ${formatInr(paidInr)}`,
    );
  }
  if (intents.includes("library") || intents.includes("overview")) {
    parts.push(`## Your Library Books\nYou currently have **${formatNumber(openLoans)} book(s)** issued.`);
  }
  if (intents.includes("announcements") || intents.includes("overview")) {
    if (annDocs.length) {
      parts.push("## Recent Announcements\n" + annDocs.map((an) => `- **${an.title}**`).join("\n"));
    }
  }
  if (!parts.length) {
    if (!enrolment) return null;
    parts.push(`## Your Summary\n- **Attendance:** ${formatPct(p + l, attTotal)} (${attTotal} days)\n- **Pending fees:** ${formatInr(pendingInr)}\n- **Library books issued:** ${openLoans}`);
  }
  return parts.join("\n\n");
}

async function answerParentQuery(actor, intents, session, today, requestedChildId = null) {
  const schoolId = actor.schoolId;
  const linkedIds = await resolveParentLinkedStudentIds(actor);
  if (!linkedIds.length) {
    return "## Linked Children\nNo active linked student record was found for your account.";
  }
  const targetId = requestedChildId && linkedIds.includes(requestedChildId) ? requestedChildId : linkedIds[0];
  const enrolment = await StudentEnrolment.findOne({
    schoolId,
    studentId: targetId,
    status: "active",
    ...(session?.id ? { academicSessionId: session.id } : {}),
  }).lean();
  const audienceOr = [
    { audience: { $in: ["all", "parents"] } },
    ...(enrolment?.classId ? [{ audience: "class", classId: enrolment.classId }] : []),
  ];
  const [student, attAgg, feeAgg, loanAgg, annDocs] = await Promise.all([
    Student.findOne({ schoolId, id: targetId }).select("id fullName admissionNumber").lean(),
    AttendanceMark.aggregate([
      { $match: { schoolId, studentId: targetId, ...(session?.id ? { sessionId: session.id } : {}) } },
      { $group: { _id: "$mark", count: { $sum: 1 } } },
    ]),
    FeeObligation.aggregate([
      { $match: { schoolId, studentId: targetId, status: { $in: ["pending", "paid"] }, ...(session?.id ? { sessionId: session.id } : {}) } },
      { $group: { _id: "$status", amountPaise: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    LibraryLoan.aggregate([
      { $match: { schoolId, studentId: targetId, returnedAt: null } },
      { $count: "count" },
    ]),
    SchoolAnnouncement.find({
      schoolId,
      $and: [
        { $or: audienceOr },
        { $or: [{ expiresOn: null }, { expiresOn: { $gte: today } }] },
      ],
    })
      .sort({ publishedAt: -1 })
      .limit(5)
      .select("title publishedAt")
      .lean(),
  ]);

  const attMap = Object.fromEntries(attAgg.map((r) => [r._id, r.count]));
  const p = attMap.present ?? 0;
  const a = attMap.absent ?? 0;
  const l = attMap.late ?? 0;
  const e = attMap.excused ?? 0;
  const attTotal = p + a + l + e;
  const feeMap = Object.fromEntries(feeAgg.map((r) => [r._id, r]));
  const pendingInr = round2((feeMap.pending?.amountPaise ?? 0) / 100);
  const paidInr = round2((feeMap.paid?.amountPaise ?? 0) / 100);
  const childLabel = student ? `${student.fullName} (${student.admissionNumber})` : "Your child";

  const parts = [`# Summary for ${childLabel}`];
  if (intents.includes("attendance") || intents.includes("overview") || !intents.length) {
    parts.push(
      `## Attendance\n**${formatPct(p + l, attTotal)}** attendance (**${p}** present, **${l}** late, **${a}** absent, **${e}** excused out of **${attTotal}** recorded days).`,
    );
  }
  if (intents.includes("fees") || intents.includes("overview") || !intents.length) {
    parts.push(
      `## Fee Status\n- **Pending dues:** **${formatInr(pendingInr)}** (${feeMap.pending?.count ?? 0} installment(s))\n- **Paid:** ${formatInr(paidInr)}`,
    );
  }
  if (intents.includes("library") || intents.includes("overview")) {
    parts.push(`## Library\nCurrently **${formatNumber(loanAgg[0]?.count ?? 0)} book(s)** issued.`);
  }
  if (intents.includes("announcements") || intents.includes("overview")) {
    if (annDocs.length) {
      parts.push("## Recent Announcements\n" + annDocs.map((an) => `- **${an.title}**`).join("\n"));
    }
  }
  return parts.join("\n\n");
}

// ---------------------------------------------------------------------------
// MAIN ENTRY POINT
// ---------------------------------------------------------------------------

export async function tryAnswerWithMongoAggregator({
  actor,
  assistantType = "school",
  prompt,
  extraContext = null,
}) {
  const intents = detectDatabaseIntents(prompt, { assistantType, extraContext });
  if (!intents.length) return null;

  const schoolId = actor.schoolId;
  const today = todayIsoIST();
  const session = await resolveCurrentSession(schoolId, extraContext?.sessionId || null);
  const sessionId = session?.id || null;
  const sessionName = session?.name || "Current Session";
  const roles = actor.roles ?? [];
  const isManager = roles.some((r) => ["admin", "principal"].includes(r));
  const isAccountsOnly = roles.includes("accounts") && !isManager;

  let body;

  if (assistantType === "student") {
    body = await answerStudentQuery(actor, intents, session, today);
  } else if (assistantType === "parent") {
    body = await answerParentQuery(actor, intents, session, today, extraContext?.studentId || null);
  } else if (assistantType === "teacher" && !isManager) {
    body = await answerTeacherQuery(actor, intents, session, today);
  } else {
    // School / Analytics (or Manager in Teacher tab)
    const allowedIntents = isAccountsOnly
      ? intents.filter((k) => ["overview", "fees", "expenses", "students", "school_info"].includes(k))
      : intents;

    if (!allowedIntents.length) {
      return {
        provider: "mongodb-aggregator",
        model: "erp-aggregator",
        content:
          "Your **Accounts** role can query live **fee collections, pending dues, expenses, and enrolled student counts**.",
        finishReason: "stop",
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        intents: [],
      };
    }

    const wantOverview = allowedIntents.includes("overview");
    const run = (key) => wantOverview || allowedIntents.includes(key);

    const sections = [];
    const results = await Promise.all([
      run("students") ? aggregateStudents(schoolId, sessionId) : null,
      !isAccountsOnly && run("attendance") ? aggregateAttendance(schoolId, sessionId, today) : null,
      run("fees") ? aggregateFees(schoolId, sessionId, today) : null,
      run("expenses") ? aggregateExpenses(schoolId, today) : null,
      !isAccountsOnly && allowedIntents.includes("admissions") ? aggregateAdmissions(schoolId, today) : null,
      !isAccountsOnly && (wantOverview || allowedIntents.includes("leaves")) ? aggregateLeaves(schoolId) : null,
      !isAccountsOnly && allowedIntents.includes("staff") ? aggregateStaff(schoolId) : null,
      !isAccountsOnly && (wantOverview || allowedIntents.includes("inventory")) ? aggregateInventory(schoolId) : null,
      !isAccountsOnly && (wantOverview || allowedIntents.includes("transport")) ? aggregateTransport(schoolId) : null,
      !isAccountsOnly && allowedIntents.includes("library") ? aggregateLibrary(schoolId, today) : null,
      !isAccountsOnly && (wantOverview || allowedIntents.includes("exams")) ? aggregateExams(schoolId, sessionId) : null,
      allowedIntents.includes("school_info") ? School.findOne({ id: schoolId }).select("name code").lean() : null,
    ]);

    const [students, attendance, fees, expenses, admissions, leaves, staff, inventory, transport, library, exams, schoolInfo] = results;

    if (wantOverview) {
      const kpiRows = [
        ...(schoolInfo ? [`| School | **${schoolInfo.name}** (${schoolInfo.code}) |`] : []),
        `| Active Enrolled Students | **${formatNumber(students?.activeCount ?? 0)}** |`,
        `| Fees Collected (${today.slice(0, 7)}) | **${formatInr(fees?.collectedMonthInr ?? 0)}** |`,
        `| Pending Fee Dues | **${formatInr(fees?.pendingInr ?? 0)}** (${formatNumber(fees?.defaulterStudents ?? 0)} students) |`,
        `| Expenses (${today.slice(0, 7)}) | **${formatInr(expenses?.totalInr ?? 0)}** |`,
      ];
      if (!isAccountsOnly) {
        kpiRows.push(
          `| Attendance Today | ${attendance?.attendanceRatePct !== null ? `**${attendance.attendanceRatePct}%**` : "Not marked yet"} (${formatNumber(attendance?.registersSubmitted ?? 0)}/${formatNumber(attendance?.totalSections ?? 0)} sections) |`,
          `| Pending Leave Requests | **${formatNumber(leaves?.pendingTotal ?? 0)}** (${formatNumber(leaves?.pendingStudent ?? 0)} student, ${formatNumber(leaves?.pendingTeacher ?? 0)} staff) |`,
          `| Low Stock Items | **${formatNumber(inventory?.lowStockCount ?? 0)}** |`,
          `| Active Transport Vehicles | **${formatNumber(transport?.activeVehicles ?? 0)}** (${formatNumber(transport?.allocatedStudents ?? 0)} students) |`,
          `| Exam Pass Rate | ${exams?.passRatePct !== null ? `**${exams.passRatePct}%**` : "N/A"} |`,
        );
      }
      const net = round2((fees?.collectedMonthInr ?? 0) - (expenses?.totalInr ?? 0));
      sections.push(
        [
          `# School Snapshot — ${sessionName}`,
          `Here is the live overview pulled directly from your school database as of **${today}**:`,
          "",
          "| Metric | Value |",
          "| --- | --- |",
          ...kpiRows,
          `| Net Monthly Balance | **${formatInr(net)}** |`,
        ].join("\n"),
      );
    } else {
      if (schoolInfo) {
        sections.push(`## School Information\n- **School:** ${schoolInfo.name}\n- **School code:** ${schoolInfo.code}\n- **Academic session:** ${sessionName}`);
      }
      if (students) sections.push(formatStudentsSection(students, sessionName));
      if (attendance) sections.push(formatAttendanceSection(attendance));
      if (fees) sections.push(formatFeesSection(fees, sessionName));
      if (expenses) sections.push(formatExpensesSection(expenses, fees?.collectedMonthInr ?? null));
      if (admissions) sections.push(formatAdmissionsSection(admissions));
      if (leaves) sections.push(formatLeavesSection(leaves));
      if (staff) sections.push(formatStaffSection(staff));
      if (inventory) sections.push(formatInventorySection(inventory));
      if (transport) sections.push(formatTransportSection(transport));
      if (library) sections.push(formatLibrarySection(library));
      if (exams) sections.push(formatExamsSection(exams, sessionName));
    }

    body = sections.join("\n\n");
  }

  if (!body) return null;

  return {
    provider: "mongodb-aggregator",
    model: "erp-aggregator",
    content: body,
    finishReason: "stop",
    usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    intents,
  };
}
