/**
 * Drop the legacy unique index `uq_fee_payment_obligation` on `fee_payments`
 * that blocks re-collecting an installment after a bounced cheque, cancellation,
 * or refund. Active payment uniqueness is enforced by `schoolId_1_activePaymentKey_1`.
 */
export async function up(db) {
  const payments = db.collection("fee_payments");

  await payments.updateMany(
    { activePaymentKey: { $exists: false }, status: { $in: ["confirmed", "pending-clearance"] } },
    [{ $set: { activePaymentKey: "$obligationId" } }],
  );

  for (const legacyIndex of ["uq_fee_payment_obligation", "schoolId_1_obligationId_1"]) {
    try {
      await payments.dropIndex(legacyIndex);
    } catch (error) {
      if (error?.code !== 27 && error?.code !== 26) throw error;
    }
  }

  await payments.createIndex(
    { schoolId: 1, activePaymentKey: 1 },
    {
      unique: true,
      partialFilterExpression: { activePaymentKey: { $type: "string" } },
      name: "schoolId_1_activePaymentKey_1",
    },
  );
}
