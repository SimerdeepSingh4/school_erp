export const version = "003_slice3_attendance_indexes";

async function ensureIndex(db, collection, keys, options) {
  try {
    await db.collection(collection).createIndex(keys, options);
  } catch (err) {
    if (err?.code === 85 || err?.code === 86) {
      return;
    }
    throw err;
  }
}

export async function up(db) {
  await ensureIndex(db, "class_registers", { id: 1 }, { unique: true, name: "uq_class_registers_id" });
  await ensureIndex(
    db,
    "class_registers",
    { schoolId: 1, sessionId: 1, classId: 1, sectionId: 1, schoolDate: 1 },
    { unique: true, name: "uq_class_registers_scope_date" },
  );

  await ensureIndex(db, "attendance_marks", { id: 1 }, { unique: true, name: "uq_attendance_marks_id" });
  await ensureIndex(
    db,
    "attendance_marks",
    { schoolId: 1, registerId: 1, placementId: 1 },
    { unique: true, name: "uq_attendance_marks_register_placement" },
  );
  await ensureIndex(
    db,
    "attendance_marks",
    { schoolId: 1, studentId: 1, schoolDate: 1 },
    { name: "idx_attendance_marks_student_date" },
  );

  await ensureIndex(
    db,
    "attendance_mark_history",
    { id: 1 },
    { unique: true, name: "uq_attendance_mark_history_id" },
  );
  await ensureIndex(
    db,
    "attendance_mark_history",
    { schoolId: 1, registerId: 1, createdAt: 1 },
    { name: "idx_attendance_mark_history_register" },
  );

  await ensureIndex(db, "attendance_drafts", { id: 1 }, { unique: true, name: "uq_attendance_drafts_id" });
  await ensureIndex(
    db,
    "attendance_drafts",
    { schoolId: 1, sessionId: 1, sectionId: 1, schoolDate: 1, authorUserId: 1 },
    { unique: true, name: "uq_attendance_drafts_author_scope" },
  );

  await ensureIndex(
    db,
    "attendance_operations",
    { schoolId: 1, operationKey: 1 },
    { unique: true, name: "uq_attendance_operations_key" },
  );

  await ensureIndex(
    db,
    "teacher_attendance_permissions",
    { id: 1 },
    { unique: true, name: "uq_teacher_attendance_permissions_id" },
  );
  await ensureIndex(
    db,
    "teacher_attendance_permissions",
    { schoolId: 1, sessionId: 1, sectionId: 1, schoolDate: 1 },
    { name: "idx_teacher_attendance_permissions_scope" },
  );
}
