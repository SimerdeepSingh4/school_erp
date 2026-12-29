/**
 * Clear stale `activePaymentKey` values on inactive fee payments
 * (`refunded`, `cancelled`, `bounced`) so installments can be re-collected
 * without triggering duplicate key errors on `schoolId_1_activePaymentKey_1`.
 */
export async function up(db) {
  const payments = db.collection("fee_payments");

  await payments.updateMany(
    {
      status: { $nin: ["confirmed", "pending-clearance"] },
      activePaymentKey: { $type: "string" },
    },
    {
      $set: { activePaymentKey: null },
    },
  );
}
