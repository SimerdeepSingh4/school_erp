export const version = "004_slice4_timetable_assessment_indexes";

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
  await ensureIndex(db, "timetable_entries", { id: 1 }, { unique: true, name: "uq_timetable_entries_id" });
  await ensureIndex(
    db,
    "timetable_entries",
    { schoolId: 1, sessionId: 1, sectionId: 1, dayOfWeek: 1, startsAt: 1 },
    { name: "idx_timetable_section_slot" },
  );
  await ensureIndex(
    db,
    "timetable_entries",
    { schoolId: 1, sessionId: 1, staffIdentityId: 1, dayOfWeek: 1, startsAt: 1 },
    { name: "idx_timetable_staff_slot" },
  );
  await ensureIndex(
    db,
    "timetable_entries",
    { schoolId: 1, sessionId: 1, roomId: 1, dayOfWeek: 1, startsAt: 1 },
    { name: "idx_timetable_room_slot" },
  );

  await ensureIndex(
    db,
    "timetable_substitutions",
    { id: 1 },
    { unique: true, name: "uq_timetable_substitutions_id" },
  );
  await ensureIndex(
    db,
    "timetable_substitutions",
    { schoolId: 1, sessionId: 1, substituteStaffIdentityId: 1, substitutionDate: 1 },
    { name: "idx_timetable_sub_staff_date" },
  );

  await ensureIndex(db, "lesson_plans", { id: 1 }, { unique: true, name: "uq_lesson_plans_id" });
  await ensureIndex(db, "lesson_materials", { id: 1 }, { unique: true, name: "uq_lesson_materials_id" });

  await ensureIndex(db, "exam_results", { id: 1 }, { unique: true, name: "uq_exam_results_id" });
  await ensureIndex(
    db,
    "exam_results",
    { schoolId: 1, sessionId: 1, examCode: 1 },
    { unique: true, name: "uq_exam_results_code" },
  );

  await ensureIndex(
    db,
    "exam_result_subjects",
    { id: 1 },
    { unique: true, name: "uq_exam_result_subjects_id" },
  );
  await ensureIndex(
    db,
    "exam_result_subjects",
    { schoolId: 1, resultId: 1, sectionId: 1, subjectId: 1 },
    { unique: true, name: "uq_exam_result_subjects_scope" },
  );

  await ensureIndex(db, "exam_marks", { id: 1 }, { unique: true, name: "uq_exam_marks_id" });
  await ensureIndex(
    db,
    "exam_marks",
    { schoolId: 1, resultSubjectId: 1, studentId: 1 },
    { unique: true, name: "uq_exam_marks_subject_student" },
  );
}
