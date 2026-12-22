import mongoose from "mongoose";

const leaveRequestSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, default: null },
    applicantType: { type: String, enum: ["student", "teacher"], default: "student" },
    applicantUserId: { type: String, default: null },
    applicantName: { type: String, default: null },
    sessionId: { type: String, default: null },
    classId: { type: String, default: null },
    sectionId: { type: String, default: null },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    leaveType: {
      type: String,
      required: true,
      enum: ["medical", "family", "personal", "other"],
      default: "personal",
    },
    reason: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ["pending", "approved", "rejected", "cancelled"],
      default: "pending",
    },
    decisionNote: { type: String, default: "" },
    reviewedByUserId: { type: String, default: null },
    reviewedByName: { type: String, default: null },
    reviewedByRole: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    attachmentObjectKey: { type: String, default: null },
    attachmentFileName: { type: String, default: null },
    attachmentContentType: { type: String, default: null },
    attachmentSizeBytes: { type: Number, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "leave_requests", versionKey: false },
);

leaveRequestSchema.index({ schoolId: 1, studentId: 1, createdAt: -1 });
leaveRequestSchema.index({ schoolId: 1, sectionId: 1, status: 1, createdAt: -1 });
leaveRequestSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

export const LeaveRequest =
  mongoose.models.LeaveRequest || mongoose.model("LeaveRequest", leaveRequestSchema);
