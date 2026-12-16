import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import { closeMongo, runMongoMigrations } from "../src/config/db.js";

describe("MongoDB Phase 5 · Cutover default in app.js", () => {
  let server;
  let baseUrl;

  before(async () => {
    await runMongoMigrations();
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeMongo();
  });

  test("createApp() routes to MongoDB backend and /ready reports mongodb + objectStorage ok", async () => {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok" });

    const ready = await fetch(`${baseUrl}/ready`);
    assert.equal(ready.status, 200);
    const body = await ready.json();
    assert.equal(body.status, "ready");
    assert.equal(body.services.mongodb, "ok");
    assert.equal(body.services.objectStorage, "ok");
    assert.equal(body.services.postgres, undefined);
  });
});
