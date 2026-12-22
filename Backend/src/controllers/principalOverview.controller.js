import {
  AcademicSession,
  AdmissionApplication,
  AttendanceMark,
  ExamResult,
  FeeGatewayOrder,
  FeePayment,
  LeaveRequest,
  SchoolClass,
  Section,
  Student,
  TeacherAttendance,
} from "../models/index.js";

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function getPrincipalOverview(req, res) {
  const { schoolId } = req.actor;
  const today = todayIsoIST();

  const [
    sessions,
    studentMarksToday,
    teacherAttToday,
    pendingTeacherApprovals,
    pendingLeavesCount,
    recentPendingLeaves,
    pendingAdmissionsCount,
    recentPendingAdmissions,
    pendingChequesCount,
    pendingOnlineOrdersCount,
    exams,
  ] = await Promise.all([
    AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean(),
    AttendanceMark.find({ schoolId, schoolDate: today }).select("mark").lean(),
    TeacherAttendance.find({ schoolId, date: today }).select("attendanceStatus approvalStatus").lean(),
    TeacherAttendance.countDocuments({ schoolId, approvalStatus: "pending" }),
    LeaveRequest.countDocuments({ schoolId, status: "pending" }),
    LeaveRequest.find({ schoolId, status: "pending" }).sort({ createdAt: -1 }).limit(5).lean(),
    AdmissionApplication.countDocuments({
      schoolId,
      status: { $in: ["submitted", "under_review", "documents_pending", "waitlisted", "test_scheduled"] },
    }),
    AdmissionApplication.find({
      schoolId,
      status: { $in: ["submitted", "under_review", "documents_pending", "waitlisted", "test_scheduled"] },
    })
      .sort({ submittedAt: -1 })
      .limit(5)
      .select("id applicationReference studentName applyingClass status submittedAt")
      .lean(),
    FeePayment.countDocuments({ schoolId, status: "pending-clearance" }),
    FeeGatewayOrder.countDocuments({ schoolId, status: { $in: ["pending"] } }),
    ExamResult.find({ schoolId })
      .sort({ resultDate: 1, createdAt: -1 })
      .limit(6)
      .select("id title examCode resultDate status isWindowOpen sessionId")
      .lean(),
  ]);

  const currentSession = sessions.find((s) => s.isCurrent) ?? sessions[0] ?? null;

  const studentPresent = studentMarksToday.filter((m) => m.mark === "present" || m.mark === "late").length;
  const studentAbsent = studentMarksToday.filter((m) => m.mark === "absent").length;
  const studentTotal = studentPresent + studentAbsent;

  const staffPresent = teacherAttToday.filter((t) => t.attendanceStatus === "present" || t.attendanceStatus === "half_day").length;
  const staffAbsent = teacherAttToday.filter((t) => t.attendanceStatus === "absent" || t.attendanceStatus === "leave").length;
  const staffTotal = teacherAttToday.length;

  const leaveStudentIds = [...new Set(recentPendingLeaves.map((l) => l.studentId))];
  const leaveClassIds = [...new Set(recentPendingLeaves.map((l) => l.classId))];
  const leaveSectionIds = [...new Set(recentPendingLeaves.map((l) => l.sectionId))];

  const [students, classes, sections] = await Promise.all([
    leaveStudentIds.length ? Student.find({ schoolId, id: { $in: leaveStudentIds } }).select("id fullName").lean() : [],
    leaveClassIds.length ? SchoolClass.find({ schoolId, id: { $in: leaveClassIds } }).select("id name").lean() : [],
    leaveSectionIds.length ? Section.find({ schoolId, id: { $in: leaveSectionIds } }).select("id name").lean() : [],
  ]);

  const studentMap = new Map(students.map((s) => [s.id, s.fullName]));
  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const sectionMap = new Map(sections.map((s) => [s.id, s.name]));

  res.set("Cache-Control", "no-store").json({
    date: today,
    session: currentSession ? { id: currentSession.id, name: currentSession.name } : null,
    studentAttendance: {
      present: studentPresent,
      absent: studentAbsent,
      total: studentTotal,
      percentage: studentTotal > 0 ? Math.round((studentPresent / studentTotal) * 100) : null,
    },
    staffAttendance: {
      present: staffPresent,
      absent: staffAbsent,
      total: staffTotal,
      pendingApprovals: pendingTeacherApprovals,
      percentage: staffTotal > 0 ? Math.round((staffPresent / staffTotal) * 100) : null,
    },
    pendingLeaves: {
      count: pendingLeavesCount,
      items: recentPendingLeaves.map((l) => ({
        id: l.id,
        studentName: studentMap.get(l.studentId) || `Student #${l.studentId}`,
        className: classMap.get(l.classId) || "",
        sectionName: sectionMap.get(l.sectionId) || "",
        startDate: l.startDate,
        endDate: l.endDate,
        reason: l.reason,
      })),
    },
    pendingAdmissions: {
      count: pendingAdmissionsCount,
      items: recentPendingAdmissions,
    },
    pendingFees: {
      cheques: pendingChequesCount,
      onlineOrders: pendingOnlineOrdersCount,
      total: pendingChequesCount + pendingOnlineOrdersCount,
    },
    exams: {
      openCount: exams.filter((e) => e.isWindowOpen || e.status === "draft").length,
      items: exams,
    },
  });
}
