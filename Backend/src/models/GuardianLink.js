import mongoose from "mongoose";

const guardianLinkSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    relationship: { type: String, required: true, trim: true },
    verifiedBy: { type: String, required: true },
    verifiedAt: { type: Date, required: true, default: () => new Date() },
    expiresOn: { type: String, required: true },
    revokedAt: { type: Date, default: null },
    accessScope: { type: String, required: true, default: "academic_summary" },
    invitationHash: { type: String, default: null },
    invitationExpires: { type: Date, default: null },
    activatedAt: { type: Date, default: null },
    authSubject: { type: String, default: null },
  },
  { collection: "guardian_links", versionKey: false },
);

guardianLinkSchema.index({ schoolId: 1, studentId: 1, email: 1 }, { unique: true });

export const GuardianLink =
  mongoose.models.GuardianLink || mongoose.model("GuardianLink", guardianLinkSchema);
