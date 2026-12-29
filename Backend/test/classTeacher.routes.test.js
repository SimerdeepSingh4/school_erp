import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import { createClassTeacherRouter, createParentPortalRouter } from "../src/routes/classTeacher.routes.js";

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
  app.use("/api/v1/class-teacher", createClassTeacherRouter({ requireAuth }));
  app.use("/api/v1/parent", createParentPortalRouter({ requireAuth }));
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

test("class-teacher and parent routes require authentication (401)", async () => {
  assert.equal((await fetch(`${baseUrl}/api/v1/class-teacher/students`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/v1/parent/messages`)).status, 401);
});

test("student and parent roles cannot access class-teacher routes (403)", async () => {
  const resStudent = await fetch(`${baseUrl}/api/v1/class-teacher/students`, {
    headers: { "x-test-roles": "student" },
  });
  assert.equal(resStudent.status, 403);

  const resParent = await fetch(`${baseUrl}/api/v1/class-teacher/ptm`, {
    headers: { "x-test-roles": "parent" },
  });
  assert.equal(resParent.status, 403);
});

test("teacher and student roles cannot access parent portal routes (403)", async () => {
  const resTeacher = await fetch(`${baseUrl}/api/v1/parent/messages`, {
    headers: { "x-test-roles": "teacher" },
  });
  assert.equal(resTeacher.status, 403);

  const resStudent = await fetch(`${baseUrl}/api/v1/parent/ptm/m1`, {
    method: " PATCH",
    headers: { "x-test-roles": "student", "content-type": "application/json" },
    body: JSON.stringify({ action: "confirm" }),
  });
  assert.equal(resStudent.status, 403);
});
