import mongoose from "mongoose";

const admissionInquirySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentName: { type: String, required: true, trim: true },
    guardianName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, default: null, lowercase: true, trim: true },
    source: {
      type: String,
      required: true,
      enum: ["walk_in", "phone", "website", "referral", "other"],
      default: "walk_in",
    },
    applyingClass: { type: String, default: "", trim: true },
    academicSession: { type: String, default: "", trim: true },
    status: {
      type: String,
      required: true,
      enum: ["new", "contacted", "visit_scheduled", "applied", "lost"],
      default: "new",
    },
    followUpDate: { type: String, default: null },
    notes: { type: String, default: "" },
    assignedToUserId: { type: String, default: null },
    assignedToName: { type: String, default: null },
    createdBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "admission_inquiries", versionKey: false },
);

admissionInquirySchema.index({ schoolId: 1, status: 1, followUpDate: 1 });
admissionInquirySchema.index({ schoolId: 1, createdAt: -1 });

export const AdmissionInquiry =
  mongoose.models.AdmissionInquiry ||
  mongoose.model("AdmissionInquiry", admissionInquirySchema);
