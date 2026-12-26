import { getMongoDb, nextId } from "../config/db.js";
import {
  AcademicSession,
  AdmissionApplication,
  AppUser,
  AttendanceMark,
  AuditEvent,
  ClassRegister,
  ExamMark,
  ExamResult,
  ExamResultSubject,
  FeeGatewayOrder,
  FeeObligation,
  FeePayment,
  LeaveRequest,
  LessonMaterial,
  LessonPlan,
  LibraryCopy,
  LibraryLoan,
  LibraryTitle,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  StudentEnrolment,
  Subject,
  TeacherAttendance,
  TimetableEntry,
  TimetableSubstitution,
  TransportIncident,
  TransportMaintenance,
  TransportRequest,
  TransportSettings,
  TransportVehicle,
} from "../models/index.js";
import { buildTextPdf } from "../utils/simplePdf.js";

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDaysIso(isoDate, days) {
  const base = new Date(`${isoDate}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function isoWeekday(isoDate) {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day; // 1 = Mon .. 7 = Sun
}

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function formatInrFromPaise(paise) {
  const rupees = Number(paise || 0) / 100;
  return `INR ${rupees.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function buildPrincipalOverviewData(schoolId) {
  const today = todayIsoIST();
  const todayDow = isoWeekday(today);

  const sessions = await AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean();
  const currentSession = sessions.find((s) => s.isCurrent) ?? sessions[0] ?? null;
  const sessionId = currentSession?.id ?? null;
  const enrolmentFilter = sessionId
    ? { schoolId, academicSessionId: sessionId, status: "active" }
    : { schoolId, status: "active" };
  const feeSessionFilter = sessionId ? { schoolId, sessionId } : { schoolId };

  const [
    activeEnrolments,
    classes,
    sections,
    subjects,
    staffIdentities,
    appUsers,
    studentMarksToday,
    registersToday,
    teacherAttToday,
    pendingTeacherApprovals,
    pendingLeavesCount,
    recentPendingLeaves,
    approvedTeacherLeavesToday,
    timetableEntriesToday,
    activeSubstitutionsToday,
    pendingAdmissionsCount,
    recentPendingAdmissions,
    pendingChequesCount,
    pendingOnlineOrdersCount,
    feeObligations,
    confirmedPayments,
    totalExamsCount,
    openExamsCount,
    exams,
    examSubjects,
    examMarks,
    transportSettings,
    vehicles,
    openIncidents,
    pendingMaintenanceCount,
    pendingTransportRequestsCount,
    totalLibraryTitles,
    totalLibraryCopies,
    activeLibraryLoans,
  ] = await Promise.all([
    StudentEnrolment.find(enrolmentFilter).select("studentId classId sectionId").lean(),
    SchoolClass.find({ schoolId }).select("id name sortOrder").sort({ sortOrder: 1, name: 1 }).lean(),
    Section.find(sessionId ? { schoolId, academicSessionId: sessionId } : { schoolId }).select("id classId name sortOrder").sort({ sortOrder: 1, name: 1 }).lean(),
    Subject.find({ schoolId }).select("id name").lean(),
    StaffIdentity.find({ schoolId, isActive: true }).select("id appUserId employeeCode department").lean(),
    AppUser.find({ schoolId }).select("id fullName email isActive").lean(),
    AttendanceMark.find({ schoolId, schoolDate: today }).select("studentId sectionId mark").lean(),
    ClassRegister.find({ schoolId, schoolDate: today }).select("sectionId submittedAt").lean(),
    TeacherAttendance.find({ schoolId, date: today }).select("teacherId attendanceStatus approvalStatus").lean(),
    TeacherAttendance.countDocuments({ schoolId, approvalStatus: "pending" }),
    LeaveRequest.countDocuments({ schoolId, status: "pending" }),
    LeaveRequest.find({ schoolId, status: "pending" }).sort({ createdAt: -1 }).limit(8).lean(),
    LeaveRequest.find({
      schoolId,
      applicantType: "teacher",
      status: "approved",
      startDate: { $lte: today },
      endDate: { $gte: today },
    }).select("id applicantUserId applicantName startDate endDate leaveType").lean(),
    TimetableEntry.find({
      schoolId,
      ...(sessionId ? { sessionId } : {}),
      dayOfWeek: todayDow,
      isActive: true,
    }).select("id classId sectionId subjectId staffIdentityId startsAt endsAt").lean(),
    TimetableSubstitution.find({
      schoolId,
      substitutionDate: today,
      revokedAt: null,
    }).select("id timetableEntryId originalStaffIdentityId substituteStaffIdentityId").lean(),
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
    FeeObligation.find({ ...feeSessionFilter, status: { $in: ["pending", "paid"] } })
      .select("studentId amount dueDate status")
      .lean(),
    FeePayment.find({ ...feeSessionFilter, status: "confirmed" }).select("amount").lean(),
    ExamResult.countDocuments(sessionId ? { schoolId, sessionId } : { schoolId }),
    ExamResult.countDocuments({
      ...(sessionId ? { schoolId, sessionId } : { schoolId }),
      $or: [{ isWindowOpen: true }, { status: "draft" }],
    }),
    ExamResult.find(sessionId ? { schoolId, sessionId } : { schoolId })
      .sort({ resultDate: -1, createdAt: -1 })
      .limit(8)
      .select("id title examCode resultDate status isWindowOpen sessionId")
      .lean(),
    ExamResultSubject.find(sessionId ? { schoolId, sessionId } : { schoolId })
      .select("id resultId passingMarks maxMarks")
      .lean(),
    ExamMark.find({
      ...(sessionId ? { schoolId, sessionId } : { schoolId }),
      isDraft: false,
    }).select("resultId resultSubjectId studentId marksObtained isAbsent").lean(),
    TransportSettings.findOne({ schoolId }).select("documentExpiryAlertDays").lean(),
    TransportVehicle.find({ schoolId }).select("id vehicleNumber registrationNumber status insuranceExpiry fitnessExpiry permitExpiry pollutionExpiry").lean(),
    TransportIncident.find({ schoolId, status: { $in: ["open", "investigating"] } })
      .sort({ createdAt: -1 })
      .limit(10)
      .select("id incidentDate incidentType vehicleNumber routeName description status")
      .lean(),
    TransportMaintenance.countDocuments({ schoolId, status: { $nin: ["completed", "cancelled", "rejected"] } }),
    TransportRequest.countDocuments({ schoolId, status: { $in: ["submitted", "under_review"] } }),
    LibraryTitle.countDocuments({ schoolId }),
    LibraryCopy.countDocuments({ schoolId }),
    LibraryLoan.find({ schoolId, returnedAt: null }).select("id copyId studentId dueOn issuedAt").lean(),
  ]);

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
  const userMap = new Map(appUsers.map((u) => [u.id, u]));
  const staffById = new Map(staffIdentities.map((s) => [s.id, s]));
  const staffByUserId = new Map(staffIdentities.map((s) => [s.appUserId, s]));

  // --- 1. Accurate student attendance & unmarked sections ---
  const enrolledBySection = new Map();
  for (const enr of activeEnrolments) {
    enrolledBySection.set(enr.sectionId, (enrolledBySection.get(enr.sectionId) ?? 0) + 1);
  }
  const activeSections = sections.filter((s) => (enrolledBySection.get(s.id) ?? 0) > 0);
  const markedSectionIds = new Set([
    ...registersToday.map((r) => r.sectionId),
    ...studentMarksToday.map((m) => m.sectionId),
  ]);
  const unmarkedSections = activeSections
    .filter((s) => !markedSectionIds.has(s.id))
    .map((s) => ({
      sectionId: s.id,
      classId: s.classId,
      className: classMap.get(s.classId) || "Class",
      sectionName: s.name,
      enrolledCount: enrolledBySection.get(s.id) ?? 0,
    }))
    .sort((a, b) => a.className.localeCompare(b.className) || a.sectionName.localeCompare(b.sectionName));

  const studentPresent = studentMarksToday.filter((m) => m.mark === "present").length;
  const studentLate = studentMarksToday.filter((m) => m.mark === "late").length;
  const studentExcused = studentMarksToday.filter((m) => m.mark === "excused").length;
  const studentAbsent = studentMarksToday.filter((m) => m.mark === "absent").length;
  const studentMarkedTotal = studentPresent + studentLate + studentExcused + studentAbsent;
  const totalEnrolledStudents = activeEnrolments.length;
  const studentAttended = studentPresent + studentLate;
  const studentUnmarked = Math.max(0, totalEnrolledStudents - studentMarkedTotal);

  // --- 2. Accurate staff attendance ---
  const totalActiveStaff = staffIdentities.length;
  const staffPresent = teacherAttToday.filter((t) => t.attendanceStatus === "present").length;
  const staffHalfDay = teacherAttToday.filter((t) => t.attendanceStatus === "half_day").length;
  const staffAbsent = teacherAttToday.filter((t) => t.attendanceStatus === "absent").length;
  const staffOnLeave = teacherAttToday.filter((t) => t.attendanceStatus === "leave").length;
  const staffSubmitted = teacherAttToday.length;
  const staffUnmarked = Math.max(0, totalActiveStaff - staffSubmitted);
  const staffEffectivePresent = staffPresent + staffHalfDay * 0.5;
  const staffDenominator = totalActiveStaff || staffSubmitted;

  // --- 3. Fee target vs collection & defaulters ---
  let feeTargetPaise = 0;
  let feePendingPaise = 0;
  let feeOverduePaise = 0;
  const defaulterMap = new Map();
  for (const ob of feeObligations) {
    const amt = Number(ob.amount || 0);
    feeTargetPaise += amt;
    if (ob.status === "pending") {
      feePendingPaise += amt;
      if (ob.dueDate && ob.dueDate < today) {
        feeOverduePaise += amt;
        const entry = defaulterMap.get(ob.studentId) ?? {
          studentId: ob.studentId,
          overduePaise: 0,
          dueCount: 0,
          oldestDueDate: ob.dueDate,
        };
        entry.overduePaise += amt;
        entry.dueCount += 1;
        if (ob.dueDate < entry.oldestDueDate) entry.oldestDueDate = ob.dueDate;
        defaulterMap.set(ob.studentId, entry);
      }
    }
  }
  const feeCollectedPaise = confirmedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const feeCollectionRate = feeTargetPaise > 0 ? Math.round((feeCollectedPaise / feeTargetPaise) * 100) : null;
  const topDefaulterRows = [...defaulterMap.values()]
    .sort((a, b) => b.overduePaise - a.overduePaise)
    .slice(0, 5);

  // --- 4. Leave & substitution gaps today ---
  const onLeaveStaffIds = new Set();
  const leaveByStaffId = new Map();
  for (const leave of approvedTeacherLeavesToday) {
    const staff = staffByUserId.get(leave.applicantUserId);
    if (staff) {
      onLeaveStaffIds.add(staff.id);
      leaveByStaffId.set(staff.id, leave);
    }
  }
  const coveredEntryIds = new Set(activeSubstitutionsToday.map((s) => s.timetableEntryId));
  const affectedEntries = timetableEntriesToday.filter((entry) => onLeaveStaffIds.has(entry.staffIdentityId));
  const substitutionGaps = affectedEntries
    .filter((entry) => !coveredEntryIds.has(entry.id))
    .sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)))
    .map((entry) => {
      const staff = staffById.get(entry.staffIdentityId);
      const user = staff ? userMap.get(staff.appUserId) : null;
      const leave = leaveByStaffId.get(entry.staffIdentityId);
      return {
        entryId: entry.id,
        startsAt: entry.startsAt,
        endsAt: entry.endsAt,
        className: classMap.get(entry.classId) || "Class",
        sectionName: sectionMap.get(entry.sectionId)?.name || "",
        subjectName: subjectMap.get(entry.subjectId) || "Subject",
        teacherName: user?.fullName || leave?.applicantName || staff?.employeeCode || "Teacher",
        leaveId: leave?.id ?? null,
      };
    });

  // --- 5. Exam pass rates ---
  const examSubjectMap = new Map(examSubjects.map((s) => [s.id, s]));
  const marksByResult = new Map();
  for (const mark of examMarks) {
    const list = marksByResult.get(mark.resultId) ?? [];
    list.push(mark);
    marksByResult.set(mark.resultId, list);
  }
  const examItems = exams.map((exam) => {
    const marks = marksByResult.get(exam.id) ?? [];
    let passed = 0;
    let failed = 0;
    let absent = 0;
    let pctSum = 0;
    let scoredCount = 0;
    for (const mark of marks) {
      if (mark.isAbsent) {
        absent += 1;
        continue;
      }
      if (mark.marksObtained === null || mark.marksObtained === undefined) continue;
      const meta = examSubjectMap.get(mark.resultSubjectId);
      const passMark = Number(meta?.passingMarks ?? 33);
      const maxMark = Number(meta?.maxMarks ?? 100);
      scoredCount += 1;
      if (Number(mark.marksObtained) >= passMark) passed += 1;
      else failed += 1;
      if (maxMark > 0) pctSum += (Number(mark.marksObtained) / maxMark) * 100;
    }
    const appeared = passed + failed;
    return {
      ...exam,
      stats: {
        appeared,
        passed,
        failed,
        absent,
        passRate: appeared > 0 ? Math.round((passed / appeared) * 100) : null,
        averagePct: scoredCount > 0 ? Math.round(pctSum / scoredCount) : null,
      },
    };
  });
  const gradedExams = examItems.filter((e) => e.stats.passRate !== null);
  const overallPassRate = gradedExams.length
    ? Math.round(gradedExams.reduce((sum, e) => sum + e.stats.passRate, 0) / gradedExams.length)
    : null;

  // --- 6. Transport alerts ---
  const alertDays = Number(transportSettings?.documentExpiryAlertDays || 30);
  const alertUntil = addDaysIso(today, alertDays);
  const expiredVehicleDocs = [];
  const expiringVehicleDocs = [];
  for (const v of vehicles) {
    const checks = [
      ["Insurance", v.insuranceExpiry],
      ["Fitness", v.fitnessExpiry],
      ["Permit", v.permitExpiry],
      ["Pollution", v.pollutionExpiry],
    ];
    for (const [docName, expiry] of checks) {
      if (!expiry) continue;
      if (expiry < today) {
        expiredVehicleDocs.push({ vehicleId: v.id, vehicleNumber: v.vehicleNumber || v.registrationNumber, docName, expiryDate: expiry });
      } else if (expiry <= alertUntil) {
        expiringVehicleDocs.push({ vehicleId: v.id, vehicleNumber: v.vehicleNumber || v.registrationNumber, docName, expiryDate: expiry });
      }
    }
  }
  const emergencyCount = openIncidents.filter((i) => i.incidentType === "emergency").length;
  const underMaintenanceVehicles = vehicles.filter((v) => v.status === "under_maintenance").length;

  // --- 7. Library alerts ---
  const overdueLoans = activeLibraryLoans.filter((l) => l.dueOn && l.dueOn < today);
  const dueSoonUntil = addDaysIso(today, 3);
  const dueSoonCount = activeLibraryLoans.filter((l) => l.dueOn && l.dueOn >= today && l.dueOn <= dueSoonUntil).length;
  const topOverdueLoans = [...overdueLoans]
    .sort((a, b) => String(a.dueOn).localeCompare(String(b.dueOn)))
    .slice(0, 5);

  // --- Resolve names for leaves, defaulters, overdue library loans ---
  const leaveStudentIds = recentPendingLeaves
    .filter((l) => l.applicantType !== "teacher" && l.studentId)
    .map((l) => l.studentId);
  const defaulterStudentIds = topDefaulterRows.map((d) => d.studentId);
  const overdueStudentIds = topOverdueLoans.map((l) => l.studentId);
  const allStudentIds = [...new Set([...leaveStudentIds, ...defaulterStudentIds, ...overdueStudentIds].filter(Boolean))];
  const overdueCopyIds = [...new Set(topOverdueLoans.map((l) => l.copyId).filter(Boolean))];

  const [students, overdueCopies] = await Promise.all([
    allStudentIds.length ? Student.find({ schoolId, id: { $in: allStudentIds } }).select("id fullName admissionNumber").lean() : [],
    overdueCopyIds.length ? LibraryCopy.find({ schoolId, id: { $in: overdueCopyIds } }).select("id titleId accession").lean() : [],
  ]);
  const overdueTitleIds = [...new Set(overdueCopies.map((c) => c.titleId).filter(Boolean))];
  const overdueTitles = overdueTitleIds.length
    ? await LibraryTitle.find({ schoolId, id: { $in: overdueTitleIds } }).select("id title author").lean()
    : [];

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const copyMap = new Map(overdueCopies.map((c) => [c.id, c]));
  const titleMap = new Map(overdueTitles.map((t) => [t.id, t]));

  return {
    date: today,
    session: currentSession ? { id: currentSession.id, name: currentSession.name } : null,
    studentAttendance: {
      present: studentPresent,
      late: studentLate,
      excused: studentExcused,
      absent: studentAbsent,
      markedTotal: studentMarkedTotal,
      unmarked: studentUnmarked,
      total: totalEnrolledStudents,
      totalEnrolled: totalEnrolledStudents,
      markedSectionsCount: activeSections.length - unmarkedSections.length,
      totalSectionsCount: activeSections.length,
      percentage: totalEnrolledStudents > 0 ? Math.round((studentAttended / totalEnrolledStudents) * 100) : null,
      markedPercentage: studentMarkedTotal > 0 ? Math.round((studentAttended / studentMarkedTotal) * 100) : null,
      unmarkedSections,
    },
    staffAttendance: {
      present: staffPresent,
      halfDay: staffHalfDay,
      absent: staffAbsent,
      onLeave: staffOnLeave,
      submitted: staffSubmitted,
      unmarked: staffUnmarked,
      total: totalActiveStaff,
      pendingApprovals: pendingTeacherApprovals,
      percentage: staffDenominator > 0 ? Math.round((staffEffectivePresent / staffDenominator) * 100) : null,
    },
    pendingLeaves: {
      count: pendingLeavesCount,
      studentCount: recentPendingLeaves.filter((l) => l.applicantType !== "teacher").length,
      teacherCount: recentPendingLeaves.filter((l) => l.applicantType === "teacher").length,
      items: recentPendingLeaves.map((l) => {
        const isTeacherLeave = l.applicantType === "teacher" || !l.studentId;
        const staffName = l.applicantName || userMap.get(l.applicantUserId)?.fullName || "Staff member";
        const studentName = studentMap.get(l.studentId)?.fullName || `Student #${l.studentId}`;
        return {
          id: l.id,
          applicantType: isTeacherLeave ? "teacher" : "student",
          applicantName: isTeacherLeave ? staffName : studentName,
          studentName: isTeacherLeave ? staffName : studentName,
          className: isTeacherLeave ? "Staff" : (classMap.get(l.classId) || ""),
          sectionName: isTeacherLeave ? "" : (sectionMap.get(l.sectionId)?.name || ""),
          leaveType: l.leaveType,
          startDate: l.startDate,
          endDate: l.endDate,
          reason: l.reason,
        };
      }),
    },
    leaveSubstitutionGaps: {
      teachersOnLeaveToday: approvedTeacherLeavesToday.length,
      affectedPeriods: affectedEntries.length,
      coveredPeriods: affectedEntries.length - substitutionGaps.length,
      uncoveredPeriods: substitutionGaps.length,
      items: substitutionGaps.slice(0, 10),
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
    fees: {
      targetPaise: feeTargetPaise,
      collectedPaise: feeCollectedPaise,
      pendingPaise: feePendingPaise,
      overduePaise: feeOverduePaise,
      collectionRate: feeCollectionRate,
      defaultersCount: defaulterMap.size,
      topDefaulters: topDefaulterRows.map((d) => ({
        ...d,
        studentName: studentMap.get(d.studentId)?.fullName || `Student #${d.studentId}`,
        admissionNumber: studentMap.get(d.studentId)?.admissionNumber || "",
      })),
    },
    exams: {
      totalCount: totalExamsCount,
      openCount: openExamsCount,
      overallPassRate,
      items: examItems,
    },
    transportAlerts: {
      alertWindowDays: alertDays,
      totalVehicles: vehicles.length,
      underMaintenance: underMaintenanceVehicles,
      expiredDocsCount: expiredVehicleDocs.length,
      expiringDocsCount: expiringVehicleDocs.length,
      openIncidentsCount: openIncidents.length,
      emergencyCount,
      pendingMaintenanceCount,
      pendingRequestsCount: pendingTransportRequestsCount,
      expiredDocs: expiredVehicleDocs.slice(0, 5),
      expiringDocs: expiringVehicleDocs.slice(0, 5),
      recentIncidents: openIncidents.slice(0, 5),
    },
    libraryAlerts: {
      totalTitles: totalLibraryTitles,
      totalCopies: totalLibraryCopies,
      activeLoans: activeLibraryLoans.length,
      overdueCount: overdueLoans.length,
      dueSoonCount,
      overdueItems: topOverdueLoans.map((loan) => {
        const copy = copyMap.get(loan.copyId);
        const title = copy ? titleMap.get(copy.titleId) : null;
        const student = studentMap.get(loan.studentId);
        return {
          id: loan.id,
          accession: copy?.accession || loan.copyId,
          bookTitle: title?.title || "Book",
          studentName: student?.fullName || `Student #${loan.studentId}`,
          dueOn: loan.dueOn,
        };
      }),
    },
  };
}

export async function getPrincipalOverview(req, res) {
  const data = await buildPrincipalOverviewData(req.actor.schoolId);
  res.set("Cache-Control", "no-store").json(data);
}

export async function exportPrincipalExecutiveReport(req, res) {
  const { schoolId, appUserId } = req.actor;
  const format = String(req.query?.format ?? "csv").trim().toLowerCase() === "pdf" ? "pdf" : "csv";
  const data = await buildPrincipalOverviewData(schoolId);

  try {
    await AuditEvent.create({
      id: await nextId("audit_events"),
      schoolId,
      actorUserId: appUserId,
      action: "principal.executive_report_exported",
      targetType: "school",
      targetId: schoolId,
      metadata: { format, date: data.date },
      createdAt: new Date(),
    });
  } catch {
    // Non-blocking audit log
  }

  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (format === "pdf") {
    const lines = [
      `Principal Executive Brief (${data.date})`,
      `Session: ${data.session?.name || "All sessions"}`,
      "",
      `STUDENT ATTENDANCE`,
      `  Enrolled: ${data.studentAttendance.totalEnrolled} | Present: ${data.studentAttendance.present} | Late: ${data.studentAttendance.late} | Absent: ${data.studentAttendance.absent} | Excused: ${data.studentAttendance.excused} | Unmarked: ${data.studentAttendance.unmarked}`,
      `  Attendance Rate: ${data.studentAttendance.percentage ?? "N/A"}% (Marked sections: ${data.studentAttendance.markedSectionsCount}/${data.studentAttendance.totalSectionsCount})`,
      ...(data.studentAttendance.unmarkedSections.length
        ? [`  Unmarked: ${data.studentAttendance.unmarkedSections.slice(0, 6).map((s) => `${s.className}-${s.sectionName} (${s.enrolledCount})`).join(", ")}`]
        : [`  Unmarked: None - all sections submitted`]),
      "",
      `STAFF ATTENDANCE & COVERAGE`,
      `  Active Staff: ${data.staffAttendance.total} | Present: ${data.staffAttendance.present} | Half-day: ${data.staffAttendance.halfDay} | Absent/Leave: ${data.staffAttendance.absent + data.staffAttendance.onLeave} | Unmarked: ${data.staffAttendance.unmarked}`,
      `  Pending Approvals: ${data.staffAttendance.pendingApprovals} | Attendance Rate: ${data.staffAttendance.percentage ?? "N/A"}%`,
      `  Teachers on approved leave today: ${data.leaveSubstitutionGaps.teachersOnLeaveToday} | Uncovered periods: ${data.leaveSubstitutionGaps.uncoveredPeriods}/${data.leaveSubstitutionGaps.affectedPeriods}`,
      ...data.leaveSubstitutionGaps.items.slice(0, 5).map((g) => `    - ${g.startsAt}-${g.endsAt} ${g.className} ${g.sectionName} ${g.subjectName} (${g.teacherName})`),
      "",
      `FEES & REVENUE`,
      `  Target: ${formatInrFromPaise(data.fees.targetPaise)} | Collected: ${formatInrFromPaise(data.fees.collectedPaise)} (${data.fees.collectionRate ?? "N/A"}%)`,
      `  Pending: ${formatInrFromPaise(data.fees.pendingPaise)} | Overdue: ${formatInrFromPaise(data.fees.overduePaise)} | Defaulters: ${data.fees.defaultersCount}`,
      `  Pending Verifications: ${data.pendingFees.cheques} cheques, ${data.pendingFees.onlineOrders} online`,
      ...data.fees.topDefaulters.slice(0, 4).map((d) => `    - ${d.studentName} (${d.admissionNumber || d.studentId}): ${formatInrFromPaise(d.overduePaise)} overdue (${d.dueCount} dues)`),
      "",
      `EXAMS & PASS RATES`,
      `  Total Exams: ${data.exams.totalCount} | Open/Draft: ${data.exams.openCount} | Avg Pass Rate: ${data.exams.overallPassRate ?? "N/A"}%`,
      ...data.exams.items.slice(0, 5).map((e) => `    - ${e.title} (${e.status}): Pass ${e.stats.passRate ?? "N/A"}% | Avg ${e.stats.averagePct ?? "N/A"}% | Appeared ${e.stats.appeared}`),
      "",
      `TRANSPORT & LIBRARY ALERTS`,
      `  Transport: ${data.transportAlerts.expiredDocsCount} expired docs, ${data.transportAlerts.expiringDocsCount} expiring (${data.transportAlerts.alertWindowDays}d), ${data.transportAlerts.openIncidentsCount} open incidents (${data.transportAlerts.emergencyCount} emergency), ${data.transportAlerts.pendingMaintenanceCount} maintenance`,
      `  Library: ${data.libraryAlerts.activeLoans} active loans, ${data.libraryAlerts.overdueCount} overdue, ${data.libraryAlerts.dueSoonCount} due within 3d`,
      "",
      `ADMISSIONS & LEAVES QUEUE`,
      `  Pending Admissions: ${data.pendingAdmissions.count} | Pending Leave Requests: ${data.pendingLeaves.count}`,
    ];
    const pdf = buildTextPdf(lines);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="principal-executive-report-${data.date}.pdf"`);
    return res.status(200).send(pdf);
  }

  const rows = [
    ["Section", "Metric", "Value", "Details"],
    ["Overview", "Report Date", data.date, `Session: ${data.session?.name || "All"}`],
    ["Student Attendance", "Enrolled Students", data.studentAttendance.totalEnrolled, `Marked: ${data.studentAttendance.markedTotal}, Unmarked: ${data.studentAttendance.unmarked}`],
    ["Student Attendance", "Attendance Rate %", data.studentAttendance.percentage ?? "", `Present: ${data.studentAttendance.present}, Late: ${data.studentAttendance.late}, Absent: ${data.studentAttendance.absent}, Excused: ${data.studentAttendance.excused}`],
    ["Student Attendance", "Sections Marked", `${data.studentAttendance.markedSectionsCount}/${data.studentAttendance.totalSectionsCount}`, `Unmarked count: ${data.studentAttendance.unmarkedSections.length}`],
    ...data.studentAttendance.unmarkedSections.map((s) => ["Unmarked Section", `${s.className} - ${s.sectionName}`, s.enrolledCount, "Attendance not submitted"]),
    ["Staff Attendance", "Active Staff", data.staffAttendance.total, `Submitted: ${data.staffAttendance.submitted}, Unmarked: ${data.staffAttendance.unmarked}, Pending approvals: ${data.staffAttendance.pendingApprovals}`],
    ["Staff Attendance", "Attendance Rate %", data.staffAttendance.percentage ?? "", `Present: ${data.staffAttendance.present}, Half-day: ${data.staffAttendance.halfDay}, Absent: ${data.staffAttendance.absent}, Leave: ${data.staffAttendance.onLeave}`],
    ["Coverage", "Teachers On Leave Today", data.leaveSubstitutionGaps.teachersOnLeaveToday, `Affected periods: ${data.leaveSubstitutionGaps.affectedPeriods}, Uncovered: ${data.leaveSubstitutionGaps.uncoveredPeriods}`],
    ...data.leaveSubstitutionGaps.items.map((g) => ["Substitution Gap", `${g.className} ${g.sectionName} - ${g.subjectName}`, `${g.startsAt}-${g.endsAt}`, `Teacher on leave: ${g.teacherName}`]),
    ["Fees", "Target", formatInrFromPaise(data.fees.targetPaise), "Current session obligations"],
    ["Fees", "Collected", formatInrFromPaise(data.fees.collectedPaise), `Collection Rate: ${data.fees.collectionRate ?? ""}%`],
    ["Fees", "Overdue", formatInrFromPaise(data.fees.overduePaise), `Defaulters: ${data.fees.defaultersCount}`],
    ...data.fees.topDefaulters.map((d) => ["Top Defaulter", d.studentName, formatInrFromPaise(d.overduePaise), `${d.admissionNumber} · ${d.dueCount} dues · oldest ${d.oldestDueDate}`]),
    ["Admissions", "Pending Applications", data.pendingAdmissions.count, "Submitted / review / waitlisted"],
    ["Leaves", "Pending Requests", data.pendingLeaves.count, "Student & staff requests"],
    ["Exams", "Overall Avg Pass Rate %", data.exams.overallPassRate ?? "", `Total: ${data.exams.totalCount}, Open/Draft: ${data.exams.openCount}`],
    ...data.exams.items.map((e) => ["Exam", e.title, `${e.stats.passRate ?? ""}%`, `Status: ${e.status}, Appeared: ${e.stats.appeared}, Passed: ${e.stats.passed}, Failed: ${e.stats.failed}, Absent: ${e.stats.absent}, Avg: ${e.stats.averagePct ?? ""}%`]),
    ["Transport", "Expired Documents", data.transportAlerts.expiredDocsCount, `Expiring (${data.transportAlerts.alertWindowDays}d): ${data.transportAlerts.expiringDocsCount}`],
    ["Transport", "Open Incidents", data.transportAlerts.openIncidentsCount, `Emergencies: ${data.transportAlerts.emergencyCount}, Pending maintenance: ${data.transportAlerts.pendingMaintenanceCount}`],
    ["Library", "Overdue Loans", data.libraryAlerts.overdueCount, `Active loans: ${data.libraryAlerts.activeLoans}, Due in 3d: ${data.libraryAlerts.dueSoonCount}`],
    ...data.libraryAlerts.overdueItems.map((l) => ["Overdue Book", l.bookTitle, l.dueOn, `Borrower: ${l.studentName}, Accession: ${l.accession}`]),
  ];
  const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="principal-executive-report-${data.date}.csv"`);
  return res.status(200).send(csv);
}

export async function getPrincipalTeachingOversight(req, res) {
  const { schoolId } = req.actor;
  const typeFilter = ["homework", "assignment", "notice"].includes(String(req.query?.type))
    ? String(req.query.type)
    : null;
  const statusFilter = ["draft", "published"].includes(String(req.query?.status))
    ? String(req.query.status)
    : null;
  const query = String(req.query?.q ?? "").trim().toLowerCase();

  const db = await getMongoDb();
  const [rawPublications, lessonPlans, lessonMaterials, classes, sections, subjects, staff, users] = await Promise.all([
    db.collection("academic_publications")
      .find({ schoolId })
      .sort({ publicationDate: -1, updatedAt: -1 })
      .limit(200)
      .toArray(),
    LessonPlan.find({ schoolId }).sort({ lessonDate: -1, updatedAt: -1 }).limit(150).lean(),
    LessonMaterial.find({ schoolId }).select("id lessonPlanId title fileName isPublished").lean(),
    SchoolClass.find({ schoolId }).select("id name").lean(),
    Section.find({ schoolId }).select("id name").lean(),
    Subject.find({ schoolId }).select("id name").lean(),
    StaffIdentity.find({ schoolId }).select("id appUserId employeeCode").lean(),
    AppUser.find({ schoolId }).select("id fullName email").lean(),
  ]);

  const pubIds = rawPublications.map((p) => p.id).filter(Boolean);
  const submissionCounts = pubIds.length
    ? await db.collection("academic_submissions").aggregate([
        { $match: { schoolId, publicationId: { $in: pubIds } } },
        { $group: { _id: "$publicationId", total: { $sum: 1 }, graded: { $sum: { $cond: [{ $ne: ["$gradedAt", null] }, 1, 0] } } } },
      ]).toArray()
    : [];

  const subCountMap = new Map(submissionCounts.map((s) => [s._id, { total: s.total, graded: s.graded }]));
  const materialCountByPlan = new Map();
  for (const mat of lessonMaterials) {
    if (!mat.lessonPlanId) continue;
    materialCountByPlan.set(mat.lessonPlanId, (materialCountByPlan.get(mat.lessonPlanId) ?? 0) + 1);
  }

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const sectionMap = new Map(sections.map((s) => [s.id, s.name]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
  const userMap = new Map(users.map((u) => [u.id, u.fullName]));
  const staffUserMap = new Map(staff.map((s) => [s.id, userMap.get(s.appUserId) || s.employeeCode || "Teacher"]));

  const publications = rawPublications
    .map((p) => {
      const sub = subCountMap.get(p.id) ?? { total: 0, graded: 0 };
      const teacherName = userMap.get(p.ownerId) || "Teacher";
      const audienceLabel = p.audienceLabel || [
        classMap.get(p.classId),
        sectionMap.get(p.sectionId),
        subjectMap.get(p.subjectId),
      ].filter(Boolean).join(" · ");
      return {
        id: p.id,
        title: p.title,
        body: p.body || "",
        contentType: p.type || "assignment",
        audienceType: p.audienceType || "class",
        status: p.status || "draft",
        audienceLabel,
        className: classMap.get(p.classId) || "",
        sectionName: sectionMap.get(p.sectionId) || "",
        subjectName: subjectMap.get(p.subjectId) || "",
        teacherName,
        publicationDate: p.publicationDate || null,
        dueDate: p.dueDate || null,
        maxMarks: p.maxMarks ?? null,
        hasAttachment: Boolean(p.attachment),
        submissionCount: sub.total,
        gradedCount: sub.graded,
        updatedAt: p.updatedAt || null,
      };
    })
    .filter((p) => {
      if (typeFilter && p.contentType !== typeFilter) return false;
      if (statusFilter && p.status !== statusFilter) return false;
      if (query && !`${p.title} ${p.teacherName} ${p.audienceLabel}`.toLowerCase().includes(query)) return false;
      return true;
    });

  const plans = lessonPlans
    .map((plan) => ({
      id: plan.id,
      title: plan.title,
      summary: plan.summary || "",
      lessonDate: plan.lessonDate,
      version: plan.version || 1,
      className: classMap.get(plan.classId) || "",
      sectionName: sectionMap.get(plan.sectionId) || "",
      subjectName: subjectMap.get(plan.subjectId) || "",
      teacherName: staffUserMap.get(plan.staffIdentityId) || "Teacher",
      materialCount: materialCountByPlan.get(plan.id) ?? 0,
      updatedAt: plan.updatedAt || null,
    }))
    .filter((p) => !query || `${p.title} ${p.teacherName} ${p.className} ${p.sectionName} ${p.subjectName}`.toLowerCase().includes(query));

  res.set("Cache-Control", "no-store").json({
    summary: {
      homework: rawPublications.filter((p) => p.type === "homework").length,
      assignments: rawPublications.filter((p) => p.type === "assignment").length,
      notices: rawPublications.filter((p) => p.type === "notice").length,
      published: rawPublications.filter((p) => p.status === "published").length,
      drafts: rawPublications.filter((p) => p.status !== "published").length,
      lessonPlans: lessonPlans.length,
    },
    publications,
    lessonPlans: plans,
  });
}
