import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import express from "express";
import mongoose from "mongoose";
import { up as baseline } from "../src/db/migrations/008_fees.js";
import { up as controls } from "../src/db/migrations/013_fee_controls.js";
import { errorHandler } from "../src/middleware/requestContext.js";
import { createFeesRouter } from "../src/routes/fees.routes.js";
import config from "../src/config/config.js";

test("scoped financial approvals, locking, reversal, recollection and refund", {
  skip: process.env.RUN_FEE_INTEGRATION !== "1",
}, async t => {
  const dbName = "fee_t_" + randomUUID().replaceAll("-", "");
  await mongoose.connect(config.MONGODB_URI, { dbName, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;
  assert.equal(db.databaseName, dbName);
  t.after(async () => {
    try {
      if (db.databaseName === dbName) await db.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  await baseline(db);
  await controls(db);
  const schoolId = "test", sessionId = "term";
  const scope = { schoolId, sessionId };
  await db.collection("academic_sessions").insertOne({ schoolId, id: sessionId, status: "active", startDate: "2026-01-01", endDate: "2026-12-31" });
  await db.collection("students").insertOne({ schoolId, id: "student", fullName: "Test Student", admissionNumber: "T1" });
  await db.collection("fee_obligations").insertOne({ ...scope, id: "due", studentId: "student", enrolmentId: "enrolment",
    amount: 10000, status: "pending", installmentName: "Term fee", dueDate: "2026-05-01" });
  const app = express();
  app.use(express.json());
  app.use("/api/v1/fees", createFeesRouter({ requireAuth(req, res, next) {
    const role = req.get("role");
    req.actor = { schoolId: req.get("school"), appUserId: req.get("actor"), roles: [role] };
    next();
  } }));
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => server.close());
  async function api(role, path, body, expected = 200, actor = role, school = schoolId) {
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/v1/fees/" + path, {
      method: body ? ["lock", "permissions"].includes(path) ? "PUT" : "POST" : "GET",
      headers: { role, actor, school, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, expected, path + " " + (result.error?.code ?? response.status));
    return result;
  }
  const approve = { action: "approve" };
  await api("accounts", "heads", { name: "Transport" }, 403);
  const head = await api("admin", "heads", { name: "Transport" }, 202);
  assert.equal(await db.collection("fee_heads").countDocuments(), 0);
  await api("principal", "requests/" + head.requestId, approve, 409, "admin");
  await api("principal", "requests/" + head.requestId, approve, 404, "principal", "other");
  await api("principal", "requests/" + head.requestId, approve);
  assert.equal(await db.collection("fee_heads").countDocuments(), 1);
  await db.collection("classes").insertOne({ schoolId, id: "class", name: "Class Test" });
  const structure = await api("admin", "structures", { sessionId, classIds: ["class"], name: "Test list",
    status: "active", feeItems: [{ feeHeadId: "1", amount: 10000, frequency: "one-time" }] }, 202);
  assert.equal(await db.collection("fee_structures").countDocuments(), 0);
  await api("principal", "requests/" + structure.requestId, approve);
  assert.equal(await db.collection("fee_structures").countDocuments(), 1);
  await db.collection("student_enrolments").insertOne({ schoolId, academicSessionId: sessionId, id: "enrolment", studentId: "student", status: "active" });
  await db.collection("student_placements").insertOne({ ...scope, id: "placement", enrolmentId: "enrolment", classId: "class", sectionId: "section", endsBefore: null });
  const assignment = { sessionId, placementId: "placement", structureId: "1" };
  await api("principal", "assignments/student-structure", assignment, 403);
  assert.equal((await api("admin", "assignments/student-structure", assignment)).assigned, 1);
  assert.equal((await api("accounts", "assignments/class", assignment)).existing, 1);
  const waived = await api("accounts", "concession", { sessionId, targetId: "1", amount: 10000, reason: "Full waiver" }, 202);
  await api("principal", "requests/" + waived.requestId, approve);
  assert.equal((await db.collection("fee_obligations").findOne({ id: "1" })).status, "waived");
  const reduction = await api("admin", "concession", { sessionId, targetId: "due", amount: 1000, reason: "Scholarship" }, 202);
  await api("principal", "requests/" + reduction.requestId, approve);
  const payment = { obligationId: "due", amount: 9000, paymentDate: "2026-05-01", method: "cash", idempotencyKey: "first" };
  await api("principal", "payments", payment, 403);
  await api("admin", "payments", payment, 403);
  await api("principal", "lock", { sessionId, locked: true, reason: "Closing" });
  await api("accounts", "payments", payment, 409);
  await api("principal", "lock", { sessionId, locked: false, reason: "Correction" });
  const receipt = await api("accounts", "payments", payment, 201);
  await api("admin", "receipts/" + receipt.payment.id);
  const cancel = await api("accounts", "cancel", { sessionId, targetId: receipt.payment.id, reason: "Incorrect entry" }, 202);
  await api("principal", "requests/" + cancel.requestId, approve);
  await api("principal", "requests/" + cancel.requestId, approve, 409);
  await api("admin", "receipts/" + receipt.payment.id, undefined, 409);
  const second = await api("accounts", "payments", { ...payment, idempotencyKey: "second" }, 201);
  const refund = await api("accounts", "refund", { sessionId, targetId: second.payment.id, reason: "Refund requested" }, 202);
  await api("principal", "requests/" + refund.requestId, approve);
  await api("accounts", "requests/" + refund.requestId, { action: "process", reference: "PAYOUT-1" });
  assert.equal(await db.collection("fee_payments").countDocuments(), 2);
  const totals = await api("admin", "summary?sessionId=term");
  assert.equal(totals.outstanding, 9000);
  assert.equal(totals.collected, 0);
  const cheque = await api("accounts", "payments", { ...payment, method: "cheque", bankName: "Test Bank",
    reference: "12345", chequeDate: payment.paymentDate, idempotencyKey: "third" }, 201);
  const clear = "payments/" + cheque.payment.id + "/clear-cheque";
  await api("admin", clear, {}, 403);
  await api("principal", clear, {}, 403);
  await api("accounts", clear, {});
  await api("principal", "receipts/" + cheque.payment.id);
  const rejected = await api("accounts", "cancel", { sessionId, targetId: cheque.payment.id, reason: "Test" }, 202);
  await api("principal", "requests/" + rejected.requestId, { action: "reject", note: "Valid payment" });
  assert.equal((await api("principal", "summary?sessionId=term")).collected, 9000);
  await db.collection("audit_events").insertOne({ schoolId, id: "online", actorUserId: "accounts",
    action: "fee.online.confirmed", createdAt: new Date() });
  const audit = await api("accounts", "controls?sessionId=term");
  assert.ok(audit.events.length && audit.events.every(event => event.actorUserId === "accounts" && event.id !== "online"));
  await api("principal", "permissions", { role: "admin", extra: ["collect"] });
  assert.ok((await api("admin", "access")).permissions.includes("collect"));
});
