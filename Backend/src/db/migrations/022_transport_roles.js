const TRANSPORT_ROLES = [
  ["transport_manager", "Transport Manager"],
  ["driver", "Driver"],
  ["conductor", "Conductor"],
];

export async function up(db) {
  const collection = await db.listCollections({ name: "role_grants" }).next();
  if (collection?.options?.validator?.$jsonSchema) {
    const schema = collection.options.validator.$jsonSchema;
    const role = schema.properties?.role;
    if (role?.enum) {
      const additions = TRANSPORT_ROLES.map(([key]) => key);
      const enumValues = [...new Set([...role.enum, ...additions])];
      if (enumValues.length !== role.enum.length) {
        await db.command({
          collMod: "role_grants",
          validator: {
            $jsonSchema: {
              ...schema,
              properties: { ...schema.properties, role: { ...role, enum: enumValues } },
            },
          },
          ...(collection.options.validationLevel ? { validationLevel: collection.options.validationLevel } : {}),
          ...(collection.options.validationAction ? { validationAction: collection.options.validationAction } : {}),
        });
      }
    }
  }

  const schools = await db.collection("app_users").distinct("schoolId");
  const now = new Date();
  for (const schoolId of schools.filter(Boolean)) {
    const definitions = TRANSPORT_ROLES.map(([key, name]) => ({
      id: `builtin:${schoolId}:${key}`,
      schoolId,
      key,
      name,
      description: "System-provided role template retained for compatibility.",
      kind: "built_in",
      isActive: true,
      permissionsConfigured: false,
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
  }
}
