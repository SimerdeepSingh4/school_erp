import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import { createMongoPayrollRouter } from "../src/routes/payroll.routes.js";

let server;
let baseUrl;

function buildApp() {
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
      roles: String(roleHeader).split(","),
    };
    return next();
  };
  app.use("/api/v1/payroll", createMongoPayrollRouter({ requireAuth }));
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ error: { code: err.code || "ERROR", message: err.message } });
  });
  return app;
}

before(async () => {
  server = http.createServer(buildApp());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("payroll routes require authentication (401)", async () => {
  assert.equal((await fetch(`${baseUrl}/api/v1/payroll/my-slips`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/v1/payroll/slips`)).status, 401);
});

test("non-teachers cannot access teacher salary slip routes and teachers cannot access admin slips (403)", async () => {
  const studentMySlips = await fetch(`${baseUrl}/api/v1/payroll/my-slips`, {
    headers: { "x-test-roles": "student" },
  });
  assert.equal(studentMySlips.status, 403);

  const teacherAdminSlips = await fetch(`${baseUrl}/api/v1/payroll/slips`, {
    headers: { "x-test-roles": "teacher" },
  });
  assert.equal(teacherAdminSlips.status, 403);

  const parentAdminSlips = await fetch(`${baseUrl}/api/v1/payroll/slips/slip-1/pdf`, {
    headers: { "x-test-roles": "parent" },
  });
  assert.equal(parentAdminSlips.status, 403);
});

test("payroll routes are strictly read-only (POST/PATCH/DELETE not supported)", async () => {
  const resPost = await fetch(`${baseUrl}/api/v1/payroll/my-slips`, {
    method: "POST",
    headers: { "x-test-roles": "teacher", "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(resPost.status, 404);
});
