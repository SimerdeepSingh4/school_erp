export async function up(db) {
  await db.collection("fee_obligations").updateMany(
    { components: { $exists: false } },
    { $set: { components: [] } },
  );
}
