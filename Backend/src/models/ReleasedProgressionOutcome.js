import mongoose from "mongoose";

const releasedProgressionOutcomeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    enrolmentId: { type: String, required: true },
    decision: { type: String, required: true, enum: ["promote", "retain"] },
    version: { type: Number, required: true, default: 1 },
    recommendationId: { type: String, required: true },
    releasedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "released_progression_outcomes", versionKey: false },
);

releasedProgressionOutcomeSchema.index(
  { schoolId: 1, enrolmentId: 1, version: 1 },
  { unique: true },
);

export const ReleasedProgressionOutcome =
  mongoose.models.ReleasedProgressionOutcome ||
  mongoose.model("ReleasedProgressionOutcome", releasedProgressionOutcomeSchema);
