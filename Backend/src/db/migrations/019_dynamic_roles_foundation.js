const BUILT_IN_ROLES = [
  ["admin", "School Administrator"],
  ["principal", "Principal"],
  ["teacher", "Teacher"],
  ["class_teacher", "Class Teacher"],
  ["subject_teacher", "Subject Teacher"],
  ["examination_controller", "Examination Controller"],
  ["academic_coordinator", "Academic Coordinator"],
  ["admissions", "Admissions Officer"],
  ["registrar", "Registrar"],
  ["accounts", "Accountant"],
  ["hr", "HR Manager"],
  ["librarian", "Librarian"],
  ["parent", "Parent or Guardian"],
  ["student", "Student"],
];

async function ensureCollection(db, name) {
  try {
    await db.createCollection(name);
  } catch (error) {
    if (error?.codeName !== "NamespaceExists" && error?.code !== 48) throw error;
  }
}

export async function up(db) {
  await Promise.all([
    ensureCollection(db, "role_definitions"),
    ensureCollection(db, "role_permissions"),
    ensureCollection(db, "user_role_assignments"),
    ensureCollection(db, "role_scope_assignments"),
    ensureCollection(db, "role_change_audits"),
  ]);

  await Promise.all([
    db.collection("role_definitions").createIndex({ schoolId: 1, key: 1 }, { unique: true }),
    db.collection("role_permissions").createIndex({ schoolId: 1, roleDefinitionId: 1, permission: 1 }, { unique: true }),
    db.collection("user_role_assignments").createIndex({ schoolId: 1, appUserId: 1, roleDefinitionId: 1 }, { unique: true }),
    db.collection("user_role_assignments").createIndex({ schoolId: 1, appUserId: 1, revokedAt: 1, startsAt: 1, endsAt: 1 }),
    db.collection("role_scope_assignments").createIndex({ schoolId: 1, userRoleAssignmentId: 1, scopeType: 1, scopeId: 1 }, { unique: true }),
    db.collection("role_change_audits").createIndex({ schoolId: 1, createdAt: -1 }),
    db.collection("role_change_audits").createIndex({ schoolId: 1, targetUserId: 1, createdAt: -1 }),
  ]);

  // Seed a definition and permission rows for every school that already has an
  // account. Existing RoleGrant documents remain untouched and remain the
  // compatibility source until the authentication resolver is migrated.
  const schools = await db.collection("app_users").distinct("schoolId");
  const now = new Date();
  for (const schoolId of schools.filter(Boolean)) {
    const definitions = BUILT_IN_ROLES.map(([key, name]) => ({
      id: `builtin:${schoolId}:${key}`,
      schoolId,
      key,
      name,
      description: "System-provided role template retained for compatibility.",
      kind: "built_in",
      isActive: true,
      createdBy: null,
      updatedBy: null,
      createdAt: now,
      updatedAt: now,
    }));
    await db.collection("role_definitions").bulkWrite(definitions.map((definition) => ({
      updateOne: {
        filter: { schoolId, key: definition.key },
        update: { $setOnInsert: definition },
        upsert: true,
      },
    })));

    const grants = await db.collection("role_grants").find({ schoolId }).project({ appUserId: 1, role: 1 }).toArray();
    const assignments = grants
      .filter((grant) => BUILT_IN_ROLES.some(([key]) => key === grant.role))
      .map((grant) => ({
        id: `legacy:${schoolId}:${grant.appUserId}:${grant.role}`,
        schoolId,
        appUserId: grant.appUserId,
        roleDefinitionId: `builtin:${schoolId}:${grant.role}`,
        grantedBy: null,
        startsAt: new Date(0),
        endsAt: null,
        revokedAt: null,
        revokedBy: null,
        createdAt: now,
        updatedAt: now,
      }));
    if (assignments.length) {
      await db.collection("user_role_assignments").bulkWrite(assignments.map((assignment) => ({
        updateOne: {
          filter: { schoolId, appUserId: assignment.appUserId, roleDefinitionId: assignment.roleDefinitionId },
          update: { $setOnInsert: assignment },
          upsert: true,
        },
      })));
    }
  }
}
