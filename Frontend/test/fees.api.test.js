import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { applyFeeConcession, assignStudentFeeStructure, createStudentPaymentOrder, fetchFeeReports, fetchFeeStudents, fetchGatewayOrders, updateFeePolicy, verifyStudentPayment } from "../src/api/fees.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test("student fee request carries paging and filters to the backend", async () => {
  let requestedUrl = "";
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return new Response(JSON.stringify({ students: [], page: 3, pageSize: 25, total: 64, pageCount: 3 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const result = await fetchFeeStudents("test-token", { sessionId: "session-a", classId: "class-a", q: "Asha", page: 3, pageSize: 25 });
  const url = new URL(requestedUrl, "http://localhost");
  assert.equal(url.searchParams.get("sessionId"), "session-a");
  assert.equal(url.searchParams.get("classId"), "class-a");
  assert.equal(url.searchParams.get("q"), "Asha");
  assert.equal(url.searchParams.get("page"), "3");
  assert.equal(url.searchParams.get("pageSize"), "25");
  assert.equal(result.pageCount, 3);
});

test("fee report request carries scope, date, method, and collector filters", async () => {
  let requestedUrl = "";
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return new Response(JSON.stringify({ totals: {}, obligations: [], payments: [], feeHeads: [], collectors: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  await fetchFeeReports("test-token", { sessionId: "session-a", classId: "class-a", sectionId: "section-b", feeHeadId: "head-c", from: "2026-04-01", to: "2026-04-30", method: "cash", collectedBy: "user-d" });
  const url = new URL(requestedUrl, "http://localhost");
  assert.equal(url.searchParams.get("sessionId"), "session-a");
  assert.equal(url.searchParams.get("classId"), "class-a");
  assert.equal(url.searchParams.get("sectionId"), "section-b");
  assert.equal(url.searchParams.get("feeHeadId"), "head-c");
  assert.equal(url.searchParams.get("from"), "2026-04-01");
  assert.equal(url.searchParams.get("to"), "2026-04-30");
  assert.equal(url.searchParams.get("method"), "cash");
  assert.equal(url.searchParams.get("collectedBy"), "user-d");
});

test("individual structure assignment uses the scoped student placement contract", async () => {
  let requestedUrl = "";
  let requestBody;
  globalThis.fetch = async (url, options) => {
    requestedUrl = String(url);
    requestBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ assigned: 3, existing: 0 }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const result = await assignStudentFeeStructure("test-token", { sessionId: "session-a", placementId: "placement-b", structureId: "structure-c" });
  assert.equal(requestedUrl, "/api/v1/fees/assignments/student-structure");
  assert.deepEqual(requestBody, { sessionId: "session-a", placementId: "placement-b", structureId: "structure-c" });
  assert.equal(result.assigned, 3);
});

test("concession, policy, gateway orders, and student online payment adapters hit expected endpoints", async () => {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || "GET", body: options.body ? JSON.parse(options.body) : null });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
  };
  await applyFeeConcession("tok", { obligationId: "ob-1", type: "Scholarship", mode: "fixed", value: 1000, reason: "Merit" });
  await updateFeePolicy("tok", { lateFeeMode: "fixed", lateFeeAmount: 5000, graceDays: 3 });
  await fetchGatewayOrders("tok", { sessionId: "s-1", status: "created" });
  await createStudentPaymentOrder("tok", "ob-1");
  await verifyStudentPayment("tok", { razorpay_order_id: "ord_1", razorpay_payment_id: "pay_1", razorpay_signature: "sig_1" });

  assert.equal(calls[0].url, "/api/v1/fees/concessions");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[1].url, "/api/v1/fees/policy");
  assert.equal(calls[1].method, "PUT");
  assert.equal(calls[2].url, "/api/v1/fees/gateway-orders?sessionId=s-1&status=created");
  assert.equal(calls[3].url, "/api/v1/student/fees/payments/order");
  assert.equal(calls[4].url, "/api/v1/student/fees/payments/verify");
});
