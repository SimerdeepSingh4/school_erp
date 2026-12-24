export async function up(db) {
  const collection = await db.listCollections({ name: "role_grants" }).next();
  if (!collection?.options?.validator?.$jsonSchema) return;

  const schema = collection.options.validator.$jsonSchema;
  const role = schema.properties?.role;
  if (!role?.enum) return;
  const additions = ["class_teacher", "subject_teacher", "examination_controller"];
  const enumValues = [...new Set([...role.enum, ...additions])];
  if (enumValues.length === role.enum.length) return;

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
