import { nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  AuditEvent,
  HelpdeskTicket,
  StaffIdentity,
  Student,
  StudentEnrolment,
  StudentGatePass,
  VisitorLog,
} from "../models/index.js";

const ID_TYPES = new Set(["aadhaar", "pan", "driving_license", "passport", "voter_id", "other"]);
const PASS_TYPES = new Set(["early_pickup", "temporary_out", "official"]);
const TICKET_CATEGORIES = new Set(["academics", "fees", "transport", "discipline", "facility", "it", "staff", "general"]);
const TICKET_PRIORITIES = new Set(["low", "medium", "high", "urgent"]);
const TICKET_STATUSES = new Set(["open", "in_progress", "waiting", "resolved", "closed"]);

const SLA_HOURS_BY_PRIORITY = {
  urgent: 4,
  high: 24,
  medium: 48,
  low: 96,
};

function cleanText(raw, field, max = 200, required = false) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (required && !value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} is required.`);
  }
  return value.slice(0, max);
}

async function writeAudit(schoolId, actorUserId, action, targetType, targetId, metadata = {}) {
  try {
    await AuditEvent.create({
      id: await nextId("audit_events"),
      schoolId,
      actorUserId,
      action,
      targetType,
      targetId,
      metadata,
      createdAt: new Date(),
    });
  } catch (err) {
    console.error("[frontOffice] audit write failed:", err?.message || err);
  }
}

export async function getFrontOfficeSummary(req, res) {
  const { schoolId } = req.actor;
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const [
    visitorsToday,
    visitorsInside,
    pendingHostApprovals,
    activeGatePasses,
    openTickets,
    overdueTickets,
  ] = await Promise.all([
    VisitorLog.countDocuments({ schoolId, checkInAt: { $gte: startOfDay } }),
    VisitorLog.countDocuments({ schoolId, status: "checked_in" }),
    VisitorLog.countDocuments({ schoolId, hostApprovalStatus: "pending", status: "pending_approval" }),
    StudentGatePass.countDocuments({ schoolId, status: { $in: ["pending", "approved", "issued"] } }),
    HelpdeskTicket.countDocuments({ schoolId, status: { $in: ["open", "in_progress", "waiting"] } }),
    HelpdeskTicket.countDocuments({
      schoolId,
      status: { $in: ["open", "in_progress", "waiting"] },
      slaDueAt: { $lt: now },
    }),
  ]);

  res.set("Cache-Control", "no-store").json({
    summary: {
      visitorsToday,
      visitorsInside,
      pendingHostApprovals,
      activeGatePasses,
      openTickets,
      overdueTickets,
    },
  });
}

export async function getFrontOfficeLookups(req, res) {
  const { schoolId } = req.actor;
  const [staffRows, users, students] = await Promise.all([
    StaffIdentity.find({ schoolId, isActive: true }).select("id appUserId employeeCode department").lean(),
    AppUser.find({ schoolId, isActive: true }).select("id fullName email").lean(),
    Student.find({ schoolId, status: "active" }).select("id fullName admissionNumber").sort({ fullName: 1 }).limit(500).lean(),
  ]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const staff = staffRows
    .map((s) => {
      const u = userById.get(s.appUserId);
      return u ? { id: s.id, appUserId: u.id, fullName: u.fullName, employeeCode: s.employeeCode, department: s.department || "" } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  res.set("Cache-Control", "no-store").json({ staff, students });
}

// ---------- Visitors ----------

export async function listVisitors(req, res) {
  const { schoolId } = req.actor;
  const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

  const filter = { schoolId };
  if (["pending_approval", "checked_in", "checked_out", "rejected"].includes(status)) {
    filter.status = status;
  }

  let items = await VisitorLog.find(filter).sort({ checkInAt: -1 }).limit(200).lean();
  if (q) {
    items = items.filter((v) =>
      `${v.visitorName} ${v.phone} ${v.purpose} ${v.hostName} ${v.idNumber} ${v.badgeNumber}`
        .toLowerCase()
        .includes(q),
    );
  }
  res.set("Cache-Control", "no-store").json({ items });
}

export async function createVisitor(req, res) {
  const { schoolId, appUserId } = req.actor;
  const visitorName = cleanText(req.body?.visitorName, "Visitor name", 120, true);
  const purpose = cleanText(req.body?.purpose, "Purpose", 240, true);
  const phone = cleanText(req.body?.phone, "Phone", 32);
  const email = cleanText(req.body?.email, "Email", 120).toLowerCase();
  const idType = ID_TYPES.has(req.body?.idType) ? req.body.idType : "other";
  const idNumber = cleanText(req.body?.idNumber, "ID number", 64);
  const badgeNumber = cleanText(req.body?.badgeNumber, "Badge number", 32);
  const hostStaffId = cleanText(req.body?.hostStaffId, "Host", 64) || null;
  const notes = cleanText(req.body?.notes, "Notes", 500);
  const photoDataUrl = typeof req.body?.photoDataUrl === "string" && req.body.photoDataUrl.startsWith("data:image/")
    ? req.body.photoDataUrl.slice(0, 200_000)
    : "";
  const autoApprove = req.body?.autoApprove === true;

  let hostName = cleanText(req.body?.hostName, "Host name", 120);
  if (hostStaffId) {
    const staff = await StaffIdentity.findOne({ schoolId, id: hostStaffId }).lean();
    if (staff) {
      const hostUser = await AppUser.findOne({ schoolId, id: staff.appUserId }).select("fullName").lean();
      if (hostUser) hostName = hostUser.fullName;
    }
  }

  const now = new Date();
  const id = await nextId("front_office_visitors");
  const doc = await VisitorLog.create({
    id,
    schoolId,
    visitorName,
    phone,
    email,
    idType,
    idNumber,
    purpose,
    badgeNumber,
    photoDataUrl,
    hostStaffId,
    hostName,
    hostApprovalStatus: autoApprove ? "approved" : "pending",
    hostApprovedBy: autoApprove ? appUserId : null,
    hostApprovedAt: autoApprove ? now : null,
    checkInAt: now,
    status: autoApprove ? "checked_in" : "pending_approval",
    notes,
    loggedBy: appUserId,
    createdAt: now,
    updatedAt: now,
  });

  await writeAudit(schoolId, appUserId, "front_office.visitor_created", "visitor", id, {
    visitorName,
    status: doc.status,
  });
  res.status(201).json({ visitor: doc.toObject() });
}

export async function decideVisitorApproval(req, res) {
  const { schoolId, appUserId } = req.actor;
  const id = String(req.params.id ?? "").trim();
  const decision = req.body?.decision === "approve" ? "approved" : req.body?.decision === "reject" ? "rejected" : "";
  if (!decision) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose approve or reject.");
  }
  const hostRemarks = cleanText(req.body?.remarks, "Remarks", 300);
  const now = new Date();

  const updated = await VisitorLog.findOneAndUpdate(
    { schoolId, id, hostApprovalStatus: "pending" },
    {
      $set: {
        hostApprovalStatus: decision,
        hostApprovedBy: appUserId,
        hostApprovedAt: now,
        hostRemarks,
        status: decision === "approved" ? "checked_in" : "rejected",
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Pending visitor record not found.");
  }
  await writeAudit(schoolId, appUserId, `front_office.visitor_${decision}`, "visitor", id);
  res.json({ visitor: updated });
}

export async function checkOutVisitor(req, res) {
  const { schoolId, appUserId } = req.actor;
  const id = String(req.params.id ?? "").trim();
  const now = new Date();

  const updated = await VisitorLog.findOneAndUpdate(
    { schoolId, id, status: "checked_in" },
    { $set: { status: "checked_out", checkOutAt: now, updatedAt: now } },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Checked-in visitor not found.");
  }
  await writeAudit(schoolId, appUserId, "front_office.visitor_checked_out", "visitor", id);
  res.json({ visitor: updated });
}

// ---------- Student Gate Passes ----------

export async function listGatePasses(req, res) {
  const { schoolId } = req.actor;
  const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
  const filter = { schoolId };
  if (["pending", "approved", "issued", "returned", "rejected"].includes(status)) {
    filter.status = status;
  }
  const items = await StudentGatePass.find(filter).sort({ exitTime: -1 }).limit(200).lean();
  res.set("Cache-Control", "no-store").json({ items });
}

export async function createGatePass(req, res) {
  const { schoolId, appUserId } = req.actor;
  const studentId = cleanText(req.body?.studentId, "Student", 64, true);
  const reason = cleanText(req.body?.reason, "Reason", 300, true);
  const pickupPersonName = cleanText(req.body?.pickupPersonName, "Pickup person name", 120, true);
  const pickupPersonPhone = cleanText(req.body?.pickupPersonPhone, "Pickup phone", 32);
  const pickupRelation = cleanText(req.body?.pickupRelation, "Relation", 60) || "Parent";
  const pickupIdType = ID_TYPES.has(req.body?.pickupIdType) ? req.body.pickupIdType : "other";
  const pickupIdNumber = cleanText(req.body?.pickupIdNumber, "Pickup ID number", 64);
  const passType = PASS_TYPES.has(req.body?.passType) ? req.body.passType : "early_pickup";
  const remarks = cleanText(req.body?.remarks, "Remarks", 300);
  const expectedReturnTime = req.body?.expectedReturnTime ? new Date(req.body.expectedReturnTime) : null;
  const exitTime = req.body?.exitTime ? new Date(req.body.exitTime) : new Date();

  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  }
  const enrolment = await StudentEnrolment.findOne({ schoolId, studentId, status: "active" })
    .sort({ createdAt: -1 })
    .lean();

  const id = await nextId("front_office_gate_passes");
  const now = new Date();
  const passNumber = `GP-${now.getUTCFullYear()}-${String(id).padStart(5, "0")}`;

  const doc = await StudentGatePass.create({
    id,
    schoolId,
    passNumber,
    studentId,
    studentName: student.fullName,
    admissionNumber: student.admissionNumber || "",
    className: enrolment?.className || "",
    sectionName: enrolment?.sectionName || "",
    passType,
    reason,
    pickupPersonName,
    pickupPersonPhone,
    pickupRelation,
    pickupIdType,
    pickupIdNumber,
    exitTime: Number.isNaN(exitTime.getTime()) ? now : exitTime,
    expectedReturnTime: expectedReturnTime && !Number.isNaN(expectedReturnTime.getTime()) ? expectedReturnTime : null,
    status: "issued",
    approvedBy: appUserId,
    approvedAt: now,
    issuedBy: appUserId,
    remarks,
    createdAt: now,
    updatedAt: now,
  });

  await writeAudit(schoolId, appUserId, "front_office.gate_pass_issued", "gate_pass", id, {
    passNumber,
    studentId,
    passType,
  });
  res.status(201).json({ gatePass: doc.toObject() });
}

export async function updateGatePassStatus(req, res) {
  const { schoolId, appUserId } = req.actor;
  const id = String(req.params.id ?? "").trim();
  const status = String(req.body?.status ?? "").trim();
  if (!["approved", "issued", "returned", "rejected"].includes(status)) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose a valid gate pass status.");
  }
  const remarks = cleanText(req.body?.remarks, "Remarks", 300);
  const now = new Date();
  const updates = { status, updatedAt: now };
  if (remarks) updates.remarks = remarks;
  if (status === "approved" || status === "rejected") {
    updates.approvedBy = appUserId;
    updates.approvedAt = now;
  }
  if (status === "returned") {
    updates.returnedAt = now;
  }

  const updated = await StudentGatePass.findOneAndUpdate(
    { schoolId, id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Gate pass not found.");
  }
  await writeAudit(schoolId, appUserId, `front_office.gate_pass_${status}`, "gate_pass", id);
  res.json({ gatePass: updated });
}

// ---------- Complaints / Grievance / Helpdesk ----------

export async function listTickets(req, res) {
  const { schoolId } = req.actor;
  const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
  const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
  const priority = typeof req.query.priority === "string" ? req.query.priority.trim() : "";

  const filter = { schoolId };
  if (TICKET_STATUSES.has(status)) filter.status = status;
  if (TICKET_CATEGORIES.has(category)) filter.category = category;
  if (TICKET_PRIORITIES.has(priority)) filter.priority = priority;

  const items = await HelpdeskTicket.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  res.set("Cache-Control", "no-store").json({ items });
}

export async function listMyTickets(req, res) {
  const { schoolId, appUserId } = req.actor;
  const items = await HelpdeskTicket.find({ schoolId, submittedByUserId: appUserId })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.set("Cache-Control", "no-store").json({ items });
}

export async function createTicket(req, res) {
  const { schoolId, appUserId, fullName, roles } = req.actor;
  const subject = cleanText(req.body?.subject, "Subject", 160, true);
  const description = cleanText(req.body?.description, "Description", 1500, true);
  const category = TICKET_CATEGORIES.has(req.body?.category) ? req.body.category : "general";
  const priority = TICKET_PRIORITIES.has(req.body?.priority) ? req.body.priority : "medium";
  const studentId = cleanText(req.body?.studentId, "Student ID", 64) || null;
  const assignedToUserId = cleanText(req.body?.assignedToUserId, "Assignee", 64) || null;

  let assignedToName = "";
  if (assignedToUserId) {
    const assignee = await AppUser.findOne({ schoolId, id: assignedToUserId }).select("fullName").lean();
    if (assignee) assignedToName = assignee.fullName;
  }

  const now = new Date();
  const slaHours = SLA_HOURS_BY_PRIORITY[priority] ?? 48;
  const slaDueAt = new Date(now.getTime() + slaHours * 3_600_000);
  const id = await nextId("front_office_tickets");
  const ticketNumber = `HD-${now.getUTCFullYear()}-${String(id).padStart(5, "0")}`;

  const doc = await HelpdeskTicket.create({
    id,
    schoolId,
    ticketNumber,
    submittedByUserId: appUserId,
    submittedByName: fullName || "",
    submittedByRole: Array.isArray(roles) ? roles[0] ?? "" : "",
    category,
    priority,
    subject,
    description,
    studentId,
    assignedToUserId,
    assignedToName,
    status: assignedToUserId ? "in_progress" : "open",
    slaDueAt,
    createdAt: now,
    updatedAt: now,
  });

  await writeAudit(schoolId, appUserId, "front_office.ticket_created", "helpdesk_ticket", id, {
    ticketNumber,
    category,
    priority,
  });
  res.status(201).json({ ticket: doc.toObject() });
}

export async function updateTicket(req, res) {
  const { schoolId, appUserId } = req.actor;
  const id = String(req.params.id ?? "").trim();
  const updates = { updatedAt: new Date() };

  if (req.body?.status !== undefined) {
    if (!TICKET_STATUSES.has(req.body.status)) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a valid ticket status.");
    }
    updates.status = req.body.status;
    if (req.body.status === "resolved" || req.body.status === "closed") {
      updates.resolvedBy = appUserId;
      updates.resolvedAt = new Date();
    }
  }
  if (req.body?.priority !== undefined && TICKET_PRIORITIES.has(req.body.priority)) {
    updates.priority = req.body.priority;
  }
  if (req.body?.resolutionNotes !== undefined) {
    updates.resolutionNotes = cleanText(req.body.resolutionNotes, "Resolution notes", 1000);
  }
  if (req.body?.assignedToUserId !== undefined) {
    const assigneeId = cleanText(req.body.assignedToUserId, "Assignee", 64) || null;
    updates.assignedToUserId = assigneeId;
    if (assigneeId) {
      const assignee = await AppUser.findOne({ schoolId, id: assigneeId }).select("fullName").lean();
      updates.assignedToName = assignee?.fullName ?? "";
    } else {
      updates.assignedToName = "";
    }
  }

  const updated = await HelpdeskTicket.findOneAndUpdate(
    { schoolId, id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Ticket not found.");
  }
  await writeAudit(schoolId, appUserId, "front_office.ticket_updated", "helpdesk_ticket", id, {
    status: updated.status,
    assignedToUserId: updated.assignedToUserId,
  });
  res.json({ ticket: updated });
}
