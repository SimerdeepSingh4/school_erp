import mongoose from "mongoose";

const lessonPlanSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    subjectId: { type: String, required: true },
    staffIdentityId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    summary: { type: String, default: "" },
    lessonDate: { type: String, required: true },
    version: { type: Number, required: true, default: 1 },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "lesson_plans", versionKey: false },
);

lessonPlanSchema.index({ schoolId: 1, sessionId: 1, sectionId: 1, lessonDate: -1 });

export const LessonPlan =
  mongoose.models.LessonPlan || mongoose.model("LessonPlan", lessonPlanSchema);

const lessonMaterialSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, default: null },
    subjectId: { type: String, default: null },
    lessonPlanId: { type: String, default: null },
    title: { type: String, required: true, trim: true },
    objectKey: { type: String, required: true },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true, default: "application/pdf" },
    sizeBytes: { type: Number, required: true, default: 0 },
    uploadedBy: { type: String, required: true },
    isPublished: { type: Boolean, required: true, default: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "lesson_materials", versionKey: false },
);

lessonMaterialSchema.index({ schoolId: 1, sessionId: 1, classId: 1, sectionId: 1, isPublished: 1 });

export const LessonMaterial =
  mongoose.models.LessonMaterial || mongoose.model("LessonMaterial", lessonMaterialSchema);
