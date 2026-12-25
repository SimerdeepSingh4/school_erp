import mongoose from "mongoose";

const roleChangeAuditSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    schoolId: { type: String, required: true, index: true },
    actorUserId: { type: String, required: true },
    targetUserId: { type: String, default: null },
    roleDefinitionId: { type: String, default: null },
    userRoleAssignmentId: { type: String, default: null },
    action: {
      type: String,
      required: true,
      enum: ["role.created", "role.updated", "role.deleted", "role.assigned", "role.revoked", "role.scope_changed", "role.permission_changed"],
    },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "role_change_audits", versionKey: false },
);

roleChangeAuditSchema.index({ schoolId: 1, createdAt: -1 });
roleChangeAuditSchema.index({ schoolId: 1, targetUserId: 1, createdAt: -1 });

export const RoleChangeAudit = mongoose.models.RoleChangeAudit
  || mongoose.model("RoleChangeAudit", roleChangeAuditSchema);
