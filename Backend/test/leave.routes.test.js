import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import { createMongoLeaveRouter } from "../src/routes/leave.routes.js";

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

  const identityAuth = (req, res, next) => {
    const subject = req.headers["x-test-subject"];
    if (!subject) {
      return res.status(401).json({ error: { code: "UNAUTHORIZED" } });
    }
    req.identity = { subject: String(subject) };
    return next();
  };

  app.use("/api/v1/leaves", createMongoLeaveRouter({ requireAuth, identityAuth }));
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

test("unauthenticated requests to leave routes return 401", async () => {
  const res = await fetch(`${baseUrl}/api/v1/leaves/mine`);
  assert.equal(res.status, 401);
});

test("student cannot access teacher leave or principal teacher-inbox routes", async () => {
  const resMine = await fetch(`${baseUrl}/api/v1/leaves/mine`, {
    headers: { "x-test-roles": "student" },
  });
  assert.equal(resMine.status, 403);

  const resInbox = await fetch(`${baseUrl}/api/v1/leaves/teacher-inbox`, {
    headers: { "x-test-roles": "teacher" },
  });
  assert.equal(resInbox.status, 403);
});

test("teacher cannot access student leave apply route without student role", async () => {
  const res = await fetch(`${baseUrl}/api/v1/leaves/student/mine`, {
    method: "POST",
    headers: {
      "x-test-roles": "teacher",
      "x-test-subject": "sub-1",
      "content-type": "application/json",
    },
    body: JSON.stringify({}),
  });
  assert.equal(res.status, 403);
});

test("student cannot review leave requests", async () => {
  const res = await fetch(`${baseUrl}/api/v1/leaves/lv-1`, {
    method: "PATCH",
    headers: {
      "x-test-roles": "student",
      "content-type": "application/json",
    },
    body: JSON.stringify({ status: "approved" }),
  });
  assert.equal(res.status, 403);
});
