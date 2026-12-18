import mongoose from "mongoose";

const schoolServicePolicySchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true, unique: true },
    loanLimit: { type: Number, required: true, default: 2 },
    loanDays: { type: Number, required: true, default: 14 },
    transferLibraryClearance: { type: Boolean, required: true, default: true },
    separatePromotionApproval: { type: Boolean, required: true, default: false },
    maxTeacherPeriodsPerDay: { type: Number, default: null },
  },
  { collection: "school_service_policies", versionKey: false },
);

export const SchoolServicePolicy =
  mongoose.models.SchoolServicePolicy ||
  mongoose.model("SchoolServicePolicy", schoolServicePolicySchema);
