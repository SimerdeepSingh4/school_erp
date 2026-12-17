export const version = "008_teacher_syllabi";

async function ensureIndex(db, collection, keys, options) {
  try {
    await db.collection(collection).createIndex(keys, options);
  } catch (error) {
    if (error?.code === 85 || error?.code === 86) return;
    throw error;
  }
}

export async function up(db) {
  await ensureIndex(db, "teacher_syllabi", { id: 1 }, { unique: true, name: "uq_teacher_syllabi_id" });
  await ensureIndex(db, "teacher_syllabi", { schoolId: 1, teacherAssignmentId: 1 }, { unique: true, name: "uq_teacher_syllabi_assignment" });
  await ensureIndex(db, "teacher_syllabi", { schoolId: 1, academicSessionId: 1, classId: 1, sectionId: 1, subjectId: 1, isActive: 1 }, { name: "idx_teacher_syllabi_student_scope" });
  await ensureIndex(db, "teacher_syllabus_versions", { id: 1 }, { unique: true, name: "uq_teacher_syllabus_versions_id" });
  await ensureIndex(db, "teacher_syllabus_versions", { schoolId: 1, syllabusId: 1, version: -1 }, { unique: true, name: "uq_teacher_syllabus_versions_version" });
}
