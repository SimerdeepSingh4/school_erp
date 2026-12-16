async function ensureCollection(db, name, validator) {
  const existing = await db.listCollections({ name }).toArray();
  if (existing.length === 0) {
    await db.createCollection(name, {
      validator,
      validationLevel: "strict",
      validationAction: "error",
    });
  } else {
    await db.command({
      collMod: name,
      validator,
      validationLevel: "strict",
      validationAction: "error",
    });
  }
}

export const version = "001_foundation_validators_and_indexes";

export async function up(db) {
  await ensureCollection(db, "counters", {
    $jsonSchema: {
      bsonType: "object",
      required: ["_id", "seq"],
      properties: {
        _id: { bsonType: "string" },
        seq: { bsonType: ["int", "long", "double"] },
      },
    },
  });

  await ensureCollection(db, "schools", {
    $jsonSchema: {
      bsonType: "object",
      required: ["id", "code", "name", "createdAt"],
      properties: {
        id: { bsonType: "string", minLength: 1 },
        code: { bsonType: "string", minLength: 1 },
        name: { bsonType: "string", minLength: 1 },
        createdAt: { bsonType: "date" },
      },
    },
  });
  await db.collection("schools").createIndex({ id: 1 }, { unique: true, name: "uq_schools_id" });
  await db.collection("schools").createIndex({ code: 1 }, { unique: true, name: "uq_schools_code" });

  await ensureCollection(db, "app_users", {
    $jsonSchema: {
      bsonType: "object",
      required: ["id", "schoolId", "neonAuthUserId", "email", "fullName", "isActive"],
      properties: {
        id: { bsonType: "string", minLength: 1 },
        schoolId: { bsonType: "string", minLength: 1 },
        neonAuthUserId: { bsonType: "string", minLength: 1 },
        email: { bsonType: "string", minLength: 3 },
        fullName: { bsonType: "string", minLength: 1 },
        isActive: { bsonType: "bool" },
      },
    },
  });
  await db.collection("app_users").createIndex({ id: 1 }, { unique: true, name: "uq_app_users_id" });
  await db.collection("app_users").createIndex({ neonAuthUserId: 1 }, { unique: true, name: "uq_app_users_auth_sub" });
  await db.collection("app_users").createIndex({ schoolId: 1, email: 1 }, { unique: true, name: "uq_app_users_school_email" });

  await ensureCollection(db, "role_grants", {
    $jsonSchema: {
      bsonType: "object",
      required: ["schoolId", "appUserId", "role"],
      properties: {
        schoolId: { bsonType: "string", minLength: 1 },
        appUserId: { bsonType: "string", minLength: 1 },
        role: {
          enum: ["admin", "admissions", "teacher", "accounts", "principal", "registrar", "librarian", "parent", "student"],
        },
      },
    },
  });
  await db.collection("role_grants").createIndex(
    { schoolId: 1, appUserId: 1, role: 1 },
    { unique: true, name: "uq_role_grants_scope" },
  );

  await ensureCollection(db, "academic_sessions", {
    $jsonSchema: {
      bsonType: "object",
      required: ["id", "schoolId", "name", "startDate", "endDate", "isCurrent", "status"],
      properties: {
        id: { bsonType: "string", minLength: 1 },
        schoolId: { bsonType: "string", minLength: 1 },
        name: { bsonType: "string", minLength: 1 },
        startDate: { bsonType: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        endDate: { bsonType: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        isCurrent: { bsonType: "bool" },
        status: { enum: ["upcoming", "active", "closed"] },
      },
    },
  });
  await db.collection("academic_sessions").createIndex({ id: 1 }, { unique: true, name: "uq_academic_sessions_id" });
  await db.collection("academic_sessions").createIndex(
    { schoolId: 1, name: 1 },
    { unique: true, name: "uq_academic_sessions_school_name" },
  );
  await db.collection("academic_sessions").createIndex(
    { schoolId: 1 },
    {
      unique: true,
      partialFilterExpression: { isCurrent: true },
      name: "uq_academic_sessions_one_current",
    },
  );

  await ensureCollection(db, "student_placements", {
    $jsonSchema: {
      bsonType: "object",
      required: ["id", "schoolId", "enrolmentId", "sessionId", "classId", "sectionId", "startsOn"],
      properties: {
        id: { bsonType: "string", minLength: 1 },
        schoolId: { bsonType: "string", minLength: 1 },
        enrolmentId: { bsonType: "string", minLength: 1 },
        sessionId: { bsonType: "string", minLength: 1 },
        classId: { bsonType: "string", minLength: 1 },
        sectionId: { bsonType: "string", minLength: 1 },
        startsOn: { bsonType: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        endsBefore: { bsonType: ["string", "null"] },
      },
    },
  });
  await db.collection("student_placements").createIndex(
    { schoolId: 1, enrolmentId: 1 },
    {
      unique: true,
      partialFilterExpression: { endsBefore: null },
      name: "uq_student_placements_one_open",
    },
  );

  await ensureCollection(db, "library_loans", {
    $jsonSchema: {
      bsonType: "object",
      required: ["id", "schoolId", "copyId", "studentId", "dueOn"],
      properties: {
        id: { bsonType: "string", minLength: 1 },
        schoolId: { bsonType: "string", minLength: 1 },
        copyId: { bsonType: "string", minLength: 1 },
        studentId: { bsonType: "string", minLength: 1 },
        dueOn: { bsonType: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        returnedAt: { bsonType: ["date", "null"] },
      },
    },
  });
  await db.collection("library_loans").createIndex(
    { copyId: 1 },
    {
      unique: true,
      partialFilterExpression: { returnedAt: null },
      name: "uq_library_one_open_loan_per_copy",
    },
  );

  await ensureCollection(db, "audit_events", {
    $jsonSchema: {
      bsonType: "object",
      required: ["id", "schoolId", "action", "targetType", "createdAt"],
      properties: {
        id: { bsonType: "string", minLength: 1 },
        schoolId: { bsonType: "string", minLength: 1 },
        action: { bsonType: "string", minLength: 1 },
        targetType: { bsonType: "string", minLength: 1 },
        createdAt: { bsonType: "date" },
      },
    },
  });
  await db.collection("audit_events").createIndex(
    { schoolId: 1, createdAt: -1 },
    { name: "idx_audit_events_school_created" },
  );
}
