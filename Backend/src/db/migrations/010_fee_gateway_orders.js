async function index(db, collection, keys, options) {
  try { await db.collection(collection).createIndex(keys, options); }
  catch (error) { if (error?.code !== 85 && error?.code !== 86) throw error; }
}

export async function up(db) {
  await index(db, "fee_gateway_orders", { id: 1 }, { unique: true, name: "id_1" });
  await index(db, "fee_gateway_orders", { schoolId: 1, providerOrderId: 1 }, { unique: true, name: "schoolId_1_providerOrderId_1" });
  await index(db, "fee_gateway_orders", { schoolId: 1, obligationId: 1, status: 1 }, { name: "schoolId_1_obligationId_1_status_1" });
}
