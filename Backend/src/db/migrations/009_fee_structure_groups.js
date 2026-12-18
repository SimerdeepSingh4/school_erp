export async function up(db) {
  await db.collection("fee_structure_groups").createIndex({ id: 1 }, { unique: true, name: "id_1" });
  await db.collection("fee_structure_groups").createIndex(
    { schoolId: 1, sessionId: 1, classId: 1, sectionId: 1 },
    { name: "schoolId_1_sessionId_1_classId_1_sectionId_1_active" },
  );
  await db.collection("fee_structures").createIndex(
    { schoolId: 1, groupId: 1, groupVersion: 1, isActive: 1 },
    { name: "schoolId_1_groupId_1_groupVersion_1_isActive_1" },
  );
  await db.collection("fee_obligations").createIndex(
    { schoolId: 1, assignmentKey: 1 },
    { unique: true, partialFilterExpression: { assignmentKey: { $type: "string" } }, name: "schoolId_1_assignmentKey_1" },
  );
}
