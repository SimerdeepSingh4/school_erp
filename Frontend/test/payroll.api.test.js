import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  downloadAdminSalarySlipPdf,
  downloadMySalarySlipPdf,
  fetchAdminSalarySlips,
  fetchMySalarySlip,
  fetchMySalarySlips,
} from "../src/api/payroll.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("payroll API client calls teacher and admin read-only endpoints with filters", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET" });
    const isPdf = String(url).endsWith("/pdf");
    return new Response(isPdf ? "%PDF-1.4" : JSON.stringify({ slips: [], slip: {} }), {
      status: 200,
      headers: { "content-type": isPdf ? "application/pdf" : "application/json" },
    });
  };

  await fetchMySalarySlips("t-tok", { salaryMonth: "December", financialYear: "2026-2027" });
  await fetchMySalarySlip("t-tok", "slip-1");
  await downloadMySalarySlipPdf("t-tok", "slip-1");
  await fetchAdminSalarySlips("a-tok", { q: "Anita", salaryMonth: "December", paymentStatus: "paid" });
  await downloadAdminSalarySlipPdf("a-tok", "slip-1");

  assert.equal(calls[0].url, "/api/v1/payroll/my-slips?salaryMonth=December&financialYear=2026-2027");
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[1].url, "/api/v1/payroll/my-slips/slip-1");
  assert.equal(calls[2].url, "/api/v1/payroll/my-slips/slip-1/pdf");
  assert.equal(calls[3].url, "/api/v1/payroll/slips?salaryMonth=December&paymentStatus=paid&q=Anita");
  assert.equal(calls[4].url, "/api/v1/payroll/slips/slip-1/pdf");
});
