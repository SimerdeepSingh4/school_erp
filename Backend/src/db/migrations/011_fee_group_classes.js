export async function up(db) {
  await db.collection("fee_structure_groups").updateMany(
    { classIds: { $exists: false } },
    [{ $set: { classIds: ["$classId"] } }],
  );
}
