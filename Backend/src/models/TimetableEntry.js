import mongoose from "mongoose";

const timetableEntrySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    subjectId: { type: String, required: true },
    staffIdentityId: { type: String, required: true },
    periodId: { type: String, default: null },
    roomId: { type: String, default: null },
    dayOfWeek: { type: Number, required: true, min: 1, max: 7 },
    startsAt: { type: String, required: true },
    endsAt: { type: String, required: true },
    isActive: { type: Boolean, required: true, default: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "timetable_entries", versionKey: false },
);

timetableEntrySchema.index({ schoolId: 1, sessionId: 1, sectionId: 1, dayOfWeek: 1, startsAt: 1 });
timetableEntrySchema.index({
  schoolId: 1,
  sessionId: 1,
  staffIdentityId: 1,
  dayOfWeek: 1,
  startsAt: 1,
});
timetableEntrySchema.index({ schoolId: 1, sessionId: 1, roomId: 1, dayOfWeek: 1, startsAt: 1 });

export const TimetableEntry =
  mongoose.models.TimetableEntry || mongoose.model("TimetableEntry", timetableEntrySchema);

const timetableSubstitutionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    timetableEntryId: { type: String, required: true },
    originalStaffIdentityId: { type: String, required: true },
    substituteStaffIdentityId: { type: String, required: true },
    substitutionDate: { type: String, required: true },
    startsAt: { type: String, required: true },
    endsAt: { type: String, required: true },
    instructions: { type: String, default: "" },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: String, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "timetable_substitutions", versionKey: false },
);

timetableSubstitutionSchema.index({
  schoolId: 1,
  sessionId: 1,
  substituteStaffIdentityId: 1,
  substitutionDate: 1,
});

export const TimetableSubstitution =
  mongoose.models.TimetableSubstitution ||
  mongoose.model("TimetableSubstitution", timetableSubstitutionSchema);
