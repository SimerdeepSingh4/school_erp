export const version = "006_teacher_attendance";

async function ensureIndex(db, collectionName, keys, options) {
  const collection = db.collection(collectionName);
  let indexes = [];
  try {
    indexes = await collection.listIndexes().toArray();
  } catch (error) {
    if (error?.code !== 26 && error?.codeName !== "NamespaceNotFound") throw error;
  }
  const existing = indexes.find((index) => JSON.stringify(index.key) === JSON.stringify(keys));
  if (existing) {
    if (options.unique && existing.unique !== true) {
      throw new Error(`Existing index ${existing.name} on ${collectionName} must be unique.`);
    }
    return existing.name;
  }
  return collection.createIndex(keys, options);
}

export async function up(db) {
  await ensureIndex(db, "teacher_attendance", { schoolId: 1, id: 1 }, { unique: true, name: "uq_teacher_attendance_school_id" });
  await ensureIndex(db, "teacher_attendance",
    { schoolId: 1, teacherId: 1, date: 1 },
    { unique: true, name: "uq_teacher_attendance_school_teacher_date" },
  );
  await ensureIndex(db, "teacher_attendance",
    { schoolId: 1, approvalStatus: 1, date: -1 },
    { name: "idx_teacher_attendance_approval_date" },
  );
  await ensureIndex(db, "teacher_attendance_audit",
    { schoolId: 1, attendanceId: 1, timestamp: 1 },
    { name: "idx_teacher_attendance_audit_record" },
  );
  await ensureIndex(db, "teacher_attendance_audit", { schoolId: 1, id: 1 }, { unique: true, name: "uq_teacher_attendance_audit_school_id" });
}
