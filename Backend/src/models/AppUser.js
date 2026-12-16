import mongoose from "mongoose";

const appUserSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    neonAuthUserId: { type: String, required: true, unique: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    isActive: { type: Boolean, required: true, default: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "app_users", versionKey: false },
);

appUserSchema.index({ schoolId: 1, email: 1 }, { unique: true });

export const AppUser = mongoose.models.AppUser || mongoose.model("AppUser", appUserSchema);
