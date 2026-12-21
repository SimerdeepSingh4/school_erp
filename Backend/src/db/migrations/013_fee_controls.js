export async function up(db) {
  await db.collection("fee_sessions").createIndex({ schoolId: 1, sessionId: 1 }, { unique: true });
  await db.collection("fee_permissions").createIndex({ revision: 1 });
  const requests = db.collection("fee_requests");
  await requests.createIndex({ schoolId: 1, sessionId: 1, createdAt: -1 });
  await requests.createIndex({ schoolId: 1, pendingKey: 1 }, {
    unique: true, partialFilterExpression: { pendingKey: { $type: "string" } },
  });
  // Keep the original protection until the replacement index exists. Reversed
  // receipts remain in the ledger without preventing a corrected payment.
  const payments = db.collection("fee_payments");
  await payments.createIndex({ schoolId: 1, obligationId: 1 }, {
    unique: true, name: "one_live_payment",
    partialFilterExpression: { status: { $in: ["confirmed", "pending-clearance"] } },
  });
  if (await payments.indexExists("schoolId_1_obligationId_1")) {
    await payments.dropIndex("schoolId_1_obligationId_1");
  }
}
