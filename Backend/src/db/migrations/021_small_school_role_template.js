const TEMPLATE = {
  key: "accountant_payroll_officer",
  name: "Accountant + Payroll Officer",
  description: "Small-school finance role for fee collection and approved salary disbursement. It cannot approve its own payroll or read private HR records.",
  permissions: [
    "fees.view",
    "fees.collect",
    "finance.post",
    "payroll.view_basic",
    "payroll.prepare",
    "payroll.disburse",
  ],
};

export async function up(db) {
  const schools = await db.collection("app_users").distinct("schoolId");
  const now = new Date();
  for (const schoolId of schools.filter(Boolean)) {
    const roleDefinitionId = `template:${schoolId}:${TEMPLATE.key}`;
    await db.collection("role_definitions").updateOne(
      { schoolId, key: TEMPLATE.key },
      { $setOnInsert: { id: roleDefinitionId, schoolId, key: TEMPLATE.key, name: TEMPLATE.name, description: TEMPLATE.description, kind: "custom", isActive: true, createdBy: null, updatedBy: null, createdAt: now, updatedAt: now } },
      { upsert: true },
    );
    await db.collection("role_permissions").bulkWrite(TEMPLATE.permissions.map((permission, index) => ({
      updateOne: {
        filter: { schoolId, roleDefinitionId, permission },
        update: { $setOnInsert: { id: `template-permission:${schoolId}:${TEMPLATE.key}:${index}`, schoolId, roleDefinitionId, permission, grantedBy: null, createdAt: now } },
        upsert: true,
      },
    })));
  }
}
