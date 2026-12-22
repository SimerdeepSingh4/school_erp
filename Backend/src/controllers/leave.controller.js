import crypto from "node:crypto";
import { nextId } from "../config/db.js";
import { downloadObject, uploadObject } from "../integrations/storage.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AcademicSession,
  LeaveRequest,
  SchoolClass,
  Section,
  StaffIdentity,
  Student,
  TeacherAssignment,
} from "../models/index.js";
import { resolveCurrentStudentForSubject } from "./attendance.controller.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LEAVE_TYPES = new Set(["medical", "family", "personal", "other"]);

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function countLeaveDays(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  return Math.floor((end - start) / 86_400_000) + 1;
}
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_ATTACHMENT_BYTES = 1_048_576; // 1 MB (safe within 2 MB JSON body limit)

function sanitizeFileName(raw) {
  const base = String(raw ?? "document")
    .split(/[/\\]/)
    .pop()
    .replace(/[\r\n"]/g, "")
    .trim();
  return (base || "document").slice(0, 160);
}

function parseAttachmentPayload(attachment) {
  if (!attachment) return null;
  if (typeof attachment !== "object") {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid document attachment.");
  }
  const contentType = typeof attachment.contentType === "string" ? attachment.contentType.trim().toLowerCase() : "";
  if (!ALLOWED_ATTACHMENT_TYPES.has(contentType)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Only PDF, JPG, PNG, or WebP documents are allowed.",
      [{ field: "attachment", message: "Upload a PDF, JPG, PNG, or WebP file." }],
    );
  }
  const rawBase64 = typeof attachment.contentBase64 === "string" ? attachment.contentBase64.trim() : "";
  if (!rawBase64) {
    throw new AppError(400, "VALIDATION_ERROR", "Attachment file content is missing.");
  }
  const cleaned = rawBase64.includes(",") ? rawBase64.split(",").pop() : rawBase64;
  const bytes = Buffer.from(cleaned, "base64");
  if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Supporting document must be between 1 byte and 1 MB.",
      [{ field: "attachment", message: "Maximum file size is 1 MB." }],
    );
  }
  return {
    fileName: sanitizeFileName(attachment.fileName),
    contentType,
    bytes,
  };
}

function validateDate(raw, fieldName) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!DATE_PATTERN.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `${fieldName} must be in YYYY-MM-DD format.`, [
      { field: fieldName, message: "Use YYYY-MM-DD format." },
    ]);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, "VALIDATION_ERROR", `${fieldName} is not a valid calendar date.`, [
      { field: fieldName, message: "Enter a valid calendar date." },
    ]);
  }
  return value;
}

function serializeLeave(doc, maps = {}) {
  const student = maps.students?.get(doc.studentId);
  const cls = maps.classes?.get(doc.classId);
  const section = maps.sections?.get(doc.sectionId);
  const session = maps.sessions?.get(doc.sessionId);
  return {
    id: doc.id,
    applicantType: doc.applicantType || "student",
    applicantName: doc.applicantName || null,
    studentId: doc.studentId,
    studentName: student?.fullName ?? null,
    admissionNumber: student?.admissionNumber ?? null,
    sessionId: doc.sessionId,
    sessionName: session?.name ?? null,
    classId: doc.classId,
    className: cls?.name ?? null,
    sectionId: doc.sectionId,
    sectionName: section?.name ?? null,
    startDate: doc.startDate,
    endDate: doc.endDate,
    leaveType: doc.leaveType || "personal",
    reason: doc.reason,
    status: doc.status,
    decisionNote: doc.decisionNote || "",
    reviewedByName: doc.reviewedByName ?? null,
    reviewedByRole: doc.reviewedByRole ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    attachment: doc.attachmentObjectKey
      ? {
          fileName: doc.attachmentFileName || "document",
          contentType: doc.attachmentContentType || "application/octet-stream",
          sizeBytes: doc.attachmentSizeBytes ?? null,
        }
      : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function listTeacherLeaveRequests(req, res) {
  const rows = await LeaveRequest.find({ schoolId: req.actor.schoolId, applicantType: "teacher", applicantUserId: req.actor.appUserId })
    .sort({ createdAt: -1, id: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ leaves: rows.map((row) => serializeLeave(row)) });
}

export async function createTeacherLeaveRequest(req, res) {
  const { schoolId, appUserId, fullName } = req.actor;
  const startDate = validateDate(req.body?.startDate, "startDate");
  const endDate = validateDate(req.body?.endDate, "endDate");
  if (endDate < startDate) throw new AppError(400, "VALIDATION_ERROR", "End date cannot be before start date.", [{ field: "endDate", message: "End date must be on or after start date." }]);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!reason || reason.length > 1000) throw new AppError(400, "VALIDATION_ERROR", "Enter a reason of 1 to 1000 characters.", [{ field: "reason", message: "A reason of 1 to 1000 characters is required." }]);
  const id = await nextId("leave_requests");
  const now = new Date();
  const [created] = await LeaveRequest.create([{ id, schoolId, studentId: null, sessionId: null, classId: null, sectionId: null,
    applicantType: "teacher", applicantUserId: appUserId, applicantName: fullName || "Teacher", startDate, endDate, reason,
    status: "pending", decisionNote: "", createdAt: now, updatedAt: now }]);
  return res.status(201).json({ leave: serializeLeave(created.toObject()) });
}

export async function listTeacherLeaveInbox(req, res) {
  const rows = await LeaveRequest.find({ schoolId: req.actor.schoolId, applicantType: "teacher" }).sort({ createdAt: -1, id: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ leaves: rows.map((row) => serializeLeave(row)) });
}

async function getTeacherSectionIds(schoolId, appUserId) {
  const staff = await StaffIdentity.findOne({
    schoolId,
    appUserId,
    isActive: true,
  }).lean();
  if (!staff) return [];

  const assignments = await TeacherAssignment.find({
    schoolId,
    staffIdentityId: staff.id,
    isActive: true,
  }).lean();

  return [...new Set(assignments.map((a) => a.sectionId).filter(Boolean))];
}

export async function listStudentLeaves(req, res) {
  const resolved = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!resolved) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_REQUIRED",
      "An activated student account with a current placement is required.",
    );
  }

  const rows = await LeaveRequest.find({
    schoolId: resolved.access.schoolId,
    studentId: resolved.student.id,
  })
    .sort({ createdAt: -1, id: -1 })
    .lean();

  res.set("Cache-Control", "no-store").json({
    student: {
      id: resolved.student.id,
      fullName: resolved.student.fullName,
      admissionNumber: resolved.student.admissionNumber,
      className: resolved.cls?.name ?? null,
      sectionName: resolved.section?.name ?? null,
      sessionName: resolved.session?.name ?? null,
    },
    leaves: rows.map((row) =>
      serializeLeave(row, {
        classes: new Map([[resolved.cls?.id, resolved.cls]]),
        sections: new Map([[resolved.section?.id, resolved.section]]),
        sessions: new Map([[resolved.session?.id, resolved.session]]),
      }),
    ),
  });
}

export async function createStudentLeave(req, res) {
  const resolved = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!resolved) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_REQUIRED",
      "An activated student account with a current placement is required.",
    );
  }

  const startDate = validateDate(req.body?.startDate, "startDate");
  const endDate = validateDate(req.body?.endDate, "endDate");
  if (endDate < startDate) {
    throw new AppError(400, "VALIDATION_ERROR", "End date cannot be before start date.", [
      { field: "endDate", message: "End date must be on or after start date." },
    ]);
  }
  if (startDate < todayIsoIST()) {
    throw new AppError(400, "VALIDATION_ERROR", "Start date cannot be in the past.", [
      { field: "startDate", message: "Select today or a future date." },
    ]);
  }

  const leaveType = LEAVE_TYPES.has(req.body?.leaveType) ? req.body.leaveType : "personal";
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!reason || reason.length < 5) {
    throw new AppError(400, "VALIDATION_ERROR", "Please provide a clear reason (at least 5 characters).", [
      { field: "reason", message: "Enter at least 5 characters." },
    ]);
  }
  if (reason.length > 1000) {
    throw new AppError(400, "VALIDATION_ERROR", "Reason must be 1000 characters or fewer.", [
      { field: "reason", message: "Maximum 1000 characters." },
    ]);
  }

  const overlapping = await LeaveRequest.findOne({
    schoolId: resolved.access.schoolId,
    studentId: resolved.student.id,
    status: { $in: ["pending", "approved"] },
    startDate: { $lte: endDate },
    endDate: { $gte: startDate },
  }).lean();
  if (overlapping) {
    throw new AppError(
      409,
      "LEAVE_OVERLAP",
      `You already have a ${overlapping.status} leave from ${overlapping.startDate} to ${overlapping.endDate}.`,
    );
  }

  const now = new Date();
  const id = await nextId("leave_requests");
  const parsedAttachment = parseAttachmentPayload(req.body?.attachment);
  const days = countLeaveDays(startDate, endDate);
  if (leaveType === "medical" && days >= 3 && !parsedAttachment) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "A medical certificate is required for medical leave of 3 or more days.",
      [{ field: "attachment", message: "Upload a medical certificate (PDF/JPG/PNG/WebP)." }],
    );
  }
  let attachmentObjectKey = null;

  if (parsedAttachment) {
    attachmentObjectKey = `schools/${resolved.access.schoolId}/leaves/${id}-${crypto.randomUUID()}`;
    await uploadObject(attachmentObjectKey, parsedAttachment.bytes, {
      contentType: parsedAttachment.contentType,
    });
  }

  const [created] = await LeaveRequest.create([
    {
      id,
      schoolId: resolved.access.schoolId,
      studentId: resolved.student.id,
      sessionId: resolved.placement.sessionId,
      classId: resolved.placement.classId,
      sectionId: resolved.placement.sectionId,
      startDate,
      endDate,
      leaveType,
      reason,
      status: "pending",
      decisionNote: "",
      attachmentObjectKey,
      attachmentFileName: parsedAttachment?.fileName ?? null,
      attachmentContentType: parsedAttachment?.contentType ?? null,
      attachmentSizeBytes: parsedAttachment?.bytes.length ?? null,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  res.status(201).json({
    leave: serializeLeave(created.toObject(), {
      students: new Map([[resolved.student.id, resolved.student]]),
      classes: new Map([[resolved.cls?.id, resolved.cls]]),
      sections: new Map([[resolved.section?.id, resolved.section]]),
      sessions: new Map([[resolved.session?.id, resolved.session]]),
    }),
  });
}

export async function listLeaveRequests(req, res) {
  const { schoolId, appUserId, roles } = req.actor;
  const isPrincipal = roles.includes("principal");

  const filter = { schoolId, applicantType: { $ne: "teacher" } };
  const statusFilter = typeof req.query?.status === "string" ? req.query.status.trim() : "";
  if (["pending", "approved", "rejected"].includes(statusFilter)) {
    filter.status = statusFilter;
  }

  const sessionFilter = typeof req.query?.sessionId === "string" ? req.query.sessionId.trim() : "";
  if (sessionFilter) filter.sessionId = sessionFilter;

  const classFilter = typeof req.query?.classId === "string" ? req.query.classId.trim() : "";
  if (classFilter) filter.classId = classFilter;

  const sectionFilter = typeof req.query?.sectionId === "string" ? req.query.sectionId.trim() : "";

  if (!isPrincipal) {
    const allowedSectionIds = await getTeacherSectionIds(schoolId, appUserId);
    if (!allowedSectionIds.length) {
      return res.set("Cache-Control", "no-store").json({ leaves: [], classes: [], sections: [] });
    }
    if (sectionFilter && !allowedSectionIds.includes(sectionFilter)) {
      throw new AppError(403, "FORBIDDEN", "You do not have access to leave requests for this section.");
    }
    filter.sectionId = sectionFilter || { $in: allowedSectionIds };
  } else if (sectionFilter) {
    filter.sectionId = sectionFilter;
  }

  const rows = await LeaveRequest.find(filter).sort({ createdAt: -1, id: -1 }).lean();

  const studentIds = [...new Set(rows.map((r) => r.studentId))];
  const classIds = [...new Set(rows.map((r) => r.classId))];
  const sectionIds = [...new Set(rows.map((r) => r.sectionId))];
  const sessionIds = [...new Set(rows.map((r) => r.sessionId))];

  const [students, classes, sections, sessions] = await Promise.all([
    studentIds.length ? Student.find({ schoolId, id: { $in: studentIds } }).lean() : [],
    classIds.length ? SchoolClass.find({ schoolId, id: { $in: classIds } }).lean() : [],
    sectionIds.length ? Section.find({ schoolId, id: { $in: sectionIds } }).lean() : [],
    sessionIds.length ? AcademicSession.find({ schoolId, id: { $in: sessionIds } }).lean() : [],
  ]);

  const maps = {
    students: new Map(students.map((s) => [s.id, s])),
    classes: new Map(classes.map((c) => [c.id, c])),
    sections: new Map(sections.map((s) => [s.id, s])),
    sessions: new Map(sessions.map((s) => [s.id, s])),
  };

  return res.set("Cache-Control", "no-store").json({
    leaves: rows.map((row) => serializeLeave(row, maps)),
    classes: classes.map((c) => ({ id: c.id, name: c.name })),
    sections: sections.map((s) => ({ id: s.id, name: s.name, classId: s.classId })),
  });
}

export async function reviewLeaveRequest(req, res) {
  const { schoolId, appUserId, fullName, roles } = req.actor;
  const isPrincipal = roles.includes("principal");
  const leaveId = String(req.params.leaveId ?? "").trim();

  const nextStatus = typeof req.body?.status === "string" ? req.body.status.trim() : "";
  if (!["approved", "rejected"].includes(nextStatus)) {
    throw new AppError(400, "VALIDATION_ERROR", "Status must be either approved or rejected.", [
      { field: "status", message: "Choose approved or rejected." },
    ]);
  }

  const decisionNote = typeof req.body?.decisionNote === "string" ? req.body.decisionNote.trim() : "";
  if (decisionNote.length > 500) {
    throw new AppError(400, "VALIDATION_ERROR", "Note must be 500 characters or fewer.", [
      { field: "decisionNote", message: "Maximum 500 characters." },
    ]);
  }

  const existing = await LeaveRequest.findOne({ schoolId, id: leaveId }).lean();
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Leave request not found.");
  }

  if ((existing.applicantType || "student") === "teacher" && !isPrincipal) {
    throw new AppError(403, "FORBIDDEN", "Only a principal can review a teacher leave request.");
  }

  if (!isPrincipal) {
    const allowedSectionIds = await getTeacherSectionIds(schoolId, appUserId);
    if (!allowedSectionIds.includes(existing.sectionId)) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to review this leave request.");
    }
  }

  const now = new Date();
  const updated = await LeaveRequest.findOneAndUpdate(
    { schoolId, id: leaveId },
    {
      $set: {
        status: nextStatus,
        decisionNote,
        reviewedByUserId: appUserId,
        reviewedByName: fullName || (isPrincipal ? "Principal" : "Teacher"),
        reviewedByRole: isPrincipal ? "principal" : "teacher",
        reviewedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  ).lean();

  const [student, cls, section, session] = await Promise.all([
    Student.findOne({ schoolId, id: updated.studentId }).lean(),
    SchoolClass.findOne({ schoolId, id: updated.classId }).lean(),
    Section.findOne({ schoolId, id: updated.sectionId }).lean(),
    AcademicSession.findOne({ schoolId, id: updated.sessionId }).lean(),
  ]);

  return res.status(200).json({
    leave: serializeLeave(updated, {
      students: new Map([[student?.id, student]]),
      classes: new Map([[cls?.id, cls]]),
      sections: new Map([[section?.id, section]]),
      sessions: new Map([[session?.id, session]]),
    }),
  });
}

async function sendLeaveAttachment(res, leave) {
  if (!leave?.attachmentObjectKey) {
    throw new AppError(404, "NOT_FOUND", "No document attached to this leave request.");
  }
  const { bytes } = await downloadObject(leave.attachmentObjectKey);
  const fileName = sanitizeFileName(leave.attachmentFileName || "document");
  res.setHeader("Content-Type", leave.attachmentContentType || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(bytes);
}

export async function downloadStudentLeaveAttachment(req, res) {
  const resolved = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!resolved) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_REQUIRED",
      "An activated student account with a current placement is required.",
    );
  }
  const leaveId = String(req.params.leaveId ?? "").trim();
  const leave = await LeaveRequest.findOne({
    schoolId: resolved.access.schoolId,
    studentId: resolved.student.id,
    id: leaveId,
  }).lean();
  if (!leave) {
    throw new AppError(404, "NOT_FOUND", "Leave request not found.");
  }
  await sendLeaveAttachment(res, leave);
}

export async function downloadLeaveAttachment(req, res) {
  const { schoolId, appUserId, roles } = req.actor;
  const isPrincipal = roles.includes("principal");
  const leaveId = String(req.params.leaveId ?? "").trim();

  const leave = await LeaveRequest.findOne({ schoolId, id: leaveId }).lean();
  if (!leave) {
    throw new AppError(404, "NOT_FOUND", "Leave request not found.");
  }

  if ((leave.applicantType || "student") === "teacher" && !isPrincipal) {
    throw new AppError(403, "FORBIDDEN", "Only a principal can access teacher leave documents.");
  }

  if (!isPrincipal) {
    const allowedSectionIds = await getTeacherSectionIds(schoolId, appUserId);
    if (!allowedSectionIds.includes(leave.sectionId)) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to download this document.");
    }
  }

  await sendLeaveAttachment(res, leave);
}

export async function cancelStudentLeave(req, res) {
  const resolved = await resolveCurrentStudentForSubject(req.identity.subject);
  if (!resolved) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_REQUIRED",
      "An activated student account with a current placement is required.",
    );
  }
  const leaveId = String(req.params.leaveId ?? "").trim();
  const existing = await LeaveRequest.findOne({
    schoolId: resolved.access.schoolId,
    studentId: resolved.student.id,
    id: leaveId,
  }).lean();
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Leave request not found.");
  }
  if (existing.status !== "pending") {
    throw new AppError(409, "INVALID_STATUS", "Only pending leave requests can be cancelled.");
  }

  const updated = await LeaveRequest.findOneAndUpdate(
    { schoolId: resolved.access.schoolId, studentId: resolved.student.id, id: leaveId, status: "pending" },
    { $set: { status: "cancelled", updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();

  res.status(200).json({
    leave: serializeLeave(updated, {
      students: new Map([[resolved.student.id, resolved.student]]),
      classes: new Map([[resolved.cls?.id, resolved.cls]]),
      sections: new Map([[resolved.section?.id, resolved.section]]),
      sessions: new Map([[resolved.session?.id, resolved.session]]),
    }),
  });
}
