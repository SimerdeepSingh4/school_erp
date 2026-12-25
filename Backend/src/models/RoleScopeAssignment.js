import mongoose from "mongoose";

const roleScopeAssignmentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    schoolId: { type: String, required: true, index: true },
    userRoleAssignmentId: { type: String, required: true, index: true },
    scopeType: {
      type: String,
      required: true,
      enum: ["school", "academic_session", "session", "class", "section", "subject", "department", "employee", "payroll_period", "own", "linked_children"],
    },
    scopeId: { type: String, default: null },
    startsAt: { type: Date, required: true, default: () => new Date(0) },
    endsAt: { type: Date, default: null },
    createdBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "role_scope_assignments", versionKey: false },
);

roleScopeAssignmentSchema.index(
  { schoolId: 1, userRoleAssignmentId: 1, scopeType: 1, scopeId: 1 },
  { unique: true },
);

export const RoleScopeAssignment = mongoose.models.RoleScopeAssignment
  || mongoose.model("RoleScopeAssignment", roleScopeAssignmentSchema);
