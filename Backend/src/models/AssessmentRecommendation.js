import mongoose from "mongoose";

const assessmentRecommendationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    enrolmentId: { type: String, required: true },
    decision: { type: String, required: true, enum: ["promote", "retain"] },
    evidence: { type: String, required: true },
    submittedBy: { type: String, required: true },
    releasedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "assessment_recommendations", versionKey: false },
);

assessmentRecommendationSchema.index({ schoolId: 1, enrolmentId: 1, createdAt: -1 });

export const AssessmentRecommendation =
  mongoose.models.AssessmentRecommendation ||
  mongoose.model("AssessmentRecommendation", assessmentRecommendationSchema);
