import mongoose from "mongoose";

const schoolCalendarEventSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    kind: {
      type: String,
      required: true,
      enum: ["holiday", "exam", "event", "ptm", "activity", "notice", "period"],
    },
    eventDate: { type: String, required: true },
    endDate: { type: String, default: null },
    startsAt: { type: String, default: null },
    endsAt: { type: String, default: null },
    description: { type: String, default: "" },
    sectionId: { type: String, default: null },
    teacherId: { type: String, default: null },
    roomId: { type: String, default: null },
    visibleToStudents: { type: Boolean, required: true, default: true },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "school_calendar_events", versionKey: false },
);

schoolCalendarEventSchema.index({ schoolId: 1, sessionId: 1, eventDate: 1 });

export const SchoolCalendarEvent =
  mongoose.models.SchoolCalendarEvent ||
  mongoose.model("SchoolCalendarEvent", schoolCalendarEventSchema);
