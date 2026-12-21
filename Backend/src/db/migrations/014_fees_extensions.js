async function index(db, collection, keys, options) {
  try { await db.collection(collection).createIndex(keys, options); }
  catch (error) { if (error?.code !== 85 && error?.code !== 86) throw error; }
}

export async function up(db) {
  await index(db, "fee_concessions", { id: 1 }, { unique: true, name: "id_1" });
  await index(db, "fee_concessions", { schoolId: 1, sessionId: 1, studentId: 1, createdAt: -1 }, { name: "schoolId_1_sessionId_1_studentId_1_createdAt_-1" });
  await index(db, "fee_concessions", { schoolId: 1, obligationId: 1 }, { name: "schoolId_1_obligationId_1" });
  await index(db, "fee_policies", { id: 1 }, { unique: true, name: "id_1" });
  await index(db, "fee_policies", { schoolId: 1 }, { unique: true, name: "schoolId_1" });
  await index(db, "fee_gateway_events", { id: 1 }, { unique: true, name: "id_1" });
  await index(db, "fee_gateway_events", { providerEventId: 1 }, { unique: true, name: "providerEventId_1" });
  await index(db, "fee_gateway_events", { schoolId: 1, receivedAt: -1 }, { name: "schoolId_1_receivedAt_-1" });
}
