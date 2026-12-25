import mongoose from "mongoose";

const roleGrantSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    schoolId: { type: String, required: true },
    appUserId: { type: String, required: true, index: true },
    role: {
      type: String,
      required: true,
      enum: [
        "admin",
        "admissions",
        "teacher",
        "class_teacher",
        "subject_teacher",
        "examination_controller",
        "academic_coordinator",
        "accounts",
        "hr",
        "principal",
        "registrar",
        "librarian",
        "transport_manager",
        "driver",
        "conductor",
        "parent",
        "student",
      ],
    },
    grantedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "role_grants", versionKey: false },
);

roleGrantSchema.index({ schoolId: 1, appUserId: 1, role: 1 }, { unique: true });

export const RoleGrant = mongoose.models.RoleGrant || mongoose.model("RoleGrant", roleGrantSchema);
