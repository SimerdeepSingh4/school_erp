import {
  AttendanceMark,
  FeeObligation,
  FeePayment,
  LeaveRequest,
  NotificationRead,
  ScholarshipAward,
  SchoolAnnouncement,
  StudentAccess,
} from "../models/index.js";
import { AppError } from "../middleware/requestContext.js";
import {
  getActiveGuardianLinksForSubject,
  resolveSchoolToday,
  resolveStudentContext,
} from "../utils/portalScope.js";

const RECENT_LEAVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_MARK_READ_IDS = 100;

export async function getParentChildren(req, res) {
  const subject = req.identity?.subject;
  const today = resolveSchoolToday();
  const links = await getActiveGuardianLinksForSubject(subject, today);

  if (links.length === 0) {
    throw new AppError(
      403,
      "PARENT_ACCESS_REQUIRED",
      "An activated parent account with at least one linked child is required.",
    );
  }

  const recentCutoff = new Date(Date.now() - RECENT_LEAVE_WINDOW_MS);

  const children = await Promise.all(
    links.map(async (link) => {
      const context = await resolveStudentContext(link.schoolId, link.studentId);
      if (!context) return null;

      const { student, enrolment, placement, session, cls, section } = context;

      const [todayMark, recentLeaves, announcements, pendingObligations, readDocs] =
        await Promise.all([
          AttendanceMark.findOne({
            schoolId: link.schoolId,
            studentId: student.id,
            schoolDate: today,
          })
            .select("mark note updatedAt")
            .lean(),
          LeaveRequest.find({
            schoolId: link.schoolId,
            studentId: student.id,
            status: { $in: ["approved", "rejected"] },
            $or: [
              { reviewedAt: { $gte: recentCutoff } },
              { updatedAt: { $gte: recentCutoff } },
            ],
          })
            .sort({ reviewedAt: -1, updatedAt: -1 })
            .limit(10)
            .select("id status startDate endDate decisionNote reviewedAt updatedAt")
            .lean(),
          SchoolAnnouncement.find({
            schoolId: link.schoolId,
            $and: [
              {
                $or: [
                  { audience: { $in: ["all", "students", "parents"] } },
                  { audience: "class", classId: placement.classId },
                ],
              },
              {
                $or: [{ expiresOn: null }, { expiresOn: { $gte: today } }],
              },
            ],
          })
            .sort({ publishedAt: -1 })
            .limit(20)
            .select("id title priority publishedAt")
            .lean(),
          FeeObligation.find({
            schoolId: link.schoolId,
            studentId: student.id,
            status: "pending",
          })
            .select("amount dueDate")
            .lean(),
          NotificationRead.find({
            schoolId: link.schoolId,
            authSubject: subject,
            studentId: student.id,
          })
            .select("notificationId")
            .lean(),
        ]);

      const readSet = new Set(readDocs.map((d) => d.notificationId));

      const unreadAnnouncements = announcements.filter(
        (ann) => !readSet.has(`ann-${ann.id}`),
      );
      const unreadUrgentAnnouncements = unreadAnnouncements.filter(
        (ann) => ann.priority === "urgent",
      );
      const unreadLeaveUpdates = recentLeaves.filter(
        (leave) => !readSet.has(`leave-${leave.id}`),
      );

      const absentToday = todayMark?.mark === "absent";
      const hasUnreadNotices = unreadAnnouncements.length > 0;
      const hasRecentLeaveUpdate = unreadLeaveUpdates.length > 0;

      // Overdue fees are intentionally excluded from child highlights.
      const reasons = [];
      if (absentToday) {
        reasons.push("Marked absent today");
      }
      if (unreadUrgentAnnouncements.length > 0) {
        reasons.push(
          unreadUrgentAnnouncements.length === 1
            ? "1 urgent notice"
            : `${unreadUrgentAnnouncements.length} urgent notices`,
        );
      } else if (unreadAnnouncements.length > 0) {
        reasons.push(
          unreadAnnouncements.length === 1
            ? "1 unread notice"
            : `${unreadAnnouncements.length} unread notices`,
        );
      }
      if (unreadLeaveUpdates.length > 0) {
        const latest = unreadLeaveUpdates[0];
        reasons.push(
          unreadLeaveUpdates.length === 1
            ? `Leave ${latest.status}`
            : `${unreadLeaveUpdates.length} leave updates`,
        );
      }

      const pendingFeeTotal = pendingObligations.reduce(
        (sum, ob) => sum + (Number(ob.amount) || 0),
        0,
      );

      return {
        studentId: student.id,
        enrolmentId: enrolment.id,
        placementId: placement.id,
        fullName: student.fullName,
        admissionNumber: student.admissionNumber,
        relationship: link.relationship,
        accessScope: link.accessScope,
        session: session ? { id: session.id, name: session.name } : null,
        className: cls?.name ?? null,
        sectionName: section?.name ?? null,
        todayAttendance: todayMark
          ? { date: today, mark: todayMark.mark, note: todayMark.note ?? "" }
          : { date: today, mark: null, note: "" },
        pendingFeeTotal,
        unreadNoticeCount: unreadAnnouncements.length,
        unreadLeaveUpdateCount: unreadLeaveUpdates.length,
        latestLeaveUpdate: unreadLeaveUpdates[0]
          ? {
              id: unreadLeaveUpdates[0].id,
              notificationId: `leave-${unreadLeaveUpdates[0].id}`,
              status: unreadLeaveUpdates[0].status,
              startDate: unreadLeaveUpdates[0].startDate,
              endDate: unreadLeaveUpdates[0].endDate,
              decisionNote: unreadLeaveUpdates[0].decisionNote ?? "",
              reviewedAt:
                unreadLeaveUpdates[0].reviewedAt ?? unreadLeaveUpdates[0].updatedAt,
            }
          : null,
        highlight: {
          isHighlighted: absentToday || hasUnreadNotices || hasRecentLeaveUpdate,
          absentToday,
          hasUnreadNotices,
          hasUrgentNotice: unreadUrgentAnnouncements.length > 0,
          hasRecentLeaveUpdate,
          reasons,
        },
      };
    }),
  );

  const activeChildren = children.filter(Boolean);
  const highlightedCount = activeChildren.filter((c) => c.highlight.isHighlighted).length;

  res.set("Cache-Control", "no-store").json({
    date: today,
    totalChildren: activeChildren.length,
    highlightedCount,
    children: activeChildren,
  });
}

export async function getParentFees(req, res) {
  const subject = req.identity?.subject;
  const today = resolveSchoolToday();
  const links = await getActiveGuardianLinksForSubject(subject, today);

  if (links.length === 0) {
    throw new AppError(
      403,
      "PARENT_ACCESS_REQUIRED",
      "An activated parent account with at least one linked child is required.",
    );
  }

  let totalPending = 0;
  let totalPaid = 0;

  const groupedChildren = await Promise.all(
    links.map(async (link) => {
      const context = await resolveStudentContext(link.schoolId, link.studentId);
      if (!context) return null;

      const { student, session, cls, section } = context;

      const [obligations, payments, scholarships] = await Promise.all([
        FeeObligation.find({
          schoolId: link.schoolId,
          studentId: student.id,
          status: { $in: ["pending", "paid", "waived"] },
        })
          .sort({ dueDate: 1, createdAt: 1 })
          .lean(),
        FeePayment.find({
          schoolId: link.schoolId,
          studentId: student.id,
          status: { $in: ["confirmed", "pending-clearance"] },
        })
          .sort({ createdAt: -1 })
          .lean(),
        ScholarshipAward.find({
          schoolId: link.schoolId,
          studentId: student.id,
          sessionId: { $in: [session?.id || "", ""] },
          status: { $in: ["active", "renewed"] },
        })
          .sort({ validTo: 1, createdAt: -1 })
          .lean(),
      ]);

      const pendingTotal = obligations
        .filter((ob) => ob.status === "pending")
        .reduce((sum, ob) => sum + (Number(ob.amount) || 0), 0);
      const paidTotal = payments
        .filter((p) => p.status === "confirmed")
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

      totalPending += pendingTotal;
      totalPaid += paidTotal;

      return {
        studentId: student.id,
        fullName: student.fullName,
        admissionNumber: student.admissionNumber,
        className: cls?.name ?? null,
        sectionName: section?.name ?? null,
        sessionName: session?.name ?? null,
        scholarships: scholarships.map((award) => ({
          id: award.id,
          tierName: award.tierName,
          tierType: award.tierType,
          discountType: award.discountType,
          discountValue: award.discountValue,
          annualAwardAmount: award.annualAwardAmount,
          sponsorName: award.sponsorName,
          status: award.status,
          validFrom: award.validFrom,
          validTo: award.validTo,
        })),
        pendingTotal,
        paidTotal,
        obligations: obligations.map((ob) => ({
          id: ob.id,
          feeHeadName: ob.feeHeadName,
          installmentName: ob.installmentName,
          frequency: ob.frequency,
          amount: ob.amount,
          concession: ob.concession ?? 0,
          dueDate: ob.dueDate,
          status: ob.status,
          paidAt: ob.paidAt ?? null,
          isOverdue: ob.status === "pending" && Boolean(ob.dueDate) && ob.dueDate < today,
        })),
        payments: payments.map((p) => ({
          id: p.id,
          obligationId: p.obligationId,
          amount: p.amount,
          method: p.method,
          status: p.status,
          paymentDate: p.paymentDate,
          receiptNumber: p.receiptNumber,
          createdAt: p.createdAt,
        })),
      };
    }),
  );

  const activeChildren = groupedChildren.filter(Boolean);

  res.set("Cache-Control", "no-store").json({
    familySummary: {
      childCount: activeChildren.length,
      totalPending,
      totalPaid,
    },
    children: activeChildren,
  });
}

export async function markParentNotificationsRead(req, res) {
  const subject = req.identity?.subject;
  const studentId =
    typeof req.body?.studentId === "string" ? req.body.studentId.trim() : "";
  const rawIds = req.body?.notificationIds;

  if (!studentId) {
    throw new AppError(400, "VALIDATION_ERROR", "studentId is required.", [
      { field: "studentId", message: "Must be a non-empty string." },
    ]);
  }
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "notificationIds must be a non-empty array.",
      [{ field: "notificationIds", message: "Provide at least one notification ID." }],
    );
  }
  if (rawIds.length > MAX_MARK_READ_IDS) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `At most ${MAX_MARK_READ_IDS} notificationIds can be marked at once.`,
    );
  }

  const notificationIds = [
    ...new Set(
      rawIds
        .map((id) => (typeof id === "string" ? id.trim() : ""))
        .filter((id) => id.length > 0),
    ),
  ];

  if (notificationIds.length === 0) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "notificationIds must contain at least one valid string ID.",
    );
  }

  const links = await getActiveGuardianLinksForSubject(subject);
  const matchingLink = links.find((link) => link.studentId === studentId);
  let schoolId = matchingLink?.schoolId ?? null;
  if (!schoolId && subject) {
    const studentAccess = await StudentAccess.findOne({
      authSubject: subject,
      studentId,
      revokedAt: null,
    })
      .select("schoolId")
      .lean();
    schoolId = studentAccess?.schoolId ?? null;
  }
  if (!schoolId) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_DENIED",
      "You do not have access to this student.",
    );
  }

  const now = new Date();
  await NotificationRead.bulkWrite(
    notificationIds.map((notificationId) => ({
      updateOne: {
        filter: {
          schoolId,
          authSubject: subject,
          studentId,
          notificationId,
        },
        update: {
          $setOnInsert: {
            schoolId,
            authSubject: subject,
            studentId,
            notificationId,
            readAt: now,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  res.status(200).json({
    updated: true,
    studentId,
    markedCount: notificationIds.length,
  });
}
