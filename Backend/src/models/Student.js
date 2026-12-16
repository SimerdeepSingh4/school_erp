import mongoose from "mongoose";

const studentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    applicationId: { type: String, default: null },
    admissionNumber: { type: String, required: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    dateOfBirth: { type: String, required: true },
    gender: {
      type: String,
      required: true,
      enum: ["male", "female", "other", "prefer-not-to-say"],
    },
    guardianName: { type: String, required: true, trim: true },
    guardianRelationship: { type: String, required: true, trim: true },
    guardianEmail: { type: String, default: null },
    guardianPhone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    notes: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "students", versionKey: false },
);

studentSchema.index({ schoolId: 1, admissionNumber: 1 }, { unique: true });
studentSchema.index(
  { schoolId: 1, applicationId: 1 },
  { unique: true, partialFilterExpression: { applicationId: { $type: "string" } } },
);

export const Student = mongoose.models.Student || mongoose.model("Student", studentSchema);
