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
import { CONFIGURABLE_ROLES, DEFAULT_ROLE_PERMISSIONS, PERMISSION_CATALOG } from "../policy/permissions.js";
import {
  DEFAULT_COMMUNICATION_TEMPLATES,
  encryptSecret,
  sanitizeCommunication,
  testCommunicationChannel,
} from "../services/communicationService.js";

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
      action: eventType,
      targetType: "admin_config",
      targetId: schoolId,
      metadata: payload,
      createdAt: new Date(),
    });
  } catch (err) {
    console.error("[adminControls] audit write failed:", err?.message || err);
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
    const userIds = [...new Set(raw.map((s) => s.appUserId).filter(Boolean))];
    const users = userIds.length
      ? await AppUser.find({ schoolId, id: { $in: userIds } }).select("id fullName email").lean()
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));
    headers = ["ID", "Employee Code", "Full Name", "Email", "Job Title", "Department", "Phone", "Active"];
    rows = raw.map((s) => {
      const u = userById.get(s.appUserId);
      return [s.id, s.employeeCode, s.fullName ?? u?.fullName ?? "", s.email ?? u?.email ?? "", s.jobTitle, s.department, s.phone, s.isActive ? "Yes" : "No"];
    });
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
    headers = ["ID", "Action", "Actor User ID", "Target Type", "Target ID", "Created At"];
    rows = raw.map((e) => [e.id, e.action ?? e.eventType ?? "", e.actorUserId, e.targetType ?? e.entityType ?? "", e.targetId ?? e.entityId ?? "", e.createdAt]);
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
  res.set("Cache-Control", "no-store").json({ communication: sanitizeCommunication(cfg.communication) });
}

export async function updateCommunicationSettings(req, res) {
  const { schoolId, appUserId } = req.actor;
  const existing = await getOrInitConfig(schoolId);
  const body = req.body?.communication ?? req.body ?? {};
  const existingComm = existing.communication ?? {};

  const smtpPasswordInput = typeof body.smtp?.password === "string" ? body.smtp.password : "";
  const smsKeyInput = typeof body.sms?.apiKey === "string" ? body.sms.apiKey.trim() : "";
  const whatsappKeyInput = typeof body.whatsapp?.apiKey === "string" ? body.whatsapp.apiKey.trim() : "";

  const smtpPasswordEncrypted = body.smtp?.clearPassword
    ? ""
    : smtpPasswordInput
      ? encryptSecret(smtpPasswordInput)
      : String(existingComm.smtp?.passwordEncrypted ?? "");
  const smsApiKeyEncrypted = body.sms?.clearApiKey
    ? ""
    : smsKeyInput
      ? encryptSecret(smsKeyInput)
      : String(existingComm.sms?.apiKeyEncrypted ?? "");
  const whatsappApiKeyEncrypted = body.whatsapp?.clearApiKey
    ? ""
    : whatsappKeyInput
      ? encryptSecret(whatsappKeyInput)
      : String(existingComm.whatsapp?.apiKeyEncrypted ?? "");

  const smtp = {
    enabled: Boolean(body.smtp?.enabled),
    host: String(body.smtp?.host ?? "").trim().slice(0, 200),
    port: Math.min(65535, Math.max(1, Number(body.smtp?.port) || 587)),
    fromName: String(body.smtp?.fromName ?? "").trim().slice(0, 120),
    fromEmail: String(body.smtp?.fromEmail ?? "").trim().slice(0, 200),
    username: String(body.smtp?.username ?? "").trim().slice(0, 200),
    hasPassword: Boolean(smtpPasswordEncrypted || (!body.smtp?.clearPassword && existingComm.smtp?.hasPassword)),
    passwordEncrypted: smtpPasswordEncrypted,
  };

  const sms = {
    enabled: Boolean(body.sms?.enabled),
    provider: String(body.sms?.provider ?? "custom").trim().slice(0, 60),
    apiUrl: String(body.sms?.apiUrl ?? "").trim().slice(0, 300),
    senderId: String(body.sms?.senderId ?? "").trim().slice(0, 40),
    hasApiKey: Boolean(smsApiKeyEncrypted || (!body.sms?.clearApiKey && existingComm.sms?.hasApiKey)),
    apiKeyEncrypted: smsApiKeyEncrypted,
  };

  const whatsapp = {
    enabled: Boolean(body.whatsapp?.enabled),
    provider: String(body.whatsapp?.provider ?? "meta").trim().slice(0, 60),
    phoneNumberId: String(body.whatsapp?.phoneNumberId ?? "").trim().slice(0, 80),
    hasApiKey: Boolean(whatsappApiKeyEncrypted || (!body.whatsapp?.clearApiKey && existingComm.whatsapp?.hasApiKey)),
    apiKeyEncrypted: whatsappApiKeyEncrypted,
  };

  if (smtp.enabled && (!smtp.host || !smtp.fromEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(smtp.fromEmail))) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a valid SMTP host and from email before enabling email notifications.");
  }
  if (sms.enabled && (!sms.senderId || !/^https?:\/\//i.test(sms.apiUrl))) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a valid SMS API URL (http/https) and sender ID before enabling SMS alerts.");
  }
  if (whatsapp.enabled && !whatsapp.phoneNumberId) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a WhatsApp phone number ID before enabling WhatsApp alerts.");
  }

  const templates = {
    absentAlert: String(body.templates?.absentAlert ?? existingComm.templates?.absentAlert ?? DEFAULT_COMMUNICATION_TEMPLATES.absentAlert).slice(0, 500),
    feeReminder: String(body.templates?.feeReminder ?? existingComm.templates?.feeReminder ?? DEFAULT_COMMUNICATION_TEMPLATES.feeReminder).slice(0, 500),
    leaveDecision: String(body.templates?.leaveDecision ?? existingComm.templates?.leaveDecision ?? DEFAULT_COMMUNICATION_TEMPLATES.leaveDecision).slice(0, 500),
    resultPublished: String(body.templates?.resultPublished ?? existingComm.templates?.resultPublished ?? DEFAULT_COMMUNICATION_TEMPLATES.resultPublished).slice(0, 500),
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

  res.status(200).json({ communication: sanitizeCommunication(communication) });
}

export async function testCommunication(req, res) {
  const { schoolId, appUserId } = req.actor;
  const channel = String(req.body?.channel ?? "").trim().toLowerCase();
  const recipient = String(req.body?.recipient ?? "").trim().slice(0, 200);
  const templateKey = typeof req.body?.templateKey === "string" ? req.body.templateKey.trim() : "";

  if (!["smtp", "sms", "whatsapp"].includes(channel)) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose a valid channel (smtp, sms, or whatsapp).");
  }
  if (!recipient) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a recipient email address or phone number.");
  }
  if (channel === "smtp" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a valid recipient email address for SMTP test.");
  }

  const result = await testCommunicationChannel({ schoolId, channel, recipient, templateKey });
  await writeAudit(schoolId, appUserId, "admin.communication_test_sent", {
    channel,
    templateKey: templateKey || "default",
  });
  res.status(200).json(result);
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
