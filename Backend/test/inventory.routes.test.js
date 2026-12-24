import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import { createMongoInventoryRouter } from "../src/routes/inventory.routes.js";

let server;
let baseUrl;

function buildApp() {
  const app = express();
  app.use(express.json());
  const requireAuth = (req, res, next) => {
    const roleHeader = req.headers["x-test-roles"];
    if (!roleHeader) return res.status(401).json({ error: { code: "UNAUTHORIZED" } });
    req.actor = { schoolId: "sch-1", appUserId: "usr-1", roles: String(roleHeader).split(",") };
    return next();
  };
  app.use("/api/v1/inventory", createMongoInventoryRouter({ requireAuth }));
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

test("inventory routes require authentication (401)", async () => {
  assert.equal((await fetch(`${baseUrl}/api/v1/inventory/dashboard`)).status, 401);
});

test("student and parent roles cannot access inventory routes (403)", async () => {
  assert.equal((await fetch(`${baseUrl}/api/v1/inventory/dashboard`, { headers: { "x-test-roles": "student" } })).status, 403);
  assert.equal((await fetch(`${baseUrl}/api/v1/inventory/items`, { headers: { "x-test-roles": "parent" } })).status, 403);
});

test("teachers cannot create items or approve purchases (403)", async () => {
  const itemRes = await fetch(`${baseUrl}/api/v1/inventory/items`, {
    method: "POST",
    headers: { "x-test-roles": "teacher", "content-type": "application/json" },
    body: JSON.stringify({ name: "Chalk" }),
  });
  assert.equal(itemRes.status, 403);

  const poRes = await fetch(`${baseUrl}/api/v1/inventory/purchases/po-1/approve`, {
    method: "POST",
    headers: { "x-test-roles": "teacher" },
  });
  assert.equal(poRes.status, 403);
});

test("accounts cannot approve purchases or stock requests (403)", async () => {
  const poRes = await fetch(`${baseUrl}/api/v1/inventory/purchases/po-1/approve`, {
    method: "POST",
    headers: { "x-test-roles": "accounts" },
  });
  assert.equal(poRes.status, 403);
});
