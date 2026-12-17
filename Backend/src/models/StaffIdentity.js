import mongoose from "mongoose";

const staffIdentitySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    appUserId: { type: String, required: true },
    employeeCode: { type: String, required: true, trim: true },
    jobTitle: { type: String, default: null },
    department: { type: String, default: null },
    phone: { type: String, default: null },
    joiningDate: { type: String, default: null },
    employmentType: { type: String, default: null },
    qualification: { type: String, default: null },
    address: { type: String, default: null },
    notes: { type: String, default: null },
    isActive: { type: Boolean, required: true, default: true },
    bookingLockVersion: { type: Number, default: 0 },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "staff_identities", versionKey: false },
);

staffIdentitySchema.index({ schoolId: 1, appUserId: 1 }, { unique: true });
staffIdentitySchema.index({ schoolId: 1, employeeCode: 1 }, { unique: true });

export const StaffIdentity =
  mongoose.models.StaffIdentity || mongoose.model("StaffIdentity", staffIdentitySchema);
