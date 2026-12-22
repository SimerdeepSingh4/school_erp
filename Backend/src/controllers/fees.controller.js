import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import { AcademicSession, AppUser, FeeConcession, FeeGatewayEvent, FeeGatewayOrder, FeeHead, FeeObligation, FeePayment, FeePolicy, FeeStructure, FeeStructureGroup, School, SchoolClass, Section, Student, StudentAccess, StudentEnrolment, StudentPlacement } from "../models/index.js";
import config from "../config/config.js";
import { audit, guard, policy } from "./feePolicy.js";
import crypto from "node:crypto";
const FREQUENCIES = ["one-time", "monthly", "quarterly", "half-yearly", "yearly"];
const METHODS = ["cash", "upi", "bank-transfer", "cheque", "online"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (value) => DATE.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
const text = (v, f) => { const x = String(v ?? "").trim(); if (!x) throw new AppError(400, "VALIDATION_ERROR", f + " is required.", [{ field: f, message: "This field is required." }]); return x; };
export const parseFeeAmount = (v, f = "amount") => { const x = Number(v); if (!Number.isSafeInteger(x) || x < 1) throw new AppError(400, "VALIDATION_ERROR", f + " must be a positive whole number of paise.", [{ field: f, message: "Enter a positive amount in paise." }]); return x; };
const amount = parseFeeAmount;
export function requireFullInstallmentPayment(paidAmount, dueAmount) {
  const paid = amount(paidAmount);
  if (paid !== dueAmount) throw new AppError(400, "FULL_INSTALLMENT_REQUIRED", "Collect the full outstanding installment amount.");
  return paid;
}
export function computeConcessionAmount({ mode, value, netAmount }) {
  const cleanNet = parseFeeAmount(netAmount, "netAmount");
  const cleanValue = parseFeeAmount(value, "value");
  const discount = mode === "percentage"
    ? (cleanValue > 100 ? (() => { throw new AppError(400, "VALIDATION_ERROR", "Percentage concession cannot exceed 100."); })() : Math.round((cleanNet * cleanValue) / 100))
    : cleanValue;
  if (discount < 1 || discount >= cleanNet) {
    throw new AppError(400, "INVALID_CONCESSION_AMOUNT", "Concession must be positive and leave at least 1 paisa payable.");
  }
  return discount;
}
export function computeLateFeeAmount({ policy, dueDate, asOfDate }) {
  if (!policy || policy.lateFeeMode === "none" || !policy.lateFeeAmount) return 0;
  if (!validDate(dueDate) || !validDate(asOfDate) || asOfDate <= dueDate) return 0;
  const overdueDays = Math.floor((Date.parse(`${asOfDate}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86400000);
  const chargeableDays = Math.max(0, overdueDays - (Number(policy.graceDays) || 0));
  if (chargeableDays <= 0) return 0;
  const raw = policy.lateFeeMode === "fixed" ? Number(policy.lateFeeAmount) : chargeableDays * Number(policy.lateFeeAmount);
  return policy.lateFeeCap != null ? Math.min(raw, Number(policy.lateFeeCap)) : raw;
}
export function verifyRazorpayWebhookSignature(rawBody, signature, secret) {
  if (!secret || !signature || typeof rawBody !== "string") return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
  let supplied;
  try { supplied = Buffer.from(String(signature), "hex"); } catch { return false; }
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}
export function ensureFeeScheduleCanBeRebuilt(obligations, paymentObligationIds) {
  const paidIds = new Set(paymentObligationIds);
  if (obligations.some((item) => item.status !== "pending" || paidIds.has(item.id))) {
    throw new AppError(409, "FEE_SCHEDULE_HAS_PAYMENTS", "This fee list has paid or recorded payments. Its existing student dues cannot be rescheduled.");
  }
}
async function resolvePlacement(schoolId, sessionId, placementId, session) {
  const placement = await StudentPlacement.findOne({ schoolId, sessionId, id: placementId }, null, { session }).lean();
  if (!placement || placement.endsBefore) throw new AppError(404, "PLACEMENT_NOT_FOUND", "Student placement not found.");
  const enrolment = await StudentEnrolment.findOne({ schoolId, id: placement.enrolmentId, academicSessionId: sessionId }, null, { session }).lean();
  const student = enrolment && await Student.findOne({ schoolId, id: enrolment.studentId }, null, { session }).lean();
  if (!enrolment || !student) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
  return { placement, enrolment, student };
}

export async function getFeeSummary(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = text(req.query.sessionId, "sessionId");
  await connectMongo();
  if (!await AcademicSession.exists({ schoolId, id: sessionId })) {
    throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
  }
  const confirmed = { schoolId, sessionId, status: "confirmed" };
  const sum = { $group: { _id: null, total: { $sum: "$amount" } } };
  const [collections, dues, recent] = await Promise.all([
    FeePayment.aggregate([{ $match: confirmed }, sum]),
    FeeObligation.aggregate([{ $match: { schoolId, sessionId, status: "pending" } }, sum]),
    FeePayment.find(confirmed, "id studentId receiptNumber method amount")
      .sort({ createdAt: -1, id: -1 }).limit(5).lean(),
  ]);
  const students = await Student.find({ schoolId, id: { $in: recent.map((row) => row.studentId) } }, "id fullName").lean();
  const names = new Map(students.map(({ id, fullName }) => [id, fullName]));
  res.set("Cache-Control", "no-store").json({
    collected: collections[0]?.total ?? 0,
    outstanding: dues[0]?.total ?? 0,
    payments: recent.map(({ id, studentId, receiptNumber, method, amount }) => ({
      id, receiptNumber, method, amount, studentName: names.get(studentId) ?? null,
    })),
  });
}

export async function getFeeWorkspace(req, res) {
  await connectMongo(); const schoolId = req.actor.schoolId;
  const [sessions, classes, heads] = await Promise.all([AcademicSession.find({ schoolId }).sort({ startDate: -1 }).lean(), SchoolClass.find({ schoolId }).sort({ sortOrder: 1, name: 1 }).lean(), FeeHead.find({ schoolId }).sort({ name: 1 }).lean()]);
  const sessionId = String(req.query.sessionId || (sessions.find((s) => s.isCurrent) || sessions[0] || {}).id || "");
  const session = sessions.find((s) => s.id === sessionId);
  if (sessionId && !session) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
  const [sections, feeRows, structureGroups, obligations, payments] = await Promise.all([
    sessionId ? Section.find({ schoolId, academicSessionId: sessionId }).sort({ sortOrder: 1, name: 1 }).lean() : [],
    sessionId ? FeeStructure.find({ schoolId, sessionId }).sort({ classId: 1 }).lean() : [],
    sessionId ? FeeStructureGroup.find({ schoolId, sessionId }).sort({ classId: 1, name: 1 }).lean() : [],
    sessionId ? FeeObligation.find({ schoolId, sessionId, status: { $ne: "superseded" } }).sort({ dueDate: 1 }).lean() : [],
    sessionId ? FeePayment.find({ schoolId, sessionId }).sort({ createdAt: -1 }).limit(200).lean() : [],
  ]);
  const groupedStructureIds = new Set(structureGroups.flatMap((group) => group.structureIds || []));
  const groupedIds = new Set(structureGroups.map((group) => group.id));
  const structures = [
    ...structureGroups.map((group) => {
      const classItems = feeRows.filter((row) => row.groupId === group.id && row.groupVersion === group.version && (group.structureIds || []).includes(row.id));
      const items = [...new Map(classItems.map((item) => [item.feeHeadId, item])).values()];
      return { ...group, classIds: group.classIds?.length ? group.classIds : [group.classId], feeItems: items, amount: items.reduce((sum, item) => sum + item.amount, 0), feeHeadIds: items.map((item) => item.feeHeadId), frequency: [...new Set(items.map((item) => item.frequency))].join(", ") };
    }),
    ...feeRows.filter((row) => !groupedStructureIds.has(row.id) && !row.groupId && !groupedIds.has(row.id)),
  ];
  const studentIds = [...new Set([...obligations.map((o) => o.studentId), ...payments.map((p) => p.studentId)])];
  const collectorIds = [...new Set(payments.map((p) => p.collectedBy))];
  const [students, users, school] = await Promise.all([
    studentIds.length ? Student.find({ schoolId, id: { $in: studentIds } }, "id fullName admissionNumber").lean() : [],
    collectorIds.length ? AppUser.find({ schoolId, id: { $in: collectorIds } }, "id fullName").lean() : [],
    School.findOne({ id: schoolId }, "id name code").lean(),
  ]);
  const paymentSummary = sessionId ? await FeePayment.aggregate([
    { $match: { schoolId, sessionId } },
    { $group: { _id: null, collected: { $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, "$amount", 0] } }, today: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "confirmed"] }, { $eq: ["$paymentDate", new Date().toISOString().slice(0, 10)] }] }, "$amount", 0] } }, pendingCheque: { $sum: { $cond: [{ $and: [{ $eq: ["$method", "cheque"] }, { $eq: ["$status", "pending-clearance"] }] }, "$amount", 0] } }, pendingChequeCount: { $sum: { $cond: [{ $and: [{ $eq: ["$method", "cheque"] }, { $eq: ["$status", "pending-clearance"] }] }, 1, 0] } } } },
  ]) : [];
  const byStudent = new Map(students.map((s) => [s.id, s])); const today = new Date().toISOString().slice(0, 10);
  const studentLedgerTotals = new Map();
  for (const obligation of obligations) {
    const current = studentLedgerTotals.get(obligation.studentId) || { paid: 0, pending: 0 };
    current[obligation.status] = (current[obligation.status] || 0) + 1;
    studentLedgerTotals.set(obligation.studentId, current);
  }
  const totals = { assigned: obligations.reduce((n, o) => n + o.amount, 0), collected: paymentSummary[0]?.collected || 0, outstanding: obligations.filter((o) => o.status === "pending").reduce((n, o) => n + o.amount, 0), overdue: obligations.filter((o) => o.status === "pending" && o.dueDate < today).reduce((n, o) => n + o.amount, 0), today: paymentSummary[0]?.today || 0, paidStudents: [...studentLedgerTotals.values()].filter((counts) => counts.paid > 0 && counts.pending === 0).length, pendingStudents: [...studentLedgerTotals.values()].filter((counts) => counts.pending > 0).length };
  const db = await connectMongo();
  const state = sessionId && await db.collection("fee_sessions").findOne({ schoolId, sessionId });
  const locked = Boolean(state?.locked || session?.status === "closed");
  res.json({ permissions: await policy(req.actor), locked, session, sessions, classes, sections, heads, structures, obligations: obligations.map((o) => ({ ...o, student: byStudent.get(o.studentId) || null })), payments: payments.map((p) => ({ ...p, student: byStudent.get(p.studentId) || null, collectorName: (users.find((u) => u.id === p.collectedBy) || {}).fullName || "" })), school, totals, onlinePaymentsConfigured: Boolean(config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET), razorpayKeyId: config.RAZORPAY_KEY_ID });
}

async function resolveActiveStudentPlacement(schoolId, studentId) {
  const enrolments = await StudentEnrolment.find({ schoolId, studentId, status: "active" }).sort({ enrolledAt: -1, id: -1 }).lean();
  if (!enrolments.length) return { enrolment: null, placement: null };
  const enrolmentIds = enrolments.map((e) => e.id);
  const placement = await StudentPlacement.findOne({ schoolId, enrolmentId: { $in: enrolmentIds }, endsBefore: null }).sort({ startsOn: -1, id: -1 }).lean();
  if (!placement) return { enrolment: null, placement: null };
  const enrolment = enrolments.find((e) => e.id === placement.enrolmentId) || null;
  return { enrolment, placement };
}

export async function getStudentFeeSummary(req, res) {
  const access = await StudentAccess.findOne({ authSubject: req.identity.subject, activatedAt: { $ne: null }, revokedAt: null }).lean();
  if (!access) throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "Activated student access is required.");
  const { placement } = await resolveActiveStudentPlacement(access.schoolId, access.studentId);
  if (!placement) throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "A current student placement is required.");
  const obligations = await FeeObligation.find({ schoolId: access.schoolId, studentId: access.studentId, sessionId: placement.sessionId, status: { $ne: "superseded" } }).sort({ dueDate: 1, feeHeadName: 1 }).lean();
  const payments = obligations.length ? await FeePayment.find({ schoolId: access.schoolId, sessionId: placement.sessionId, studentId: access.studentId, obligationId: { $in: obligations.map((row) => row.id) }, status: { $in: ["confirmed", "pending-clearance", "bounced", "failed"] } }).sort({ createdAt: -1 }).lean() : [];
  const [academicSession, studentClass, studentSection] = await Promise.all([
    AcademicSession.findOne({ schoolId: access.schoolId, id: placement.sessionId }, "id name").lean(),
    SchoolClass.findOne({ schoolId: access.schoolId, id: placement.classId }, "name").lean(),
    Section.findOne({ schoolId: access.schoolId, id: placement.sectionId }, "name").lean(),
  ]);
  const paid = obligations.filter((row) => row.status === "paid").reduce((sum, row) => sum + row.amount, 0);
  const total = obligations.reduce((sum, row) => sum + row.amount, 0);
  const pendingCheque = payments.filter((payment) => payment.method === "cheque" && payment.status === "pending-clearance").reduce((sum, payment) => sum + payment.amount, 0);
  const pendingByObligation = new Map(payments.filter((payment) => payment.status === "pending-clearance").map((payment) => [payment.obligationId, payment.status]));
  const gatewayOrders = obligations.length ? await FeeGatewayOrder.find({ schoolId: access.schoolId, sessionId: placement.sessionId, studentId: access.studentId, obligationId: { $in: obligations.map((row) => row.id) } }).sort({ createdAt: -1 }).limit(30).lean() : [];
  const installments = obligations.map((obligation) => ({ ...obligation, paymentStatus: pendingByObligation.get(obligation.id) || null }));
  res.set("Cache-Control", "no-store").json({ fees: { session: academicSession, className: studentClass?.name || "", sectionName: studentSection?.name || "", obligations: installments, payments, gatewayOrders, total, paid, pendingCheque, outstanding: total - paid, onlinePaymentsConfigured: Boolean(config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET), razorpayKeyId: config.RAZORPAY_KEY_ID } });
}

async function currentFeeStudent(subject) {
  const access = await StudentAccess.findOne({ authSubject: subject, activatedAt: { $ne: null }, revokedAt: null }).lean();
  if (!access) throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "Activated student access is required.");
  const student = await Student.findOne({ schoolId: access.schoolId, id: access.studentId }).lean();
  if (!student) throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "Student account is unavailable.");
  const { placement, enrolment } = await resolveActiveStudentPlacement(access.schoolId, student.id);
  if (!placement) throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "A current student placement is required.");
  if (!enrolment) throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "An active enrolment is required.");
  return { access, student, placement, enrolment };
}

async function razorpayRequest(path, options = {}) {
  const response = await fetch(`https://api.razorpay.com/v1${path}`, { ...options, headers: { Authorization: `Basic ${Buffer.from(`${config.RAZORPAY_KEY_ID}:${config.RAZORPAY_KEY_SECRET}`).toString("base64")}`, "Content-Type": "application/json", ...options.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "Razorpay could not process the payment request.");
  return body;
}

export async function createStudentRazorpayOrder(req, res) {
  if (!config.RAZORPAY_KEY_ID || !config.RAZORPAY_KEY_SECRET) throw new AppError(503, "ONLINE_PAYMENT_UNAVAILABLE", "Student online payments are not configured yet.");
  const { access, student, placement, enrolment } = await currentFeeStudent(req.identity.subject);
  const obligationId = text(req.body.obligationId, "obligationId");
  const obligation = await FeeObligation.findOne({ schoolId: access.schoolId, sessionId: placement.sessionId, studentId: student.id, id: obligationId }).lean();
  if (!obligation) throw new AppError(404, "FEE_OBLIGATION_NOT_FOUND", "Fee installment not found.");
  await withMongoTransaction(session => guard(access.schoolId, placement.sessionId, session));
  if (obligation.status !== "pending" || await FeePayment.exists({ status: { $in: ["confirmed", "pending-clearance"] }, schoolId: access.schoolId, obligationId })) throw new AppError(409, "INSTALLMENT_NOT_PAYABLE", "This installment is no longer awaiting payment.");
  const existingOrder = await FeeGatewayOrder.findOne({ schoolId: access.schoolId, obligationId, status: "created", expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).lean();
  if (existingOrder) return res.json({ order: { id: existingOrder.providerOrderId, amount: existingOrder.amount, currency: "INR" }, keyId: config.RAZORPAY_KEY_ID });
  const providerOrder = await razorpayRequest("/orders", { method: "POST", body: JSON.stringify({ amount: obligation.amount, currency: "INR", receipt: `fee_${crypto.randomUUID().replaceAll("-", "").slice(0, 32)}`, notes: { fee_obligation_id: obligation.id, student_id: student.id } }) });
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await withMongoTransaction(async session => {
    await guard(access.schoolId, placement.sessionId, session);
    if (!await FeeObligation.exists({ schoolId: access.schoolId, id: obligation.id, amount: obligation.amount, status: "pending" }).session(session)) {
      throw new AppError(409, "INSTALLMENT_CHANGED", "Reload the installment before paying.");
    }
    await FeeGatewayOrder.create([{ id: await nextId("fee_gateway_orders", session), schoolId: access.schoolId, sessionId: placement.sessionId, studentId: student.id, enrolmentId: enrolment.id, obligationId: obligation.id, providerOrderId: providerOrder.id, amount: obligation.amount, currency: "INR", status: "created", createdAt: new Date(), expiresAt }], { session });
  });
  res.status(201).json({ order: { id: providerOrder.id, amount: providerOrder.amount, currency: providerOrder.currency }, keyId: config.RAZORPAY_KEY_ID });
}

export async function verifyStudentRazorpayPayment(req, res) {
  if (!config.RAZORPAY_KEY_ID || !config.RAZORPAY_KEY_SECRET) throw new AppError(503, "ONLINE_PAYMENT_UNAVAILABLE", "Student online payments are not configured yet.");
  const { access, student, placement } = await currentFeeStudent(req.identity.subject);
  const orderId = text(req.body.razorpay_order_id, "razorpay_order_id");
  const paymentId = text(req.body.razorpay_payment_id, "razorpay_payment_id");
  const signature = text(req.body.razorpay_signature, "razorpay_signature");
  const order = await FeeGatewayOrder.findOne({ schoolId: access.schoolId, studentId: student.id, sessionId: placement.sessionId, providerOrderId: orderId }).lean();
  if (!order) throw new AppError(404, "PAYMENT_ORDER_NOT_FOUND", "Payment order not found.");
  const expected = crypto.createHmac("sha256", config.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest();
  let supplied; try { supplied = Buffer.from(signature, "hex"); } catch { supplied = Buffer.alloc(0); }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) throw new AppError(400, "PAYMENT_SIGNATURE_INVALID", "Razorpay payment verification failed.");
  const providerPayment = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`);
  if (providerPayment.order_id !== orderId || providerPayment.amount !== order.amount || providerPayment.currency !== "INR" || providerPayment.status !== "captured") throw new AppError(409, "PAYMENT_NOT_CAPTURED", "Razorpay has not confirmed this payment as captured.");
  const result = await withMongoTransaction(async (session) => {
    const currentOrder = await FeeGatewayOrder.findOne({ schoolId: access.schoolId, id: order.id }, null, { session }).lean();
    if (currentOrder.status === "paid") {
      const prior = currentOrder.providerPaymentId === paymentId ? await FeePayment.findOne({ schoolId: access.schoolId, id: currentOrder.paymentId }, null, { session }).lean() : null;
      if (prior?.status !== "confirmed") throw new AppError(409, "PAYMENT_ORDER_ALREADY_USED", "This payment order has already been used.");
      return prior;
    }
    await guard(access.schoolId, currentOrder.sessionId, session);
    if (currentOrder.status !== "created" || currentOrder.expiresAt <= new Date()) throw new AppError(409, "PAYMENT_ORDER_EXPIRED", "This payment order has expired. Start payment again.");
    const obligation = await FeeObligation.findOne({ schoolId: access.schoolId, id: currentOrder.obligationId, studentId: student.id, status: "pending" }, null, { session }).lean();
    if (!obligation || obligation.amount !== currentOrder.amount || await FeePayment.exists({ status: { $in: ["confirmed", "pending-clearance"] }, schoolId: access.schoolId, obligationId: currentOrder.obligationId }).session(session)) throw new AppError(409, "INSTALLMENT_NOT_PAYABLE", "This installment is no longer awaiting payment.");
    const receiptSeq = await nextId("fee_receipts", session); const id = await nextId("fee_payments", session); const now = new Date();
    const paymentData = { id, schoolId: access.schoolId, sessionId: currentOrder.sessionId, obligationId: obligation.id, activePaymentKey: obligation.id, studentId: student.id, enrolmentId: currentOrder.enrolmentId, amount: currentOrder.amount, method: "online", status: "confirmed", reference: paymentId, paymentDate: now.toISOString().slice(0, 10), receiptNumber: `FEE-${now.getUTCFullYear()}-${String(receiptSeq).padStart(7, "0")}`, idempotencyKey: `razorpay:${paymentId}`, remarks: "Razorpay checkout payment", collectedBy: access.studentId, verifiedBy: access.studentId, verifiedAt: now, createdAt: now };
    const [payment] = await FeePayment.create([paymentData], { session });
    await FeeObligation.updateOne({ schoolId: access.schoolId, id: obligation.id, status: "pending" }, { $set: { status: "paid", paidAt: now } }, { session });
    await FeeGatewayOrder.updateOne({ schoolId: access.schoolId, id: currentOrder.id, status: "created" }, { $set: { status: "paid", providerPaymentId: paymentId, paymentId: id } }, { session });
    await audit(session, { actor: { schoolId: access.schoolId, appUserId: access.studentId } }, "fee.online.confirmed", "fee_payment", id, { amount: currentOrder.amount, sessionId: currentOrder.sessionId });
    return payment.toObject();
  });
  res.json({ payment: result, receipt: await receiptFor(access.schoolId, result) });
}

export async function updateStudentGatewayOrderStatus(req, res) {
  const { access, student, placement } = await currentFeeStudent(req.identity.subject);
  const orderId = text(req.body.orderId, "orderId");
  const requestedStatus = String(req.body.status || "");
  if (!["failed", "cancelled", "pending"].includes(requestedStatus)) {
    throw new AppError(400, "VALIDATION_ERROR", "Status must be failed, cancelled, or pending.");
  }
  const order = await FeeGatewayOrder.findOne({ schoolId: access.schoolId, studentId: student.id, sessionId: placement.sessionId, providerOrderId: orderId }).lean();
  if (!order) throw new AppError(404, "PAYMENT_ORDER_NOT_FOUND", "Payment order not found.");
  if (order.status === "paid") return res.json({ order });
  const reason = typeof req.body.reason === "string" ? req.body.reason.trim().slice(0, 240) : null;
  const updated = await FeeGatewayOrder.findOneAndUpdate(
    { schoolId: access.schoolId, id: order.id, status: { $in: ["created", "pending"] } },
    { $set: { status: requestedStatus, ...(reason ? { failureReason: reason } : {}) } },
    { returnDocument: "after" },
  ).lean();
  res.json({ order: updated || order });
}

export async function getStudentFeeReceipt(req, res) {
  const { access, student } = await currentFeeStudent(req.identity.subject);
  const payment = await FeePayment.findOne({ schoolId: access.schoolId, studentId: student.id, id: req.params.id }).lean();
  if (!payment) throw new AppError(404, "RECEIPT_NOT_FOUND", "Receipt not found.");
  if (payment.status !== "confirmed") throw new AppError(409, "RECEIPT_NOT_READY", "A receipt is available after payment confirmation.");
  res.set("Cache-Control", "no-store").json({ receipt: await receiptFor(access.schoolId, payment) });
}

export async function listFeeStudents(req, res) {
  const schoolId = req.actor.schoolId; const sessionId = text(req.query.sessionId, "sessionId");
  if (!(await AcademicSession.exists({ schoolId, id: sessionId }))) throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 25));
  const placements = await StudentPlacement.find({ schoolId, sessionId }).sort({ startsOn: -1, id: -1 }).lean();
  if (!placements.length) return res.json({ students: [], page: 1, pageSize, total: 0, pageCount: 0 });
  const enrolments = await StudentEnrolment.find({ schoolId, id: { $in: placements.map((p) => p.enrolmentId) } }).lean();
  const enrollmentById = new Map(enrolments.map((e) => [e.id, e]));
  const students = await Student.find({ schoolId, id: { $in: enrolments.map((e) => e.studentId) } }, "id fullName admissionNumber").lean();
  const studentById = new Map(students.map((s) => [s.id, s]));
  const dues = await FeeObligation.find({ schoolId, sessionId, studentId: { $in: students.map((s) => s.id) }, status: "pending" }, "studentId amount").lean();
  const dueByStudent = new Map(); for (const row of dues) dueByStudent.set(row.studentId, (dueByStudent.get(row.studentId) || 0) + row.amount);
  const q = String(req.query.q || "").trim().toLowerCase();
  const seenStudents = new Set();
  const matchingStudents = placements.map((p) => { const e = enrollmentById.get(p.enrolmentId); const s = e && studentById.get(e.studentId); if (!s || seenStudents.has(s.id)) return null; seenStudents.add(s.id); return { ...s, enrolmentId: e.id, enrolmentStatus: e.status, placementId: p.id, classId: p.classId, sectionId: p.sectionId, outstanding: dueByStudent.get(s.id) || 0 }; }).filter((s) => s && (!req.query.classId || s.classId === String(req.query.classId)) && (!req.query.sectionId || s.sectionId === String(req.query.sectionId)) && (!q || s.fullName.toLowerCase().includes(q) || s.admissionNumber.toLowerCase().includes(q)));
  const total = matchingStudents.length;
  const pageCount = Math.ceil(total / pageSize);
  const currentPage = Math.min(page, Math.max(1, pageCount));
  res.json({ students: matchingStudents.slice((currentPage - 1) * pageSize, currentPage * pageSize), page: currentPage, pageSize, total, pageCount });
}

export async function prepareHead(req, session, apply) {
  const schoolId = req.actor.schoolId;
  const id = req.params.id;
  const existing = id && await FeeHead.findOne({ schoolId, id }, null, { session }).lean();
  if (id && !existing) throw new AppError(404, "FEE_HEAD_NOT_FOUND", "Fee head not found.");
  const name = text(req.body.name ?? existing?.name, "name").slice(0, 80);
  const isActive = req.body.isActive ?? existing?.isActive ?? true;
  if (typeof isActive !== "boolean") throw new AppError(400, "INVALID_STATUS", "Choose an active status.");
  if (await FeeHead.exists({ schoolId, ...(id ? { id: { $ne: id } } : {}), name }).collation({ locale: "en", strength: 2 }).session(session)) {
    throw new AppError(409, "FEE_HEAD_EXISTS", "Fee head already exists.");
  }
  if (!apply) return { name, isActive, prior: existing?.name, version: existing?.updatedAt };
  const now = new Date();
  const target = id || await nextId("fee_heads", session);
  await FeeHead.updateOne({ schoolId, id: target }, {
    $set: { name, isActive, updatedAt: now }, $setOnInsert: { createdAt: now },
  }, { session, upsert: !id });
  await audit(session, req, id ? "fee.head.updated" : "fee.head.created", "fee_head", target, { name, isActive });
}

export function validateInstallments(input, total) {
  if (!Array.isArray(input) || !input.length || input.length > 24) throw new AppError(400, "INVALID_INSTALLMENTS", "Provide one to 24 installments.");
  const rows = input.map((row, i) => ({ name: text(row.name, "installments[" + i + "].name").slice(0, 80), amount: amount(row.amount, "installments[" + i + "].amount"), dueDate: text(row.dueDate, "installments[" + i + "].dueDate") }));
  if (new Set(rows.map((row) => row.name.toLowerCase())).size !== rows.length) throw new AppError(400, "DUPLICATE_INSTALLMENT_NAME", "Installment names must be unique within a fee head.");
  if (rows.some((r) => !validDate(r.dueDate))) throw new AppError(400, "INVALID_DUE_DATE", "Use a valid YYYY-MM-DD installment due date.");
  if (rows.reduce((n, r) => n + r.amount, 0) !== total) throw new AppError(400, "INSTALLMENT_TOTAL_MISMATCH", "Installment amounts must equal the structure total."); return rows;
}
export function validateStructureItems(input) {
  if (!Array.isArray(input) || !input.length || input.length > 24) throw new AppError(400, "INVALID_FEE_ITEMS", "Add between one and 24 fee heads.");
  const seen = new Set();
  return input.map((item, index) => {
    const feeHeadId = text(item.feeHeadId, `feeItems[${index}].feeHeadId`);
    if (seen.has(feeHeadId)) throw new AppError(400, "DUPLICATE_FEE_HEAD", "Each fee head can appear only once in a structure.");
    seen.add(feeHeadId);
    const frequency = String(item.frequency || "");
    if (!FREQUENCIES.includes(frequency)) throw new AppError(400, "INVALID_FREQUENCY", "Select a supported frequency for each fee head.");
    const itemAmount = amount(item.amount, `feeItems[${index}].amount`);
    const installments = validateInstallments(item.installments, itemAmount);
    return { feeHeadId, frequency, amount: itemAmount, installments };
  });
}
export function buildFrequencySchedule({ amount: chargeAmount, frequency, startDate, endDate }) {
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) throw new AppError(400, "INVALID_SESSION_DATES", "The academic session must have valid dates before a fee list can be activated.");
  const monthInterval = { "one-time": 0, monthly: 1, quarterly: 3, "half-yearly": 6, yearly: 12 }[frequency];
  const [year, month, day] = startDate.split("-").map(Number);
  const [endYear, endMonth] = endDate.split("-").map(Number);
  const sessionMonths = (endYear - year) * 12 + endMonth - month + 1;
  const count = frequency === "one-time" ? 1 : Math.min(24, Math.ceil(sessionMonths / monthInterval));
  const regular = Math.floor(chargeAmount / count);
  const remainder = chargeAmount - regular * count;
  return Array.from({ length: count }, (_, index) => {
    const dueMonth = month - 1 + index * monthInterval;
    const dueDate = new Date(Date.UTC(year, dueMonth, Math.min(day, new Date(Date.UTC(year, dueMonth + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
    const prefix = frequency === "monthly" ? "Month" : frequency === "quarterly" ? "Quarter" : frequency === "half-yearly" ? "Half-year" : "Year";
    return { name: frequency === "one-time" ? "One-time fee" : count === 1 ? "Annual fee" : `${prefix} ${index + 1}`, amount: regular + (index < remainder ? 1 : 0), dueDate };
  });
}
export function groupFeeInstallments(structures, feeHeadById) {
  const byDueDate = new Map();
  for (const structure of structures) for (const installment of structure.installments || []) {
    const component = {
      feeHeadId: structure.feeHeadId,
      feeHeadName: feeHeadById.get(structure.feeHeadId)?.name || "Fee",
      structureId: structure.id,
      frequency: structure.frequency,
      installmentName: installment.name,
      amount: installment.amount,
      dueDate: installment.dueDate,
    };
    const group = byDueDate.get(installment.dueDate) || { dueDate: installment.dueDate, components: [] };
    group.components.push(component);
    byDueDate.set(installment.dueDate, group);
  }
  return [...byDueDate.values()].map((group) => {
    const amount = group.components.reduce((sum, component) => sum + component.amount, 0);
    if (!Number.isSafeInteger(amount) || amount < 1) throw new AppError(400, "INVALID_FEE_TOTAL", "The combined installment amount is invalid.");
    const regular = group.components.filter((component) => component.frequency !== "one-time");
    const frequencyOrder = { monthly: 1, quarterly: 2, "half-yearly": 3, yearly: 4, "one-time": 5 };
    const labelComponents = [...regular].sort((a, b) => (frequencyOrder[a.frequency] || 99) - (frequencyOrder[b.frequency] || 99));
    const installmentName = labelComponents[0]?.installmentName || "One-time fees";
    return { ...group, amount, installmentName, feeHeadName: "Combined fees", feeHeadId: group.components[0].feeHeadId, structureId: group.components[0].structureId, frequency: group.components.length === 1 ? group.components[0].frequency : "combined" };
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
async function saveGroupedFeeStructure(req, session, apply) {
  const schoolId = req.actor.schoolId;
  const sessionId = text(req.body.sessionId, "sessionId");
  const requestedClassIds = Array.isArray(req.body.classIds) ? [...new Set(req.body.classIds.map((id) => text(id, "classIds")))] : [text(req.body.classId, "classId")];
  const classId = requestedClassIds[0];
  const sectionId = req.body.sectionId ? String(req.body.sectionId) : null;
  const name = text(req.body.name, "name").slice(0, 120);
  const description = typeof req.body.description === "string" ? req.body.description.trim().slice(0, 500) : "";
  const effectiveDate = req.body.effectiveDate ? text(req.body.effectiveDate, "effectiveDate") : null;
  if (effectiveDate && !validDate(effectiveDate)) throw new AppError(400, "INVALID_EFFECTIVE_DATE", "Use a valid YYYY-MM-DD effective date.");
  if (req.body.isActive !== undefined && typeof req.body.isActive !== "boolean") throw new AppError(400, "VALIDATION_ERROR", "isActive must be a boolean.");
  const status = req.body.status || (req.body.isActive === true ? "active" : req.body.isActive === false ? (req.params.id ? "inactive" : "draft") : "draft");
  if (!["draft", "active", "inactive"].includes(status)) throw new AppError(400, "INVALID_STRUCTURE_STATUS", "Choose draft, active, or inactive status.");
  const isActive = status === "active";
  const scheduleMode = req.body.scheduleMode === "custom" ? "custom" : "frequency";
  if (!req.body.feeItems.length || req.body.feeItems.some(item => !item || typeof item !== "object")) throw new AppError(400, "ITEMS_REQUIRED", "Choose at least one fee head.");
  const items = Array.isArray(req.body.feeItems) && scheduleMode !== "custom"
    ? req.body.feeItems.map((item, index) => {
      const feeHeadId = text(item.feeHeadId, `feeItems[${index}].feeHeadId`);
      const frequency = String(item.frequency || "");
      if (!FREQUENCIES.includes(frequency)) throw new AppError(400, "INVALID_FREQUENCY", "Select a supported fee frequency for each fee head.");
      return { feeHeadId, frequency, amount: amount(item.amount, `feeItems[${index}].amount`), installments: [] };
    })
    : validateStructureItems(req.body.feeItems);
  if (new Set(items.map(item => item.feeHeadId)).size !== items.length) throw new AppError(400, "DUPLICATE_FEE_HEAD", "Choose each fee head once.");
  const academic = await AcademicSession.findOne({ schoolId, id: sessionId }, null, { session }).lean();
  const classes = await SchoolClass.find({ schoolId, id: { $in: requestedClassIds } }, null, { session }).lean();
  if (!academic || classes.length !== requestedClassIds.length) throw new AppError(404, "FEE_SCOPE_NOT_FOUND", "Session or one of the selected classes was not found.");
  if (!validDate(academic.startDate) || !validDate(academic.endDate) || academic.startDate > academic.endDate) throw new AppError(409, "SESSION_DATES_INVALID", "Set valid start and end dates on the academic session before configuring fees.");
  if (sectionId && (requestedClassIds.length !== 1 || !(await Section.exists({ schoolId, id: sectionId, academicSessionId: sessionId, classId }).session(session)))) throw new AppError(404, "SECTION_NOT_FOUND", "Section does not match the selected class and session.");
  for (const item of items) {
    if (!(await FeeHead.exists({ schoolId, id: item.feeHeadId, isActive: true }).session(session))) throw new AppError(404, "FEE_HEAD_NOT_FOUND", "Select an active fee head for every fee item.");
  }
  const scheduledItems = items.map((item) => {
    const installments = scheduleMode === "custom" ? item.installments : buildFrequencySchedule({ amount: item.amount, frequency: item.frequency, startDate: effectiveDate || academic.startDate, endDate: academic.endDate });
    const sessionAmount = installments.reduce((sum, installment) => sum + installment.amount, 0);
    if (!Number.isSafeInteger(sessionAmount) || sessionAmount < 1) throw new AppError(400, "INVALID_FEE_TOTAL", "The scheduled fee total is invalid.");
    return { ...item, amount: sessionAmount, installments: validateInstallments(installments, sessionAmount) };
  });
  const total = scheduledItems.reduce((sum, item) => sum + item.amount, 0);
  if (!Number.isSafeInteger(total)) throw new AppError(400, "INVALID_FEE_TOTAL", "The structure total exceeds the supported amount.");
  const currentGroup = req.params.id ? await FeeStructureGroup.findOne({ schoolId, id: req.params.id }, null, { session }).lean() : null;
  const legacyStructure = req.params.id && !currentGroup ? await FeeStructure.findOne({ schoolId, id: req.params.id }, null, { session }).lean() : null;
  const existing = currentGroup || legacyStructure;
  if (legacyStructure?.groupId) throw new AppError(409, "GROUP_REQUIRED", "Update the complete fee list.");
  if (req.params.id && !existing) throw new AppError(404, "FEE_STRUCTURE_NOT_FOUND", "Fee structure not found.");
  if (existing && (existing.sessionId !== sessionId || existing.sectionId !== sectionId)) throw new AppError(409, "FEE_STRUCTURE_SCOPE_LOCKED", "A saved fee list cannot be moved to a different session or section.");
  const existingGroupStructures = currentGroup?.structureIds?.length ? await FeeStructure.find({ schoolId, id: { $in: currentGroup.structureIds } }, null, { session }).lean() : [];
  const existingItemByHead = new Map(existingGroupStructures.filter((structure) => structure.groupVersion === currentGroup?.version).map((structure) => [structure.feeHeadId, structure]));
  const scheduleChanged = !currentGroup || scheduledItems.length !== existingItemByHead.size || scheduledItems.some((item) => {
    const existingItem = existingItemByHead.get(item.feeHeadId);
    return !existingItem || existingItem.amount !== item.amount || existingItem.frequency !== item.frequency
      || existingItem.installments.length !== item.installments.length
      || existingItem.installments.some((row, index) => row.name !== item.installments[index]?.name || row.amount !== item.installments[index]?.amount || row.dueDate !== item.installments[index]?.dueDate);
  });
  const priorObligations = scheduleChanged && (currentGroup || legacyStructure)
    ? await FeeObligation.find({ schoolId, status: { $ne: "superseded" }, $or: [
      ...(currentGroup ? [{ structureGroupId: currentGroup.id }] : []),
      ...(legacyStructure ? [{ structureId: legacyStructure.id }] : []),
    ] }, null, { session }).lean()
    : [];
  if (priorObligations.some(row => row.concession)) throw new AppError(409, "CONCESSION_EXISTS", "This schedule has approved concessions.");
  if (priorObligations.length) {
    if (await FeeGatewayOrder.exists({ schoolId, obligationId: { $in: priorObligations.map(row => row.id) }, status: "created", expiresAt: { $gt: new Date() } }).session(session)) {
      throw new AppError(409, "CHECKOUT_ACTIVE", "Wait for pending checkouts before changing the schedule.");
    }
    const priorPayments = await FeePayment.find({ schoolId, obligationId: { $in: priorObligations.map((item) => item.id) } }, "obligationId", { session }).lean();
    ensureFeeScheduleCanBeRebuilt(priorObligations, priorPayments.map((payment) => payment.obligationId));
  }
  if (isActive) {
    const conflictingGroups = await FeeStructureGroup.find({ schoolId, sessionId, isActive: true, ...(existing ? { id: { $ne: existing.id } } : {}) }, "id classIds classId sectionId").session(session).lean();
    const requestedClasses = new Set(requestedClassIds);
    if (conflictingGroups.some((group) => {
      const overlappingClass = (group.classIds?.length ? group.classIds : [group.classId]).some((id) => requestedClasses.has(id));
      return overlappingClass && (!sectionId || !group.sectionId || group.sectionId === sectionId);
    })) throw new AppError(409, "FEE_STRUCTURE_EXISTS", "An active fee list already covers one of the selected classes or sections. Edit that list to add these fee heads, or deactivate it first.");
    const conflictingLegacyStructures = await FeeStructure.find({ schoolId, sessionId, classId: { $in: requestedClassIds }, isActive: true, ...(existing && !currentGroup ? { id: { $ne: existing.id } } : {}) }, "id classId sectionId groupId").session(session).lean();
    if (conflictingLegacyStructures.some((structure) => !structure.groupId && (!sectionId || !structure.sectionId || structure.sectionId === sectionId))) throw new AppError(409, "FEE_STRUCTURE_EXISTS", "An active fee list already covers one of the selected classes or sections. Edit that list to add these fee heads, or deactivate it first.");
  }
  const existingClassIds = currentGroup?.classIds?.length ? currentGroup.classIds : (currentGroup ? [currentGroup.classId] : legacyStructure ? [legacyStructure.classId] : []);
  if (!requestedClassIds.length) throw new AppError(400, "CLASS_REQUIRED", "Choose at least one class.");
  if (existing && existingClassIds.some((id) => !requestedClassIds.includes(id))) throw new AppError(409, "FEE_LIST_CLASSES_LOCKED", "This saved fee list already has assigned class scope. Create a new fee list for other classes so existing student dues remain unchanged.");
  if (!apply) return { name, status, classIds: requestedClassIds, sectionId, items: scheduledItems,
    amount: scheduledItems.reduce((sum, item) => sum + item.amount, 0), version: existing?.updatedAt, affected: priorObligations.length };
  const version = (currentGroup?.version || 0) + 1;
  const now = new Date();
  const groupId = existing?.id || await nextId("fee_structure_groups", session);
  if (currentGroup?.structureIds?.length) await FeeStructure.updateMany({ schoolId, id: { $in: currentGroup.structureIds } }, { $set: { isActive: false, updatedAt: now } }, { session });
  if (legacyStructure) await FeeStructure.updateOne({ schoolId, id: legacyStructure.id }, { $set: { isActive: false, updatedAt: now } }, { session });
  const structureIds = [];
  const itemDocs = [];
  for (const item of scheduledItems) {
    for (const targetClassId of requestedClassIds) {
      const id = await nextId("fee_structures", session);
      const doc = { id, schoolId, sessionId, classId: targetClassId, sectionId, feeHeadId: item.feeHeadId, amount: item.amount, frequency: item.frequency, installments: item.installments, isActive, groupId, groupVersion: version, createdBy: existing?.createdBy || req.actor.appUserId, createdAt: existing?.createdAt || now, updatedAt: now };
      await FeeStructure.create([doc], { session });
      structureIds.push(id);
      itemDocs.push(doc);
    }
  }
  let regeneratedObligationCount = 0;
  if (priorObligations.length) {
    await FeeObligation.updateMany({ schoolId, id: { $in: priorObligations.map((item) => item.id) }, status: "pending" }, { $set: { status: "superseded" } }, { session });
    const feeHeadRows = await FeeHead.find({ schoolId, id: { $in: scheduledItems.map((item) => item.feeHeadId) } }, "id name", { session }).lean();
    const feeHeadNameById = new Map(feeHeadRows.map((head) => [head.id, head.name]));
    const priorPlacements = [...new Map(priorObligations.map((item) => [item.placementId, item])).values()];
    for (const prior of priorPlacements) {
      const applicableStructures = itemDocs.filter((structure) => structure.classId === prior.classId && (!structure.sectionId || structure.sectionId === prior.sectionId));
      for (const installment of groupFeeInstallments(applicableStructures, feeHeadNameById)) {
        const assignmentKey = [sessionId, prior.studentId, groupId, version, installment.dueDate].map(encodeURIComponent).join("|");
        await FeeObligation.create([{ id: await nextId("fee_obligations", session), schoolId, sessionId, studentId: prior.studentId, enrolmentId: prior.enrolmentId, placementId: prior.placementId, classId: prior.classId, sectionId: prior.sectionId, feeHeadId: installment.feeHeadId, feeHeadName: installment.feeHeadName, components: installment.components, structureId: null, structureGroupId: groupId, structureVersion: version, structureName: name, assignmentKey, frequency: installment.frequency, installmentName: installment.installmentName, amount: installment.amount, dueDate: installment.dueDate, status: "pending", createdBy: req.actor.appUserId, createdAt: now }], { session });
        regeneratedObligationCount++;
      }
    }
  }
  const groupDoc = { id: groupId, schoolId, sessionId, classId, classIds: requestedClassIds, sectionId, name, description, effectiveDate, status, isActive, version, structureIds, createdBy: existing?.createdBy || req.actor.appUserId, createdAt: existing?.createdAt || now, updatedAt: now };
  await FeeStructureGroup.replaceOne({ schoolId, id: groupId }, groupDoc, { upsert: true, session });
  await audit(session, req, existing ? "fee.structure.updated" : "fee.structure.created", "fee_structure_group", groupId, { previous: currentGroup ? { name: currentGroup.name, status: currentGroup.status || (currentGroup.isActive ? "active" : "inactive"), version: currentGroup.version, supersededObligations: priorObligations.length } : legacyStructure ? { legacyStructureId: legacyStructure.id, isActive: legacyStructure.isActive } : null, next: { sessionId, classIds: requestedClassIds, sectionId, name, amount: total, itemCount: items.length, version, status, regeneratedObligations: regeneratedObligationCount } });
  return { ...groupDoc, amount: total, feeItems: itemDocs };
}

export async function prepareStructure(req, session, apply) {
  if (Array.isArray(req.body.feeItems)) return saveGroupedFeeStructure(req, session, apply);
  const schoolId = req.actor.schoolId; const sessionId = text(req.body.sessionId, "sessionId"); const classId = text(req.body.classId, "classId"); const feeHeadId = text(req.body.feeHeadId, "feeHeadId");
  const sectionId = req.body.sectionId ? String(req.body.sectionId) : null; const total = amount(req.body.amount); const frequency = String(req.body.frequency || "");
  if (!FREQUENCIES.includes(frequency)) throw new AppError(400, "INVALID_FREQUENCY", "Select a supported fee frequency.");
  const installments = validateInstallments(req.body.installments, total);
  const academic = await AcademicSession.findOne({ schoolId, id: sessionId }, null, { session }).lean();
  const klass = await SchoolClass.findOne({ schoolId, id: classId }, null, { session }).lean();
  const head = await FeeHead.findOne({ schoolId, id: feeHeadId, isActive: true }, null, { session }).lean();
  if (!academic || !klass || !head) throw new AppError(404, "FEE_SCOPE_NOT_FOUND", "Session, class, or active fee head not found.");
  if (sectionId && !(await Section.exists({ schoolId, id: sectionId, academicSessionId: sessionId, classId }).session(session))) throw new AppError(404, "SECTION_NOT_FOUND", "Section does not match this class and session.");
  const existing = req.params.id ? await FeeStructure.findOne({ schoolId, id: req.params.id }, null, { session }).lean() : null;
  if (req.params.id && !existing) throw new AppError(404, "FEE_STRUCTURE_NOT_FOUND", "Fee structure not found.");
  if (existing?.groupId) throw new AppError(409, "GROUP_REQUIRED", "Update the complete fee list.");
  if (existing && (existing.sessionId !== sessionId || existing.classId !== classId || existing.sectionId !== sectionId)) throw new AppError(409, "FEE_STRUCTURE_SCOPE_LOCKED", "A saved fee structure cannot be moved to a different session, class, or section.");
  if (req.body.isActive !== undefined && typeof req.body.isActive !== "boolean") throw new AppError(400, "VALIDATION_ERROR", "isActive must be a boolean.");
  if (req.body.isActive !== false && await FeeStructure.exists({ schoolId, sessionId, classId, sectionId, feeHeadId, isActive: true, ...(existing ? { id: { $ne: existing.id } } : {}) }).session(session)) throw new AppError(409, "FEE_STRUCTURE_EXISTS", "This fee head is already active for this class and section. Add it to the existing class fee list instead of creating a duplicate.");
  if (!apply) return { classIds: [classId], sectionId, amount: total, status: (req.body.isActive ?? existing?.isActive ?? true) ? "active" : "inactive",
    items: [{ feeHeadId, frequency, amount: total, installments }], version: existing?.updatedAt };
  const id = existing?.id || await nextId("fee_structures", session); const now = new Date();
  const doc = { id, schoolId, sessionId, classId, sectionId, feeHeadId, amount: total, frequency, installments, isActive: req.body.isActive === undefined ? (existing?.isActive ?? true) : req.body.isActive, createdBy: existing?.createdBy || req.actor.appUserId, createdAt: existing?.createdAt || now, updatedAt: now };
  await FeeStructure.replaceOne({ schoolId, id }, doc, { upsert: true, session });
  await audit(session, req, existing ? "fee.structure.updated" : "fee.structure.created", "fee_structure", id, { sessionId, classId, feeHeadId, amount: total, frequency }); return doc;
}
export async function assignClassFees(req, res) {
  const schoolId = req.actor.schoolId; const sessionId = text(req.body.sessionId, "sessionId");
  const result = await withMongoTransaction(async (session) => {
    await guard(schoolId, sessionId, session, req.actor, "assign");
    const structureId = text(req.body.structureId, "structureId");
    const group = await FeeStructureGroup.findOne({ schoolId, id: structureId, sessionId, isActive: true }).session(session).lean();
    const structures = group
      ? await FeeStructure.find({ schoolId, id: { $in: group.structureIds }, groupId: group.id, groupVersion: group.version, isActive: true }).session(session).lean()
      : await FeeStructure.find({ schoolId, id: structureId, sessionId, groupId: null, isActive: true }).session(session).lean();
    if (!structures.length) throw new AppError(404, "FEE_STRUCTURE_NOT_FOUND", "Active structure not found.");
    const feeHeads = await FeeHead.find({ schoolId, id: { $in: structures.map((item) => item.feeHeadId) }, isActive: true }, "id name").session(session).lean();
    const feeHeadById = new Map(feeHeads.map((head) => [head.id, head]));
    if (structures.some((item) => !feeHeadById.has(item.feeHeadId))) throw new AppError(409, "FEE_HEAD_INACTIVE", "Activate every fee head in the structure before assigning it.");
    const allPlacements = await StudentPlacement.find({ schoolId, sessionId, endsBefore: null, ...(group?.sectionId || structures[0].sectionId ? { sectionId: group?.sectionId || structures[0].sectionId } : {}) }).sort({ startsOn: -1, id: -1 }).session(session).lean();
    const enrolments = await StudentEnrolment.find({ schoolId, id: { $in: allPlacements.map((p) => p.enrolmentId) }, status: "active" }).session(session).lean(); const enrolmentMap = new Map(enrolments.map((e) => [e.id, e]));
    const classIds = group?.classIds?.length ? group.classIds : [group?.classId || structures[0].classId];
    const sectionId = group ? group.sectionId : structures[0].sectionId;
    const seenStudents = new Set();
    const placements = allPlacements.filter((p) => { const enrolment = enrolmentMap.get(p.enrolmentId); if (!enrolment || seenStudents.has(enrolment.studentId)) return false; return classIds.includes(p.classId) && (!sectionId || p.sectionId === sectionId); }).filter((p) => { const enrolment = enrolmentMap.get(p.enrolmentId); if (seenStudents.has(enrolment.studentId)) return false; seenStudents.add(enrolment.studentId); return true; });
    let assigned = 0; let existing = 0; let consolidated = 0;
    for (const p of placements) { const e = enrolmentMap.get(p.enrolmentId); if (!e) continue;
      const applicableStructures = structures.filter((structure) => structure.classId === p.classId && (!structure.sectionId || structure.sectionId === p.sectionId));
      for (const item of groupFeeInstallments(applicableStructures, feeHeadById)) {
        const assignmentKey = [sessionId, e.studentId, group?.id || structureId, group?.version || "legacy", item.dueDate].map(encodeURIComponent).join("|");
        if (await FeeObligation.exists({ schoolId, assignmentKey }).session(session)) { existing++; continue; }
        const legacyRows = group ? await FeeObligation.find({ schoolId, sessionId, studentId: e.studentId, dueDate: item.dueDate, structureGroupId: group.id, status: { $ne: "superseded" }, $or: [{ components: { $exists: false } }, { components: { $size: 0 } }] }, null, { session }).lean() : [];
        if (legacyRows.length) {
          const oldPayments = await FeePayment.find({ schoolId, obligationId: { $in: legacyRows.map((row) => row.id) } }, "obligationId", { session }).lean();
          const openOrders = await FeeGatewayOrder.find({ schoolId, obligationId: { $in: legacyRows.map((row) => row.id) }, status: "created", expiresAt: { $gt: new Date() } }, "obligationId", { session }).lean();
          if (legacyRows.some((row) => row.status !== "pending") || oldPayments.length || openOrders.length) throw new AppError(409, "FEE_INSTALLMENT_ALREADY_USED", "Existing fee heads for this installment have a payment or active checkout and cannot be combined safely.");
          const expected = item.components.map((component) => `${component.structureId}|${component.amount}|${component.installmentName}`).sort();
          const actual = legacyRows.map((row) => `${row.structureId}|${row.amount}|${row.installmentName}`).sort();
          if (expected.length !== actual.length || expected.some((value, index) => value !== actual[index])) throw new AppError(409, "FEE_INSTALLMENT_MISMATCH", "Existing fee heads do not match this class fee list. Review the fee list before assigning it again.");
          await FeeObligation.updateMany({ schoolId, id: { $in: legacyRows.map((row) => row.id) }, status: "pending" }, { $set: { status: "superseded" } }, { session });
          consolidated += legacyRows.length;
        }
        await FeeObligation.create([{ id: await nextId("fee_obligations", session), schoolId, sessionId, studentId: e.studentId, enrolmentId: e.id, placementId: p.id, classId: p.classId, sectionId: p.sectionId, feeHeadId: item.feeHeadId, feeHeadName: item.feeHeadName, components: item.components, structureId: null, structureGroupId: group?.id || null, structureVersion: group?.version || null, structureName: group?.name || null, assignmentKey, frequency: item.frequency, installmentName: item.installmentName, amount: item.amount, dueDate: item.dueDate, status: "pending", createdBy: req.actor.appUserId, createdAt: new Date() }], { session }); assigned++;
      }
    }
    await audit(session, req, "fee.class_assigned", group ? "fee_structure_group" : "fee_structure", structureId, { assigned, existing, consolidated, sessionId, feeHeadCount: structures.length }); return { assigned, existing, consolidated };
  });
  res.json(result);
}
export async function assignIndividualFee(req, res) {
  const schoolId = req.actor.schoolId; const sessionId = text(req.body.sessionId, "sessionId"); const placementId = text(req.body.placementId, "placementId"); const feeHeadId = text(req.body.feeHeadId, "feeHeadId");
  const installmentName = text(req.body.installmentName || "Full fee", "installmentName"); const value = amount(req.body.amount); const dueDate = text(req.body.dueDate, "dueDate"); const frequency = String(req.body.frequency || "yearly");
  if (!FREQUENCIES.includes(frequency)) throw new AppError(400, "INVALID_FREQUENCY", "Select a supported fee frequency.");
  if (!validDate(dueDate)) throw new AppError(400, "INVALID_DUE_DATE", "Use a valid YYYY-MM-DD due date.");
  const obligation = await withMongoTransaction(async (session) => {
    await guard(schoolId, sessionId, session, req.actor, "assign");
    const { placement, enrolment } = await resolvePlacement(schoolId, sessionId, placementId, session);
    if (enrolment.status !== "active") throw new AppError(409, "STUDENT_NOT_ACTIVE", "Fees can only be assigned to a currently enrolled student.");
    const head = await FeeHead.findOne({ schoolId, id: feeHeadId, isActive: true }, null, { session }).lean();
    if (!head) throw new AppError(404, "FEE_HEAD_NOT_FOUND", "Active fee head not found.");
    const assignmentKey = [sessionId, placementId, feeHeadId, installmentName.toLowerCase()].map(encodeURIComponent).join("|");
    if (await FeeObligation.exists({ schoolId, assignmentKey }).session(session)) throw new AppError(409, "INDIVIDUAL_FEE_EXISTS", "This individual fee installment is already assigned.");
    const [doc] = await FeeObligation.create([{ id: await nextId("fee_obligations", session), schoolId, sessionId, studentId: enrolment.studentId, enrolmentId: enrolment.id, placementId, classId: placement.classId, sectionId: placement.sectionId, feeHeadId, feeHeadName: head.name, structureId: null, assignmentKey, frequency, installmentName, amount: value, dueDate, status: "pending", createdBy: req.actor.appUserId, createdAt: new Date() }], { session });
    await audit(session, req, "fee.individual_assigned", "fee_obligation", doc.id, { studentId: enrolment.studentId, amount: value, dueDate }); return doc.toObject();
  });
  res.status(201).json({ obligation });
}
export async function assignStudentFeeStructure(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = text(req.body.sessionId, "sessionId");
  const placementId = text(req.body.placementId, "placementId");
  const result = await withMongoTransaction(async (session) => {
    await guard(schoolId, sessionId, session, req.actor, "assign");
    const structureId = text(req.body.structureId, "structureId");
    const { placement, enrolment } = await resolvePlacement(schoolId, sessionId, placementId, session);
    if (enrolment.status !== "active") throw new AppError(409, "STUDENT_NOT_ACTIVE", "Fees can only be assigned to a currently enrolled student.");
    const group = await FeeStructureGroup.findOne({ schoolId, id: structureId, sessionId, isActive: true }).session(session).lean();
    const structures = group
      ? await FeeStructure.find({ schoolId, id: { $in: group.structureIds }, groupId: group.id, groupVersion: group.version, isActive: true }).session(session).lean()
      : await FeeStructure.find({ schoolId, id: structureId, sessionId, groupId: null, isActive: true }).session(session).lean();
    if (!structures.length) throw new AppError(404, "FEE_STRUCTURE_NOT_FOUND", "Active fee structure not found.");
    const classIds = group?.classIds?.length ? group.classIds : [group?.classId || structures[0].classId];
    const sectionId = group ? group.sectionId : structures[0].sectionId;
    if (!classIds.includes(placement.classId) || (sectionId && placement.sectionId !== sectionId)) throw new AppError(409, "FEE_STRUCTURE_SCOPE_MISMATCH", "The selected structure does not apply to this student's current class and section.");
    const heads = await FeeHead.find({ schoolId, id: { $in: structures.map((structure) => structure.feeHeadId) }, isActive: true }, "id name").session(session).lean();
    const headById = new Map(heads.map((head) => [head.id, head]));
    if (structures.some((structure) => !headById.has(structure.feeHeadId))) throw new AppError(409, "FEE_HEAD_INACTIVE", "Activate every fee head in the structure before assigning it.");
    let assigned = 0;
    let existing = 0;
    for (const item of groupFeeInstallments(structures.filter((structure) => structure.classId === placement.classId && (!structure.sectionId || structure.sectionId === placement.sectionId)), headById)) {
      const assignmentKey = [sessionId, enrolment.studentId, group?.id || structureId, group?.version || "legacy", item.dueDate].map(encodeURIComponent).join("|");
      if (await FeeObligation.exists({ schoolId, assignmentKey }).session(session)) { existing++; continue; }
      await FeeObligation.create([{ id: await nextId("fee_obligations", session), schoolId, sessionId, studentId: enrolment.studentId, enrolmentId: enrolment.id, placementId, classId: placement.classId, sectionId: placement.sectionId, feeHeadId: item.feeHeadId, feeHeadName: item.feeHeadName, components: item.components, structureId: null, structureGroupId: group?.id || null, structureVersion: group?.version || null, structureName: group?.name || null, assignmentKey, frequency: item.frequency, installmentName: item.installmentName, amount: item.amount, dueDate: item.dueDate, status: "pending", createdBy: req.actor.appUserId, createdAt: new Date() }], { session });
      assigned++;
    }
    await audit(session, req, "fee.student_structure_assigned", group ? "fee_structure_group" : "fee_structure", structureId, { assigned, existing, sessionId, studentId: enrolment.studentId });
    return { assigned, existing };
  });
  res.json(result);
}
async function receiptFor(schoolId, payment) {
  const [school, student, obligation, session, collector] = await Promise.all([School.findOne({ id: schoolId }, "id name code").lean(), Student.findOne({ schoolId, id: payment.studentId }, "id fullName admissionNumber").lean(), FeeObligation.findOne({ schoolId, id: payment.obligationId }).lean(), AcademicSession.findOne({ schoolId, id: payment.sessionId }, "id name").lean(), AppUser.findOne({ schoolId, id: payment.collectedBy }, "fullName").lean()]);
  const [klass, section] = await Promise.all([obligation ? SchoolClass.findOne({ schoolId, id: obligation.classId }, "name").lean() : null, obligation ? Section.findOne({ schoolId, id: obligation.sectionId }, "name").lean() : null]);
  const structure = obligation?.structureId ? await FeeStructure.findOne({ schoolId, id: obligation.structureId }, "groupId").lean() : null;
  const structureGroup = !obligation?.structureName && structure?.groupId ? await FeeStructureGroup.findOne({ schoolId, id: structure.groupId }, "name").lean() : null;
  const remaining = await FeeObligation.aggregate([{ $match: { schoolId, sessionId: payment.sessionId, studentId: payment.studentId, status: "pending" } }, { $group: { _id: null, amount: { $sum: "$amount" } } }]);
  return { payment, obligation, school, student, session, structureName: obligation?.structureName || structureGroup?.name || "", className: klass?.name || "", sectionName: section?.name || "", collectorName: collector?.fullName || "", remainingDues: remaining[0]?.amount || 0 };
}
export async function collectFee(req, res) {
  const schoolId = req.actor.schoolId; const key = text(req.body.idempotencyKey, "idempotencyKey").slice(0, 100); const method = String(req.body.method || ""); const paymentDate = text(req.body.paymentDate, "paymentDate");
  if (!METHODS.includes(method)) throw new AppError(400, "INVALID_PAYMENT_METHOD", "Choose a supported payment method.");
  if (!validDate(paymentDate)) throw new AppError(400, "INVALID_PAYMENT_DATE", "Use a valid YYYY-MM-DD payment date.");
  if (method === "online") throw new AppError(409, "ONLINE_PAYMENT_UNAVAILABLE", "Online gateway is not configured; no payment was recorded.");
  const reference = req.body.reference ? String(req.body.reference).trim().slice(0, 120) : null; const bankName = req.body.bankName ? String(req.body.bankName).trim().slice(0, 120) : null;
  if ((method === "upi" || method === "bank-transfer") && !reference) throw new AppError(400, "PAYMENT_REFERENCE_REQUIRED", "Enter the transaction reference.");
  if ((method === "upi" || method === "bank-transfer") && req.body.referenceVerified !== true) throw new AppError(400, "PAYMENT_VERIFICATION_REQUIRED", "Verify the transaction in the bank or UPI record before confirming collection.");
  const chequeDate = req.body.chequeDate ? String(req.body.chequeDate) : null;
  if (method === "cheque" && (!reference || !bankName || !chequeDate || !validDate(chequeDate))) throw new AppError(400, "CHEQUE_DETAILS_REQUIRED", "Enter cheque number, bank name, and a valid cheque date.");
  const requestedObligationId = text(req.body.obligationId, "obligationId");
  const requestedAmount = amount(req.body.amount);
  const payment = await withMongoTransaction(async (session) => {
    const replay = await FeePayment.findOne({ schoolId, idempotencyKey: key }, null, { session }).lean();
    if (replay) {
      if (replay.obligationId !== requestedObligationId || replay.amount !== requestedAmount || replay.method !== method || replay.paymentDate !== paymentDate || replay.reference !== reference || replay.bankName !== bankName || replay.chequeDate !== chequeDate) throw new AppError(409, "IDEMPOTENCY_KEY_REUSED", "This payment request key was already used for different payment details.");
      return replay;
    }
    const obligation = await FeeObligation.findOne({ schoolId, id: requestedObligationId }, null, { session }).lean();
    if (!obligation) throw new AppError(404, "FEE_OBLIGATION_NOT_FOUND", "Installment not found.");
    await guard(schoolId, obligation.sessionId, session, req.actor, "collect");
    if (obligation.status !== "pending") throw new AppError(409, "INSTALLMENT_ALREADY_PAID", "Installment is already paid.");
    if (await FeePayment.exists({ status: { $in: ["confirmed", "pending-clearance"] }, schoolId, obligationId: obligation.id }).session(session)) throw new AppError(409, "INSTALLMENT_PAYMENT_PENDING", "A payment is already recorded for this installment.");
    const paid = requireFullInstallmentPayment(requestedAmount, obligation.amount);
    if (!(await Student.exists({ schoolId, id: obligation.studentId }).session(session))) throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found.");
    const receiptSeq = await nextId("fee_receipts", session); const id = await nextId("fee_payments", session); const status = method === "cheque" ? "pending-clearance" : "confirmed";
    const data = { id, schoolId, sessionId: obligation.sessionId, obligationId: obligation.id, activePaymentKey: obligation.id, studentId: obligation.studentId, enrolmentId: obligation.enrolmentId, amount: paid, method, status, reference, bankName, chequeDate, paymentDate, receiptNumber: "FEE-" + new Date().getUTCFullYear() + "-" + String(receiptSeq).padStart(7, "0"), idempotencyKey: key, remarks: typeof req.body.remarks === "string" ? req.body.remarks.trim().slice(0, 500) : "", collectedBy: req.actor.appUserId, verifiedBy: method === "upi" || method === "bank-transfer" ? req.actor.appUserId : null, verifiedAt: method === "upi" || method === "bank-transfer" ? new Date() : null, createdAt: new Date() };
    const [doc] = await FeePayment.create([data], { session });
    if (status === "confirmed") await FeeObligation.updateOne({ schoolId, id: obligation.id, status: "pending" }, { $set: { status: "paid", paidAt: new Date() } }, { session });
    await audit(session, req, "fee.payment.created", "fee_payment", id, { receiptNumber: data.receiptNumber, obligationId: obligation.id, amount: paid, method, status }); return doc.toObject();
  });
  res.status(201).json({ payment, ...(payment.status === "confirmed" ? { receipt: await receiptFor(schoolId, payment) } : {}) });
}
export async function collectFeeBatch(req, res) {
  const schoolId = req.actor.schoolId;
  const baseKey = text(req.body.idempotencyKey, "idempotencyKey").slice(0, 80);
  const method = String(req.body.method || "");
  const paymentDate = text(req.body.paymentDate, "paymentDate");
  if (!METHODS.includes(method)) throw new AppError(400, "INVALID_PAYMENT_METHOD", "Choose a supported payment method.");
  if (!validDate(paymentDate)) throw new AppError(400, "INVALID_PAYMENT_DATE", "Use a valid YYYY-MM-DD payment date.");
  if (method === "online") throw new AppError(409, "ONLINE_PAYMENT_UNAVAILABLE", "Online gateway is not configured; no payment was recorded.");
  const reference = req.body.reference ? String(req.body.reference).trim().slice(0, 120) : null;
  const bankName = req.body.bankName ? String(req.body.bankName).trim().slice(0, 120) : null;
  if ((method === "upi" || method === "bank-transfer") && !reference) throw new AppError(400, "PAYMENT_REFERENCE_REQUIRED", "Enter the transaction reference.");
  if ((method === "upi" || method === "bank-transfer") && req.body.referenceVerified !== true) throw new AppError(400, "PAYMENT_VERIFICATION_REQUIRED", "Verify the transaction in the bank or UPI record before confirming collection.");
  const chequeDate = req.body.chequeDate ? String(req.body.chequeDate) : null;
  if (method === "cheque" && (!reference || !bankName || !chequeDate || !validDate(chequeDate))) throw new AppError(400, "CHEQUE_DETAILS_REQUIRED", "Enter cheque number, bank name, and a valid cheque date.");

  const rawIds = Array.isArray(req.body.obligationIds) ? req.body.obligationIds : [];
  const obligationIds = [...new Set(rawIds.map((id) => String(id || "").trim()).filter(Boolean))];
  if (!obligationIds.length) throw new AppError(400, "VALIDATION_ERROR", "Select at least one installment to collect.");

  const result = await withMongoTransaction(async (session) => {
    const obligations = await FeeObligation.find({ schoolId, id: { $in: obligationIds } }, null, { session }).lean();
    if (obligations.length !== obligationIds.length) throw new AppError(404, "FEE_OBLIGATION_NOT_FOUND", "One or more selected installments were not found.");
    const first = obligations[0];
    if (obligations.some((o) => o.studentId !== first.studentId || o.sessionId !== first.sessionId)) {
      throw new AppError(400, "VALIDATION_ERROR", "All selected installments must belong to the same student and academic session.");
    }
    await guard(schoolId, first.sessionId, session, req.actor, "collect");

    const receiptSeq = await nextId("fee_receipts", session);
    const sharedReceiptNumber = "FEE-" + new Date().getUTCFullYear() + "-" + String(receiptSeq).padStart(7, "0");
    const status = method === "cheque" ? "pending-clearance" : "confirmed";
    const remarks = typeof req.body.remarks === "string" ? req.body.remarks.trim().slice(0, 500) : "";
    const now = new Date();
    const createdPayments = [];

    let batchIndex = 0;
    for (const obligation of obligations) {
      batchIndex += 1;
      if (obligation.status !== "pending") throw new AppError(409, "INSTALLMENT_ALREADY_PAID", `Installment "${obligation.installmentName}" is already paid.`);
      if (await FeePayment.exists({ status: { $in: ["confirmed", "pending-clearance"] }, schoolId, obligationId: obligation.id }).session(session)) {
        throw new AppError(409, "INSTALLMENT_PAYMENT_PENDING", `A payment is already recorded for "${obligation.installmentName}".`);
      }
      const id = await nextId("fee_payments", session);
      const data = {
        id,
        schoolId,
        sessionId: obligation.sessionId,
        obligationId: obligation.id,
        activePaymentKey: obligation.id,
        studentId: obligation.studentId,
        enrolmentId: obligation.enrolmentId,
        amount: obligation.amount,
        method,
        status,
        reference,
        bankName,
        chequeDate,
        paymentDate,
        receiptNumber: obligations.length > 1 ? `${sharedReceiptNumber}-${batchIndex}` : sharedReceiptNumber,
        batchReceiptNumber: sharedReceiptNumber,
        idempotencyKey: `${baseKey}:${obligation.id}`,
        remarks,
        collectedBy: req.actor.appUserId,
        verifiedBy: method === "upi" || method === "bank-transfer" ? req.actor.appUserId : null,
        verifiedAt: method === "upi" || method === "bank-transfer" ? now : null,
        createdAt: now,
      };
      const [doc] = await FeePayment.create([data], { session });
      if (status === "confirmed") {
        await FeeObligation.updateOne({ schoolId, id: obligation.id, status: "pending" }, { $set: { status: "paid", paidAt: now } }, { session });
      }
      createdPayments.push(doc.toObject());
    }

    const totalAmount = createdPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    await audit(session, req, "fee.payment.batch_created", "fee_payment", createdPayments[0].id, {
      receiptNumber: sharedReceiptNumber,
      obligationIds,
      amount: totalAmount,
      method,
      status,
    });
    return { payments: createdPayments, obligations, receiptNumber: sharedReceiptNumber, totalAmount, status };
  });

  let receipt = null;
  if (result.status === "confirmed") {
    const baseReceipt = await receiptFor(schoolId, result.payments[0]);
    receipt = {
      ...baseReceipt,
      payment: { ...baseReceipt.payment, receiptNumber: result.receiptNumber, amount: result.totalAmount },
      batchItems: result.obligations.map((o) => ({
        id: o.id,
        installmentName: o.installmentName,
        feeHeadName: o.feeHeadName,
        amount: o.amount,
        components: o.components || [],
      })),
    };
  }
  res.status(201).json({ payment: result.payments[0], payments: result.payments, ...(receipt ? { receipt } : {}) });
}
export async function getFeeReceipt(req, res) {
  const payment = await FeePayment.findOne({ schoolId: req.actor.schoolId, id: req.params.id }).lean();
  if (!payment) throw new AppError(404, "RECEIPT_NOT_FOUND", "Receipt not found.");
  if (payment.status !== "confirmed") throw new AppError(409, "RECEIPT_NOT_READY", "A receipt is available after payment confirmation.");
  res.json({ receipt: await receiptFor(req.actor.schoolId, payment) });
}
export async function clearFeeCheque(req, res) {
  const payment = await withMongoTransaction(async (session) => {
    const doc = await FeePayment.findOne({ schoolId: req.actor.schoolId, id: req.params.id }, null, { session }).lean();
    if (!doc) throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
    await guard(req.actor.schoolId, doc.sessionId, session, req.actor, "clear");
    if (doc.method !== "cheque" || doc.status !== "pending-clearance") throw new AppError(409, "CHEQUE_STATE_INVALID", "Cheque is not awaiting clearance.");
    const obligation = await FeeObligation.findOne({ schoolId: req.actor.schoolId, id: doc.obligationId }, null, { session }).lean();
    if (!obligation || obligation.status !== "pending") throw new AppError(409, "INSTALLMENT_STATE_INVALID", "Installment is not pending.");
    await FeePayment.updateOne({ schoolId: req.actor.schoolId, id: doc.id, status: "pending-clearance" }, { $set: { status: "confirmed", clearedAt: new Date() } }, { session });
    await FeeObligation.updateOne({ schoolId: req.actor.schoolId, id: obligation.id }, { $set: { status: "paid", paidAt: new Date() } }, { session });
    await audit(session, req, "fee.cheque.cleared", "fee_payment", doc.id, { receiptNumber: doc.receiptNumber }); return { ...doc, status: "confirmed", clearedAt: new Date() };
  });
  res.json({ payment, receipt: await receiptFor(req.actor.schoolId, payment) });
}
export async function markChequeBounced(req, res) {
  const reason = text(req.body.reason, "reason").slice(0, 500);
  const payment = await withMongoTransaction(async (session) => {
    const doc = await FeePayment.findOne({ schoolId: req.actor.schoolId, id: req.params.id }, null, { session }).lean();
    if (!doc) throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment not found.");
    await guard(req.actor.schoolId, doc.sessionId, session, req.actor, "clear");
    if (doc.method !== "cheque" || doc.status !== "pending-clearance") throw new AppError(409, "CHEQUE_STATE_INVALID", "Only a cheque awaiting clearance can be marked bounced.");
    const bouncedAt = new Date();
    const updated = await FeePayment.findOneAndUpdate(
      { schoolId: req.actor.schoolId, id: doc.id, status: "pending-clearance" },
      { $set: { status: "bounced", activePaymentKey: null, clearanceReason: reason, bouncedAt } },
      { session, returnDocument: "after" },
    ).lean();
    if (!updated) throw new AppError(409, "CHEQUE_STATE_INVALID", "Cheque status changed. Reload and review it.");
    await audit(session, req, "fee.cheque.bounced", "fee_payment", doc.id, { receiptNumber: doc.receiptNumber, obligationId: doc.obligationId, reason });
    return updated;
  });
  res.json({ payment });
}
export async function listFeeReports(req, res) {
  const schoolId = req.actor.schoolId; const sessionId = String(req.query.sessionId || ""); const paymentDate = {}; const dueDate = {};
  if (req.query.from) { if (!validDate(String(req.query.from))) throw new AppError(400, "INVALID_REPORT_DATE", "From date must use YYYY-MM-DD."); paymentDate.$gte = String(req.query.from); }
  if (req.query.to) { if (!validDate(String(req.query.to))) throw new AppError(400, "INVALID_REPORT_DATE", "To date must use YYYY-MM-DD."); paymentDate.$lte = String(req.query.to); }
  if (req.query.dueFrom) { if (!validDate(String(req.query.dueFrom))) throw new AppError(400, "INVALID_REPORT_DATE", "Due from date must use YYYY-MM-DD."); dueDate.$gte = String(req.query.dueFrom); }
  if (req.query.dueTo) { if (!validDate(String(req.query.dueTo))) throw new AppError(400, "INVALID_REPORT_DATE", "Due to date must use YYYY-MM-DD."); dueDate.$lte = String(req.query.dueTo); }
  const status = String(req.query.status || "");
  if (status && !["paid", "pending", "overdue"].includes(status)) throw new AppError(400, "INVALID_REPORT_STATUS", "Choose paid, pending, or overdue status.");
  const method = String(req.query.method || "");
  if (method && !METHODS.includes(method)) throw new AppError(400, "INVALID_PAYMENT_METHOD", "Choose a supported payment method.");
  const today = new Date().toISOString().slice(0, 10);
  if (req.query.from && req.query.to && String(req.query.from) > String(req.query.to)) throw new AppError(400, "INVALID_REPORT_DATE_RANGE", "From date must be on or before the to date.");
  if (req.query.dueFrom && req.query.dueTo && String(req.query.dueFrom) > String(req.query.dueTo)) throw new AppError(400, "INVALID_REPORT_DATE_RANGE", "Due from date must be on or before the due to date.");
  const dueDateFilter = { ...dueDate, ...(status === "overdue" ? { $lt: today } : {}) };
  const obligationQuery = { schoolId, ...(sessionId ? { sessionId } : {}), ...(req.query.classId ? { classId: String(req.query.classId) } : {}), ...(req.query.sectionId ? { sectionId: String(req.query.sectionId) } : {}), ...(req.query.feeHeadId ? { $or: [{ feeHeadId: String(req.query.feeHeadId) }, { "components.feeHeadId": String(req.query.feeHeadId) }] } : {}), ...(Object.keys(dueDateFilter).length ? { dueDate: dueDateFilter } : {}), ...(status === "overdue" ? { status: "pending" } : status ? { status } : { status: { $ne: "superseded" } }) };
  const obligations = await FeeObligation.find(obligationQuery).sort({ dueDate: 1 }).lean();
  const paymentQuery = { schoolId, ...(sessionId ? { sessionId } : {}), ...(Object.keys(paymentDate).length ? { paymentDate } : {}), ...(method ? { method } : {}), ...(req.query.collectedBy ? { collectedBy: String(req.query.collectedBy) } : {}) };
  if (req.query.classId || req.query.sectionId || req.query.feeHeadId || status) paymentQuery.obligationId = { $in: obligations.map((item) => item.id) };
  const [payments, heads] = await Promise.all([
    FeePayment.find(paymentQuery).sort({ createdAt: -1 }).lean(),
    FeeHead.find({ schoolId }, "id name").lean(),
  ]);
  const confirmed = payments.filter((p) => p.status === "confirmed");
  const statusByStudent = new Map();
  for (const obligation of obligations) {
    const counts = statusByStudent.get(obligation.studentId) || { paid: 0, pending: 0 };
    counts[obligation.status] = (counts[obligation.status] || 0) + 1;
    statusByStudent.set(obligation.studentId, counts);
  }
  const pendingCheques = payments.filter((payment) => payment.method === "cheque" && payment.status === "pending-clearance");
  const totals = { assigned: obligations.reduce((n, o) => n + o.amount, 0), collected: confirmed.reduce((n, p) => n + p.amount, 0), outstanding: obligations.filter((o) => o.status === "pending").reduce((n, o) => n + o.amount, 0), overdue: obligations.filter((o) => o.status === "pending" && o.dueDate < today).reduce((n, o) => n + o.amount, 0), today: confirmed.filter((p) => p.paymentDate === today).reduce((n, p) => n + p.amount, 0), pendingCheque: pendingCheques.reduce((sum, payment) => sum + payment.amount, 0), pendingChequeCount: pendingCheques.length, paidStudents: [...statusByStudent.values()].filter((counts) => counts.paid > 0 && counts.pending === 0).length, pendingStudents: [...statusByStudent.values()].filter((counts) => counts.pending > 0).length };
  const students = await Student.find({ schoolId, id: { $in: [...new Set([...obligations.map((o) => o.studentId), ...payments.map((p) => p.studentId)])] } }, "id fullName admissionNumber").lean();
  const byStudent = new Map(students.map((s) => [s.id, s]));
  const collectors = [...new Set(payments.map((payment) => payment.collectedBy))];
  const collectorUsers = collectors.length ? await AppUser.find({ schoolId, id: { $in: collectors } }, "id fullName").lean() : [];
  const obligationById = new Map(obligations.map((obligation) => [obligation.id, obligation]));
  const feeHeadById = new Map(heads.map((head) => [head.id, head.name]));
  const allocationTotals = new Map();
  const methodTotals = new Map();
  const collectorTotals = new Map();
  const installmentTotals = new Map();
  for (const payment of confirmed) {
    const obligation = obligationById.get(payment.obligationId);
    const allocations = obligation?.components?.length ? obligation.components : obligation ? [{ feeHeadId: obligation.feeHeadId, feeHeadName: obligation.feeHeadName, amount: obligation.amount }] : [];
    for (const allocation of allocations) {
      const id = allocation.feeHeadId || allocation.feeHeadName;
      const current = allocationTotals.get(id) || { feeHeadId: allocation.feeHeadId, feeHeadName: feeHeadById.get(allocation.feeHeadId) || allocation.feeHeadName, amount: 0 };
      current.amount += allocation.amount;
      allocationTotals.set(id, current);
    }
    methodTotals.set(payment.method, (methodTotals.get(payment.method) || 0) + payment.amount);
    collectorTotals.set(payment.collectedBy, (collectorTotals.get(payment.collectedBy) || 0) + payment.amount);
    const installmentKey = `${payment.obligationId}`;
    installmentTotals.set(installmentKey, { installmentName: obligation?.installmentName || "Installment", amount: (installmentTotals.get(installmentKey)?.amount || 0) + payment.amount });
  }
  res.json({ totals: { ...totals, onlineCollected: confirmed.filter((p) => p.method === "online").reduce((n, p) => n + p.amount, 0), offlineCollected: confirmed.filter((p) => p.method !== "online").reduce((n, p) => n + p.amount, 0), bouncedChequeCount: payments.filter((p) => p.method === "cheque" && p.status === "bounced").length, failedPaymentCount: payments.filter((p) => p.status === "failed").length, confirmedTransactions: confirmed.length }, obligations: obligations.map((o) => ({ ...o, student: byStudent.get(o.studentId) || null })), payments: payments.map((p) => {
    const obligation = obligationById.get(p.obligationId);
    return { ...p, student: byStudent.get(p.studentId) || null, installmentName: obligation?.installmentName || "Installment", allocations: obligation?.components?.length ? obligation.components : obligation ? [{ feeHeadId: obligation.feeHeadId, feeHeadName: obligation.feeHeadName, amount: obligation.amount }] : [] };
  }), feeHeads: heads, feeHeadCollections: [...allocationTotals.values()], paymentMethodTotals: [...methodTotals.entries()].map(([method, amount]) => ({ method, amount })), collectorTotals: [...collectorTotals.entries()].map(([collectorId, amount]) => ({ collectorId, collectorName: collectorUsers.find((user) => user.id === collectorId)?.fullName || "Collector", amount })), installmentTotals: [...installmentTotals.entries()].map(([obligationId, summary]) => ({ obligationId, ...summary })), collectors: collectorUsers.map((user) => ({ id: user.id, name: user.fullName })) });
}

export async function listGatewayOrders(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = req.query.sessionId ? String(req.query.sessionId) : "";
  const filter = { schoolId, ...(sessionId ? { sessionId } : {}), ...(req.query.status ? { status: String(req.query.status) } : {}) };
  const [orders, events] = await Promise.all([
    FeeGatewayOrder.find(filter).sort({ createdAt: -1 }).limit(150).lean(),
    FeeGatewayEvent.find({ schoolId }).sort({ receivedAt: -1 }).limit(50).lean(),
  ]);
  const studentIds = [...new Set(orders.map((o) => o.studentId))];
  const obligationIds = [...new Set(orders.map((o) => o.obligationId))];
  const [students, obligations] = await Promise.all([
    studentIds.length ? Student.find({ schoolId, id: { $in: studentIds } }, "id fullName admissionNumber").lean() : [],
    obligationIds.length ? FeeObligation.find({ schoolId, id: { $in: obligationIds } }, "id installmentName dueDate status").lean() : [],
  ]);
  const studentById = new Map(students.map((s) => [s.id, s]));
  const obligationById = new Map(obligations.map((o) => [o.id, o]));
  res.json({
    orders: orders.map((o) => ({ ...o, student: studentById.get(o.studentId) || null, obligation: obligationById.get(o.obligationId) || null })),
    events,
    onlinePaymentsConfigured: Boolean(config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET),
    webhookConfigured: Boolean(config.RAZORPAY_WEBHOOK_SECRET),
  });
}

export async function refreshGatewayOrderStatus(req, res) {
  if (!config.RAZORPAY_KEY_ID || !config.RAZORPAY_KEY_SECRET) {
    throw new AppError(503, "ONLINE_PAYMENT_UNAVAILABLE", "Razorpay credentials are not configured.");
  }
  const schoolId = req.actor.schoolId;
  const order = await FeeGatewayOrder.findOne({ schoolId, id: req.params.id }).lean();
  if (!order) throw new AppError(404, "PAYMENT_ORDER_NOT_FOUND", "Gateway order not found.");
  if (order.status === "paid") return res.json({ order });
  const orderPayments = await razorpayRequest(`/orders/${encodeURIComponent(order.providerOrderId)}/payments`);
  const items = Array.isArray(orderPayments?.items) ? orderPayments.items : [];
  const captured = items.find((item) => item.status === "captured" && item.amount === order.amount && item.currency === order.currency);
  if (!captured) {
    const failed = items.find((item) => item.status === "failed");
    if (failed) {
      const updated = await FeeGatewayOrder.findOneAndUpdate(
        { schoolId, id: order.id, status: { $in: ["created", "pending"] } },
        { $set: { status: "failed", providerPaymentId: failed.id, failureReason: failed.error_description || "Payment failed at gateway" } },
        { returnDocument: "after" },
      ).lean();
      return res.json({ order: updated || order });
    }
    return res.json({ order });
  }
  const payment = await withMongoTransaction(async (session) => {
    const currentOrder = await FeeGatewayOrder.findOne({ schoolId, id: order.id }, null, { session }).lean();
    if (currentOrder.status === "paid") return FeePayment.findOne({ schoolId, id: currentOrder.paymentId }, null, { session }).lean();
    const obligation = await FeeObligation.findOne({ schoolId, id: currentOrder.obligationId, status: "pending" }, null, { session }).lean();
    if (!obligation || await FeePayment.exists({ schoolId, activePaymentKey: currentOrder.obligationId }).session(session)) {
      throw new AppError(409, "INSTALLMENT_NOT_PAYABLE", "Installment is already paid or has an active payment.");
    }
    const receiptSeq = await nextId("fee_receipts", session);
    const id = await nextId("fee_payments", session);
    const now = new Date();
    const [doc] = await FeePayment.create([{ id, schoolId, sessionId: currentOrder.sessionId, obligationId: obligation.id, activePaymentKey: obligation.id, studentId: currentOrder.studentId, enrolmentId: currentOrder.enrolmentId, amount: currentOrder.amount, method: "online", status: "confirmed", reference: captured.id, paymentDate: now.toISOString().slice(0, 10), receiptNumber: `FEE-${now.getUTCFullYear()}-${String(receiptSeq).padStart(7, "0")}`, idempotencyKey: `razorpay:${captured.id}`, remarks: "Reconciled via Razorpay order status", collectedBy: req.actor.appUserId, verifiedBy: req.actor.appUserId, verifiedAt: now, createdAt: now }], { session });
    await FeeObligation.updateOne({ schoolId, id: obligation.id, status: "pending" }, { $set: { status: "paid", paidAt: now } }, { session });
    await FeeGatewayOrder.updateOne({ schoolId, id: currentOrder.id }, { $set: { status: "paid", providerPaymentId: captured.id, paymentId: id, verifiedAt: now } }, { session });
    await audit(session, req, "fee.gateway.reconciled", "fee_gateway_order", currentOrder.id, { providerOrderId: currentOrder.providerOrderId, paymentId: id });
    return doc.toObject();
  });
  const updatedOrder = await FeeGatewayOrder.findOne({ schoolId, id: order.id }).lean();
  res.json({ order: updatedOrder, payment });
}

export async function handleRazorpayWebhook(req, res) {
  const secret = config.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new AppError(503, "WEBHOOK_NOT_CONFIGURED", "Razorpay webhook secret is not configured.");
  const signature = req.get("x-razorpay-signature");
  const rawBody = typeof req.rawBody === "string" ? req.rawBody : JSON.stringify(req.body ?? {});
  if (!verifyRazorpayWebhookSignature(rawBody, signature, secret)) {
    throw new AppError(400, "WEBHOOK_SIGNATURE_INVALID", "Invalid Razorpay webhook signature.");
  }
  const event = req.body ?? {};
  const eventId = String(req.get("x-razorpay-event-id") || event.id || "").trim();
  const eventType = String(event.event || "").trim();
  const paymentEntity = event?.payload?.payment?.entity;
  const providerOrderId = paymentEntity?.order_id ? String(paymentEntity.order_id) : null;
  const providerPaymentId = paymentEntity?.id ? String(paymentEntity.id) : null;
  if (!eventId || !eventType) throw new AppError(400, "INVALID_WEBHOOK_PAYLOAD", "Missing webhook event metadata.");

  if (await FeeGatewayEvent.exists({ providerEventId: eventId })) {
    return res.status(200).json({ received: true, duplicate: true });
  }
  if (!providerOrderId) {
    return res.status(200).json({ received: true, ignored: true });
  }
  const order = await FeeGatewayOrder.findOne({ providerOrderId }).lean();
  if (!order) {
    return res.status(200).json({ received: true, ignored: true });
  }

  await withMongoTransaction(async (session) => {
    if (await FeeGatewayEvent.exists({ providerEventId: eventId }).session(session)) return;
    let status = "ignored";
    let errorMessage = null;
    if (eventType === "payment.captured" && paymentEntity?.status === "captured" && paymentEntity?.amount === order.amount && paymentEntity?.currency === order.currency) {
      const currentOrder = await FeeGatewayOrder.findOne({ schoolId: order.schoolId, id: order.id }, null, { session }).lean();
      if (currentOrder && currentOrder.status !== "paid") {
        const obligation = await FeeObligation.findOne({ schoolId: order.schoolId, id: currentOrder.obligationId, status: "pending" }, null, { session }).lean();
        if (obligation && !(await FeePayment.exists({ schoolId: order.schoolId, activePaymentKey: obligation.id }).session(session))) {
          const receiptSeq = await nextId("fee_receipts", session);
          const payId = await nextId("fee_payments", session);
          const now = new Date();
          await FeePayment.create([{ id: payId, schoolId: order.schoolId, sessionId: currentOrder.sessionId, obligationId: obligation.id, activePaymentKey: obligation.id, studentId: currentOrder.studentId, enrolmentId: currentOrder.enrolmentId, amount: currentOrder.amount, method: "online", status: "confirmed", reference: providerPaymentId, paymentDate: now.toISOString().slice(0, 10), receiptNumber: `FEE-${now.getUTCFullYear()}-${String(receiptSeq).padStart(7, "0")}`, idempotencyKey: `razorpay:${providerPaymentId}`, remarks: "Confirmed via Razorpay webhook", collectedBy: currentOrder.studentId, verifiedBy: "razorpay_webhook", verifiedAt: now, createdAt: now }], { session });
          await FeeObligation.updateOne({ schoolId: order.schoolId, id: obligation.id, status: "pending" }, { $set: { status: "paid", paidAt: now } }, { session });
          await FeeGatewayOrder.updateOne({ schoolId: order.schoolId, id: currentOrder.id }, { $set: { status: "paid", providerPaymentId, paymentId: payId, verifiedAt: now } }, { session });
          status = "processed";
        } else {
          status = "failed";
          errorMessage = "Obligation already settled.";
        }
      } else {
        status = "processed";
      }
    } else if (eventType === "payment.failed") {
      await FeeGatewayOrder.updateOne({ schoolId: order.schoolId, id: order.id, status: { $in: ["created", "pending"] } }, { $set: { status: "failed", providerPaymentId, failureReason: paymentEntity?.error_description || "Payment failed" } }, { session });
      status = "processed";
    }
    await FeeGatewayEvent.create([{ id: await nextId("fee_gateway_events", session), schoolId: order.schoolId, providerEventId: eventId, eventType, providerOrderId, providerPaymentId, status, errorMessage, receivedAt: new Date() }], { session });
  });
  res.status(200).json({ received: true });
}

export async function listFeeConcessions(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = String(req.query.sessionId || "");
  const concessions = await FeeConcession.find({ schoolId, ...(sessionId ? { sessionId } : {}) }).sort({ createdAt: -1 }).limit(150).lean();
  const studentIds = [...new Set(concessions.map((c) => c.studentId))];
  const students = studentIds.length ? await Student.find({ schoolId, id: { $in: studentIds } }, "id fullName admissionNumber").lean() : [];
  const studentById = new Map(students.map((s) => [s.id, s]));
  res.json({ concessions: concessions.map((c) => ({ ...c, student: studentById.get(c.studentId) || null })) });
}

export async function applyFeeConcession(req, res) {
  const schoolId = req.actor.schoolId;
  const obligationId = text(req.body.obligationId, "obligationId");
  const type = text(req.body.type, "type").slice(0, 60);
  const mode = req.body.mode === "percentage" ? "percentage" : "fixed";
  const reason = text(req.body.reason, "reason").slice(0, 300);
  const concession = await withMongoTransaction(async (session) => {
    const obligation = await FeeObligation.findOne({ schoolId, id: obligationId }, null, { session }).lean();
    if (!obligation) throw new AppError(404, "FEE_OBLIGATION_NOT_FOUND", "Fee installment not found.");
    if (obligation.status !== "pending") throw new AppError(409, "INSTALLMENT_ALREADY_PAID", "Concessions cannot be applied to a paid or superseded installment.");
    if (await FeePayment.exists({ schoolId, activePaymentKey: obligationId }).session(session)) {
      throw new AppError(409, "INSTALLMENT_PAYMENT_PENDING", "Cannot apply concession while a payment is pending clearance.");
    }
    const discount = computeConcessionAmount({ mode, value: req.body.value, netAmount: obligation.amount });
    const originalAmount = obligation.originalAmount ?? obligation.amount;
    const nextAmount = obligation.amount - discount;
    const nextConcessionTotal = (obligation.concessionAmount || 0) + discount;
    await FeeObligation.updateOne(
      { schoolId, id: obligationId, status: "pending" },
      { $set: { originalAmount, concessionAmount: nextConcessionTotal, amount: nextAmount } },
      { session },
    );
    const id = await nextId("fee_concessions", session);
    const [doc] = await FeeConcession.create([{ id, schoolId, sessionId: obligation.sessionId, studentId: obligation.studentId, obligationId, type, mode, value: Number(req.body.value), amount: discount, reason, approvedBy: req.actor.appUserId, createdAt: new Date() }], { session });
    await audit(session, req, "fee.concession.applied", "fee_obligation", obligationId, { type, mode, amount: discount, reason });
    return doc.toObject();
  });
  res.status(201).json({ concession });
}

export async function getFeePolicy(req, res) {
  const policy = await FeePolicy.findOne({ schoolId: req.actor.schoolId }).lean();
  res.json({ policy: policy || { lateFeeMode: "none", lateFeeAmount: 0, graceDays: 0, lateFeeCap: null } });
}

export async function updateFeePolicy(req, res) {
  const schoolId = req.actor.schoolId;
  const lateFeeMode = String(req.body.lateFeeMode || "none");
  if (!["none", "fixed", "daily"].includes(lateFeeMode)) {
    throw new AppError(400, "VALIDATION_ERROR", "Late fee mode must be none, fixed, or daily.");
  }
  const lateFeeAmount = lateFeeMode === "none" ? 0 : parseFeeAmount(req.body.lateFeeAmount, "lateFeeAmount");
  const graceDays = Number(req.body.graceDays ?? 0);
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 365) {
    throw new AppError(400, "VALIDATION_ERROR", "Grace days must be a whole number from 0 to 365.");
  }
  const lateFeeCap = req.body.lateFeeCap === null || req.body.lateFeeCap === undefined || req.body.lateFeeCap === "" ? null : parseFeeAmount(req.body.lateFeeCap, "lateFeeCap");
  const policy = await withMongoTransaction(async (session) => {
    const existing = await FeePolicy.findOne({ schoolId }, null, { session }).lean();
    const id = existing?.id || await nextId("fee_policies", session);
    const doc = { id, schoolId, lateFeeMode, lateFeeAmount, graceDays, lateFeeCap, updatedBy: req.actor.appUserId, updatedAt: new Date() };
    await FeePolicy.replaceOne({ schoolId }, doc, { upsert: true, session });
    await audit(session, req, "fee.policy.updated", "fee_policy", id, { lateFeeMode, lateFeeAmount, graceDays, lateFeeCap });
    return doc;
  });
  res.json({ policy });
}

export async function applyOverdueLateFees(req, res) {
  const schoolId = req.actor.schoolId;
  const sessionId = text(req.body.sessionId, "sessionId");
  const asOfDate = req.body.asOfDate ? text(req.body.asOfDate, "asOfDate") : new Date().toISOString().slice(0, 10);
  if (!validDate(asOfDate)) throw new AppError(400, "VALIDATION_ERROR", "Use YYYY-MM-DD for asOfDate.");
  const result = await withMongoTransaction(async (session) => {
    const policy = await FeePolicy.findOne({ schoolId }, null, { session }).lean();
    if (!policy || policy.lateFeeMode === "none") {
      throw new AppError(409, "LATE_FEE_DISABLED", "Configure an active late fee policy before applying late fees.");
    }
    const overdue = await FeeObligation.find({ schoolId, sessionId, status: "pending", dueDate: { $lt: asOfDate } }, null, { session }).lean();
    let updatedCount = 0;
    for (const obligation of overdue) {
      if (await FeePayment.exists({ schoolId, activePaymentKey: obligation.id }).session(session)) continue;
      const targetLateFee = computeLateFeeAmount({ policy, dueDate: obligation.dueDate, asOfDate });
      const currentLateFee = obligation.lateFeeAmount || 0;
      if (targetLateFee <= currentLateFee) continue;
      const delta = targetLateFee - currentLateFee;
      await FeeObligation.updateOne(
        { schoolId, id: obligation.id, status: "pending" },
        { $set: { originalAmount: obligation.originalAmount ?? obligation.amount, lateFeeAmount: targetLateFee, amount: obligation.amount + delta } },
        { session },
      );
      updatedCount += 1;
    }
    await audit(session, req, "fee.late_fees.applied", "academic_session", sessionId, { asOfDate, updatedCount });
    return { updatedCount, asOfDate };
  });
  res.json(result);
}
