import crypto from "node:crypto";
import net from "node:net";
import tls from "node:tls";
import config from "../config/config.js";
import { AppError } from "../middleware/requestContext.js";
import { AdminConfig } from "../models/index.js";

export const DEFAULT_COMMUNICATION_TEMPLATES = {
  absentAlert: "Dear Parent, {studentName} was marked absent on {date}.",
  feeReminder: "Dear Parent, fee payment of {amount} for {studentName} is due on {dueDate}.",
  leaveDecision: "Your leave request ({startDate} to {endDate}) has been {status}.",
  resultPublished: "Exam results for {examName} are now published in the school portal.",
};

export const SAMPLE_TEMPLATE_VARS = {
  studentName: "Aarav Sharma",
  date: "2026-12-28",
  amount: "INR 4,500",
  dueDate: "2027-01-10",
  startDate: "2027-01-04",
  endDate: "2027-01-06",
  status: "approved",
  examName: "Mid-Term Examination 2026",
};

function getEncryptionKey() {
  const secret = process.env.COMMUNICATION_ENCRYPTION_KEY || config.JWT_SECRET;
  if (!secret) {
    throw new AppError(
      500,
      "ENCRYPTION_KEY_MISSING",
      "Server secret key is not configured for encrypting gateway credentials.",
    );
  }
  return crypto.createHash("sha256").update(String(secret)).digest();
}

export function encryptSecret(plain) {
  const value = String(plain ?? "");
  if (!value) return "";
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(payload) {
  const raw = String(payload ?? "").trim();
  if (!raw) return "";
  const parts = raw.split(":");
  if (parts.length !== 3) {
    throw new AppError(500, "INVALID_STORED_SECRET", "Stored gateway credential could not be read. Re-save it in settings.");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function renderTemplate(template, vars = SAMPLE_TEMPLATE_VARS) {
  return String(template ?? "").replace(/\{(\w+)\}/g, (match, key) =>
    Object.hasOwn(vars, key) ? String(vars[key]) : match,
  );
}

export function sanitizeCommunication(raw) {
  const comm = raw ?? {};
  return {
    smtp: {
      enabled: Boolean(comm.smtp?.enabled),
      host: String(comm.smtp?.host ?? ""),
      port: Number(comm.smtp?.port) || 587,
      fromName: String(comm.smtp?.fromName ?? ""),
      fromEmail: String(comm.smtp?.fromEmail ?? ""),
      username: String(comm.smtp?.username ?? ""),
      hasPassword: Boolean(comm.smtp?.hasPassword || comm.smtp?.passwordEncrypted),
    },
    sms: {
      enabled: Boolean(comm.sms?.enabled),
      provider: String(comm.sms?.provider ?? "custom"),
      apiUrl: String(comm.sms?.apiUrl ?? ""),
      senderId: String(comm.sms?.senderId ?? ""),
      hasApiKey: Boolean(comm.sms?.hasApiKey || comm.sms?.apiKeyEncrypted),
    },
    whatsapp: {
      enabled: Boolean(comm.whatsapp?.enabled),
      provider: String(comm.whatsapp?.provider ?? "meta"),
      phoneNumberId: String(comm.whatsapp?.phoneNumberId ?? ""),
      hasApiKey: Boolean(comm.whatsapp?.hasApiKey || comm.whatsapp?.apiKeyEncrypted),
    },
    templates: {
      absentAlert: String(comm.templates?.absentAlert ?? DEFAULT_COMMUNICATION_TEMPLATES.absentAlert),
      feeReminder: String(comm.templates?.feeReminder ?? DEFAULT_COMMUNICATION_TEMPLATES.feeReminder),
      leaveDecision: String(comm.templates?.leaveDecision ?? DEFAULT_COMMUNICATION_TEMPLATES.leaveDecision),
      resultPublished: String(comm.templates?.resultPublished ?? DEFAULT_COMMUNICATION_TEMPLATES.resultPublished),
    },
  };
}

function readSmtpResponse(socket, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const onError = (err) => {
      cleanup();
      reject(err);
    };
    const onTimeout = () => {
      cleanup();
      reject(new Error("SMTP server timed out."));
    };
    const onData = (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1] ?? "";
      if (/^\d{3} /.test(last)) {
        cleanup();
        resolve({ code: Number(last.slice(0, 3)), text: buffer.trim() });
      }
    };
    const timer = setTimeout(onTimeout, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      socket.off("data", onData);
      socket.off("error", onError);
    }
    socket.on("data", onData);
    socket.on("error", onError);
  });
}

async function sendSmtpCommand(socket, command, expectedCodes) {
  if (command !== null) {
    socket.write(`${command}\r\n`);
  }
  const response = await readSmtpResponse(socket);
  if (!expectedCodes.includes(response.code)) {
    throw new AppError(
      502,
      "SMTP_ERROR",
      `SMTP rejected command (${response.code}): ${response.text.slice(0, 200)}`,
    );
  }
  return response;
}

function cleanHeaderValue(value) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

export async function sendSmtpEmail({ host, port, username, password, fromName, fromEmail, to, subject, text }) {
  const safePort = Number(port) || 587;
  const implicitTls = safePort === 465;

  let socket = implicitTls
    ? tls.connect({ host, port: safePort, servername: host, rejectUnauthorized: true })
    : net.createConnection({ host, port: safePort });

  socket.setTimeout(10000);
  socket.on("timeout", () => socket.destroy(new Error("SMTP connection timed out.")));

  await new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.once(implicitTls ? "secureConnect" : "connect", () => {
      socket.off("error", reject);
      resolve();
    });
  });

  try {
    await sendSmtpCommand(socket, null, [220]);
    const ehlo = await sendSmtpCommand(socket, "EHLO school-erp.local", [250]);

    if (!implicitTls && /STARTTLS/i.test(ehlo.text)) {
      await sendSmtpCommand(socket, "STARTTLS", [220]);
      socket = await new Promise((resolve, reject) => {
        const tlsSocket = tls.connect({ socket, servername: host, rejectUnauthorized: true });
        tlsSocket.once("error", reject);
        tlsSocket.once("secureConnect", () => {
          tlsSocket.off("error", reject);
          resolve(tlsSocket);
        });
      });
      await sendSmtpCommand(socket, "EHLO school-erp.local", [250]);
    }

    if (username && password) {
      await sendSmtpCommand(socket, "AUTH LOGIN", [334]);
      await sendSmtpCommand(socket, Buffer.from(username, "utf8").toString("base64"), [334]);
      await sendSmtpCommand(socket, Buffer.from(password, "utf8").toString("base64"), [235]);
    }

    await sendSmtpCommand(socket, `MAIL FROM:<${cleanHeaderValue(fromEmail)}>`, [250]);
    await sendSmtpCommand(socket, `RCPT TO:<${cleanHeaderValue(to)}>`, [250, 251]);
    await sendSmtpCommand(socket, "DATA", [354]);

    const fromHeader = fromName
      ? `"${cleanHeaderValue(fromName).replaceAll('"', "")}" <${cleanHeaderValue(fromEmail)}>`
      : cleanHeaderValue(fromEmail);
    const body = String(text ?? "").replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
    const payload = [
      `From: ${fromHeader}`,
      `To: <${cleanHeaderValue(to)}>`,
      `Subject: ${cleanHeaderValue(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "",
      body,
      ".",
    ].join("\r\n");

    await sendSmtpCommand(socket, payload, [250]);
    socket.write("QUIT\r\n");
    return { accepted: true };
  } finally {
    if (!socket.destroyed) socket.end();
  }
}

export async function sendSmsMessage({ apiUrl, senderId, apiKey, to, message }) {
  if (!apiUrl || !/^https?:\/\//i.test(apiUrl)) {
    throw new AppError(400, "SMS_URL_REQUIRED", "Configure a valid SMS gateway API URL (http/https) before sending.");
  }
  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ to, from: senderId || undefined, message }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 200);
    throw new AppError(502, "SMS_GATEWAY_ERROR", `SMS gateway responded ${response.status}: ${detail || response.statusText}`);
  }
  return { status: response.status };
}

export async function sendWhatsAppMessage({ provider, phoneNumberId, apiKey, to, message }) {
  if (!phoneNumberId || !apiKey) {
    throw new AppError(400, "WHATSAPP_CONFIG_INCOMPLETE", "Save a WhatsApp phone number ID and API key/access token first.");
  }
  if (provider && provider.toLowerCase() !== "meta") {
    throw new AppError(400, "WHATSAPP_PROVIDER_UNSUPPORTED", `Direct test sending currently supports the "meta" Cloud API provider.`);
  }
  const cleanTo = String(to ?? "").replace(/[^\d]/g, "");
  if (!cleanTo) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter a recipient WhatsApp number with country code.");
  }
  const url = `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: cleanTo,
      type: "text",
      text: { body: message },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 200);
    throw new AppError(502, "WHATSAPP_GATEWAY_ERROR", `WhatsApp API responded ${response.status}: ${detail || response.statusText}`);
  }
  return { status: response.status };
}

export async function testCommunicationChannel({ schoolId, channel, recipient, templateKey }) {
  const cfg = await AdminConfig.findOne({ schoolId }).lean();
  const comm = cfg?.communication ?? {};
  const templates = { ...DEFAULT_COMMUNICATION_TEMPLATES, ...(comm.templates ?? {}) };
  const rawTemplate = templateKey && Object.hasOwn(templates, templateKey)
    ? templates[templateKey]
    : "This is a test notification from School ERP.";
  const rendered = renderTemplate(rawTemplate, SAMPLE_TEMPLATE_VARS);

  if (channel === "smtp") {
    const smtp = comm.smtp ?? {};
    if (!smtp.host || !smtp.fromEmail) {
      throw new AppError(400, "SMTP_CONFIG_INCOMPLETE", "Save SMTP host and from email before sending a test.");
    }
    const password = smtp.passwordEncrypted ? decryptSecret(smtp.passwordEncrypted) : "";
    try {
      await sendSmtpEmail({
        host: smtp.host,
        port: smtp.port,
        username: smtp.username || smtp.fromEmail,
        password,
        fromName: smtp.fromName,
        fromEmail: smtp.fromEmail,
        to: recipient,
        subject: "School ERP — Test Email",
        text: rendered,
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(502, "SMTP_CONNECTION_FAILED", `SMTP delivery failed: ${err.message}`);
    }
    return { ok: true, channel, recipient, preview: rendered, detail: "Test email accepted by SMTP server." };
  }

  if (channel === "sms") {
    const sms = comm.sms ?? {};
    const apiKey = sms.apiKeyEncrypted ? decryptSecret(sms.apiKeyEncrypted) : "";
    try {
      await sendSmsMessage({
        apiUrl: sms.apiUrl,
        senderId: sms.senderId,
        apiKey,
        to: recipient,
        message: rendered,
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(502, "SMS_CONNECTION_FAILED", `SMS delivery failed: ${err.message}`);
    }
    return { ok: true, channel, recipient, preview: rendered, detail: "Test SMS accepted by gateway." };
  }

  if (channel === "whatsapp") {
    const wa = comm.whatsapp ?? {};
    const apiKey = wa.apiKeyEncrypted ? decryptSecret(wa.apiKeyEncrypted) : "";
    try {
      await sendWhatsAppMessage({
        provider: wa.provider,
        phoneNumberId: wa.phoneNumberId,
        apiKey,
        to: recipient,
        message: rendered,
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(502, "WHATSAPP_CONNECTION_FAILED", `WhatsApp delivery failed: ${err.message}`);
    }
    return { ok: true, channel, recipient, preview: rendered, detail: "Test WhatsApp message accepted by Meta API." };
  }

  throw new AppError(400, "VALIDATION_ERROR", "Choose smtp, sms, or whatsapp.");
}
