import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  createAllocation,
  createBulkAllocations,
  createFuelLog,
  createRoute,
  createVehicle,
  deleteVehicle,
  fetchConductorDashboard,
  fetchDriverDashboard,
  fetchTransportDashboard,
  fetchTransportReport,
  markTransportAttendance,
  submitConductorPickup,
  submitDriverChecklist,
  updateRoute,
} from "../src/api/transport.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("transport dashboard, vehicle, route, and allocation API helpers call expected endpoints", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchTransportDashboard("tok-1");
  await createVehicle("tok-1", { vehicleNumber: "BUS-01", seatingCapacity: 40 });
  await createRoute("tok-1", { routeCode: "R-01", routeName: "North Loop" });
  await createAllocation("tok-1", { studentId: "st-1", routeId: "rt-1", stopId: "sp-1" });

  assert.equal(calls[0].url, "/api/v1/transport/dashboard");
  assert.equal(calls[0].method, "GET");

  assert.equal(calls[1].url, "/api/v1/transport/vehicles");
  assert.equal(calls[1].method, "POST");
  assert.equal(JSON.parse(calls[1].body).vehicleNumber, "BUS-01");

  assert.equal(calls[2].url, "/api/v1/transport/routes");
  assert.equal(calls[2].method, "POST");
  assert.equal(JSON.parse(calls[2].body).routeCode, "R-01");

  assert.equal(calls[3].url, "/api/v1/transport/allocations");
  assert.equal(calls[3].method, "POST");
  assert.equal(JSON.parse(calls[3].body).studentId, "st-1");
});

test("transport attendance, fuel log, and report API helpers encode paths and payloads", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ ok: true, rows: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await markTransportAttendance("tok-2", "pickup", { routeId: "rt-1", studentId: "st-1", status: "boarded" });
  await createFuelLog("tok-2", { vehicleId: "vh-1", liters: 50, totalCost: 4800 });
  await fetchTransportReport("tok-2", "fuel-consumption");
  await createBulkAllocations("tok-2", { studentIds: ["st-1", "st-2"], routeId: "rt-1", stopId: "sp-1" });
  await updateRoute("tok-2", "rt-1", { name: "Updated Loop" });
  await deleteVehicle("tok-2", "vh-1");

  assert.equal(calls[0].url, "/api/v1/transport/attendance/pickup");
  assert.equal(calls[0].method, "POST");
  assert.equal(JSON.parse(calls[0].body).status, "boarded");

  assert.equal(calls[1].url, "/api/v1/transport/fuel");
  assert.equal(calls[1].method, "POST");
  assert.equal(JSON.parse(calls[1].body).liters, 50);

  assert.equal(calls[2].url, "/api/v1/transport/reports/fuel-consumption");
  assert.equal(calls[2].method, "GET");

  assert.equal(calls[3].url, "/api/v1/transport/allocations/bulk");
  assert.equal(calls[3].method, "POST");
  assert.deepEqual(JSON.parse(calls[3].body).studentIds, ["st-1", "st-2"]);

  assert.equal(calls[4].url, "/api/v1/transport/routes/rt-1");
  assert.equal(calls[4].method, "PATCH");

  assert.equal(calls[5].url, "/api/v1/transport/vehicles/vh-1");
  assert.equal(calls[5].method, "DELETE");
});

test("driver and conductor portal API helpers call scoped portal endpoints", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchDriverDashboard("d-tok");
  await submitDriverChecklist("d-tok", { checklist: { brakes: true } });
  await fetchConductorDashboard("c-tok");
  await submitConductorPickup("c-tok", { studentId: "st-1", status: "boarded" });

  assert.equal(calls[0].url, "/api/v1/transport/driver/dashboard");
  assert.equal(calls[1].url, "/api/v1/transport/driver/checklist");
  assert.equal(calls[1].method, "POST");
  assert.equal(calls[2].url, "/api/v1/transport/conductor/dashboard");
  assert.equal(calls[3].url, "/api/v1/transport/conductor/pickup");
  assert.equal(calls[3].method, "POST");
});
