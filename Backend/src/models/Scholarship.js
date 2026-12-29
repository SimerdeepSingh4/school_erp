import mongoose from "mongoose";

const renewalCriteriaSchema = new mongoose.Schema(
  {
    minAttendancePercent: { type: Number, default: 75, min: 0, max: 100 },
    minExamPercent: { type: Number, default: 60, min: 0, max: 100 },
    requireNoDisciplinaryAction: { type: Boolean, default: true },
    reviewFrequency: {
      type: String,
      enum: ["annual", "semi_annual", "termly"],
      default: "annual",
    },
  },
  { _id: false },
);

const scholarshipTierSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["merit", "need", "sports", "sibling", "staff_ward", "sponsored", "government", "other"],
      default: "merit",
    },
    description: { type: String, default: "", trim: true },
    discountType: { type: String, enum: ["percentage", "fixed"], required: true, default: "percentage" },
    discountValue: { type: Number, required: true, min: 0 },
    maxAnnualAmount: { type: Number, default: 0, min: 0 },
    sponsorName: { type: String, default: "", trim: true },
    sponsorContact: { type: String, default: "", trim: true },
    annualBudget: { type: Number, default: 0, min: 0 },
    applicableTo: { type: String, default: "Tuition Fee", trim: true },
    renewalCriteria: { type: renewalCriteriaSchema, default: () => ({}) },
    isActive: { type: Boolean, default: true },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, default: () => new Date() },
    updatedAt: { type: Date, default: () => new Date() },
  },
  { collection: "scholarship_tiers", versionKey: false },
);

scholarshipTierSchema.index({ schoolId: 1, code: 1 }, { unique: true });

const scholarshipAwardSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    sessionId: { type: String, default: "" },
    tierId: { type: String, required: true },
    tierName: { type: String, default: "" },
    tierType: { type: String, default: "merit" },
    studentId: { type: String, required: true },
    studentName: { type: String, default: "" },
    admissionNumber: { type: String, default: "" },
    className: { type: String, default: "" },
    sectionName: { type: String, default: "" },
    discountType: { type: String, enum: ["percentage", "fixed"], default: "percentage" },
    discountValue: { type: Number, required: true, min: 0 },
    annualAwardAmount: { type: Number, required: true, min: 0 },
    sponsorName: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: ["active", "pending_renewal", "renewed", "suspended", "expired"],
      default: "active",
    },
    validFrom: { type: String, required: true },
    validTo: { type: String, required: true },
    attendanceCheck: { type: Number, default: null },
    examPercentCheck: { type: Number, default: null },
    renewalNotes: { type: String, default: "", trim: true },
    lastReviewedAt: { type: Date, default: null },
    lastReviewedBy: { type: String, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, default: () => new Date() },
    updatedAt: { type: Date, default: () => new Date() },
  },
  { collection: "scholarship_awards", versionKey: false },
);

scholarshipAwardSchema.index({ schoolId: 1, studentId: 1, tierId: 1, validFrom: -1 });

export const ScholarshipTier =
  mongoose.models.ScholarshipTier || mongoose.model("ScholarshipTier", scholarshipTierSchema);

export const ScholarshipAward =
  mongoose.models.ScholarshipAward || mongoose.model("ScholarshipAward", scholarshipAwardSchema);
