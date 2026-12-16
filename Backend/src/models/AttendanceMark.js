import mongoose from "mongoose";

const attendanceMarkSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    registerId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    schoolDate: { type: String, required: true },
    placementId: { type: String, required: true },
    enrolmentId: { type: String, required: true },
    studentId: { type: String, required: true },
    mark: { type: String, required: true, enum: ["present", "absent", "late", "excused"] },
    note: { type: String, default: "" },
    markedBy: { type: String, required: true },
    markedAt: { type: Date, required: true, default: () => new Date() },
    updatedBy: { type: String, default: null },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "attendance_marks", versionKey: false },
);

attendanceMarkSchema.index({ schoolId: 1, registerId: 1, placementId: 1 }, { unique: true });
attendanceMarkSchema.index({ schoolId: 1, studentId: 1, schoolDate: 1 });

export const AttendanceMark =
  mongoose.models.AttendanceMark || mongoose.model("AttendanceMark", attendanceMarkSchema);

const attendanceMarkHistorySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    registerId: { type: String, required: true },
    markId: { type: String, required: true },
    placementId: { type: String, required: true },
    studentId: { type: String, required: true },
    schoolDate: { type: String, required: true },
    previousMark: { type: String, default: null },
    nextMark: { type: String, required: true, enum: ["present", "absent", "late", "excused"] },
    previousAuthorId: { type: String, default: null },
    changedBy: { type: String, required: true },
    reason: { type: String, default: "" },
    operationType: { type: String, required: true, enum: ["submit", "correction"] },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "attendance_mark_history", versionKey: false },
);

attendanceMarkHistorySchema.index({ schoolId: 1, registerId: 1, createdAt: 1 });
attendanceMarkHistorySchema.index({ schoolId: 1, markId: 1, createdAt: 1 });

export const AttendanceMarkHistory =
  mongoose.models.AttendanceMarkHistory ||
  mongoose.model("AttendanceMarkHistory", attendanceMarkHistorySchema);
