import mongoose from "mongoose";

const progressionExecutionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sourceSessionId: { type: String, required: true },
    targetSessionId: { type: String, required: true },
    targetClassId: { type: String, required: true },
    targetSectionId: { type: String, required: true },
    enrolmentId: { type: String, required: true },
    studentId: { type: String, required: true },
    outcomeId: { type: String, required: true },
    decision: { type: String, required: true, enum: ["promote", "retain"] },
    executedBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "progression_executions", versionKey: false },
);

progressionExecutionSchema.index({ schoolId: 1, enrolmentId: 1 }, { unique: true });

export const ProgressionExecution =
  mongoose.models.ProgressionExecution ||
  mongoose.model("ProgressionExecution", progressionExecutionSchema);
