import mongoose from "mongoose";

const studentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    applicationId: { type: String, default: null },
    admissionNumber: { type: String, required: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    mobile: { type: String, default: null, trim: true },
    email: { type: String, default: null, lowercase: true, trim: true },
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
    permanentAddress: { type: String, default: null, trim: true },
    fatherName: { type: String, default: null, trim: true },
    fatherPhone: { type: String, default: null, trim: true },
    fatherOccupation: { type: String, default: null, trim: true },
    motherName: { type: String, default: null, trim: true },
    motherPhone: { type: String, default: null, trim: true },
    motherOccupation: { type: String, default: null, trim: true },
    guardianOccupation: { type: String, default: null, trim: true },
    category: { type: String, default: null, trim: true },
    religion: { type: String, default: null, trim: true },
    caste: { type: String, default: null, trim: true },
    bloodGroup: { type: String, default: null, trim: true },
    previousSchool: { type: String, default: null, trim: true },
    admissionDate: { type: String, default: null },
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
