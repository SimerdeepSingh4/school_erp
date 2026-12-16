import mongoose from "mongoose";

const adminAuthProvisioningAttemptSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    requestedBy: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    role: { type: String, default: null },
    roles: { type: [String], default: [] },
    employeeCode: { type: String, default: null },
    jobTitle: { type: String, default: null },
    department: { type: String, default: null },
    authUserId: { type: String, default: null },
    status: {
      type: String,
      required: true,
      enum: ["started", "auth_failed", "auth_created", "recovery_required", "completed"],
    },
    errorCode: { type: String, default: null },
    completedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "admin_auth_provisioning_attempts", versionKey: false },
);

adminAuthProvisioningAttemptSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

export const AdminAuthProvisioningAttempt =
  mongoose.models.AdminAuthProvisioningAttempt ||
  mongoose.model("AdminAuthProvisioningAttempt", adminAuthProvisioningAttemptSchema);
