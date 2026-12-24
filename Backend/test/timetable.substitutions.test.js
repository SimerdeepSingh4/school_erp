import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import { createMongoTimetableRouter } from "../src/routes/timetable.routes.js";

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
  const identityAuth = (_req, _res, next) => next();
  app.use("/api/v1/timetable", createMongoTimetableRouter({ requireAuth, identityAuth }));
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ error: { code: err.code || "ERROR", message: err.message } });
  });
  return app;
}

before(async () => {
  server = http.createServer(buildApp());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("teacher substitutions route requires authentication (401)", async () => {
  const res = await fetch(`${baseUrl}/api/v1/timetable/teacher/substitutions`);
  assert.equal(res.status, 401);
});

test("teacher substitutions route denies non-teacher roles (403)", async () => {
  const res = await fetch(`${baseUrl}/api/v1/timetable/teacher/substitutions`, {
    headers: { "x-test-roles": "student" },
  });
  assert.equal(res.status, 403);
});
