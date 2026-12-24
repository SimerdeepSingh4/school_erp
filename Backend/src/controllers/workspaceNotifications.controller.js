import { connectMongo } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  ExamResult,
  LeaveRequest,
  SchoolAnnouncement,
  StaffIdentity,
  TeacherAttendance,
  TimetableSubstitution,
  WorkspaceNotificationRead,
} from "../models/index.js";

const STAFF_ROLES = new Set([
  "admin", "principal", "teacher", "class_teacher", "subject_teacher", "examination_controller", "accounts", "hr", "admissions", "registrar", "librarian",
]);
const MAX_MARK_READ = 100;
const schoolToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function item(id, type, title, message, timestamp, target, tone = "info") {
  return { id, type, title, message, timestamp, target, tone };
}

export async function listWorkspaceNotifications(req, res) {
  const { schoolId, appUserId, roles } = req.actor;
  const roleSet = new Set(roles);
  if (![...roleSet].some((role) => STAFF_ROLES.has(role))) {
    throw new AppError(403, "FORBIDDEN", "Staff notifications are not available for this account.");
  }

  const staff = roleSet.has("teacher")
    ? await StaffIdentity.findOne({ schoolId, appUserId, isActive: true }).select("id").lean()
    : null;
  const db = await connectMongo();
  const today = schoolToday();
  const queries = [
    SchoolAnnouncement.find({
      schoolId,
      audience: { $in: roleSet.has("teacher") && !roleSet.has("admin") && !roleSet.has("principal")
        ? ["all", "staff", "teachers"]
        : ["all", "staff"] },
    }).sort({ publishedAt: -1 }).limit(10).lean(),
    ExamResult.find({ schoolId, status: "released" })
      .sort({ releasedAt: -1 }).limit(10).select("id title examCode releasedAt").lean(),
    db.collection("academic_publications").find({
      schoolId,
      status: "published",
      type: { $in: ["assignment", "homework"] },
      dueDate: { $gte: today },
      ...(roleSet.has("teacher") && !roleSet.has("admin") && !roleSet.has("principal")
        ? { ownerId: appUserId }
        : {}),
    }).project({ id: 1, title: 1, dueDate: 1, updatedAt: 1 }).sort({ dueDate: 1 }).limit(10).toArray(),
    TimetableSubstitution.find({
      schoolId,
      substitutionDate: { $gte: today },
      revokedAt: null,
      ...(staff ? { substituteStaffIdentityId: staff.id } : {}),
    }).sort({ substitutionDate: 1, startsAt: 1 }).limit(10).lean(),
  ];

  if (roleSet.has("principal") || roleSet.has("admin")) {
    queries.push(
      LeaveRequest.find({ schoolId, status: "pending" }).sort({ createdAt: -1 }).limit(10).lean(),
      TeacherAttendance.find({ schoolId, approvalStatus: "pending" }).sort({ submittedAt: -1 }).limit(10).lean(),
    );
  } else {
    queries.push(
      LeaveRequest.find({
        schoolId,
        applicantType: "teacher",
        applicantUserId: appUserId,
        status: { $in: ["approved", "rejected"] },
      }).sort({ updatedAt: -1 }).limit(10).lean(),
      TeacherAttendance.find({
        schoolId,
        ...(staff ? { teacherId: staff.id } : { teacherId: "__none__" }),
        approvalStatus: { $in: ["approved", "rejected"] },
        teacherRemarks: { $ne: "" },
      }).sort({ updatedAt: -1 }).limit(10).lean(),
    );
  }

  const [announcements, results, homework, substitutions, leaves, attendance] = await Promise.all(queries);
  const notifications = [
    ...announcements.map((a) => item(
      `announcement-${a.id}`, "announcement", a.title, a.body, a.publishedAt,
      "announcements", a.priority === "urgent" ? "error" : a.priority === "important" ? "warning" : "info",
    )),
    ...results.map((r) => item(
      `result-${r.id}`, "result", `Result published: ${r.title}`,
      `${r.examCode} is now available.`, r.releasedAt, "results", "success",
    )),
    ...homework.map((work) => item(
      `homework-${work.id}`, "deadline", `Homework due: ${work.title}`,
      `Due ${work.dueDate}.`, work.dueDate || work.updatedAt, "academic-content", "warning",
    )),
    ...substitutions.map((substitution) => item(
      `substitution-${substitution.id}`, "timetable", "Timetable change",
      `Substitution on ${substitution.substitutionDate} from ${substitution.startsAt} to ${substitution.endsAt}.`,
      substitution.createdAt, "timetable", "info",
    )),
    ...leaves.map((leave) => item(
      `leave-${leave.id}`, "approval", `Leave request ${leave.status === "pending" ? "needs review" : leave.status}`,
      `${leave.startDate} to ${leave.endDate}${leave.decisionNote ? ` · ${leave.decisionNote}` : ""}`,
      leave.reviewedAt || leave.updatedAt || leave.createdAt, "leaves",
      leave.status === "rejected" ? "error" : leave.status === "approved" ? "success" : "warning",
    )),
    ...attendance.map((row) => item(
      `teacher-attendance-${row.id}`, "attendance", `Staff attendance ${row.approvalStatus}`,
      `${row.date}${row.principalRemarks ? ` · ${row.principalRemarks}` : ""}`,
      row.approvedAt || row.rejectedAt || row.updatedAt || row.submittedAt, "teacher-attendance",
      row.approvalStatus === "rejected" ? "error" : row.approvalStatus === "approved" ? "success" : "warning",
    )),
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 30);

  const reads = await WorkspaceNotificationRead.find({
    schoolId,
    appUserId,
    notificationId: { $in: notifications.map((notification) => notification.id) },
  }).select("notificationId").lean();
  const readSet = new Set(reads.map((read) => read.notificationId));

  res.set("Cache-Control", "no-store").json({
    notifications: notifications.map((notification) => ({ ...notification, isRead: readSet.has(notification.id) })),
  });
}

export async function markWorkspaceNotificationsRead(req, res) {
  const ids = Array.isArray(req.body?.notificationIds)
    ? [...new Set(req.body.notificationIds.map((id) => String(id).trim()).filter(Boolean))]
    : [];
  if (!ids.length || ids.length > MAX_MARK_READ) {
    throw new AppError(400, "VALIDATION_ERROR", `Provide between 1 and ${MAX_MARK_READ} notification IDs.`);
  }

  const now = new Date();
  await WorkspaceNotificationRead.bulkWrite(ids.map((notificationId) => ({
    updateOne: {
      filter: { schoolId: req.actor.schoolId, appUserId: req.actor.appUserId, notificationId },
      update: { $set: { readAt: now } },
      upsert: true,
    },
  })));
  res.json({ markedCount: ids.length });
}
