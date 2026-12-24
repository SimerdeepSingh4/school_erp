import { nextId } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AdminConfig,
  AppUser,
  AttendanceMark,
  AuditEvent,
  AuthSession,
  FeePayment,
  StaffIdentity,
  Student,
} from "../models/index.js";

export const PERMISSION_CATALOG = [
  { key: "view_overview", label: "View overview dashboards" },
  { key: "manage_staff", label: "Manage staff directory" },
  { key: "manage_admissions", label: "Manage admissions & inquiries" },
  { key: "manage_students", label: "Manage student records & archive" },
  { key: "manage_attendance", label: "Mark & manage attendance" },
  { key: "manage_leaves", label: "Review student leave requests" },
  { key: "manage_timetable", label: "Manage timetable & lessons" },
  { key: "manage_exams", label: "Manage exams & date sheets" },
  { key: "manage_results", label: "Enter & release results" },
  { key: "manage_fees", label: "Collect & manage fees" },
  { key: "manage_payroll", label: "View & manage payroll" },
  { key: "manage_library", label: "Manage library titles & loans" },
  { key: "export_data", label: "Export school data & backups" },
];

export const CONFIGURABLE_ROLES = [
  "principal",
  "teacher",
  "class_teacher",
  "subject_teacher",
  "examination_controller",
  "academic_coordinator",
  "admissions",
  "registrar",
  "accounts",
  "hr",
  "librarian",
  "student",
  "parent",
];

const DEFAULT_ROLE_PERMISSIONS = {
  principal: [
    "view_overview",
    "manage_staff",
    "manage_admissions",
    "manage_students",
    "manage_attendance",
    "manage_leaves",
    "manage_timetable",
    "manage_exams",
    "manage_results",
    "manage_fees",
  ],
  teacher: ["manage_attendance", "manage_leaves", "manage_timetable", "manage_exams", "manage_results"],
  class_teacher: ["manage_attendance", "manage_leaves", "manage_timetable", "manage_exams", "manage_results"],
  subject_teacher: ["manage_attendance", "manage_leaves", "manage_timetable", "manage_exams", "manage_results"],
  examination_controller: ["view_overview", "manage_exams", "manage_results"],
  academic_coordinator: ["view_overview", "manage_timetable", "manage_exams", "manage_results", "manage_students"],
  admissions: ["manage_admissions"],
  registrar: ["manage_admissions", "manage_students"],
  accounts: ["view_overview", "manage_fees"],
  hr: ["view_overview", "manage_staff", "manage_leaves", "manage_payroll"],
  librarian: ["manage_library"],
  student: ["view_overview"],
  parent: ["view_overview"],
};

const csvCell = (value) => {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

function toCsv(headers, rows) {
  return [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");
}

async function getOrInitConfig(schoolId) {
  let cfg = await AdminConfig.findOne({ schoolId }).lean();
  if (!cfg) {
    cfg = {
      schoolId,
      communication: {
        smtp: { enabled: false, host: "", port: 587, fromName: "", fromEmail: "", username: "", hasPassword: false },
        sms: { enabled: false, provider: "custom", senderId: "", hasApiKey: false },
        whatsapp: { enabled: false, provider: "meta", phoneNumberId: "", hasApiKey: false },
        templates: {
          absentAlert: "Dear Parent, {studentName} was marked absent on {date}.",
          feeReminder: "Dear Parent, fee payment of {amount} for {studentName} is due on {dueDate}.",
          leaveDecision: "Your leave request ({startDate} to {endDate}) has been {status}.",
          resultPublished: "Exam results for {examName} are now published in the school portal.",
        },
      },
      security: {
        minPasswordLength: 8,
        requireUppercase: true,
        requireNumber: true,
        requireSpecialChar: false,
        sessionMaxHours: 336,
        maxConcurrentSessions: 5,
      },
      rolePermissions: DEFAULT_ROLE_PERMISSIONS,
    };
  }
  return cfg;
}

async function writeAudit(schoolId, actorUserId, eventType, payload = {}) {
  try {
    await AuditEvent.create({
      id: await nextId("audit_events"),
      schoolId,
      actorUserId,
      eventType,
      entityType: "admin_config",
      entityId: schoolId,
      payload,
      createdAt: new Date(),
    });
  } catch {
    // Non-blocking audit write
  }
}

// ---------- Data Export & Backup Center ----------

export async function getExportSummary(req, res) {
  const { schoolId } = req.actor;
  const [students, staff, attendance, fees, audit] = await Promise.all([
    Student.countDocuments({ schoolId }),
    StaffIdentity.countDocuments({ schoolId }),
    AttendanceMark.countDocuments({ schoolId }),
    FeePayment.countDocuments({ schoolId }),
    AuditEvent.countDocuments({ schoolId }),
  ]);

  res.set("Cache-Control", "no-store").json({
    datasets: [
      { id: "students", label: "Students directory", count: students },
      { id: "staff", label: "Staff directory", count: staff },
      { id: "attendance", label: "Attendance marks", count: attendance },
      { id: "fees", label: "Fee payments", count: fees },
      { id: "audit", label: "Audit logs", count: audit },
    ],
  });
}

export async function exportDataset(req, res) {
  const { schoolId, appUserId } = req.actor;
  const dataset = String(req.params.dataset ?? "").trim();
  const format = String(req.query?.format ?? "csv").trim().toLowerCase() === "json" ? "json" : "csv";

  let headers;
  let rows;
  let raw;

  if (dataset === "students") {
    raw = await Student.find({ schoolId }).sort({ fullName: 1 }).lean();
    headers = ["ID", "Admission Number", "Full Name", "Date of Birth", "Gender", "Email", "Phone", "Status"];
    rows = raw.map((s) => [s.id, s.admissionNumber, s.fullName, s.dateOfBirth, s.gender, s.email, s.phone, s.status]);
  } else if (dataset === "staff") {
    raw = await StaffIdentity.find({ schoolId }).sort({ employeeCode: 1 }).lean();
    headers = ["ID", "Employee Code", "Full Name", "Email", "Job Title", "Department", "Phone", "Active"];
    rows = raw.map((s) => [s.id, s.employeeCode, s.fullName, s.email, s.jobTitle, s.department, s.phone, s.isActive ? "Yes" : "No"]);
  } else if (dataset === "attendance") {
    raw = await AttendanceMark.find({ schoolId }).sort({ schoolDate: -1 }).limit(10000).lean();
    headers = ["ID", "Date", "Section ID", "Student ID", "Mark", "Marked At"];
    rows = raw.map((m) => [m.id, m.schoolDate, m.sectionId, m.studentId, m.mark, m.markedAt]);
  } else if (dataset === "fees") {
    raw = await FeePayment.find({ schoolId }).sort({ paymentDate: -1 }).limit(10000).lean();
    headers = ["ID", "Receipt Number", "Student ID", "Payment Date", "Method", "Amount (Paise)", "Status", "Reference"];
    rows = raw.map((p) => [p.id, p.receiptNumber, p.studentId, p.paymentDate, p.method, p.amount, p.status, p.reference]);
  } else if (dataset === "audit") {
    raw = await AuditEvent.find({ schoolId }).sort({ createdAt: -1 }).limit(5000).lean();
    headers = ["ID", "Event Type", "Actor User ID", "Entity Type", "Entity ID", "Created At"];
    rows = raw.map((e) => [e.id, e.eventType, e.actorUserId, e.entityType, e.entityId, e.createdAt]);
  } else {
    throw new AppError(400, "VALIDATION_ERROR", "Unsupported export dataset.");
  }

  await writeAudit(schoolId, appUserId, "admin.data_exported", { dataset, format, rowCount: raw.length });

  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (format === "json") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${dataset}-${stamp}.json"`);
    return res.status(200).send(JSON.stringify({ dataset, exportedAt: new Date().toISOString(), count: raw.length, data: raw }, null, 2));
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${dataset}-${stamp}.csv"`);
  return res.status(200).send(toCsv(headers, rows));
}

// ---------- Notification / Communication Settings ----------

export async function getCommunicationSettings(req, res) {
  const cfg = await getOrInitConfig(req.actor.schoolId);
  res.set("Cache-Control", "no-store").json({ communication: cfg.communication });
}

export async function updateCommunicationSettings(req, res) {
  const { schoolId, appUserId } = req.actor;
  const existing = await getOrInitConfig(schoolId);
  const body = req.body?.communication ?? req.body ?? {};

  const smtp = {
    enabled: Boolean(body.smtp?.enabled),
    host: String(body.smtp?.host ?? "").trim().slice(0, 200),
    port: Math.min(65535, Math.max(1, Number(body.smtp?.port) || 587)),
    fromName: String(body.smtp?.fromName ?? "").trim().slice(0, 120),
    fromEmail: String(body.smtp?.fromEmail ?? "").trim().slice(0, 200),
    username: String(body.smtp?.username ?? "").trim().slice(0, 200),
    hasPassword: body.smtp?.password ? true : Boolean(existing.communication?.smtp?.hasPassword),
  };

  const sms = {
    enabled: Boolean(body.sms?.enabled),
    provider: String(body.sms?.provider ?? "custom").trim().slice(0, 60),
    senderId: String(body.sms?.senderId ?? "").trim().slice(0, 40),
    hasApiKey: body.sms?.apiKey ? true : Boolean(existing.communication?.sms?.hasApiKey),
  };

  const whatsapp = {
    enabled: Boolean(body.whatsapp?.enabled),
    provider: String(body.whatsapp?.provider ?? "meta").trim().slice(0, 60),
    phoneNumberId: String(body.whatsapp?.phoneNumberId ?? "").trim().slice(0, 80),
    hasApiKey: body.whatsapp?.apiKey ? true : Boolean(existing.communication?.whatsapp?.hasApiKey),
  };

  const templates = {
    absentAlert: String(body.templates?.absentAlert ?? existing.communication.templates.absentAlert).slice(0, 500),
    feeReminder: String(body.templates?.feeReminder ?? existing.communication.templates.feeReminder).slice(0, 500),
    leaveDecision: String(body.templates?.leaveDecision ?? existing.communication.templates.leaveDecision).slice(0, 500),
    resultPublished: String(body.templates?.resultPublished ?? existing.communication.templates.resultPublished).slice(0, 500),
  };

  const communication = { smtp, sms, whatsapp, templates };
  await AdminConfig.findOneAndUpdate(
    { schoolId },
    { $set: { communication, updatedBy: appUserId, updatedAt: new Date() } },
    { upsert: true, returnDocument: "after" },
  );

  await writeAudit(schoolId, appUserId, "admin.communications_updated", {
    smtpEnabled: smtp.enabled,
    smsEnabled: sms.enabled,
    whatsappEnabled: whatsapp.enabled,
  });

  res.status(200).json({ communication });
}

// ---------- Global Security & Session Controls ----------

export async function getSecuritySettings(req, res) {
  const { schoolId } = req.actor;
  const [cfg, users] = await Promise.all([
    getOrInitConfig(schoolId),
    AppUser.find({ schoolId }).select("id neonAuthUserId fullName email isActive").lean(),
  ]);

  const userBySubject = new Map(users.filter((u) => u.neonAuthUserId).map((u) => [u.neonAuthUserId, u]));
  const subjects = [...userBySubject.keys()];

  const sessions = subjects.length
    ? await AuthSession.find({ subject: { $in: subjects } })
        .sort({ updatedAt: -1, createdAt: -1 })
        .limit(100)
        .select("id subject createdAt updatedAt expiresAt revokedAt revokedReason")
        .lean()
    : [];

  res.set("Cache-Control", "no-store").json({
    security: cfg.security,
    sessions: sessions.map((s) => {
      const user = userBySubject.get(s.subject);
      return {
        id: s.id,
        userId: user?.id ?? null,
        fullName: user?.fullName ?? "Unknown user",
        email: user?.email ?? "",
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        expiresAt: s.expiresAt,
        revokedAt: s.revokedAt ?? null,
        revokedReason: s.revokedReason ?? null,
        isActive: !s.revokedAt && new Date(s.expiresAt) > new Date(),
      };
    }),
  });
}

export async function updateSecuritySettings(req, res) {
  const { schoolId, appUserId } = req.actor;
  const body = req.body?.security ?? req.body ?? {};

  const security = {
    minPasswordLength: Math.min(32, Math.max(8, Number(body.minPasswordLength) || 8)),
    requireUppercase: Boolean(body.requireUppercase),
    requireNumber: Boolean(body.requireNumber),
    requireSpecialChar: Boolean(body.requireSpecialChar),
    sessionMaxHours: Math.min(720, Math.max(1, Number(body.sessionMaxHours) || 336)),
    maxConcurrentSessions: Math.min(20, Math.max(1, Number(body.maxConcurrentSessions) || 5)),
  };

  await AdminConfig.findOneAndUpdate(
    { schoolId },
    { $set: { security, updatedBy: appUserId, updatedAt: new Date() } },
    { upsert: true, returnDocument: "after" },
  );

  await writeAudit(schoolId, appUserId, "admin.security_policy_updated", security);
  res.status(200).json({ security });
}

export async function forceRevokeSession(req, res) {
  const { schoolId, appUserId } = req.actor;
  const sessionId = String(req.params.sessionId ?? "").trim();

  const users = await AppUser.find({ schoolId }).select("neonAuthUserId").lean();
  const subjects = new Set(users.map((u) => u.neonAuthUserId).filter(Boolean));

  const session = await AuthSession.findOne({ id: sessionId });
  if (!session || !subjects.has(session.subject)) {
    throw new AppError(404, "NOT_FOUND", "Session not found for this school.");
  }

  session.revokedAt = new Date();
  session.revokedReason = "admin_force_logout";
  session.updatedAt = new Date();
  await session.save();

  await writeAudit(schoolId, appUserId, "admin.session_revoked", { sessionId });
  res.status(200).json({ revoked: true, sessionId });
}

// ---------- Custom Role / Permission Matrix ----------

export async function getRolePermissions(req, res) {
  const cfg = await getOrInitConfig(req.actor.schoolId);
  const matrix = {};
  for (const role of CONFIGURABLE_ROLES) {
    matrix[role] = Array.isArray(cfg.rolePermissions?.[role])
      ? cfg.rolePermissions[role]
      : DEFAULT_ROLE_PERMISSIONS[role] ?? [];
  }

  res.set("Cache-Control", "no-store").json({
    roles: CONFIGURABLE_ROLES,
    permissions: PERMISSION_CATALOG,
    matrix,
  });
}

export async function updateRolePermissions(req, res) {
  const { schoolId, appUserId } = req.actor;
  const incoming = req.body?.matrix ?? {};
  const validKeys = new Set(PERMISSION_CATALOG.map((p) => p.key));

  const matrix = {};
  for (const role of CONFIGURABLE_ROLES) {
    const list = Array.isArray(incoming[role]) ? incoming[role] : DEFAULT_ROLE_PERMISSIONS[role] ?? [];
    matrix[role] = [...new Set(list.filter((k) => validKeys.has(k)))];
  }

  await AdminConfig.findOneAndUpdate(
    { schoolId },
    { $set: { rolePermissions: matrix, updatedBy: appUserId, updatedAt: new Date() } },
    { upsert: true, returnDocument: "after" },
  );

  await writeAudit(schoolId, appUserId, "admin.role_permissions_updated", {
    rolesUpdated: CONFIGURABLE_ROLES.length,
  });

  res.status(200).json({
    roles: CONFIGURABLE_ROLES,
    permissions: PERMISSION_CATALOG,
    matrix,
  });
}
