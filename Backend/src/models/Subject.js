import mongoose from "mongoose";

const subjectSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "subjects", versionKey: false },
);

subjectSchema.index({ schoolId: 1, code: 1 }, { unique: true });

export const Subject = mongoose.models.Subject || mongoose.model("Subject", subjectSchema);
