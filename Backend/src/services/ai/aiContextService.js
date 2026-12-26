import {
  AcademicSession,
  AcademicSubmission,
  AdmissionApplication,
  AttendanceMark,
  ClassRegister,
  ExamResult,
  FeeObligation,
  FeePayment,
  InventoryItem,
  LeaveRequest,
  SchoolAnnouncement,
  SchoolClass,
  SchoolExpense,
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

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

export async function getSchoolAnalyticsContext(actor, { sessionId = null } = {}) {
  const schoolId = actor.schoolId;
  const today = todayIsoIST();
  const monthPrefix = today.slice(0, 7);
  const roles = actor.roles ?? [];
  const isAccountsOnly = roles.includes("accounts") && !roles.some((r) => ["admin", "principal"].includes(r));

  const sessions = await AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean();
  const activeSession = sessionId ? sessions.find((s) => s.id === sessionId) : sessions[0];
  const sid = activeSession?.id || null;

  const [
    totalStudents,
    activeEnrolments,
    classes,
    admissionsPending,
    admissionsMonth,
    feePaymentsMonth,
    pendingObligations,
    expensesMonth,
    lowStockItems,
  ] = await Promise.all([
    Student.countDocuments({ schoolId }),
    StudentEnrolment.countDocuments({ schoolId, ...(sid ? { academicSessionId: sid } : {}), status: "active" }),
    SchoolClass.find({ schoolId }).select("id name").lean(),
    AdmissionApplication.countDocuments({ schoolId, status: { $in: ["submitted", "under_review", "waitlisted"] } }),
    AdmissionApplication.countDocuments({ schoolId, status: "enrolled", updatedAt: { $gte: new Date(`${monthPrefix}-01T00:00:00.000Z`) } }),
    FeePayment.find({
      schoolId,
      status: { $in: ["confirmed", "paid", "settled"] },
      paymentDate: { $gte: `${monthPrefix}-01`, $lte: `${monthPrefix}-31` },
    }).select("amount paymentMethod").lean(),
    FeeObligation.find({ schoolId, status: { $in: ["pending", "partial", "overdue"] } }).select("netAmount paidAmount amount").lean(),
    SchoolExpense.find({
      schoolId,
      expenseDate: { $gte: `${monthPrefix}-01`, $lte: `${monthPrefix}-31` },
      status: { $nin: ["cancelled", "rejected"] },
    }).select("finalAmount amount categoryName expenseKind status").lean(),
    InventoryItem.find({ schoolId, isActive: true }).select("name sku currentStock minimumStockLevel").lean(),
  ]);

  const totalFeeCollectedMonthInr = round2(feePaymentsMonth.reduce((s, p) => s + Number(p.amount || 0) / 100, 0));
  const totalFeePendingInr = round2(
    pendingObligations.reduce((s, o) => s + Math.max(0, Number(o.netAmount ?? o.amount ?? 0) - Number(o.paidAmount ?? 0)) / 100, 0),
  );
  const totalExpensesMonthInr = round2(expensesMonth.reduce((s, e) => s + Number(e.finalAmount || e.amount || 0), 0));
  const salaryExpensesMonthInr = round2(
    expensesMonth.filter((e) => e.expenseKind === "salary" || String(e.categoryName || "").toLowerCase().includes("salary")).reduce((s, e) => s + Number(e.finalAmount || e.amount || 0), 0),
  );

  const baseFinance = {
    today,
    month: monthPrefix,
    sessionName: activeSession?.name || "Current",
    totalStudents,
    activeEnrolments,
    feeCollectionThisMonthInr: totalFeeCollectedMonthInr,
    feePendingTotalInr: totalFeePendingInr,
    expensesThisMonthInr: totalExpensesMonthInr,
    salaryExpensesThisMonthInr: salaryExpensesMonthInr,
    operationalExpensesThisMonthInr: round2(totalExpensesMonthInr - salaryExpensesMonthInr),
    netMonthlyBalanceInr: round2(totalFeeCollectedMonthInr - totalExpensesMonthInr),
  };

  if (isAccountsOnly) {
    return baseFinance;
  }

  const [todayRegisters, todayMarks, teacherAttToday, examResults, pendingLeaves, transportVehicles, transportAllocs] = await Promise.all([
    ClassRegister.find({ schoolId, attendanceDate: today }).select("id classId sectionId").lean(),
    AttendanceMark.find({ schoolId, attendanceDate: today }).select("status").lean(),
    TeacherAttendance.find({ schoolId, attendanceDate: today }).select("status").lean(),
    ExamResult.find({ schoolId, ...(sid ? { academicSessionId: sid } : {}) }).select("marksObtained maximumMarks passed").limit(500).lean(),
    LeaveRequest.countDocuments({ schoolId, status: "pending" }),
    TransportVehicle.find({ schoolId }).select("status seatingCapacity").lean(),
    StudentTransportAllocation.countDocuments({ schoolId, status: { $in: ["active", "approved"] } }),
  ]);

  const presentToday = todayMarks.filter((m) => m.status === "present").length;
  const absentToday = todayMarks.filter((m) => m.status === "absent").length;
  const lowStock = lowStockItems.filter((i) => Number(i.currentStock || 0) <= Number(i.minimumStockLevel || 0));

  return {
    ...baseFinance,
    totalClasses: classes.length,
    admissionsPending,
    admissionsEnrolledThisMonth: admissionsMonth,
    attendanceToday: {
      registersSubmitted: todayRegisters.length,
      markedCount: todayMarks.length,
      presentToday,
      absentToday,
      attendanceRatePct: todayMarks.length ? round2((presentToday / todayMarks.length) * 100) : null,
    },
    teacherAttendanceToday: {
      markedCount: teacherAttToday.length,
      presentCount: teacherAttToday.filter((t) => t.status === "present").length,
    },
    pendingLeaves,
    examSampleCount: examResults.length,
    lowStockItemsCount: lowStock.length,
    lowStockSample: lowStock.slice(0, 10).map((i) => `${i.name} (${i.currentStock}/${i.minimumStockLevel})`),
    transportSummary: {
      totalVehicles: transportVehicles.length,
      activeVehicles: transportVehicles.filter((v) => ["active", "available", "assigned"].includes(v.status)).length,
      allocatedStudents: transportAllocs,
    },
  };
}

export async function getTeacherAssistantContext(actor) {
  const schoolId = actor.schoolId;
  const scope = await resolveTeacherAcademicScope(actor);
  if (scope.isManager) {
    const [classes, subjects] = await Promise.all([
      SchoolClass.find({ schoolId }).select("id name").lean(),
      Subject.find({ schoolId }).select("id name code").lean(),
    ]);
    return { scope, classes, subjects };
  }

  const assignments = await TeacherAssignment.find({
    schoolId,
    teacherId: scope.staffId,
    isActive: true,
  }).lean();
  const classIds = [...new Set(assignments.map((a) => a.classId).filter(Boolean))];
  const subjectIds = [...new Set(assignments.map((a) => a.subjectId).filter(Boolean))];
  const [classes, subjects] = await Promise.all([
    classIds.length ? SchoolClass.find({ schoolId, id: { $in: classIds } }).select("id name").lean() : Promise.resolve([]),
    subjectIds.length ? Subject.find({ schoolId, id: { $in: subjectIds } }).select("id name code").lean() : Promise.resolve([]),
  ]);
  return { scope, classes, subjects, assignmentCount: assignments.length };
}

export async function getStudentAssistantContext(actor) {
  const schoolId = actor.schoolId;
  const studentId = await resolveStudentSelfId(actor);
  const [student, enrolment, subjects] = await Promise.all([
    Student.findOne({ schoolId, id: studentId }).select("id fullName admissionNumber").lean(),
    StudentEnrolment.findOne({ schoolId, studentId, status: "active" }).lean(),
    Subject.find({ schoolId }).select("id name code").limit(30).lean(),
  ]);
  const cls = enrolment?.classId ? await SchoolClass.findOne({ schoolId, id: enrolment.classId }).select("name").lean() : null;
  return {
    studentId,
    studentName: student?.fullName || "Student",
    className: cls?.name || "",
    subjects: subjects.map((s) => s.name),
  };
}

export async function getParentAssistantContext(actor, requestedChildId = null) {
  const schoolId = actor.schoolId;
  const linkedIds = await resolveParentLinkedStudentIds(actor);
  if (!linkedIds.length) {
    return { children: [], selectedChild: null };
  }
  const targetId = requestedChildId && linkedIds.includes(requestedChildId) ? requestedChildId : linkedIds[0];
  const [childrenDocs, enrolments, attMarks, obligations, exams, homework, announcements] = await Promise.all([
    Student.find({ schoolId, id: { $in: linkedIds } }).select("id fullName admissionNumber").lean(),
    StudentEnrolment.find({ schoolId, studentId: targetId, status: "active" }).lean(),
    AttendanceMark.find({ schoolId, studentId: targetId }).sort({ attendanceDate: -1 }).limit(30).lean(),
    FeeObligation.find({ schoolId, studentId: targetId, status: { $in: ["pending", "partial", "overdue"] } }).select("netAmount paidAmount amount dueDate").lean(),
    ExamResult.find({ schoolId, studentId: targetId }).sort({ createdAt: -1 }).limit(10).lean(),
    AcademicSubmission.find({ schoolId, status: "published" }).sort({ createdAt: -1 }).limit(5).select("title subjectName dueDate").lean(),
    SchoolAnnouncement.find({ schoolId, status: "published" }).sort({ publishedAt: -1 }).limit(5).select("title publishedAt").lean(),
  ]);

  const present = attMarks.filter((m) => m.status === "present").length;
  const pendingFeeInr = round2(
    obligations.reduce((s, o) => s + Math.max(0, Number(o.netAmount ?? o.amount ?? 0) - Number(o.paidAmount ?? 0)) / 100, 0),
  );

  return {
    children: childrenDocs,
    selectedChild: {
      student: childrenDocs.find((c) => c.id === targetId) || null,
      classId: enrolments[0]?.classId || null,
      recentAttendance: { totalDays: attMarks.length, presentDays: present, absentDays: attMarks.length - present },
      pendingFeeInr,
      recentExams: exams.map((e) => ({ title: e.examName || e.title || "Exam", obtained: e.marksObtained, max: e.maximumMarks })),
      recentHomework: homework,
      announcements,
    },
  };
}
