import assert from "node:assert/strict";
import { test } from "node:test";
import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";
import { fetchJwtToken } from "../src/api/authToken.js";

test("fetches a JWT after the Neon adapter caches a session", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    if (String(url).endsWith("/token")) {
      return Response.json({ token: "test-jwt" });
    }
    return Response.json({
      session: {
        id: "session",
        token: "session-token",
        userId: "user",
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      },
      user: { id: "user", email: "user@example.test", name: "Test User" },
    });
  };

    try {
      const client = createAuthClient("https://auth.example.test/auth", {
        adapter: BetterAuthReactAdapter(),
      });
      await client.getSession();
      assert.equal(await fetchJwtToken(client), "test-jwt");
      assert.equal(requests.filter((url) => url.endsWith("/token")).length, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
});
