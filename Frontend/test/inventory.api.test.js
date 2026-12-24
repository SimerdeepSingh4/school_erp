import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  approvePurchase,
  assignAsset,
  createInventoryItem,
  createStockRequest,
  fetchInventoryDashboard,
  fetchInventoryReports,
  receivePurchase,
} from "../src/api/inventory.api.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("inventory API client calls expected endpoints for items, purchases, requests, assets, and reports", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await fetchInventoryDashboard("tok");
  await createInventoryItem("tok", { name: "A4 Paper", categoryId: "cat-1" });
  await approvePurchase("tok", "po-1", "Approved");
  await receivePurchase("tok", "po-1", { recordAsExpense: true });
  await createStockRequest("tok", { itemId: "i-1", requestedQty: 2, purpose: "Class" });
  await assignAsset("tok", "ast-1", { staffIdentityId: "st-1" });
  await fetchInventoryReports("tok", "valuation");

  assert.equal(calls[0].url, "/api/v1/inventory/dashboard");
  assert.equal(calls[1].url, "/api/v1/inventory/items");
  assert.equal(calls[1].method, "POST");
  assert.equal(calls[2].url, "/api/v1/inventory/purchases/po-1/approve");
  assert.equal(calls[3].url, "/api/v1/inventory/purchases/po-1/receive");
  assert.equal(calls[4].url, "/api/v1/inventory/stock-requests");
  assert.equal(calls[5].url, "/api/v1/inventory/assets/ast-1/assignments");
  assert.equal(calls[6].url, "/api/v1/inventory/reports?type=valuation");
});
