export async function up(db) {
  try {
    await db.createCollection("school_authorization_policies");
  } catch (error) {
    if (error?.codeName !== "NamespaceExists" && error?.code !== 48) throw error;
  }
  await db.collection("school_authorization_policies").createIndex({ schoolId: 1 }, { unique: true });
}
