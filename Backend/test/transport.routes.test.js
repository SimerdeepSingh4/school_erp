import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import { createMongoTransportRouter } from "../src/routes/transport.routes.js";

let server;
let baseUrl;

function buildTestApp() {
  const app = express();
  app.use(express.json());

  const requireAuth = (req, res, next) => {
    const roleHeader = req.headers["x-test-roles"];
    if (!roleHeader) {
      return res.status(401).json({ error: { code: "UNAUTHORIZED" } });
    }
    req.actor = {
      schoolId: "sch-1",
      appUserId: "usr-1",
      fullName: "Test User",
      roles: String(roleHeader).split(","),
    };
    return next();
  };

  app.use("/api/v1/transport", createMongoTransportRouter({ requireAuth }));
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ error: { code: err.code || "ERROR", message: err.message } });
  });

  return app;
}

before(async () => {
  const app = buildTestApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("unauthenticated requests to transport routes return 401", async () => {
  const res = await fetch(`${baseUrl}/api/v1/transport/dashboard`);
  assert.equal(res.status, 401);
});

test("unauthorized roles receive 403 on transport router", async () => {
  const res = await fetch(`${baseUrl}/api/v1/transport/dashboard`, {
    headers: { "x-test-roles": "librarian" },
  });
  assert.equal(res.status, 403);
});

test("student, parent, teacher, and accounts cannot view or create vehicles", async () => {
  for (const role of ["student", "parent", "teacher", "accounts"]) {
    const resList = await fetch(`${baseUrl}/api/v1/transport/vehicles`, {
      headers: { "x-test-roles": role },
    });
    assert.equal(resList.status, 403, `${role} should not list vehicles`);

    const resCreate = await fetch(`${baseUrl}/api/v1/transport/vehicles`, {
      method: "POST",
      headers: { "x-test-roles": role, "content-type": "application/json" },
      body: JSON.stringify({ vehicleNumber: "BUS-1" }),
    });
    assert.equal(resCreate.status, 403, `${role} should not create vehicles`);
  }
});

test("accounts cannot mutate transport settings", async () => {
  const resSettings = await fetch(`${baseUrl}/api/v1/transport/settings`, {
    method: "PATCH",
    headers: { "x-test-roles": "accounts", "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(resSettings.status, 403);
});

test("transport_manager cannot approve requests, approve allocations, or change settings", async () => {
  const resAllocApprove = await fetch(`${baseUrl}/api/v1/transport/allocations/al-1/approve`, {
    method: "POST",
    headers: { "x-test-roles": "transport_manager", "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(resAllocApprove.status, 403);

  const resReqApprove = await fetch(`${baseUrl}/api/v1/transport/requests/rq-1/approve`, {
    method: "POST",
    headers: { "x-test-roles": "transport_manager", "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(resReqApprove.status, 403);

  const resSettings = await fetch(`${baseUrl}/api/v1/transport/settings`, {
    method: "PATCH",
    headers: { "x-test-roles": "transport_manager", "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(resSettings.status, 403);
});

test("teacher and student cannot mark attendance, log fuel, or view finance reports", async () => {
  for (const role of ["teacher", "student", "parent"]) {
    const resAtt = await fetch(`${baseUrl}/api/v1/transport/attendance/pickup`, {
      method: "POST",
      headers: { "x-test-roles": role, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(resAtt.status, 403, `${role} should not mark attendance`);

    const resFuel = await fetch(`${baseUrl}/api/v1/transport/fuel`, {
      headers: { "x-test-roles": role },
    });
    assert.equal(resFuel.status, 403, `${role} should not view fuel logs`);

    const resRep = await fetch(`${baseUrl}/api/v1/transport/reports/vehicles`, {
      headers: { "x-test-roles": role },
    });
    assert.equal(resRep.status, 403, `${role} should not view transport reports`);

    const resPdf = await fetch(`${baseUrl}/api/v1/transport/reports/vehicles/pdf`, {
      headers: { "x-test-roles": role },
    });
    assert.equal(resPdf.status, 403, `${role} should not export transport PDF reports`);
  }
});

test("driver and conductor cannot create transport requests or resolve incidents", async () => {
  for (const role of ["driver", "conductor"]) {
    const resReq = await fetch(`${baseUrl}/api/v1/transport/requests`, {
      method: "POST",
      headers: { "x-test-roles": role, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(resReq.status, 403);

    const resInc = await fetch(`${baseUrl}/api/v1/transport/incidents/inc-1`, {
      method: "PATCH",
      headers: { "x-test-roles": role, "content-type": "application/json" },
      body: JSON.stringify({ status: "resolved" }),
    });
    assert.equal(resInc.status, 403);
  }
});

test("non-crew roles cannot access driver or conductor crew APIs and crew cannot access transport settings", async () => {
  for (const role of ["teacher", "student", "parent", "accounts"]) {
    const resCrew = await fetch(`${baseUrl}/api/v1/transport/driver/dashboard`, {
      headers: { "x-test-roles": role },
    });
    assert.equal(resCrew.status, 403, `${role} should not access crew portal APIs`);
  }

  const resConductorSettings = await fetch(`${baseUrl}/api/v1/transport/settings`, {
    headers: { "x-test-roles": "conductor" },
  });
  assert.equal(resConductorSettings.status, 403);

  const resDriverSettings = await fetch(`${baseUrl}/api/v1/transport/settings`, {
    headers: { "x-test-roles": "driver" },
  });
  assert.equal(resDriverSettings.status, 403);
});
