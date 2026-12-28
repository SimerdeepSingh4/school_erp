import { nextId } from "../config/db.js";
import { deleteObject, downloadObject, uploadObject } from "../integrations/storage.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AdminConfig,
  AppUser,
  AuditEvent,
  EmployeeAppraisal,
  EmployeeDocument,
  EmployeeLifecycleTask,
  LeaveBalance,
  LeavePolicy,
  SchoolCalendarEvent,
  StaffIdentity,
  StaffPunchLog,
  StaffShift,
  TeacherAttendance,
} from "../models/index.js";

const DOC_TYPES = new Set(["contract", "id_proof", "qualification", "certificate", "relieving_letter", "bank_proof", "other"]);
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MAX_DOC_BYTES = 1.4 * 1024 * 1024; // Fits safely inside Express 2MB JSON limit after base64 expansion

const DEFAULT_ONBOARDING_TASKS = [
  ["Collect signed appointment letter & contract", "hr", "HR"],
  ["Verify government ID proof & PAN/Aadhaar", "hr", "HR"],
  ["Collect academic & experience certificates", "hr", "HR"],
  ["Setup bank account, IFSC & PF/UAN details", "accounts", "Finance"],
  ["Issue staff ID card & campus access", "admin", "Admin"],
  ["Create ERP account & assign role permissions", "admin", "IT"],
  ["Conduct school policy & safety orientation", "principal", "Academic"],
];

const DEFAULT_EXIT_TASKS = [
  ["Receive formal resignation & confirm last working day", "hr", "HR"],
  ["Complete academic handover & mark registers", "principal", "Academic"],
  ["Return library books & issue library clearance", "librarian", "Library"],
  ["Return laptop / keys / school assets", "admin", "Inventory"],
  ["Clear staff advances & pending fee/loan dues", "accounts", "Finance"],
  ["Process full & final settlement payroll", "accounts", "Payroll"],
  ["Revoke ERP login & issue relieving/experience letter", "admin", "IT"],
];

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function nowTimeMinutesIST(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date).split(":");
  return (Number(parts[0]) || 0) * 60 + (Number(parts[1]) || 0);
}

function parseTimeToMinutes(hhmm = "08:00") {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 0);
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function safeFileName(raw) {
  return String(raw ?? "document").split(/[\\/]/).pop().replace(/[\r\n\0"]/g, "").trim().slice(0, 160) || "document";
}

async function writeAudit(schoolId, actorUserId, action, targetType, targetId, metadata = {}) {
  try {
    await AuditEvent.create({
      id: await nextId("audit_events"),
      schoolId,
      actorUserId,
      action,
      targetType,
      targetId: String(targetId),
      metadata,
      createdAt: new Date(),
    });
  } catch {
    // Non-blocking audit log
  }
}

export async function calculateWorkingDays({ schoolId, startDate, endDate, excludeHolidays = true, excludeWeekends = true }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) {
    throw new AppError(400, "VALIDATION_ERROR", "Provide valid YYYY-MM-DD startDate and endDate.");
  }
  const holidayDates = new Set();
  if (excludeHolidays) {
    const events = await SchoolCalendarEvent.find({
      schoolId,
      eventType: { $in: ["holiday", "vacation", "closure"] },
      startDate: { $lte: endDate },
      endDate: { $gte: startDate },
    }).select("startDate endDate").lean();
    for (const ev of events) {
      const cur = new Date(`${ev.startDate}T00:00:00Z`);
      const end = new Date(`${ev.endDate}T00:00:00Z`);
      while (cur <= end) {
        holidayDates.add(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
  }
  let totalCalendarDays = 0;
  let weekendDays = 0;
  let holidayCount = 0;
  const workingDates = [];
  const cur = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cur <= end && totalCalendarDays < 366) {
    const iso = cur.toISOString().slice(0, 10);
    const dow = cur.getUTCDay(); // 0 = Sun
    totalCalendarDays += 1;
    const isWeekend = excludeWeekends && dow === 0;
    const isHoliday = excludeHolidays && holidayDates.has(iso);
    if (isWeekend) weekendDays += 1;
    else if (isHoliday) holidayCount += 1;
    else workingDates.push(iso);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return { startDate, endDate, totalCalendarDays, weekendDays, holidayCount, workingDays: workingDates.length, workingDates };
}

// ---------- Staff summary helper ----------
export async function listHrEmployees(req, res) {
  const { schoolId } = req.actor;
  const [staff, users] = await Promise.all([
    StaffIdentity.find({ schoolId }).sort({ employeeCode: 1 }).lean(),
    AppUser.find({ schoolId }).select("id fullName email isActive").lean(),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u]));
  res.set("Cache-Control", "no-store").json({
    employees: staff.map((s) => {
      const user = userMap.get(s.appUserId);
      return {
        id: s.id,
        appUserId: s.appUserId,
        employeeCode: s.employeeCode,
        fullName: user?.fullName || s.employeeCode,
        email: user?.email || "",
        jobTitle: s.jobTitle || "",
        department: s.department || "",
        joiningDate: s.joiningDate || null,
        employmentType: s.employmentType || "",
        isActive: Boolean(s.isActive && user?.isActive !== false),
      };
    }),
  });
}

// ---------- 1. Documents Vault ----------
export async function listEmployeeDocuments(req, res) {
  const { schoolId } = req.actor;
  const staffIdentityId = String(req.params.staffId || "").trim();
  const docs = await EmployeeDocument.find({ schoolId, staffIdentityId }).sort({ createdAt: -1 }).lean();
  res.set("Cache-Control", "no-store").json({ documents: docs });
}

export async function uploadEmployeeDocument(req, res) {
  const { schoolId, appUserId } = req.actor;
  const staffIdentityId = String(req.params.staffId || "").trim();
  const staff = await StaffIdentity.findOne({ schoolId, id: staffIdentityId }).lean();
  if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Employee record not found.");

  const title = String(req.body?.title || "").trim().slice(0, 160);
  const docType = DOC_TYPES.has(req.body?.docType) ? req.body.docType : "other";
  const fileName = safeFileName(req.body?.fileName || "document.pdf");
  const contentType = String(req.body?.contentType || "").split(";")[0].trim().toLowerCase();
  const contentBase64 = String(req.body?.contentBase64 || "").replace(/^data:[^;]+;base64,/, "");
  if (!title) throw new AppError(400, "VALIDATION_ERROR", "Document title is required.");
  if (!ALLOWED_MIME.has(contentType)) {
    throw new AppError(400, "INVALID_FILE_TYPE", "Upload a PDF, JPG, PNG, or WebP document.");
  }
  const bytes = Buffer.from(contentBase64, "base64");
  if (!bytes.length || bytes.length > MAX_DOC_BYTES) {
    throw new AppError(400, "INVALID_FILE_SIZE", "Document must be between 1 byte and 1.4 MB.");
  }

  const id = await nextId("employee_documents");
  const objectKey = `schools/${schoolId}/hr-documents/${staffIdentityId}/${id}-${fileName}`;
  await uploadObject(objectKey, bytes, { contentType });

  const doc = await EmployeeDocument.create({
    id,
    schoolId,
    staffIdentityId,
    title,
    docType,
    objectKey,
    fileName,
    contentType,
    sizeBytes: bytes.length,
    expiryDate: req.body?.expiryDate || null,
    notes: String(req.body?.notes || "").trim().slice(0, 500),
    uploadedBy: appUserId,
  });
  await writeAudit(schoolId, appUserId, "hr.document_uploaded", "staff_identity", staffIdentityId, { docId: id, docType, title });
  res.status(201).json({ document: doc.toObject() });
}

export async function downloadEmployeeDocument(req, res) {
  const doc = await EmployeeDocument.findOne({ schoolId: req.actor.schoolId, id: req.params.docId }).lean();
  if (!doc) throw new AppError(404, "DOCUMENT_NOT_FOUND", "Document not found.");
  const { bytes } = await downloadObject(doc.objectKey);
  res.setHeader("Content-Type", doc.contentType || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${safeFileName(doc.fileName)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(bytes);
}

export async function verifyEmployeeDocument(req, res) {
  const { schoolId, appUserId } = req.actor;
  const doc = await EmployeeDocument.findOneAndUpdate(
    { schoolId, id: req.params.docId },
    { $set: { verifiedBy: appUserId, verifiedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!doc) throw new AppError(404, "DOCUMENT_NOT_FOUND", "Document not found.");
  await writeAudit(schoolId, appUserId, "hr.document_verified", "employee_document", doc.id, { staffIdentityId: doc.staffIdentityId });
  res.json({ document: doc });
}

export async function deleteEmployeeDocument(req, res) {
  const { schoolId, appUserId } = req.actor;
  const doc = await EmployeeDocument.findOneAndDelete({ schoolId, id: req.params.docId }).lean();
  if (!doc) throw new AppError(404, "DOCUMENT_NOT_FOUND", "Document not found.");
  await deleteObject(doc.objectKey).catch(() => {});
  await writeAudit(schoolId, appUserId, "hr.document_deleted", "employee_document", doc.id, { staffIdentityId: doc.staffIdentityId });
  res.json({ deleted: true });
}

// ---------- 2. Onboarding & Exit Clearance ----------
export async function listLifecycleTasks(req, res) {
  const { schoolId } = req.actor;
  const filter = { schoolId, staffIdentityId: String(req.params.staffId || "").trim() };
  if (["onboarding", "exit"].includes(req.query?.phase)) filter.phase = req.query.phase;
  const tasks = await EmployeeLifecycleTask.find(filter).sort({ phase: 1, createdAt: 1 }).lean();
  res.set("Cache-Control", "no-store").json({ tasks });
}

export async function initLifecycleChecklist(req, res) {
  const { schoolId, appUserId } = req.actor;
  const staffIdentityId = String(req.params.staffId || "").trim();
  const phase = req.body?.phase === "exit" ? "exit" : "onboarding";
  const staff = await StaffIdentity.findOne({ schoolId, id: staffIdentityId }).lean();
  if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Employee not found.");
  const existing = await EmployeeLifecycleTask.countDocuments({ schoolId, staffIdentityId, phase });
  if (existing > 0) {
    throw new AppError(409, "CHECKLIST_EXISTS", `An ${phase} checklist already exists for this employee.`);
  }
  const templates = phase === "exit" ? DEFAULT_EXIT_TASKS : DEFAULT_ONBOARDING_TASKS;
  const docs = [];
  for (const [title, ownerRole, department] of templates) {
    docs.push({
      id: await nextId("employee_lifecycle_tasks"),
      schoolId,
      staffIdentityId,
      phase,
      title,
      ownerRole,
      department,
      status: "pending",
      createdBy: appUserId,
    });
  }
  const created = await EmployeeLifecycleTask.insertMany(docs);
  await writeAudit(schoolId, appUserId, `hr.${phase}_initialized`, "staff_identity", staffIdentityId, { count: created.length });
  res.status(201).json({ tasks: created });
}

export async function createLifecycleTask(req, res) {
  const { schoolId, appUserId } = req.actor;
  const staffIdentityId = String(req.params.staffId || "").trim();
  const title = String(req.body?.title || "").trim().slice(0, 200);
  const phase = req.body?.phase === "exit" ? "exit" : "onboarding";
  if (!title) throw new AppError(400, "VALIDATION_ERROR", "Task title is required.");
  const task = await EmployeeLifecycleTask.create({
    id: await nextId("employee_lifecycle_tasks"),
    schoolId,
    staffIdentityId,
    phase,
    title,
    ownerRole: String(req.body?.ownerRole || "hr").trim(),
    department: String(req.body?.department || "").trim(),
    dueDate: req.body?.dueDate || null,
    status: "pending",
    notes: String(req.body?.notes || "").trim(),
    createdBy: appUserId,
  });
  res.status(201).json({ task: task.toObject() });
}

export async function updateLifecycleTask(req, res) {
  const { schoolId, appUserId } = req.actor;
  const status = ["pending", "completed", "waived"].includes(req.body?.status) ? req.body.status : null;
  const patch = { updatedAt: new Date() };
  if (status) {
    patch.status = status;
    patch.completedBy = status === "pending" ? null : appUserId;
    patch.completedAt = status === "pending" ? null : new Date();
  }
  if (typeof req.body?.notes === "string") patch.notes = req.body.notes.trim().slice(0, 500);
  const task = await EmployeeLifecycleTask.findOneAndUpdate(
    { schoolId, id: req.params.taskId },
    { $set: patch },
    { returnDocument: "after" },
  ).lean();
  if (!task) throw new AppError(404, "TASK_NOT_FOUND", "Lifecycle task not found.");
  res.json({ task });
}

// ---------- 3. Appraisals ----------
export async function listAppraisals(req, res) {
  const { schoolId } = req.actor;
  const filter = { schoolId };
  if (req.query?.staffId) filter.staffIdentityId = String(req.query.staffId).trim();
  const [appraisals, staff, users] = await Promise.all([
    EmployeeAppraisal.find(filter).sort({ createdAt: -1 }).lean(),
    StaffIdentity.find({ schoolId }).select("id appUserId employeeCode department jobTitle").lean(),
    AppUser.find({ schoolId }).select("id fullName").lean(),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u.fullName]));
  const staffMap = new Map(staff.map((s) => [s.id, { ...s, fullName: userMap.get(s.appUserId) || s.employeeCode }]));
  res.set("Cache-Control", "no-store").json({
    appraisals: appraisals.map((a) => ({
      ...a,
      employeeName: staffMap.get(a.staffIdentityId)?.fullName || a.staffIdentityId,
      employeeCode: staffMap.get(a.staffIdentityId)?.employeeCode || "",
    })),
  });
}

export async function createAppraisal(req, res) {
  const { schoolId, appUserId, fullName } = req.actor;
  const staffIdentityId = String(req.body?.staffIdentityId || "").trim();
  const reviewPeriod = String(req.body?.reviewPeriod || "").trim().slice(0, 80);
  const rating = Number(req.body?.rating);
  if (!staffIdentityId || !reviewPeriod || !Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw new AppError(400, "VALIDATION_ERROR", "Employee, review period, and rating (1-5) are required.");
  }
  const staff = await StaffIdentity.findOne({ schoolId, id: staffIdentityId }).lean();
  if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Employee not found.");
  const doc = await EmployeeAppraisal.create({
    id: await nextId("employee_appraisals"),
    schoolId,
    staffIdentityId,
    reviewPeriod,
    reviewerUserId: appUserId,
    reviewerName: fullName || "HR / Principal",
    rating,
    strengths: String(req.body?.strengths || "").trim(),
    improvements: String(req.body?.improvements || "").trim(),
    goals: String(req.body?.goals || "").trim(),
    recommendedAction: ["none", "increment", "promotion", "training", "pip"].includes(req.body?.recommendedAction)
      ? req.body.recommendedAction
      : "none",
    recommendedIncrementPct: Math.min(100, Math.max(0, Number(req.body?.recommendedIncrementPct) || 0)),
    status: req.body?.status === "draft" ? "draft" : "submitted",
  });
  await writeAudit(schoolId, appUserId, "hr.appraisal_created", "employee_appraisal", doc.id, { staffIdentityId, rating, reviewPeriod });
  res.status(201).json({ appraisal: doc.toObject() });
}

export async function acknowledgeAppraisal(req, res) {
  const { schoolId, appUserId } = req.actor;
  const appraisal = await EmployeeAppraisal.findOne({ schoolId, id: req.params.id }).lean();
  if (!appraisal) throw new AppError(404, "APPRAISAL_NOT_FOUND", "Appraisal not found.");
  const staff = await StaffIdentity.findOne({ schoolId, id: appraisal.staffIdentityId }).lean();
  const isOwner = staff?.appUserId === appUserId;
  const isHrAdmin = req.actor.roles.some((r) => ["admin", "principal", "hr"].includes(r));
  if (!isOwner && !isHrAdmin) throw new AppError(403, "FORBIDDEN", "Not permitted to acknowledge this appraisal.");
  const updated = await EmployeeAppraisal.findOneAndUpdate(
    { schoolId, id: appraisal.id },
    { $set: { status: "acknowledged", acknowledgedAt: new Date(), updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  res.json({ appraisal: updated });
}

// ---------- 4. Leave Policies, Quotas, Accrual & Working Days ----------
export async function listLeavePolicies(req, res) {
  const policies = await LeavePolicy.find({ schoolId: req.actor.schoolId }).sort({ name: 1 }).lean();
  res.set("Cache-Control", "no-store").json({ policies });
}

export async function upsertLeavePolicy(req, res) {
  const { schoolId, appUserId } = req.actor;
  const code = String(req.body?.code || "").trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  const name = String(req.body?.name || "").trim();
  if (!code || !name) throw new AppError(400, "VALIDATION_ERROR", "Leave policy code and name are required.");
  const now = new Date();
  const existing = await LeavePolicy.findOne({ schoolId, code }).lean();
  const doc = await LeavePolicy.findOneAndUpdate(
    { schoolId, code },
    {
      $setOnInsert: { id: existing?.id || await nextId("leave_policies"), createdAt: now },
      $set: {
        name,
        annualQuota: Math.max(0, Number(req.body?.annualQuota ?? 12)),
        monthlyAccrual: Math.max(0, Number(req.body?.monthlyAccrual ?? 1)),
        carryForwardMax: Math.max(0, Number(req.body?.carryForwardMax ?? 0)),
        isPaid: req.body?.isPaid !== false,
        excludeHolidays: req.body?.excludeHolidays !== false,
        excludeWeekends: req.body?.excludeWeekends !== false,
        isActive: req.body?.isActive !== false,
        updatedBy: appUserId,
        updatedAt: now,
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();
  await writeAudit(schoolId, appUserId, "hr.leave_policy_saved", "leave_policy", doc.id, { code, annualQuota: doc.annualQuota });
  res.json({ policy: doc });
}

export async function listLeaveBalances(req, res) {
  const { schoolId } = req.actor;
  const year = Number(req.query?.year) || Number(todayIsoIST().slice(0, 4));
  const [balances, staff, users, policies] = await Promise.all([
    LeaveBalance.find({ schoolId, year }).lean(),
    StaffIdentity.find({ schoolId, isActive: true }).select("id appUserId employeeCode department").lean(),
    AppUser.find({ schoolId }).select("id fullName").lean(),
    LeavePolicy.find({ schoolId, isActive: true }).lean(),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u.fullName]));
  const staffMap = new Map(staff.map((s) => [s.id, { ...s, fullName: userMap.get(s.appUserId) || s.employeeCode }]));
  res.set("Cache-Control", "no-store").json({
    year,
    policies,
    balances: balances.map((b) => ({
      ...b,
      available: Math.max(0, Number(b.allocated || 0) + Number(b.accrued || 0) + Number(b.carryForward || 0) - Number(b.used || 0) - Number(b.pending || 0)),
      employeeName: staffMap.get(b.staffIdentityId)?.fullName || b.staffIdentityId,
      employeeCode: staffMap.get(b.staffIdentityId)?.employeeCode || "",
    })),
  });
}

export async function runMonthlyLeaveAccrual(req, res) {
  const { schoolId, appUserId } = req.actor;
  const monthKey = String(req.body?.month || todayIsoIST().slice(0, 7)); // YYYY-MM
  const year = Number(monthKey.slice(0, 4));
  const [policies, staff] = await Promise.all([
    LeavePolicy.find({ schoolId, isActive: true }).lean(),
    StaffIdentity.find({ schoolId, isActive: true }).select("id").lean(),
  ]);
  if (!policies.length) throw new AppError(400, "NO_LEAVE_POLICIES", "Configure at least one active leave policy first.");

  let updatedCount = 0;
  for (const s of staff) {
    for (const p of policies) {
      const existing = await LeaveBalance.findOne({ schoolId, staffIdentityId: s.id, year, leaveTypeCode: p.code }).lean();
      if (existing?.lastAccruedMonth === monthKey) continue;
      const nextAccrued = Number(existing?.accrued || 0) + Number(p.monthlyAccrual || 0);
      await LeaveBalance.updateOne(
        { schoolId, staffIdentityId: s.id, year, leaveTypeCode: p.code },
        {
          $setOnInsert: {
            id: await nextId("leave_balances"),
            allocated: 0,
            used: 0,
            pending: 0,
            carryForward: 0,
          },
          $set: {
            accrued: Math.min(Number(p.annualQuota || nextAccrued), Math.round(nextAccrued * 100) / 100),
            lastAccruedMonth: monthKey,
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      );
      updatedCount += 1;
    }
  }
  await writeAudit(schoolId, appUserId, "hr.leave_accrual_run", "school", schoolId, { monthKey, updatedCount });
  res.json({ monthKey, year, updatedCount });
}

export async function calcLeaveDays(req, res) {
  const result = await calculateWorkingDays({
    schoolId: req.actor.schoolId,
    startDate: String(req.query?.startDate || ""),
    endDate: String(req.query?.endDate || ""),
    excludeHolidays: req.query?.excludeHolidays !== "false",
    excludeWeekends: req.query?.excludeWeekends !== "false",
  });
  res.set("Cache-Control", "no-store").json(result);
}

// ---------- 5. Shifts, Check-in/out & Biometric/GPS Hooks ----------
export async function listShifts(req, res) {
  const shifts = await StaffShift.find({ schoolId: req.actor.schoolId }).sort({ isDefault: -1, name: 1 }).lean();
  res.set("Cache-Control", "no-store").json({ shifts });
}

export async function upsertShift(req, res) {
  const { schoolId, appUserId } = req.actor;
  const name = String(req.body?.name || "").trim();
  if (!name) throw new AppError(400, "VALIDATION_ERROR", "Shift name is required.");
  const isDefault = Boolean(req.body?.isDefault);
  if (isDefault) await StaffShift.updateMany({ schoolId }, { $set: { isDefault: false } });
  const now = new Date();
  const id = req.params.id || await nextId("staff_shifts");
  const payload = {
    name,
    startTime: /^\d{2}:\d{2}$/.test(req.body?.startTime) ? req.body.startTime : "08:00",
    endTime: /^\d{2}:\d{2}$/.test(req.body?.endTime) ? req.body.endTime : "15:00",
    graceMinutes: Math.max(0, Number(req.body?.graceMinutes ?? 15)),
    halfDayMinutes: Math.max(0, Number(req.body?.halfDayMinutes ?? 240)),
    workingDays: Array.isArray(req.body?.workingDays) ? req.body.workingDays : [1, 2, 3, 4, 5, 6],
    geoLat: req.body?.geoLat === "" || req.body?.geoLat == null ? null : Number(req.body.geoLat),
    geoLng: req.body?.geoLng === "" || req.body?.geoLng == null ? null : Number(req.body.geoLng),
    geoRadiusMeters: Math.max(10, Number(req.body?.geoRadiusMeters ?? 200)),
    requireGeo: Boolean(req.body?.requireGeo),
    isDefault,
    isActive: req.body?.isActive !== false,
    updatedAt: now,
  };
  const shift = await StaffShift.findOneAndUpdate(
    req.params.id ? { schoolId, id: req.params.id } : { schoolId, name },
    { $setOnInsert: { id, createdAt: now }, $set: payload },
    { upsert: !req.params.id, returnDocument: "after" },
  ).lean();
  if (!shift) throw new AppError(404, "SHIFT_NOT_FOUND", "Shift not found.");
  await writeAudit(schoolId, appUserId, "hr.shift_saved", "staff_shift", shift.id, { name });
  res.json({ shift });
}

async function isShiftCheckInEnabled(schoolId) {
  const cfg = await AdminConfig.findOne({ schoolId }).select("attendanceSettings.shiftCheckInEnabled").lean();
  return Boolean(cfg?.attendanceSettings?.shiftCheckInEnabled);
}

export async function getAttendanceSettings(req, res) {
  const enabled = await isShiftCheckInEnabled(req.actor.schoolId);
  res.set("Cache-Control", "no-store").json({ shiftCheckInEnabled: enabled });
}

export async function updateAttendanceSettings(req, res) {
  const { schoolId, appUserId } = req.actor;
  const shiftCheckInEnabled = Boolean(req.body?.shiftCheckInEnabled);
  await AdminConfig.findOneAndUpdate(
    { schoolId },
    { $set: { "attendanceSettings.shiftCheckInEnabled": shiftCheckInEnabled, updatedBy: appUserId, updatedAt: new Date() } },
    { upsert: true, returnDocument: "after" },
  );
  await writeAudit(schoolId, appUserId, "hr.shift_checkin_toggled", "admin_config", schoolId, { shiftCheckInEnabled });
  res.json({ shiftCheckInEnabled });
}

export async function getTodayPunch(req, res) {
  const { schoolId, appUserId } = req.actor;
  const date = todayIsoIST();
  const enabled = await isShiftCheckInEnabled(schoolId);
  if (!enabled) {
    return res.set("Cache-Control", "no-store").json({ enabled: false, date, punch: null, shift: null });
  }
  const staff = await StaffIdentity.findOne({ schoolId, appUserId }).lean();
  const [punch, defaultShift] = await Promise.all([
    staff ? StaffPunchLog.findOne({ schoolId, staffIdentityId: staff.id, date }).lean() : null,
    StaffShift.findOne({ schoolId, isDefault: true, isActive: true }).lean(),
  ]);
  res.set("Cache-Control", "no-store").json({ enabled: true, date, punch, shift: defaultShift });
}

export async function punchStaffAttendance(req, res) {
  const { schoolId, appUserId } = req.actor;
  if (!(await isShiftCheckInEnabled(schoolId))) {
    throw new AppError(403, "SHIFT_CHECKIN_DISABLED", "Shift check-in/check-out is disabled by the school administrator.");
  }
  const mode = req.params.mode === "check-out" ? "check-out" : "check-in";
  const staff = await StaffIdentity.findOne({ schoolId, appUserId, isActive: true }).lean();
  if (!staff) throw new AppError(404, "STAFF_PROFILE_REQUIRED", "No active staff profile is linked to your account.");

  const shift = (await StaffShift.findOne({ schoolId, isDefault: true, isActive: true }).lean())
    || (await StaffShift.findOne({ schoolId, isActive: true }).lean());
  const date = todayIsoIST();
  const now = new Date();
  const nowMins = nowTimeMinutesIST(now);

  let geo = null;
  if (req.body?.lat != null && req.body?.lng != null && shift?.geoLat != null && shift?.geoLng != null) {
    const distanceMeters = haversineMeters(Number(req.body.lat), Number(req.body.lng), shift.geoLat, shift.geoLng);
    const withinFence = distanceMeters <= Number(shift.geoRadiusMeters || 200);
    geo = { lat: Number(req.body.lat), lng: Number(req.body.lng), distanceMeters, withinFence };
    if (shift.requireGeo && !withinFence) {
      throw new AppError(403, "OUTSIDE_GEOFENCE", `You are ${distanceMeters}m from campus (allowed: ${shift.geoRadiusMeters}m).`);
    }
  } else if (shift?.requireGeo) {
    throw new AppError(400, "GPS_REQUIRED", "Location access is required to punch attendance for this shift.");
  }

  let punch = await StaffPunchLog.findOne({ schoolId, staffIdentityId: staff.id, date }).lean();
  if (mode === "check-in") {
    const shiftStart = parseTimeToMinutes(shift?.startTime || "08:00");
    const lateMinutes = Math.max(0, nowMins - (shiftStart + Number(shift?.graceMinutes || 15)));
    punch = await StaffPunchLog.findOneAndUpdate(
      { schoolId, staffIdentityId: staff.id, date },
      {
        $setOnInsert: { id: punch?.id || await nextId("staff_punch_logs"), createdAt: now },
        $set: {
          appUserId,
          shiftId: shift?.id || null,
          checkInAt: punch?.checkInAt || now,
          checkInSource: req.body?.source === "mobile" ? "mobile" : "web",
          checkInGeo: geo,
          lateMinutes,
          updatedAt: now,
        },
      },
      { upsert: true, returnDocument: "after" },
    ).lean();
    await TeacherAttendance.updateOne(
      { schoolId, teacherId: staff.id, date },
      {
        $setOnInsert: {
          id: await nextId("teacher_attendance"),
          approvalStatus: "pending",
          teacherRemarks: lateMinutes > 0 ? `Checked in (${lateMinutes}m late)` : "Checked in on time",
          submittedAt: now,
          revision: 1,
          createdAt: now,
        },
        $set: { attendanceStatus: "present", updatedAt: now },
      },
      { upsert: true },
    );
  } else {
    if (!punch?.checkInAt) {
      throw new AppError(400, "CHECK_IN_FIRST", "Please check in before checking out.");
    }
    const workedMinutes = Math.max(0, Math.round((now.getTime() - new Date(punch.checkInAt).getTime()) / 60000));
    const isHalfDay = shift && workedMinutes < Number(shift.halfDayMinutes || 240);
    punch = await StaffPunchLog.findOneAndUpdate(
      { schoolId, staffIdentityId: staff.id, date },
      {
        $set: {
          checkOutAt: now,
          checkOutSource: req.body?.source === "mobile" ? "mobile" : "web",
          checkOutGeo: geo,
          workedMinutes,
          updatedAt: now,
        },
      },
      { returnDocument: "after" },
    ).lean();
    if (isHalfDay) {
      await TeacherAttendance.updateOne(
        { schoolId, teacherId: staff.id, date },
        { $set: { attendanceStatus: "half_day", teacherRemarks: `Checked out early (${workedMinutes}m worked)`, updatedAt: now } },
      );
    }
  }
  res.json({ date, punch });
}

export async function ingestBiometricPunch(req, res) {
  const { schoolId, appUserId } = req.actor;
  if (!(await isShiftCheckInEnabled(schoolId))) {
    throw new AppError(403, "SHIFT_CHECKIN_DISABLED", "Shift check-in/check-out is disabled by the school administrator.");
  }
  const employeeCode = String(req.body?.employeeCode || "").trim();
  const deviceId = String(req.body?.deviceId || "biometric-device").trim();
  const punchType = req.body?.type === "out" ? "check-out" : "check-in";
  const timestamp = req.body?.timestamp ? new Date(req.body.timestamp) : new Date();
  if (!employeeCode || Number.isNaN(timestamp.getTime())) {
    throw new AppError(400, "VALIDATION_ERROR", "Valid employeeCode and timestamp are required.");
  }
  const staff = await StaffIdentity.findOne({ schoolId, employeeCode }).lean();
  if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", `No employee with code ${employeeCode}.`);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(timestamp);
  const punch = await StaffPunchLog.findOneAndUpdate(
    { schoolId, staffIdentityId: staff.id, date },
    {
      $setOnInsert: { id: await nextId("staff_punch_logs"), appUserId: staff.appUserId, createdAt: new Date() },
      $set: {
        ...(punchType === "check-in"
          ? { checkInAt: timestamp, checkInSource: "biometric" }
          : { checkOutAt: timestamp, checkOutSource: "biometric" }),
        deviceId,
        updatedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();
  await writeAudit(schoolId, appUserId, "hr.biometric_punch_ingested", "staff_punch_log", punch.id, { employeeCode, deviceId, punchType });
  res.status(201).json({ punch });
}
