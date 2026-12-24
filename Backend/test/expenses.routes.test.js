import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import { createMongoExpensesRouter } from "../src/routes/expenses.routes.js";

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
  app.use("/api/v1/expenses", createMongoExpensesRouter({ requireAuth }));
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

test("expenses routes require authentication (401)", async () => {
  assert.equal((await fetch(`${baseUrl}/api/v1/expenses`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/v1/expenses/ledger`)).status, 401);
});

test("non-finance roles cannot access expenses routes (403)", async () => {
  const teacherRes = await fetch(`${baseUrl}/api/v1/expenses`, {
    headers: { "x-test-roles": "teacher" },
  });
  assert.equal(teacherRes.status, 403);

  const studentRes = await fetch(`${baseUrl}/api/v1/expenses/reports`, {
    headers: { "x-test-roles": "student" },
  });
  assert.equal(studentRes.status, 403);
});

test("accounts role cannot approve or reject expenses (only principal/admin) (403)", async () => {
  const approveRes = await fetch(`${baseUrl}/api/v1/expenses/exp-1/approve`, {
    method: "POST",
    headers: { "x-test-roles": "accounts" },
  });
  assert.equal(approveRes.status, 403);

  const rejectRes = await fetch(`${baseUrl}/api/v1/expenses/exp-1/reject`, {
    method: "POST",
    headers: { "x-test-roles": "accounts", "content-type": "application/json" },
    body: JSON.stringify({ reason: "No" }),
  });
  assert.equal(rejectRes.status, 403);
});
