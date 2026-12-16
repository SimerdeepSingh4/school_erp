import mongoose from "mongoose";

const classRegisterSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    schoolDate: { type: String, required: true },
    revision: { type: Number, required: true, default: 0 },
    submittedBy: { type: String, default: null },
    submittedAt: { type: Date, default: null },
    lastCorrectedBy: { type: String, default: null },
    lastCorrectedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "class_registers", versionKey: false },
);

classRegisterSchema.index(
  { schoolId: 1, sessionId: 1, classId: 1, sectionId: 1, schoolDate: 1 },
  { unique: true },
);

export const ClassRegister =
  mongoose.models.ClassRegister || mongoose.model("ClassRegister", classRegisterSchema);

const attendanceDraftSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    schoolDate: { type: String, required: true },
    authorUserId: { type: String, required: true },
    entries: { type: mongoose.Schema.Types.Mixed, required: true, default: [] },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "attendance_drafts", versionKey: false },
);

attendanceDraftSchema.index(
  { schoolId: 1, sessionId: 1, sectionId: 1, schoolDate: 1, authorUserId: 1 },
  { unique: true },
);

export const AttendanceDraft =
  mongoose.models.AttendanceDraft || mongoose.model("AttendanceDraft", attendanceDraftSchema);

const attendanceOperationSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    operationKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    registerId: { type: String, required: true },
    revision: { type: Number, required: true },
    responseBody: { type: mongoose.Schema.Types.Mixed, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "attendance_operations", versionKey: false },
);

attendanceOperationSchema.index({ schoolId: 1, operationKey: 1 }, { unique: true });

export const AttendanceOperation =
  mongoose.models.AttendanceOperation ||
  mongoose.model("AttendanceOperation", attendanceOperationSchema);
