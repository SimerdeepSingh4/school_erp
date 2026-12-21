import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import express from "express";
import { createServer } from "node:http";
import crypto from "node:crypto";
import { buildFrequencySchedule, computeConcessionAmount, computeLateFeeAmount, ensureFeeScheduleCanBeRebuilt, groupFeeInstallments, parseFeeAmount, requireFullInstallmentPayment, validateInstallments, validateStructureItems, verifyRazorpayWebhookSignature } from "../src/controllers/fees.controller.js";
import { createFeesRouter } from "../src/routes/fees.routes.js";
import { errorHandler } from "../src/middleware/requestContext.js";
import { up as migratePaymentRetryKeys } from "../src/db/migrations/013_fee_payment_retry_keys.js";

test("fee amount validation accepts positive paise and rejects partial or invalid units", () => {
  assert.equal(parseFeeAmount(125050), 125050);
  for (const value of [0, -1, 2.5, "bad"]) assert.throws(() => parseFeeAmount(value), { code: "VALIDATION_ERROR" });
});

test("installment plan must sum exactly to the structure total", () => {
  const installments = [
    { name: "Term 1", amount: 25000, dueDate: "2026-06-01" },
    { name: "Term 2", amount: 25000, dueDate: "2026-12-01" },
  ];
  assert.deepEqual(validateInstallments(installments, 50000), installments);
  assert.throws(() => validateInstallments(installments, 51000), { code: "INSTALLMENT_TOTAL_MISMATCH" });
  assert.throws(() => validateInstallments([{ ...installments[0], dueDate: "tomorrow" }], 25000), { code: "INVALID_DUE_DATE" });
});

test("fee structures accept separate one-time and recurring fee-head schedules", () => {
  const items = validateStructureItems([
    { feeHeadId: "admission", frequency: "one-time", amount: 200000, installments: [{ name: "Admission", amount: 200000, dueDate: "2026-04-01" }] },
    { feeHeadId: "tuition", frequency: "monthly", amount: 240000, installments: [{ name: "April", amount: 20000, dueDate: "2026-04-05" }, { name: "May", amount: 20000, dueDate: "2026-05-05" }, { name: "June", amount: 20000, dueDate: "2026-06-05" }, { name: "July", amount: 20000, dueDate: "2026-07-05" }, { name: "August", amount: 20000, dueDate: "2026-08-05" }, { name: "September", amount: 20000, dueDate: "2026-09-05" }, { name: "October", amount: 20000, dueDate: "2026-10-05" }, { name: "November", amount: 20000, dueDate: "2026-11-05" }, { name: "December", amount: 20000, dueDate: "2026-12-05" }, { name: "January", amount: 20000, dueDate: "2027-01-05" }, { name: "February", amount: 20000, dueDate: "2027-02-05" }, { name: "March", amount: 20000, dueDate: "2027-03-05" }] },
  ]);
  assert.equal(items.length, 2);
  assert.equal(items[0].frequency, "one-time");
  assert.equal(items[1].installments.length, 12);
  assert.equal(items.reduce((sum, item) => sum + item.amount, 0), 440000);
});

test("frequency schedule derives charges and due dates from academic session dates", () => {
  const monthly = buildFrequencySchedule({ amount: 1200000, frequency: "monthly", startDate: "2026-04-01", endDate: "2027-03-31" });
  assert.equal(monthly.length, 12);
  assert.equal(monthly.reduce((sum, item) => sum + item.amount, 0), 1200000);
  assert.equal(monthly[0].dueDate, "2026-04-01");
  assert.equal(monthly.at(-1).dueDate, "2027-03-01");
  const quarterly = buildFrequencySchedule({ amount: 120000, frequency: "quarterly", startDate: "2026-04-01", endDate: "2027-03-31" });
  assert.deepEqual(quarterly.map((item) => item.dueDate), ["2026-04-01", "2026-07-01", "2026-10-01", "2027-01-01"]);
  assert.deepEqual(quarterly.map((item) => item.name), ["Quarter 1", "Quarter 2", "Quarter 3", "Quarter 4"]);
  assert.deepEqual(quarterly.map((item) => item.amount), [30000, 30000, 30000, 30000]);
  const admission = buildFrequencySchedule({ amount: 200000, frequency: "one-time", startDate: "2026-04-01", endDate: "2027-03-31" });
  assert.equal(admission.length, 1);
  assert.equal(admission[0].name, "One-time fee");
  assert.equal(admission[0].amount, 200000);
});

test("fee heads due on the same date become one installment with an auditable breakdown", () => {
  const structures = [
    { id: "tuition_s", feeHeadId: "tuition", frequency: "quarterly", installments: [{ name: "Quarter 1", amount: 300000, dueDate: "2026-04-01" }, { name: "Quarter 2", amount: 300000, dueDate: "2026-07-01" }] },
    { id: "bus_s", feeHeadId: "bus", frequency: "yearly", installments: [{ name: "Annual fee", amount: 120000, dueDate: "2026-04-01" }] },
    { id: "admission_s", feeHeadId: "admission", frequency: "one-time", installments: [{ name: "One-time fee", amount: 200000, dueDate: "2026-04-01" }] },
  ];
  const groups = groupFeeInstallments(structures, new Map([["tuition", { name: "Tuition" }], ["bus", { name: "Transport" }], ["admission", { name: "Admission" }]]));
  assert.equal(groups.length, 2);
  assert.equal(groups[0].installmentName, "Quarter 1");
  assert.equal(groups[0].amount, 620000);
  assert.deepEqual(groups[0].components.map((item) => item.feeHeadName), ["Tuition", "Transport", "Admission"]);
  assert.equal(groups[0].frequency, "combined");
  assert.equal(groups[1].amount, 300000);
});

test("combined installment label follows the more frequent schedule", () => {
  const rows = groupFeeInstallments([
    { id: "tuition", feeHeadId: "tuition", frequency: "monthly", installments: [{ name: "Month 1", amount: 1000, dueDate: "2026-04-01" }] },
    { id: "transport", feeHeadId: "transport", frequency: "quarterly", installments: [{ name: "Quarter 1", amount: 3000, dueDate: "2026-04-01" }] },
  ], new Map([["tuition", { name: "Tuition" }], ["transport", { name: "Transport" }]]));
  assert.equal(rows[0].installmentName, "Month 1");
  assert.equal(rows[0].amount, 4000);
});

test("fee structure rejects duplicate heads and schedules that do not add to their fee total", () => {
  const single = { feeHeadId: "tuition", frequency: "monthly", amount: 50000, installments: [{ name: "Term 1", amount: 50000, dueDate: "2026-06-01" }] };
  assert.throws(() => validateStructureItems([single, single]), { code: "DUPLICATE_FEE_HEAD" });
  assert.throws(() => validateStructureItems([{ ...single, amount: 50001 }]), { code: "INSTALLMENT_TOTAL_MISMATCH" });
});

test("collection accepts only the entire unpaid installment", () => {
  assert.equal(requireFullInstallmentPayment(50000, 50000), 50000);
  assert.throws(() => requireFullInstallmentPayment(20000, 50000), { code: "FULL_INSTALLMENT_REQUIRED" });
  assert.throws(() => requireFullInstallmentPayment(60000, 50000), { code: "FULL_INSTALLMENT_REQUIRED" });
});

test("fee schedule can only regenerate uncollected unpaid dues", () => {
  const dues = [{ id: "due_1", status: "pending" }, { id: "due_2", status: "pending" }];
  assert.doesNotThrow(() => ensureFeeScheduleCanBeRebuilt(dues, []));
  assert.throws(() => ensureFeeScheduleCanBeRebuilt(dues, ["due_2"]), { code: "FEE_SCHEDULE_HAS_PAYMENTS" });
  assert.throws(() => ensureFeeScheduleCanBeRebuilt([{ id: "due_1", status: "paid" }], []), { code: "FEE_SCHEDULE_HAS_PAYMENTS" });
});

test("payment retry migration backfills active payments and replaces the installment unique index", async () => {
  const calls = [];
  const db = { collection: (name) => {
    assert.equal(name, "fee_payments");
    return {
      updateMany: async (...args) => calls.push(["updateMany", ...args]),
      dropIndex: async (...args) => { calls.push(["dropIndex", ...args]); const error = new Error("index not found"); error.code = 27; throw error; },
      createIndex: async (...args) => calls.push(["createIndex", ...args]),
    };
  } };
  await migratePaymentRetryKeys(db);
  assert.deepEqual(calls.map(([operation]) => operation), ["updateMany", "dropIndex", "createIndex"]);
  assert.equal(calls[0][1].status.$in.includes("pending-clearance"), true);
  assert.equal(calls[2][1].activePaymentKey, 1);
  assert.equal(calls[2][2].unique, true);
});

let server;
let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/fees", createFeesRouter({ requireAuth: (req, _res, next) => {
    req.actor = { schoolId: "school_test", appUserId: "user_test", roles: [req.get("x-test-role") || "teacher"] };
    next();
  } }));
  app.use(errorHandler);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("teacher is denied fee reads and writes before a database call", async () => {
  assert.equal((await fetch(base + "/fees/summary")).status, 403);
  const read = await fetch(base + "/fees/workspace");
  const write = await fetch(base + "/fees/heads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Tuition" }) });
  const assign = await fetch(base + "/fees/assignments/student-structure", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
  assert.equal(read.status, 403);
  assert.equal(write.status, 403);
  assert.equal(assign.status, 403);
});

<<<<<<< HEAD
test("fee role policy separates setup management from collection", async () => {
  const adminManage = await fetch(base + "/fees/heads", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "admin" }, body: "{}" });
  const adminCollect = await fetch(base + "/fees/payments", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "admin" }, body: JSON.stringify({ idempotencyKey: "admin-test", method: "online", paymentDate: "2026-12-21", obligationId: "due_1", amount: 100 }) });
  const adminBounce = await fetch(base + "/fees/payments/payment_1/bounce-cheque", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "admin" }, body: "{}" });
  const accountsManage = await fetch(base + "/fees/heads", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "accounts" }, body: "{}" });
  const accountsCollect = await fetch(base + "/fees/payments", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "accounts" }, body: JSON.stringify({ idempotencyKey: "accounts-test", method: "online", paymentDate: "2026-12-21", obligationId: "due_1", amount: 100 }) });
  const unverifiedUpi = await fetch(base + "/fees/payments", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "accounts" }, body: JSON.stringify({ idempotencyKey: "accounts-upi-test", method: "upi", paymentDate: "2026-12-21", obligationId: "due_1", amount: 100, reference: "upi-ref" }) });
  const accountsBounce = await fetch(base + "/fees/payments/payment_1/bounce-cheque", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "accounts" }, body: "{}" });
  const principalCollect = await fetch(base + "/fees/payments", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "principal" }, body: JSON.stringify({ idempotencyKey: "principal-test", method: "online", paymentDate: "2026-12-21", obligationId: "due_1", amount: 100 }) });

  assert.equal(adminManage.status, 400, "admin reaches fee setup validation");
  assert.equal(adminCollect.status, 403, "admin cannot record collections");
  assert.equal(adminBounce.status, 403, "admin cannot confirm or reject cheque payment status");
  assert.equal(accountsManage.status, 403, "accounts staff cannot change fee setup");
  assert.equal(accountsCollect.status, 409, "accounts staff reaches the collection workflow, which rejects the unconfigured online method");
  assert.equal(unverifiedUpi.status, 400, "UPI cannot be recorded as confirmed without an operator verification assertion");
  assert.equal(accountsBounce.status, 400, "accounts staff reaches cheque status validation");
  assert.equal(principalCollect.status, 409, "principal can collect fees");

  const accountsConcession = await fetch(base + "/fees/concessions", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "accounts" }, body: "{}" });
  const accountsPolicy = await fetch(base + "/fees/policy", { method: "PUT", headers: { "content-type": "application/json", "x-test-role": "accounts" }, body: "{}" });
  const adminReconcile = await fetch(base + "/fees/gateway-orders/order_1/refresh", { method: "POST", headers: { "content-type": "application/json", "x-test-role": "admin" }, body: "{}" });
  const teacherOrders = await fetch(base + "/fees/gateway-orders", { headers: { "x-test-role": "teacher" } });
  assert.equal(accountsConcession.status, 403, "accounts staff cannot apply concessions");
  assert.equal(accountsPolicy.status, 403, "accounts staff cannot edit late fee policy");
  assert.equal(adminReconcile.status, 403, "admin cannot reconcile online gateway payments");
  assert.equal(teacherOrders.status, 403, "teacher cannot read gateway orders");
});

test("concession calculation validates fixed and percentage bounds", () => {
  assert.equal(computeConcessionAmount({ mode: "fixed", value: 5000, netAmount: 20000 }), 5000);
  assert.equal(computeConcessionAmount({ mode: "percentage", value: 25, netAmount: 20000 }), 5000);
  assert.throws(() => computeConcessionAmount({ mode: "fixed", value: 20000, netAmount: 20000 }), { code: "INVALID_CONCESSION_AMOUNT" });
  assert.throws(() => computeConcessionAmount({ mode: "percentage", value: 110, netAmount: 20000 }), { code: "VALIDATION_ERROR" });
});

test("late fee calculation respects grace period, daily/fixed mode, and cap", () => {
  assert.equal(computeLateFeeAmount({ policy: { lateFeeMode: "none", lateFeeAmount: 500 }, dueDate: "2026-04-01", asOfDate: "2026-04-10" }), 0);
  assert.equal(computeLateFeeAmount({ policy: { lateFeeMode: "fixed", lateFeeAmount: 10000, graceDays: 5 }, dueDate: "2026-04-01", asOfDate: "2026-04-05" }), 0);
  assert.equal(computeLateFeeAmount({ policy: { lateFeeMode: "fixed", lateFeeAmount: 10000, graceDays: 5 }, dueDate: "2026-04-01", asOfDate: "2026-04-07" }), 10000);
  assert.equal(computeLateFeeAmount({ policy: { lateFeeMode: "daily", lateFeeAmount: 1000, graceDays: 2, lateFeeCap: 5000 }, dueDate: "2026-04-01", asOfDate: "2026-04-15" }), 5000);
});

test("Razorpay webhook signature verification uses timing-safe HMAC-SHA256", () => {
  const payload = JSON.stringify({ event: "payment.captured" });
  const secret = "test_webhook_secret";
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  assert.equal(verifyRazorpayWebhookSignature(payload, sig, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(payload, "deadbeef", secret), false);
  assert.equal(verifyRazorpayWebhookSignature(payload, sig, ""), false);
=======
test("admin can reach summary validation but cannot lock sessions or grant permissions", async () => {
  const headers = { "x-test-role": "admin" };
  const response = await fetch(base + "/fees/summary", { headers });
  assert.equal(response.status, 400);
  for (const route of ["lock", "permissions"]) {
    const write = await fetch(base + "/fees/" + route, { method: "PUT", headers });
    assert.equal(write.status, 403);
  }
>>>>>>> f6d66f7988da76d77abb51b293564ee644fb50bc
});
