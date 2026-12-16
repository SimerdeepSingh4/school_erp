import mongoose from "mongoose";

const academicSessionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    isCurrent: { type: Boolean, required: true, default: false },
    status: {
      type: String,
      required: true,
      enum: ["upcoming", "active", "closed"],
      default: "upcoming",
    },
    activateOnStart: { type: Boolean, required: true, default: false },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "academic_sessions", versionKey: false },
);

academicSessionSchema.index({ schoolId: 1, name: 1 }, { unique: true });
academicSessionSchema.index(
  { schoolId: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true } },
);

export const AcademicSession =
  mongoose.models.AcademicSession || mongoose.model("AcademicSession", academicSessionSchema);

const academicSessionHistorySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    actorUserId: { type: String, default: null },
    previousStatus: { type: String, default: null },
    nextStatus: { type: String, required: true },
    reason: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "academic_session_history", versionKey: false },
);

academicSessionHistorySchema.index({ schoolId: 1, sessionId: 1, createdAt: -1 });

export const AcademicSessionHistory =
  mongoose.models.AcademicSessionHistory ||
  mongoose.model("AcademicSessionHistory", academicSessionHistorySchema);
