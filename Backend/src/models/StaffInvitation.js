import mongoose from "mongoose";

const staffInvitationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    role: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    issuedBy: { type: String, default: null },
    acceptedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { collection: "staff_invitations", versionKey: false },
);

export const StaffInvitation =
  mongoose.models.StaffInvitation || mongoose.model("StaffInvitation", staffInvitationSchema);
