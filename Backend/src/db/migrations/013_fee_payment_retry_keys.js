export async function up(db) {
  const payments = db.collection("fee_payments");
  await payments.updateMany(
    { activePaymentKey: { $exists: false }, status: { $in: ["confirmed", "pending-clearance"] } },
    [{ $set: { activePaymentKey: "$obligationId" } }],
  );

  try {
    await payments.dropIndex("schoolId_1_obligationId_1");
  } catch (error) {
    if (error?.code !== 27 && error?.code !== 26) throw error;
  }

  await payments.createIndex(
    { schoolId: 1, activePaymentKey: 1 },
    { unique: true, partialFilterExpression: { activePaymentKey: { $type: "string" } }, name: "schoolId_1_activePaymentKey_1" },
  );
}
