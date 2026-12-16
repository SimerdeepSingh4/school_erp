export const version = "005_slice5_remaining_indexes";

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
  await ensureIndex(
    db,
    "school_service_policies",
    { schoolId: 1 },
    { unique: true, name: "uq_school_service_policies_school" },
  );
  await ensureIndex(
    db,
    "assessment_recommendations",
    { id: 1 },
    { unique: true, name: "uq_assessment_recommendations_id" },
  );
  await ensureIndex(
    db,
    "released_progression_outcomes",
    { id: 1 },
    { unique: true, name: "uq_released_progression_outcomes_id" },
  );
  await ensureIndex(
    db,
    "released_progression_outcomes",
    { schoolId: 1, enrolmentId: 1, version: 1 },
    { unique: true, name: "uq_released_progression_version" },
  );
  await ensureIndex(
    db,
    "progression_executions",
    { id: 1 },
    { unique: true, name: "uq_progression_executions_id" },
  );
  await ensureIndex(
    db,
    "progression_executions",
    { schoolId: 1, enrolmentId: 1 },
    { unique: true, name: "uq_progression_executions_enrolment" },
  );
  await ensureIndex(db, "library_titles", { id: 1 }, { unique: true, name: "uq_library_titles_id" });
  await ensureIndex(
    db,
    "library_titles",
    { schoolId: 1, title: 1, author: 1 },
    { unique: true, name: "uq_library_titles_scope" },
  );
  await ensureIndex(db, "library_copies", { id: 1 }, { unique: true, name: "uq_library_copies_id" });
  await ensureIndex(
    db,
    "library_copies",
    { schoolId: 1, accession: 1 },
    { unique: true, name: "uq_library_copies_accession" },
  );
  await ensureIndex(db, "student_certificates", { id: 1 }, { unique: true, name: "uq_student_certificates_id" });
  await ensureIndex(
    db,
    "student_certificates",
    { schoolId: 1, issueKey: 1 },
    { unique: true, name: "uq_student_certificates_issue_key" },
  );
  await ensureIndex(db, "school_calendar_events", { id: 1 }, { unique: true, name: "uq_school_calendar_events_id" });
}
