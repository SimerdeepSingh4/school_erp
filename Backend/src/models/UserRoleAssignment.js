import mongoose from "mongoose";

const userRoleAssignmentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    schoolId: { type: String, required: true, index: true },
    appUserId: { type: String, required: true, index: true },
    roleDefinitionId: { type: String, required: true, index: true },
    grantedBy: { type: String, default: null },
    startsAt: { type: Date, required: true, default: () => new Date(0) },
    endsAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "user_role_assignments", versionKey: false },
);

userRoleAssignmentSchema.index(
  { schoolId: 1, appUserId: 1, roleDefinitionId: 1 },
  { unique: true },
);
userRoleAssignmentSchema.index({ schoolId: 1, appUserId: 1, revokedAt: 1, startsAt: 1, endsAt: 1 });

export const UserRoleAssignment = mongoose.models.UserRoleAssignment
  || mongoose.model("UserRoleAssignment", userRoleAssignmentSchema);
