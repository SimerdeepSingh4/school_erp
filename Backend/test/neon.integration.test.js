import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import { closePool } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";

describe("Neon Postgres and Object Storage end-to-end integration", () => {
  let server;
  let baseUrl;
  const createdSchoolIds = [];
  const createdObjectIds = [];

  before(async () => {
    await runMigrations();
    const app = createApp({ enableTestRoutes: true });
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    for (const objectId of createdObjectIds) {
      await fetch(`${baseUrl}/api/v1/_test/objects/${objectId}`, {
        method: "DELETE",
      }).catch(() => {});
    }
    for (const schoolId of createdSchoolIds) {
      await fetch(`${baseUrl}/api/v1/_test/schools/${schoolId}`, {
        method: "DELETE",
      }).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  test("GET /health and GET /ready report Neon Postgres and Object Storage ready", async () => {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { status: "ok" });

    const readyRes = await fetch(`${baseUrl}/ready`);
    assert.equal(readyRes.status, 200);
    const readyBody = await readyRes.json();
    assert.deepEqual(readyBody, {
      status: "ready",
      services: {
        postgres: "ok",
        objectStorage: "ok",
      },
    });
  });

  test("writes and reads a synthetic school record in Neon Lakebase Postgres", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const createRes = await fetch(`${baseUrl}/api/v1/_test/schools`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: `SYNTH_${suffix}`,
        name: `Synthetic Test School ${suffix}`,
      }),
    });
    assert.equal(createRes.status, 201);
    const { school } = await createRes.json();
    assert.ok(school.id);
    createdSchoolIds.push(school.id);

    const readRes = await fetch(`${baseUrl}/api/v1/_test/schools/${school.id}`);
    assert.equal(readRes.status, 200);
    const readBody = await readRes.json();
    assert.equal(readBody.school.id, school.id);
    assert.equal(readBody.school.code, `SYNTH_${suffix}`);
    assert.equal(readBody.school.name, `Synthetic Test School ${suffix}`);
  });

  test("uploads, persists metadata, presigns, downloads, and deletes an object in Neon Object Storage", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const schoolRes = await fetch(`${baseUrl}/api/v1/_test/schools`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: `OBJ_${suffix}`,
        name: `Object Test School ${suffix}`,
      }),
    });
    assert.equal(schoolRes.status, 201);
    const { school } = await schoolRes.json();
    createdSchoolIds.push(school.id);

    const sampleText = `Neon Object Storage verification payload (${suffix})`;
    const objectKey = `verification/${suffix}/hello.txt`;

    const uploadRes = await fetch(`${baseUrl}/api/v1/_test/objects`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        schoolId: school.id,
        objectKey,
        contentType: "text/plain",
        contentBase64: Buffer.from(sampleText, "utf8").toString("base64"),
      }),
    });
    assert.equal(uploadRes.status, 201);
    const uploadBody = await uploadRes.json();
    assert.equal(uploadBody.object.object_key, objectKey);
    assert.equal(uploadBody.object.bucket, "uploads");
    assert.ok(uploadBody.presignedUrl.startsWith("https://"));
    createdObjectIds.push(uploadBody.object.id);

    // Fetch directly via the presigned URL to confirm private bucket signed access works.
    const signedFetchRes = await fetch(uploadBody.presignedUrl);
    assert.equal(signedFetchRes.status, 200);
    assert.equal(await signedFetchRes.text(), sampleText);

    // Fetch via API metadata and API download endpoints.
    const metaRes = await fetch(`${baseUrl}/api/v1/_test/objects/${uploadBody.object.id}`);
    assert.equal(metaRes.status, 200);
    const metaBody = await metaRes.json();
    assert.equal(metaBody.object.object_key, objectKey);

    const contentRes = await fetch(
      `${baseUrl}/api/v1/_test/objects/${uploadBody.object.id}/content`
    );
    assert.equal(contentRes.status, 200);
    assert.equal(await contentRes.text(), sampleText);

    // Delete and verify 404 afterwards.
    const deleteRes = await fetch(
      `${baseUrl}/api/v1/_test/objects/${uploadBody.object.id}`,
      { method: "DELETE" }
    );
    assert.equal(deleteRes.status, 204);
    createdObjectIds.pop();

    const afterDeleteRes = await fetch(
      `${baseUrl}/api/v1/_test/objects/${uploadBody.object.id}`
    );
    assert.equal(afterDeleteRes.status, 404);
  });
});
