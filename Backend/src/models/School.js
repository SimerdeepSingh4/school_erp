import mongoose from "mongoose";

const schoolSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "schools", versionKey: false },
);

export const School = mongoose.models.School || mongoose.model("School", schoolSchema);
