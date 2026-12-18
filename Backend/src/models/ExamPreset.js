import mongoose from "mongoose";

// Templates and schemes survive session changes. Exams keep independent snapshots.
const schema = new mongoose.Schema({
  schoolId: { type: String, required: true, index: true },
  kind: { type: String, enum: ["template", "scheme"], required: true },
  config: { type: mongoose.Schema.Types.Mixed, required: true },
  revision: { type: Number, default: 1 },
  updatedBy: String,
}, { collection: "exam_presets", timestamps: true });
export const ExamPreset = mongoose.models.ExamPreset || mongoose.model("ExamPreset", schema);
