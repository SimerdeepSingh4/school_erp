import mongoose from "mongoose";

const studentEnrolmentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    applicationId: { type: String, default: null },
    academicSessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    status: { type: String, required: true, enum: ["active", "withdrawn"], default: "active" },
    withdrawnAt: { type: String, default: null },
    enrolledAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "student_enrolments", versionKey: false },
);

studentEnrolmentSchema.index({ schoolId: 1, studentId: 1, academicSessionId: 1 }, { unique: true });

export const StudentEnrolment =
  mongoose.models.StudentEnrolment || mongoose.model("StudentEnrolment", studentEnrolmentSchema);

const studentPlacementSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    enrolmentId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    startsOn: { type: String, required: true },
    endsBefore: { type: String, default: null },
    reason: { type: String, required: true },
    endedReason: { type: String, default: null },
    actorId: { type: String, default: null },
  },
  { collection: "student_placements", versionKey: false },
);

studentPlacementSchema.index(
  { schoolId: 1, enrolmentId: 1 },
  { unique: true, partialFilterExpression: { endsBefore: null } },
);
studentPlacementSchema.index({ schoolId: 1, sessionId: 1, sectionId: 1, startsOn: 1 });

export const StudentPlacement =
  mongoose.models.StudentPlacement || mongoose.model("StudentPlacement", studentPlacementSchema);
