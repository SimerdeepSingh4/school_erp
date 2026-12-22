import crypto from "node:crypto";
import { nextId } from "../config/db.js";
import { downloadObject, uploadObject } from "../integrations/storage.js";
import { AppError } from "../middleware/requestContext.js";
import { compareSchoolClasses } from "../utils/schoolClassOrder.js";
import {
  AcademicSession,
  AdmissionApplication,
  AdmissionInquiry,
  AdmissionIntake,
  SchoolClass,
  Section,
  StudentPlacement,
} from "../models/index.js";

const DEFAULT_DOCUMENTS = [
  { id: "birth_certificate", name: "Birth Certificate", required: true },
  { id: "transfer_certificate", name: "Transfer Certificate (TC)", required: false },
  { id: "id_proof", name: "Aadhaar / ID Proof", required: true },
  { id: "photo", name: "Passport Size Photo", required: true },
  { id: "previous_report_card", name: "Previous Report Card", required: false },
];

const INQUIRY_SOURCES = new Set(["walk_in", "phone", "website", "referral", "other"]);
const INQUIRY_STATUSES = new Set(["new", "contacted", "visit_scheduled", "applied", "lost"]);
const DOC_STATUSES = new Set(["pending", "submitted", "verified", "rejected"]);
const ALLOWED_DOC_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_DOC_BYTES = 1_048_576;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeFileName(raw) {
  const base = String(raw ?? "document")
    .split(/[/\\]/)
    .pop()
    .replace(/[\r\n"]/g, "")
    .trim();
  return (base || "document").slice(0, 160);
}

function parseDocAttachment(attachment) {
  if (!attachment) return null;
  if (typeof attachment !== "object") {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid document attachment.");
  }
  const contentType = String(attachment.contentType ?? "").trim().toLowerCase();
  if (!ALLOWED_DOC_TYPES.has(contentType)) {
    throw new AppError(400, "VALIDATION_ERROR", "Only PDF, JPG, PNG, or WebP files are allowed.");
  }
  const rawBase64 = String(attachment.contentBase64 ?? "").trim();
  if (!rawBase64) {
    throw new AppError(400, "VALIDATION_ERROR", "Attachment file content is missing.");
  }
  const cleaned = rawBase64.includes(",") ? rawBase64.split(",").pop() : rawBase64;
  const bytes = Buffer.from(cleaned, "base64");
  if (!bytes.length || bytes.length > MAX_DOC_BYTES) {
    throw new AppError(400, "VALIDATION_ERROR", "Document must be between 1 byte and 1 MB.");
  }
  return {
    fileName: sanitizeFileName(attachment.fileName),
    contentType,
    bytes,
  };
}

function slugId(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48) || "doc";
}

function buildDefaultChecklist(intake) {
  const extra = String(intake?.requiredDocuments ?? "")
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (!extra.length) {
    return DEFAULT_DOCUMENTS.map((d) => ({
      ...d,
      status: "pending",
      fileObjectKey: null,
      fileName: null,
      contentType: null,
      sizeBytes: null,
      note: "",
      verifiedByName: null,
      verifiedAt: null,
      updatedAt: new Date(),
    }));
  }

  return extra.map((name) => ({
    id: slugId(name),
    name,
    required: true,
    status: "pending",
    fileObjectKey: null,
    fileName: null,
    contentType: null,
    sizeBytes: null,
    note: "",
    verifiedByName: null,
    verifiedAt: null,
    updatedAt: new Date(),
  }));
}

function serializeDoc(doc) {
  return {
    id: doc.id,
    name: doc.name,
    required: Boolean(doc.required),
    status: doc.status || "pending",
    fileName: doc.fileName || null,
    contentType: doc.contentType || null,
    sizeBytes: doc.sizeBytes ?? null,
    hasFile: Boolean(doc.fileObjectKey),
    note: doc.note || "",
    verifiedByName: doc.verifiedByName || null,
    verifiedAt: doc.verifiedAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

// ---------- Admission Inquiry / Follow-up CRM ----------

export async function listInquiries(req, res) {
  const { schoolId } = req.actor;
  const filter = { schoolId };
  const status = String(req.query?.status ?? "").trim();
  if (INQUIRY_STATUSES.has(status)) filter.status = status;

  const q = String(req.query?.q ?? "").trim();
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [
      { studentName: regex },
      { guardianName: regex },
      { phone: regex },
      { email: regex },
      { applyingClass: regex },
    ];
  }

  const inquiries = await AdmissionInquiry.find(filter)
    .sort({ followUpDate: 1, createdAt: -1 })
    .lean();

  res.set("Cache-Control", "no-store").json({ inquiries });
}

export async function createInquiry(req, res) {
  const { schoolId, appUserId, fullName } = req.actor;
  const studentName = String(req.body?.studentName ?? "").trim();
  const guardianName = String(req.body?.guardianName ?? "").trim();
  const phone = String(req.body?.phone ?? "").trim();
  if (!studentName || !guardianName || !phone) {
    throw new AppError(400, "VALIDATION_ERROR", "Student name, guardian name, and phone are required.");
  }

  const source = INQUIRY_SOURCES.has(req.body?.source) ? req.body.source : "walk_in";
  const status = INQUIRY_STATUSES.has(req.body?.status) ? req.body.status : "new";
  const followUpDateRaw = String(req.body?.followUpDate ?? "").trim();
  const followUpDate = followUpDateRaw && ISO_DATE_RE.test(followUpDateRaw) ? followUpDateRaw : null;

  const now = new Date();
  const [inquiry] = await AdmissionInquiry.create([
    {
      id: await nextId("admission_inquiries"),
      schoolId,
      studentName,
      guardianName,
      phone,
      email: req.body?.email ? String(req.body.email).trim().toLowerCase() : null,
      source,
      applyingClass: String(req.body?.applyingClass ?? "").trim(),
      academicSession: String(req.body?.academicSession ?? "").trim(),
      status,
      followUpDate,
      notes: String(req.body?.notes ?? "").trim().slice(0, 1000),
      assignedToUserId: appUserId,
      assignedToName: fullName || "Staff",
      createdBy: appUserId,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  res.status(201).json({ inquiry: inquiry.toObject() });
}

export async function updateInquiry(req, res) {
  const { schoolId } = req.actor;
  const inquiryId = String(req.params.inquiryId ?? "").trim();
  const updates = { updatedAt: new Date() };

  if (req.body?.status !== undefined) {
    const status = String(req.body.status).trim();
    if (!INQUIRY_STATUSES.has(status)) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid inquiry status.");
    }
    updates.status = status;
  }
  if (req.body?.followUpDate !== undefined) {
    const raw = String(req.body.followUpDate ?? "").trim();
    if (raw && !ISO_DATE_RE.test(raw)) {
      throw new AppError(400, "VALIDATION_ERROR", "Follow-up date must be YYYY-MM-DD.");
    }
    updates.followUpDate = raw || null;
  }
  if (req.body?.notes !== undefined) {
    updates.notes = String(req.body.notes ?? "").trim().slice(0, 1000);
  }
  if (req.body?.applyingClass !== undefined) {
    updates.applyingClass = String(req.body.applyingClass ?? "").trim();
  }

  const inquiry = await AdmissionInquiry.findOneAndUpdate(
    { schoolId, id: inquiryId },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();
  if (!inquiry) {
    throw new AppError(404, "NOT_FOUND", "Inquiry not found.");
  }

  res.status(200).json({ inquiry });
}

export async function deleteInquiry(req, res) {
  const { schoolId } = req.actor;
  const inquiryId = String(req.params.inquiryId ?? "").trim();
  const deleted = await AdmissionInquiry.findOneAndDelete({ schoolId, id: inquiryId }).lean();
  if (!deleted) {
    throw new AppError(404, "NOT_FOUND", "Inquiry not found.");
  }
  res.status(200).json({ deleted: true, id: inquiryId });
}

// ---------- Document Verification Checklist ----------

export async function getApplicationDocuments(req, res) {
  const { schoolId } = req.actor;
  const applicationId = String(req.params.applicationId ?? "").trim();

  const app = await AdmissionApplication.findOne({ schoolId, id: applicationId }).lean();
  if (!app) {
    throw new AppError(404, "NOT_FOUND", "Application not found.");
  }

  let checklist = Array.isArray(app.documentsChecklist) ? app.documentsChecklist : [];
  if (!checklist.length) {
    const intake =
      app.intakeSessionId && app.intakeClassId
        ? await AdmissionIntake.findOne({
            schoolId,
            sessionId: app.intakeSessionId,
            classId: app.intakeClassId,
          }).lean()
        : null;
    checklist = buildDefaultChecklist(intake);
    await AdmissionApplication.updateOne(
      { schoolId, id: applicationId },
      { $set: { documentsChecklist: checklist, updatedAt: new Date() } },
    );
  }

  res.set("Cache-Control", "no-store").json({
    documents: checklist.map(serializeDoc),
  });
}

export async function updateApplicationDocument(req, res) {
  const { schoolId, fullName } = req.actor;
  const applicationId = String(req.params.applicationId ?? "").trim();

  const app = await AdmissionApplication.findOne({ schoolId, id: applicationId });
  if (!app) {
    throw new AppError(404, "NOT_FOUND", "Application not found.");
  }

  if (!Array.isArray(app.documentsChecklist) || !app.documentsChecklist.length) {
    const intake =
      app.intakeSessionId && app.intakeClassId
        ? await AdmissionIntake.findOne({
            schoolId,
            sessionId: app.intakeSessionId,
            classId: app.intakeClassId,
          }).lean()
        : null;
    app.documentsChecklist = buildDefaultChecklist(intake);
  }

  const docId = String(req.body?.docId ?? "").trim() || slugId(req.body?.name);
  const name = String(req.body?.name ?? "").trim();
  const status = String(req.body?.status ?? "").trim();
  if (status && !DOC_STATUSES.has(status)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid document verification status.");
  }

  const parsedFile = parseDocAttachment(req.body?.attachment);
  const note = req.body?.note !== undefined ? String(req.body.note).trim().slice(0, 500) : undefined;

  let item = app.documentsChecklist.find((d) => d.id === docId);
  if (!item) {
    if (!name) {
      throw new AppError(400, "VALIDATION_ERROR", "Document name is required for a new checklist item.");
    }
    app.documentsChecklist.push({
      id: docId,
      name,
      required: Boolean(req.body?.required ?? false),
      status: status || "pending",
      note: note ?? "",
      updatedAt: new Date(),
    });
    item = app.documentsChecklist[app.documentsChecklist.length - 1];
  }

  if (parsedFile) {
    const objectKey = `schools/${schoolId}/admissions/${applicationId}/${docId}-${crypto.randomUUID()}`;
    await uploadObject(objectKey, parsedFile.bytes, { contentType: parsedFile.contentType });
    item.fileObjectKey = objectKey;
    item.fileName = parsedFile.fileName;
    item.contentType = parsedFile.contentType;
    item.sizeBytes = parsedFile.bytes.length;
    if (!status && item.status === "pending") {
      item.status = "submitted";
    }
  }

  if (status) {
    item.status = status;
    if (status === "verified" || status === "rejected") {
      item.verifiedByName = fullName || "Staff";
      item.verifiedAt = new Date();
    } else {
      item.verifiedByName = null;
      item.verifiedAt = null;
    }
  }
  if (note !== undefined) item.note = note;
  item.updatedAt = new Date();

  app.markModified("documentsChecklist");
  app.updatedAt = new Date();
  await app.save();

  res.status(200).json({
    documents: app.documentsChecklist.map(serializeDoc),
  });
}

export async function downloadApplicationDocument(req, res) {
  const { schoolId } = req.actor;
  const applicationId = String(req.params.applicationId ?? "").trim();
  const docId = String(req.params.docId ?? "").trim();

  const app = await AdmissionApplication.findOne({ schoolId, id: applicationId }).lean();
  if (!app) {
    throw new AppError(404, "NOT_FOUND", "Application not found.");
  }

  const item = (app.documentsChecklist || []).find((d) => d.id === docId);
  if (!item?.fileObjectKey) {
    throw new AppError(404, "NOT_FOUND", "No file attached for this document.");
  }

  const { bytes } = await downloadObject(item.fileObjectKey);
  const fileName = sanitizeFileName(item.fileName || "document");
  res.setHeader("Content-Type", item.contentType || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(bytes);
}

// ---------- Waitlist & Seat Availability Dashboard ----------

export async function getSeatAvailability(req, res) {
  const { schoolId } = req.actor;
  const sessions = await AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean();
  const requestedSessionId = String(req.query?.sessionId ?? "").trim();
  const activeSession =
    sessions.find((s) => s.id === requestedSessionId) ??
    sessions.find((s) => s.isCurrent) ??
    sessions[0] ??
    null;

  if (!activeSession) {
    return res.set("Cache-Control", "no-store").json({
      sessions: [],
      session: null,
      classes: [],
      waitlisted: [],
    });
  }

  const [classes, sections, placements, applications] = await Promise.all([
    SchoolClass.find({ schoolId }).lean(),
    Section.find({ schoolId, academicSessionId: activeSession.id }).sort({ name: 1 }).lean(),
    StudentPlacement.find({
      schoolId,
      sessionId: activeSession.id,
      endsBefore: null,
    }).lean(),
    AdmissionApplication.find({
      schoolId,
      status: { $in: ["waitlisted", "approved"] },
      $or: [
        { academicSessionId: activeSession.id },
        { intakeSessionId: activeSession.id },
        { academicSession: activeSession.name },
      ],
    })
      .sort({ submittedAt: 1 })
      .lean(),
  ]);

  const enrolledBySection = new Map();
  for (const p of placements) {
    enrolledBySection.set(p.sectionId, (enrolledBySection.get(p.sectionId) || 0) + 1);
  }

  const classRows = classes.sort(compareSchoolClasses).map((cls) => {
    const classSections = sections.filter((s) => s.classId === cls.id);
    const matchingApps = applications.filter(
      (a) =>
        a.classId === cls.id ||
        a.intakeClassId === cls.id ||
        String(a.applyingClass || "").trim().toLowerCase() === cls.name.toLowerCase(),
    );
    const sectionRows = classSections.map((sec) => {
      const enrolled = enrolledBySection.get(sec.id) || 0;
      const capacity = typeof sec.capacity === "number" && sec.capacity > 0 ? sec.capacity : null;
      return {
        id: sec.id,
        name: sec.name,
        enrolled,
        capacity,
        available: capacity !== null ? Math.max(0, capacity - enrolled) : null,
      };
    });
    const totalEnrolled = sectionRows.reduce((sum, s) => sum + s.enrolled, 0);
    const hasFullCapacity = sectionRows.length > 0 && sectionRows.every((s) => s.capacity !== null);
    const totalCapacity = hasFullCapacity ? sectionRows.reduce((sum, s) => sum + s.capacity, 0) : null;
    return {
      classId: cls.id,
      className: cls.name,
      sections: sectionRows,
      totalEnrolled,
      totalCapacity,
      totalAvailable: totalCapacity !== null ? Math.max(0, totalCapacity - totalEnrolled) : null,
      approvedPendingEnrol: matchingApps.filter((a) => a.status === "approved").length,
      waitlistedCount: matchingApps.filter((a) => a.status === "waitlisted").length,
    };
  });

  const waitlisted = applications
    .filter((a) => a.status === "waitlisted")
    .map((a) => ({
      id: a.id,
      applicationReference: a.applicationReference,
      studentName: a.studentName,
      applyingClass: a.applyingClass,
      guardianName: a.guardianName,
      guardianPhone: a.guardianPhone,
      submittedAt: a.submittedAt,
    }));

  return res.set("Cache-Control", "no-store").json({
    sessions: sessions.map((s) => ({ id: s.id, name: s.name, isCurrent: Boolean(s.isCurrent) })),
    session: { id: activeSession.id, name: activeSession.name },
    classes: classRows,
    waitlisted,
  });
}
