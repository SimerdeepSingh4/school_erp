import bcrypt from "bcrypt";
import config from "../config/config.js";
import { nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  AuditEvent,
  AuthCredential,
  ExamResult,
  ExamResultSubject,
  FeeObligation,
  GuardianLink,
  LeaveRequest,
  NotificationRead,
  SchoolAnnouncement,
  SchoolCalendarEvent,
} from "../models/index.js";
import { resolvePortalStudentScope } from "../utils/portalScope.js";
import { assertValidPassword } from "./auth.controller.js";
import { deriveExamRangeEvents } from "../modules/exams/calendarSync.js";

export async function getStudentProfile(req, res) {
  const resolved = await resolvePortalStudentScope(req);

  const { access, student, enrolment, placement, school, session, cls, section } = resolved;
  const [credential, guardianLinks] = await Promise.all([
    AuthCredential.findOne({ subject: req.identity.subject }).select("email emailVerified").lean(),
    GuardianLink.find({ schoolId: access.schoolId, studentId: student.id, revokedAt: null }).lean(),
  ]);

  const guardianSubjects = [...new Set(guardianLinks.map((g) => g.authSubject).filter(Boolean))];
  const guardianEmails = [...new Set(guardianLinks.map((g) => g.email?.toLowerCase().trim()).filter(Boolean))];
  const guardianOr = [];
  if (guardianSubjects.length) guardianOr.push({ neonAuthUserId: { $in: guardianSubjects } });
  if (guardianEmails.length) guardianOr.push({ email: { $in: guardianEmails } });
  const guardianUsers = guardianOr.length
    ? await AppUser.find({ schoolId: access.schoolId, $or: guardianOr })
        .select("id neonAuthUserId fullName email")
        .lean()
    : [];
  const guardianBySubject = new Map(
    guardianUsers.filter((u) => u.neonAuthUserId).map((u) => [u.neonAuthUserId, u]),
  );
  const guardianByEmail = new Map(
    guardianUsers.filter((u) => u.email).map((u) => [u.email.toLowerCase().trim(), u]),
  );

  res.set("Cache-Control", "no-store").json({
    profile: {
      id: student.id,
      fullName: student.fullName,
      admissionNumber: student.admissionNumber,
      dateOfBirth: student.dateOfBirth ?? null,
      gender: student.gender ?? null,
      email: credential?.email ?? req.identity.email ?? null,
      school: school?.name ?? null,
      session: session?.name ?? null,
      className: cls?.name ?? null,
      sectionName: section?.name ?? null,
      enrolledAt: enrolment?.enrolledAt ?? null,
      placementStartsOn: placement?.startsOn ?? null,
      status: enrolment?.status ?? "active",
      guardians: guardianLinks.map((link) => {
        const normalizedEmail = link.email?.toLowerCase().trim() ?? null;
        const u =
          (link.authSubject ? guardianBySubject.get(link.authSubject) : null) ??
          (normalizedEmail ? guardianByEmail.get(normalizedEmail) : null);
        return {
          id: link.id,
          name: u?.fullName ?? "Guardian",
          email: u?.email ?? normalizedEmail,
          relationship: link.relationship ?? "Guardian",
          isVerified: Boolean(link.verifiedAt || link.activatedAt),
        };
      }),
    },
  });
}

export async function changeStudentPassword(req, res) {
  const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
  const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

  if (!currentPassword) {
    throw new AppError(400, "VALIDATION_ERROR", "Current password is required.");
  }
  assertValidPassword(newPassword);

  const resolved = await resolvePortalStudentScope(req);
  if (resolved.isParent) {
    throw new AppError(403, "FORBIDDEN", "Parents cannot change a student's password from the child portal.");
  }

  const cred = await AuthCredential.findOne({ subject: req.identity.subject });
  if (!cred) {
    throw new AppError(404, "ACCOUNT_NOT_FOUND", "Account credentials not found.");
  }

  const ok = await bcrypt.compare(currentPassword, cred.passwordHash);
  if (!ok) {
    throw new AppError(400, "INVALID_PASSWORD", "Current password is incorrect.");
  }

  cred.passwordHash = await bcrypt.hash(newPassword, config.BCRYPT_COST);
  cred.updatedAt = new Date();
  await cred.save();

  try {
    await AuditEvent.create({
      id: await nextId("audit_events"),
      schoolId: resolved.access.schoolId,
      actorUserId: resolved.student.id,
      action: "student.password_changed",
      targetType: "student",
      targetId: resolved.student.id,
      metadata: {},
      createdAt: new Date(),
    });
  } catch {
    // Non-blocking audit
  }

  res.status(200).json({ updated: true });
}

export async function getStudentCalendar(req, res) {
  const resolved = await resolvePortalStudentScope(req);

  const { access, placement } = resolved;
  const [storedEvents, publishedExams] = await Promise.all([
    SchoolCalendarEvent.find({
      schoolId: access.schoolId,
      sessionId: placement.sessionId,
      visibleToStudents: true,
      $or: [{ sectionId: null }, { sectionId: placement.sectionId }],
    })
      .sort({ eventDate: 1, startsAt: 1 })
      .lean(),
    ExamResult.find({
      schoolId: access.schoolId,
      sessionId: placement.sessionId,
      "publishedSheet.0": { $exists: true },
    })
      .select("+publishedSheet")
      .lean(),
  ]);

  const examEvents = deriveExamRangeEvents(publishedExams, { sectionId: placement.sectionId });
  const events = [
    ...storedEvents.map((e) => ({
      id: e.id,
      title: e.title,
      kind: e.kind,
      eventDate: e.eventDate,
      endDate: e.endDate ?? null,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      description: e.description ?? "",
    })),
    ...examEvents,
  ].sort((a, b) => (a.eventDate || "").localeCompare(b.eventDate || "") || (a.startsAt || "").localeCompare(b.startsAt || ""));

  res.set("Cache-Control", "no-store").json({ events });
}

export async function getStudentNotifications(req, res) {
  const resolved = await resolvePortalStudentScope(req);

  const { access, student, placement } = resolved;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const relevantResultIds = await ExamResultSubject.distinct("resultId", {
    schoolId: access.schoolId,
    sessionId: placement.sessionId,
    classId: placement.classId,
    sectionId: placement.sectionId,
  });
  const allowedAudiences = resolved.isParent ? ["all", "students", "parents"] : ["all", "students"];

  const [leaves, obligations, results, announcements, readDocs] = await Promise.all([
    LeaveRequest.find({
      schoolId: access.schoolId,
      studentId: student.id,
      status: { $in: ["approved", "rejected"] },
    })
      .sort({ updatedAt: -1 })
      .limit(10)
      .lean(),
    FeeObligation.find({
      schoolId: access.schoolId,
      studentId: student.id,
      status: "pending",
    })
      .sort({ dueDate: 1 })
      .limit(10)
      .lean(),
    relevantResultIds.length
      ? ExamResult.find({
          schoolId: access.schoolId,
          id: { $in: relevantResultIds },
          sessionId: placement.sessionId,
          status: "released",
        })
          .sort({ releasedAt: -1 })
          .limit(5)
          .select("id title examCode releasedAt")
          .lean()
      : Promise.resolve([]),
    SchoolAnnouncement.find({
      schoolId: access.schoolId,
      $and: [
        {
          $or: [
            { audience: { $in: allowedAudiences } },
            { audience: "class", classId: placement.classId },
          ],
        },
        { $or: [{ expiresOn: null }, { expiresOn: "" }, { expiresOn: { $gte: today } }] },
      ],
    })
      .sort({ publishedAt: -1 })
      .limit(10)
      .lean(),
    NotificationRead.find({
      schoolId: access.schoolId,
      authSubject: req.identity.subject,
      studentId: student.id,
    })
      .select("notificationId")
      .lean(),
  ]);

  const readSet = new Set(readDocs.map((d) => d.notificationId));

  const notifications = [
    ...leaves.map((l) => ({
      id: `leave-${l.id}`,
      type: "leave",
      title: `Leave request ${l.status}`,
      message: `${l.startDate}${l.endDate !== l.startDate ? ` to ${l.endDate}` : ""}${l.decisionNote ? ` · ${l.decisionNote}` : ""}`,
      timestamp: l.reviewedAt || l.updatedAt || l.createdAt,
      targetTab: "leave",
      tone: l.status === "approved" ? "success" : "error",
      isRead: readSet.has(`leave-${l.id}`),
    })),
    ...obligations.map((o) => ({
      id: `fee-${o.id}`,
      type: "fee",
      title: `Fee due: ${o.installmentName || o.feeHeadName || "Installment"}`,
      message: `Amount: ₹${((Number(o.amount) || 0) / 100).toFixed(2)} · Due ${o.dueDate}`,
      timestamp: o.updatedAt || o.createdAt || new Date(),
      targetTab: "fees",
      tone: "warning",
      isRead: readSet.has(`fee-${o.id}`),
    })),
    ...results.map((r) => ({
      id: `result-${r.id}`,
      type: "result",
      title: `Result published: ${r.title}`,
      message: `${r.examCode} report card is now available.`,
      timestamp: r.releasedAt || new Date(),
      targetTab: "results",
      tone: "success",
      isRead: readSet.has(`result-${r.id}`),
    })),
    ...announcements.map((a) => ({
      id: `ann-${a.id}`,
      type: "announcement",
      title: a.title,
      message: a.body,
      timestamp: a.publishedAt,
      targetTab: "notices",
      tone: a.priority === "urgent" ? "error" : a.priority === "important" ? "warning" : "info",
      isRead: readSet.has(`ann-${a.id}`),
    })),
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  res.set("Cache-Control", "no-store").json({ notifications, studentId: student.id });
}
