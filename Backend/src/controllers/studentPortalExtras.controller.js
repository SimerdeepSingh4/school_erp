import bcrypt from "bcrypt";
import config from "../config/config.js";
import { nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  AuditEvent,
  AuthCredential,
  ExamResult,
  FeeObligation,
  GuardianLink,
  LeaveRequest,
  SchoolAnnouncement,
  SchoolCalendarEvent,
} from "../models/index.js";
import { resolveCurrentStudentForSubject } from "./attendance.controller.js";
import { assertValidPassword } from "./auth.controller.js";
import { deriveExamRangeEvents } from "../modules/exams/calendarSync.js";

export async function getStudentProfile(req, res) {
  const resolved = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!resolved) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_REQUIRED",
      "An activated student account with a current placement is required.",
    );
  }

  const { access, student, enrolment, placement, school, session, cls, section } = resolved;
  const [credential, guardianLinks] = await Promise.all([
    AuthCredential.findOne({ subject: req.identity.subject }).select("email emailVerified").lean(),
    GuardianLink.find({ schoolId: access.schoolId, studentId: student.id, revokedAt: null }).lean(),
  ]);

  const guardianUserIds = guardianLinks.map((g) => g.appUserId).filter(Boolean);
  const guardianUsers = guardianUserIds.length
    ? await AppUser.find({ schoolId: access.schoolId, id: { $in: guardianUserIds } })
        .select("id fullName email")
        .lean()
    : [];
  const guardianUserMap = new Map(guardianUsers.map((u) => [u.id, u]));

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
        const u = guardianUserMap.get(link.appUserId);
        return {
          id: link.id,
          name: u?.fullName ?? "Guardian",
          email: u?.email ?? null,
          relationship: link.relationship ?? "Guardian",
          isVerified: Boolean(link.isVerified),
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

  const resolved = await resolveCurrentStudentForSubject(req.identity.subject);
  if (resolved) {
    try {
      await AuditEvent.create({
        id: await nextId("audit_events"),
        schoolId: resolved.access.schoolId,
        actorUserId: resolved.student.id,
        eventType: "student.password_changed",
        entityType: "student",
        entityId: resolved.student.id,
        payload: {},
        createdAt: new Date(),
      });
    } catch {
      // Non-blocking audit
    }
  }

  res.status(200).json({ updated: true });
}

export async function getStudentCalendar(req, res) {
  const resolved = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!resolved) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_REQUIRED",
      "An activated student account with a current placement is required.",
    );
  }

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
  const resolved = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!resolved) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_REQUIRED",
      "An activated student account with a current placement is required.",
    );
  }

  const { access, student, placement } = resolved;
  const [leaves, obligations, results, announcements] = await Promise.all([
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
    ExamResult.find({
      schoolId: access.schoolId,
      sessionId: placement.sessionId,
      status: "released",
    })
      .sort({ releasedAt: -1 })
      .limit(5)
      .select("id title examCode releasedAt")
      .lean(),
    SchoolAnnouncement.find({
      schoolId: access.schoolId,
      $or: [
        { audience: { $in: ["all", "students"] } },
        { audience: "class", classId: placement.classId },
      ],
    })
      .sort({ publishedAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const notifications = [
    ...leaves.map((l) => ({
      id: `leave-${l.id}`,
      type: "leave",
      title: `Leave request ${l.status}`,
      message: `${l.startDate}${l.endDate !== l.startDate ? ` to ${l.endDate}` : ""}${l.decisionNote ? ` · ${l.decisionNote}` : ""}`,
      timestamp: l.reviewedAt || l.updatedAt || l.createdAt,
      targetTab: "leave",
      tone: l.status === "approved" ? "success" : "error",
    })),
    ...obligations.map((o) => ({
      id: `fee-${o.id}`,
      type: "fee",
      title: `Fee due: ${o.installmentName || o.feeHeadName || "Installment"}`,
      message: `Amount: ₹${((Number(o.amount) || 0) / 100).toFixed(2)} · Due ${o.dueDate}`,
      timestamp: o.updatedAt || o.createdAt || new Date(),
      targetTab: "fees",
      tone: "warning",
    })),
    ...results.map((r) => ({
      id: `result-${r.id}`,
      type: "result",
      title: `Result published: ${r.title}`,
      message: `${r.examCode} report card is now available.`,
      timestamp: r.releasedAt || new Date(),
      targetTab: "results",
      tone: "success",
    })),
    ...announcements.map((a) => ({
      id: `ann-${a.id}`,
      type: "announcement",
      title: a.title,
      message: a.body,
      timestamp: a.publishedAt,
      targetTab: "notices",
      tone: a.priority === "urgent" ? "error" : a.priority === "important" ? "warning" : "info",
    })),
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  res.set("Cache-Control", "no-store").json({ notifications });
}
