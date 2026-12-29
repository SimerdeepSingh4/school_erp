import { randomUUID } from "node:crypto";

const NON_STAFF_ROLES = new Set(["student", "parent"]);

/**
 * Backfill active `staff_identities` documents for all existing active
 * staff `app_users` accounts that lack one (and reactivate inactive ones
 * for active users), preventing "An active staff profile is required." errors
 * on old accounts (admissions, accounts, hr, registrar, librarian, etc.).
 */
export async function up(db) {
  const appUsersCol = db.collection("app_users");
  const staffCol = db.collection("staff_identities");
  const roleGrantsCol = db.collection("role_grants");
  const roleAssignmentsCol = db.collection("user_role_assignments");
  const roleDefsCol = db.collection("role_definitions");

  const [users, existingStaff, legacyGrants, assignments, roleDefs] = await Promise.all([
    appUsersCol.find({ isActive: true }).toArray(),
    staffCol.find({}).toArray(),
    roleGrantsCol.find({ revokedAt: null }).toArray(),
    roleAssignmentsCol.find({ revokedAt: null }).toArray(),
    roleDefsCol.find({}).toArray(),
  ]);

  const roleKeyByDefId = new Map(roleDefs.map((d) => [d.id, String(d.key || d.slug || d.name || "").toLowerCase()]));

  // Build map of active roles per (schoolId, appUserId)
  const rolesByUser = new Map();
  const addRole = (schoolId, appUserId, roleKey) => {
    if (!roleKey) return;
    const mapKey = `${schoolId}:${appUserId}`;
    let set = rolesByUser.get(mapKey);
    if (!set) {
      set = new Set();
      rolesByUser.set(mapKey, set);
    }
    set.add(String(roleKey).toLowerCase());
  };

  for (const g of legacyGrants) {
    addRole(g.schoolId, g.appUserId, g.role);
  }
  for (const a of assignments) {
    addRole(a.schoolId, a.appUserId, roleKeyByDefId.get(a.roleDefinitionId));
  }

  // Track existing staff profiles and used employee codes per school
  const staffByUser = new Map();
  const usedCodesBySchool = new Map();
  for (const s of existingStaff) {
    staffByUser.set(`${s.schoolId}:${s.appUserId}`, s);
    let codes = usedCodesBySchool.get(s.schoolId);
    if (!codes) {
      codes = new Set();
      usedCodesBySchool.set(s.schoolId, codes);
    }
    if (s.employeeCode) codes.add(String(s.employeeCode).toUpperCase());
  }

  const now = new Date();
  let seq = 1;

  for (const user of users) {
    const mapKey = `${user.schoolId}:${user.id}`;
    const roles = rolesByUser.get(mapKey);
    // Skip users whose ONLY roles are student / parent
    if (roles && roles.size > 0 && [...roles].every((r) => NON_STAFF_ROLES.has(r))) {
      continue;
    }

    const existing = staffByUser.get(mapKey);
    if (existing) {
      if (!existing.isActive) {
        await staffCol.updateOne(
          { id: existing.id },
          { $set: { isActive: true, updatedAt: now } },
        );
      }
      continue;
    }

    let codes = usedCodesBySchool.get(user.schoolId);
    if (!codes) {
      codes = new Set();
      usedCodesBySchool.set(user.schoolId, codes);
    }

    let employeeCode = `EMP-${String(seq).padStart(4, "0")}`;
    while (codes.has(employeeCode.toUpperCase())) {
      seq += 1;
      employeeCode = `EMP-${String(seq).padStart(4, "0")}`;
    }
    codes.add(employeeCode.toUpperCase());
    seq += 1;

    const primaryRole = roles && roles.size > 0 ? [...roles][0] : "staff";
    const jobTitle = primaryRole
      .replaceAll("_", " ")
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

    await staffCol.insertOne({
      id: randomUUID(),
      schoolId: user.schoolId,
      appUserId: user.id,
      employeeCode,
      jobTitle,
      department: null,
      phone: null,
      joiningDate: now.toISOString().slice(0, 10),
      employmentType: "full-time",
      qualification: null,
      address: null,
      notes: "Auto-created by migration 025 for existing staff account",
      isActive: true,
      bookingLockVersion: 0,
      createdAt: now,
      updatedAt: now,
    });
  }
}
