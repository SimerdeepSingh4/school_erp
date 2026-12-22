import mongoose from "mongoose";

const incidentRecordSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    classId: { type: String, default: null },
    sectionId: { type: String, default: null },
    incidentDate: { type: String, required: true },
    category: {
      type: String,
      required: true,
      enum: ["discipline", "attendance", "academic", "achievement", "other"],
      default: "discipline",
    },
    severity: {
      type: String,
      required: true,
      enum: ["info", "warning", "serious"],
      default: "info",
    },
    description: { type: String, required: true, trim: true },
    actionTaken: { type: String, default: "", trim: true },
    recordedByUserId: { type: String, required: true },
    recordedByName: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "incident_records", versionKey: false },
);

incidentRecordSchema.index({ schoolId: 1, studentId: 1, incidentDate: -1 });
incidentRecordSchema.index({ schoolId: 1, createdAt: -1 });

export const IncidentRecord =
  mongoose.models.IncidentRecord || mongoose.model("IncidentRecord", incidentRecordSchema);

const ptmRecordSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    classId: { type: String, default: null },
    sectionId: { type: String, default: null },
    meetingDate: { type: String, required: true },
    parentName: { type: String, required: true, trim: true },
    summary: { type: String, required: true, trim: true },
    followUpAction: { type: String, default: "", trim: true },
    nextMeetingDate: { type: String, default: null },
    recordedByUserId: { type: String, required: true },
    recordedByName: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ptm_records", versionKey: false },
);

ptmRecordSchema.index({ schoolId: 1, studentId: 1, meetingDate: -1 });
ptmRecordSchema.index({ schoolId: 1, createdAt: -1 });

export const PtmRecord =
  mongoose.models.PtmRecord || mongoose.model("PtmRecord", ptmRecordSchema);
