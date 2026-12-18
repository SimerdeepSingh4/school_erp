async function index(db, collection, keys, options) {
  try { await db.collection(collection).createIndex(keys, options); }
  catch (error) { if (error?.code !== 85 && error?.code !== 86) throw error; }
}

export async function up(db) {
  await index(db, "fee_heads", { id: 1 }, { unique: true, name: "id_1" });
  await index(db, "fee_heads", { schoolId: 1, name: 1 }, { unique: true, name: "schoolId_1_name_1" });
  await index(db, "fee_structures", { id: 1 }, { unique: true, name: "id_1" });
  await index(db, "fee_structures", { schoolId: 1, sessionId: 1, classId: 1, sectionId: 1, feeHeadId: 1, isActive: 1 }, { name: "schoolId_1_sessionId_1_classId_1_sectionId_1_feeHeadId_1_isActive_1" });
  await index(db, "fee_structures", { schoolId: 1, sessionId: 1, classId: 1, sectionId: 1, feeHeadId: 1 }, { unique: true, partialFilterExpression: { isActive: true }, name: "schoolId_1_sessionId_1_classId_1_sectionId_1_feeHeadId_1" });
  await index(db, "fee_obligations", { id: 1 }, { unique: true, name: "id_1" });
  await index(db, "fee_obligations", { schoolId: 1, structureId: 1, studentId: 1, installmentName: 1 }, { unique: true, partialFilterExpression: { structureId: { $type: "string" } }, name: "schoolId_1_structureId_1_studentId_1_installmentName_1" });
  await index(db, "fee_obligations", { schoolId: 1, sessionId: 1, studentId: 1, dueDate: 1, status: 1 }, { name: "schoolId_1_sessionId_1_studentId_1_dueDate_1_status_1" });
  await index(db, "fee_payments", { id: 1 }, { unique: true, name: "id_1" });
  await index(db, "fee_payments", { schoolId: 1, receiptNumber: 1 }, { unique: true, name: "schoolId_1_receiptNumber_1" });
  await index(db, "fee_payments", { schoolId: 1, idempotencyKey: 1 }, { unique: true, name: "schoolId_1_idempotencyKey_1" });
  await index(db, "fee_payments", { schoolId: 1, obligationId: 1 }, { unique: true, name: "schoolId_1_obligationId_1" });
  await index(db, "fee_payments", { schoolId: 1, sessionId: 1, studentId: 1, createdAt: -1 }, { name: "schoolId_1_sessionId_1_studentId_1_createdAt_-1" });
}
