import mongoose from "mongoose";

const timetablePeriodSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, default: null },
    name: { type: String, required: true, trim: true },
    sortOrder: { type: Number, required: true },
    startsAt: { type: String, required: true },
    endsAt: { type: String, required: true },
    isActive: { type: Boolean, required: true, default: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "timetable_periods", versionKey: false },
);

timetablePeriodSchema.index({ schoolId: 1, sessionId: 1, classId: 1, sortOrder: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
timetablePeriodSchema.index({ schoolId: 1, sessionId: 1, id: 1 }, { unique: true });

export const TimetablePeriod = mongoose.models.TimetablePeriod || mongoose.model("TimetablePeriod", timetablePeriodSchema);

const draftEntrySchema = new mongoose.Schema(
  {
    periodId: { type: String, required: true },
    dayOfWeek: { type: Number, required: true, min: 1, max: 6 },
    startsAt: { type: String, required: true },
    endsAt: { type: String, required: true },
    subjectId: { type: String, required: true },
    staffIdentityId: { type: String, required: true },
    roomId: { type: String, default: null },
  },
  { _id: false },
);

const timetableDraftSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    entries: { type: [draftEntrySchema], required: true, default: [] },
    status: { type: String, required: true, enum: ["draft", "published"] },
    updatedBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
    publishedAt: { type: Date, default: null },
  },
  { collection: "timetable_drafts", versionKey: false },
);

timetableDraftSchema.index({ schoolId: 1, sessionId: 1, sectionId: 1 }, { unique: true });

export const TimetableDraft = mongoose.models.TimetableDraft || mongoose.model("TimetableDraft", timetableDraftSchema);
