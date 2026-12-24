import mongoose from "mongoose";

export const REMARK_CATEGORIES = [
  "Positive Behavior",
  "Discipline",
  "Classroom Participation",
  "Attendance",
  "Academic Concern",
  "Improvement Required",
  "Achievement",
  "General Observation",
];

export const MESSAGE_CATEGORIES = [
  "Attendance Alert",
  "Academic Progress",
  "Behavior / Conduct",
  "Homework / Classwork",
  "General Information",
  "Meeting Request",
  "Urgent Communication",
];

export const PTM_STATUSES = [
  "Scheduled",
  "Confirmed",
  "Rescheduled",
  "Completed",
  "Cancelled",
];

const studentRemarkSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    sessionId: { type: String, required: true },
    category: { type: String, required: true, enum: REMARK_CATEGORIES },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    remarkDate: { type: String, required: true },
    priority: { type: String, required: true, enum: ["normal", "important"], default: "normal" },
    visibility: { type: String, required: true, enum: ["internal", "parent"], default: "internal" },
    followUpRequired: { type: Boolean, required: true, default: false },
    followUpDate: { type: String, default: null },
    followUpStatus: {
      type: String,
      required: true,
      enum: ["none", "pending", "completed"],
      default: "none",
    },
    createdBy: { type: String, required: true },
    createdByName: { type: String, default: "" },
    updatedBy: { type: String, default: null },
    updatedByName: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "student_remarks", versionKey: false },
);

studentRemarkSchema.index({ schoolId: 1, studentId: 1, createdAt: -1 });
studentRemarkSchema.index({ schoolId: 1, sessionId: 1, sectionId: 1, followUpRequired: 1, followUpDate: 1 });

export const StudentRemark =
  mongoose.models.StudentRemark || mongoose.model("StudentRemark", studentRemarkSchema);

const parentMessageSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    classId: { type: String, default: null },
    sectionId: { type: String, default: null },
    sessionId: { type: String, default: null },
    senderUserId: { type: String, required: true },
    senderName: { type: String, default: "" },
    senderRole: { type: String, default: "class_teacher" },
    recipientGuardianId: { type: String, default: null },
    recipientName: { type: String, default: "" },
    recipientEmail: { type: String, default: null, lowercase: true, trim: true },
    recipientPhone: { type: String, default: null },
    category: { type: String, required: true, enum: MESSAGE_CATEGORIES },
    message: { type: String, required: true, trim: true },
    channel: { type: String, required: true, enum: ["in_app"], default: "in_app" },
    status: {
      type: String,
      required: true,
      enum: ["saved", "queued", "sent", "delivered", "failed"],
      default: "sent",
    },
    sentAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "parent_messages", versionKey: false },
);

parentMessageSchema.index({ schoolId: 1, studentId: 1, createdAt: -1 });
parentMessageSchema.index({ schoolId: 1, recipientGuardianId: 1, createdAt: -1 });
parentMessageSchema.index({ schoolId: 1, senderUserId: 1, createdAt: -1 });

export const ParentMessage =
  mongoose.models.ParentMessage || mongoose.model("ParentMessage", parentMessageSchema);

const ptmMeetingSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    sessionId: { type: String, required: true },
    teacherId: { type: String, required: true },
    teacherUserId: { type: String, required: true },
    teacherName: { type: String, default: "" },
    guardianId: { type: String, default: "primary" },
    guardianName: { type: String, default: "" },
    guardianEmail: { type: String, default: null, lowercase: true, trim: true },
    guardianPhone: { type: String, default: null },
    meetingDate: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    meetingMode: { type: String, required: true, enum: ["in-person", "online"], default: "in-person" },
    location: { type: String, default: "", trim: true },
    meetingLink: { type: String, default: "", trim: true },
    agenda: { type: String, default: "", trim: true },
    status: { type: String, required: true, enum: PTM_STATUSES, default: "Scheduled" },
    parentResponseNote: { type: String, default: "", trim: true },
    rescheduleRequested: { type: Boolean, required: true, default: false },
    rescheduleReason: { type: String, default: "", trim: true },
    respondedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ptm_meetings", versionKey: false },
);

ptmMeetingSchema.index({ schoolId: 1, teacherId: 1, meetingDate: 1, startTime: 1 });
ptmMeetingSchema.index({ schoolId: 1, studentId: 1, meetingDate: -1 });
ptmMeetingSchema.index({ schoolId: 1, guardianId: 1, status: 1 });

export const PTMMeeting =
  mongoose.models.PTMMeeting || mongoose.model("PTMMeeting", ptmMeetingSchema);
