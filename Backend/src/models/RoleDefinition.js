import mongoose from "mongoose";

const roleDefinitionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    schoolId: { type: String, required: true, index: true },
    key: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    kind: { type: String, required: true, enum: ["built_in", "custom"] },
    isActive: { type: Boolean, required: true, default: true },
    permissionsConfigured: { type: Boolean, required: true, default: false },
    createdBy: { type: String, default: null },
    updatedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "role_definitions", versionKey: false },
);

roleDefinitionSchema.index({ schoolId: 1, key: 1 }, { unique: true });

export const RoleDefinition = mongoose.models.RoleDefinition
  || mongoose.model("RoleDefinition", roleDefinitionSchema);
