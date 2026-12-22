import mongoose from "mongoose";

const schoolAnnouncementSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    audience: {
      type: String,
      required: true,
      enum: ["all", "staff", "teachers", "students", "parents", "class"],
      default: "all",
    },
    classId: { type: String, default: null },
    priority: {
      type: String,
      required: true,
      enum: ["normal", "important", "urgent"],
      default: "normal",
    },
    expiresOn: { type: String, default: null },
    publishedByUserId: { type: String, required: true },
    publishedByName: { type: String, required: true },
    publishedAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "school_announcements", versionKey: false },
);

schoolAnnouncementSchema.index({ schoolId: 1, publishedAt: -1 });
schoolAnnouncementSchema.index({ schoolId: 1, audience: 1, publishedAt: -1 });

export const SchoolAnnouncement =
  mongoose.models.SchoolAnnouncement ||
  mongoose.model("SchoolAnnouncement", schoolAnnouncementSchema);
