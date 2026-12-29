import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { connectMongo, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import { AcademicSession, AppUser, AuditEvent, FeeGatewayOrder, FeeObligation, FeePayment, Student } from "../models/index.js";
import { audit, delegable, guard, policy, requireCapability, templates } from "./feePolicy.js";
import { parseFeeAmount, prepareHead, prepareStructure } from "./fees.controller.js";
import { getSchoolAuthorizationPolicy } from "../policy/schoolAuthorizationPolicy.js";

const invalid = message => new AppError(400, "INVALID_FINANCE_REQUEST", message);
const conflict = message => new AppError(409, "FINANCE_CONFLICT", message);
function required(value, field) {
  if (typeof value !== "string" || !value.trim() || value.length > 500) throw invalid("Enter a valid " + field + ".");
  return value.trim();
}

export function checkDecision(request, action, actorId, permissions, authorizationPolicy = null) {
  if (!["approve", "reject", "process"].includes(action)) throw invalid("Choose a valid action.");
  if (action === "process") {
    requireCapability(permissions, "refund");
    if (request.kind !== "refund" || request.status !== "approved") throw conflict("Only approved refunds can be processed.");
    if ((authorizationPolicy?.refunds?.twoPersonApprovalRequired ?? true) && request.reviewedBy === actorId) throw conflict("The approver cannot process this refund.");
  } else {
    requireCapability(permissions, "approve");
    if (request.status !== "pending") throw conflict("This request is no longer pending.");
    if (!(authorizationPolicy?.refunds?.requesterCanApprove ?? false) && request.requestedBy === actorId) throw conflict("Another principal must review your request.");
  }
}

export async function getAccess(req, res) {
  res.set("Cache-Control", "no-store").json({ permissions: await policy(req.actor) });
}

export async function controls(req, res) {
  const { schoolId, appUserId } = req.actor;
  const sessionId = required(req.query.sessionId, "session");
  const db = await connectMongo();
  const academic = await AcademicSession.findOne({ schoolId, id: sessionId }).lean();
  if (!academic) throw new AppError(404, "SESSION_NOT_FOUND", "Session not found.");
  const permissions = await policy(req.actor);
  const state = await db.collection("fee_sessions").findOne({ schoolId, sessionId });
  const settings = permissions.includes("permissions") && await db.collection("fee_permissions").findOne({ _id: schoolId });
  const scope = { schoolId, sessionId: { $in: [sessionId, null] } };
  if (!permissions.includes("auditAll")) scope.$or = [{ requestedBy: appUserId }, { kind: "refund", status: "approved" }];
  const requests = db.collection("fee_requests");
  const open = await requests.find({ ...scope, pendingKey: { $exists: true } }).sort({ createdAt: -1 }).toArray();
  const recent = await requests.find({ ...scope, pendingKey: { $exists: false } }).sort({ updatedAt: -1 }).limit(30).toArray();
  const rows = [...open, ...recent];
  const filter = { schoolId, action: /^fee\./ };
  if (!permissions.includes("auditAll")) {
    filter.actorUserId = appUserId;
    // Student IDs and staff account IDs use independent counters.
    filter.action = { $regex: /^fee\./, $ne: "fee.online.confirmed" };
  }
  const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
  const events = await AuditEvent.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 30).limit(31).lean();
  const ids = [...events.map(row => row.actorUserId), ...rows.flatMap(row => [row.requestedBy, row.reviewedBy, row.processedBy])].filter(Boolean);
  const users = await AppUser.find({ schoolId, id: { $in: ids } }, "id fullName").lean();
  const names = new Map(users.map(user => [user.id, user.fullName]));
  res.set("Cache-Control", "no-store").json({
    permissions, locked: Boolean(state?.locked || academic.status === "closed"), closed: academic.status === "closed",
    settings: permissions.includes("permissions") ? { extra: settings?.extra ?? {}, templates, delegable } : undefined,
    requests: rows.map(({ _id, kind, status, preview, reason, requestedBy, reviewedBy, processedBy, note, reference, createdAt }) => ({
      id: _id, kind, status, preview, reason, note, reference, createdAt,
      requester: names.get(requestedBy) ?? requestedBy, reviewer: names.get(reviewedBy) ?? reviewedBy,
      processor: names.get(processedBy) ?? processedBy, own: requestedBy === appUserId, reviewed: reviewedBy === appUserId,
    })),
    more: events.length > 30,
    events: events.slice(0, 30).map(row => ({ ...row, actor: row.action === "fee.online.confirmed" ? "Student " + row.actorUserId : names.get(row.actorUserId) ?? row.actorUserId })),
  });
}

async function adjustment(kind, actor, body, session, apply) {
  const { schoolId } = actor;
  const id = required(body.targetId, "record");
  const sessionId = required(body.sessionId, "session");
  const scope = { schoolId, sessionId };
  const concession = kind === "concession";
  const payment = !concession && await FeePayment.findOne({ ...scope, id, status: "confirmed" }, null, { session }).lean();
  if (!concession && !payment) throw conflict("Select a confirmed payment in this session.");
  const due = await FeeObligation.findOne({ ...scope, id: concession ? id : payment.obligationId,
    status: concession ? "pending" : "paid" }, null, { session }).lean();
  if (!due) throw conflict("The installment is no longer eligible.");
  const student = await Student.findOne({ schoolId, id: due.studentId }, "fullName admissionNumber", { session }).lean();
  if (!student) throw conflict("Student not found.");
  const amount = concession ? parseFeeAmount(body.amount) : payment.amount;
  if (concession) {
    if (amount > due.amount) throw invalid("Concession exceeds outstanding fees.");
    const query = { ...scope, obligationId: id };
    if (await FeePayment.exists({ ...query, status: { $in: ["pending-clearance", "confirmed"] } }).session(session)
      || await FeeGatewayOrder.exists({ ...query, status: "created", expiresAt: { $gt: new Date() } }).session(session)) {
      throw conflict("A payment or checkout is in progress.");
    }
    if (apply) await FeeObligation.updateOne({ ...scope, id }, {
      $inc: { concession: amount, concessionAmount: amount, amount: -amount },
      $set: { originalAmount: due.originalAmount ?? due.amount, status: amount === due.amount ? "waived" : "pending" },
    }, { session });
  } else if (apply) {
    await FeePayment.updateOne({ ...scope, id, status: "confirmed" }, {
      $set: { status: kind === "refund" ? "refunded" : "cancelled", activePaymentKey: null },
    }, { session });
    await FeeObligation.updateOne({ ...scope, id: due.id }, { $set: { status: "pending", paidAt: null } }, { session });
  }
  return { name: student.fullName + " · " + student.admissionNumber, installment: due.installmentName,
    receipt: payment?.receiptNumber, dueDate: due.dueDate, amount, original: due.amount, targetId: id };
}

async function prepare(kind, actor, target, body, session, apply = false) {
  const context = { actor, params: { id: target }, body };
  if (kind === "head") return prepareHead(context, session, apply);
  if (kind === "structure") return prepareStructure(context, session, apply);
  return adjustment(kind, actor, body, session, apply);
}

export function submit(kind) {
  return async (req, res) => {
    const { schoolId, appUserId } = req.actor;
    const config = kind === "head" || kind === "structure";
    const body = req.body ?? {};
    const reason = config ? "" : required(body.reason, "reason");
    const sessionId = kind === "head" ? null : required(body.sessionId, "session");
    const target = config ? req.params.id ?? null : required(body.targetId, "record");
    if (kind === "head") {
      if (!target || body.name !== undefined) {
        if (typeof body.name !== "string" || !body.name.trim()) {
          throw new AppError(400, "VALIDATION_ERROR", "Enter a valid name.");
        }
      }
      if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
        throw new AppError(400, "INVALID_STATUS", "Choose an active status.");
      }
    }
    const id = randomUUID();
    await withMongoTransaction(async (session, db) => {
      await guard(schoolId, sessionId, session, req.actor, config ? "configure" : kind);
      const preview = await prepare(kind, req.actor, target, body, session);
      const pendingKey = config ? [kind, sessionId, target || "new-" + preview.name?.toLowerCase()].join("/")
        : (kind === "concession" ? "due/" : "payment/") + target;
      const requests = db.collection("fee_requests");
      if (await requests.findOne({ schoolId, pendingKey }, { session })) throw conflict("A request is already awaiting review.");
      await requests.insertOne({ _id: id, schoolId, sessionId, kind, pendingKey, target, body, preview: JSON.parse(JSON.stringify(preview)), reason,
        requestedBy: appUserId, status: "pending", createdAt: new Date() }, { session });
      await audit(session, req, "fee." + kind + ".requested", "fee_request", id, { sessionId, target, reason, amount: preview.amount });
    });
    res.status(202).json({ requestId: id, status: "pending" });
  };
}

export async function decide(req, res) {
  const { schoolId, appUserId } = req.actor;
  const { action, note, reference } = req.body ?? {};
  await withMongoTransaction(async (session, db) => {
    const requests = db.collection("fee_requests");
    const scope = { schoolId, _id: req.params.id };
    const row = await requests.findOne(scope, { session });
    if (!row) throw new AppError(404, "REQUEST_NOT_FOUND", "Request not found.");
    const authorizationPolicy = await getSchoolAuthorizationPolicy(schoolId, session);
    checkDecision(row, action, appUserId, await policy(req.actor, session), authorizationPolicy);
    const process = action === "process";
    const reject = action === "reject";
    const awaitPayout = row.kind === "refund" && action === "approve";
    const changes = { updatedAt: new Date(), status: reject ? "rejected" : awaitPayout ? "approved" : "completed" };
    if (process) {
      changes.processedBy = appUserId;
      changes.reference = required(reference, "payout reference");
    } else {
      changes.reviewedBy = appUserId;
      if (reject) changes.note = required(note, "rejection reason");
    }
    if (!reject) {
      await guard(schoolId, row.sessionId, session, req.actor, process ? "refund" : "approve");
      const preview = await prepare(row.kind, req.actor, row.target, row.body, session);
      if (!isDeepStrictEqual(JSON.parse(JSON.stringify(preview)), row.preview)) {
        throw conflict("The underlying record changed. Reject this request and submit a new one.");
      }
      if (!awaitPayout) await prepare(row.kind, req.actor, row.target, row.body, session, true);
    }
    await requests.updateOne(scope, { $set: changes, ...(!awaitPayout && { $unset: { pendingKey: "" } }) }, { session });
    await audit(session, req, "fee." + row.kind + "." + changes.status, "fee_request", row._id,
      { sessionId: row.sessionId, target: row.target, amount: row.preview.amount, reason: row.reason, ...changes });
  });
  res.json({ success: true });
}

export async function lockSession(req, res) {
  const { schoolId } = req.actor;
  const sessionId = required(req.body?.sessionId, "session");
  const reason = required(req.body.reason, "reason");
  const locked = req.body.locked;
  if (typeof locked !== "boolean") throw invalid("Choose lock or unlock.");
  await withMongoTransaction(async (session, db) => {
    const scope = { schoolId, sessionId };
    if (!await AcademicSession.exists({ schoolId, id: sessionId, status: { $ne: "closed" } }).session(session)) throw conflict("Choose an open academic session.");
    if (locked && await FeeGatewayOrder.exists({ ...scope, status: "created", expiresAt: { $gt: new Date() } }).session(session)) {
      throw conflict("Wait for active checkouts to finish before locking.");
    }
    await db.collection("fee_sessions").updateOne(scope, { $set: { locked }, $inc: { revision: 1 } }, { session, upsert: true });
    await audit(session, req, locked ? "fee.session.locked" : "fee.session.unlocked", "academic_session", sessionId, { reason });
  });
  res.json({ locked });
}

export async function updatePermissions(req, res) {
  const { role, extra } = req.body ?? {};
  if (!Object.hasOwn(templates, role) || !Array.isArray(extra) || extra.some(key => !delegable.includes(key) || templates[role].includes(key))) {
    throw invalid("Choose additional operational permissions for a finance role.");
  }
  await withMongoTransaction(async (session, db) => {
    await db.collection("fee_permissions").updateOne({ _id: req.actor.schoolId },
      { $set: { ["extra." + role]: [...new Set(extra)] }, $inc: { revision: 1 } }, { upsert: true, session });
    await audit(session, req, "fee.permissions.updated", "role", role, { extra });
  });
  res.json({ success: true });
}
