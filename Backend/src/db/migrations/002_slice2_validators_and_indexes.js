export const version = "002_slice2_validators_and_indexes";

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
  await ensureIndex(db, "classes", { id: 1 }, { unique: true, name: "uq_classes_id" });
  await ensureIndex(db, "classes", { schoolId: 1, code: 1 }, { unique: true, name: "uq_classes_school_code" });

  await ensureIndex(db, "sections", { id: 1 }, { unique: true, name: "uq_sections_id" });
  await ensureIndex(
    db,
    "sections",
    { schoolId: 1, academicSessionId: 1, classId: 1, id: 1 },
    { unique: true, name: "uq_sections_4part_key" },
  );
  await ensureIndex(
    db,
    "sections",
    { schoolId: 1, academicSessionId: 1, classId: 1, code: 1 },
    { unique: true, name: "uq_sections_school_session_class_code" },
  );

  await ensureIndex(db, "subjects", { id: 1 }, { unique: true, name: "uq_subjects_id" });
  await ensureIndex(db, "subjects", { schoolId: 1, code: 1 }, { unique: true, name: "uq_subjects_school_code" });

  await ensureIndex(db, "rooms", { id: 1 }, { unique: true, name: "uq_rooms_id" });
  await ensureIndex(db, "rooms", { schoolId: 1, code: 1 }, { unique: true, name: "uq_rooms_school_code" });

  await ensureIndex(
    db,
    "admission_intakes",
    { schoolId: 1, sessionId: 1, classId: 1 },
    { unique: true, name: "uq_admission_intakes_scope" },
  );

  await ensureIndex(db, "admission_applications", { id: 1 }, { unique: true, name: "uq_admission_applications_id" });
  await ensureIndex(
    db,
    "admission_applications",
    { schoolId: 1, applicationReference: 1 },
    { unique: true, name: "uq_admission_applications_ref" },
  );
  await ensureIndex(
    db,
    "admission_applications",
    { schoolId: 1, channel: 1, submissionKey: 1 },
    {
      unique: true,
      partialFilterExpression: { submissionKey: { $type: "string" } },
      name: "uq_admission_applications_subkey",
    },
  );

  await ensureIndex(db, "students", { id: 1 }, { unique: true, name: "uq_students_id" });
  await ensureIndex(db, "students", { schoolId: 1, admissionNumber: 1 }, { unique: true, name: "uq_students_admno" });
  await ensureIndex(
    db,
    "students",
    { schoolId: 1, applicationId: 1 },
    {
      unique: true,
      partialFilterExpression: { applicationId: { $type: "string" } },
      name: "uq_students_appid",
    },
  );

  await ensureIndex(db, "student_enrolments", { id: 1 }, { unique: true, name: "uq_student_enrolments_id" });
  await ensureIndex(
    db,
    "student_enrolments",
    { schoolId: 1, studentId: 1, academicSessionId: 1 },
    { unique: true, name: "uq_student_enrolments_unique_session" },
  );

  await ensureIndex(db, "student_access", { schoolId: 1, studentId: 1 }, { unique: true, name: "uq_student_access_student" });
  await ensureIndex(db, "guardian_links", { schoolId: 1, studentId: 1, email: 1 }, { unique: true, name: "uq_guardian_links_scope" });
}
