import mongoose from "mongoose";

const studentAccessSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    invitationHash: { type: String, default: null },
    invitationExpires: { type: Date, default: null },
    authSubject: { type: String, default: null },
    verifiedBy: { type: String, required: true },
    activatedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { collection: "student_access", versionKey: false },
);

studentAccessSchema.index({ schoolId: 1, studentId: 1 }, { unique: true });
studentAccessSchema.index(
  { authSubject: 1 },
  { unique: true, partialFilterExpression: { authSubject: { $type: "string" } } },
);
studentAccessSchema.index(
  { invitationHash: 1 },
  { unique: true, partialFilterExpression: { invitationHash: { $type: "string" } } },
);

export const StudentAccess =
  mongoose.models.StudentAccess || mongoose.model("StudentAccess", studentAccessSchema);
