import mongoose from "mongoose";

const teacherAttendanceSchema = new mongoose.Schema({
  id: { type: String, required: true },
  schoolId: { type: String, required: true },
  teacherId: { type: String, required: true },
  date: { type: String, required: true },
  attendanceStatus: { type: String, required: true, enum: ["present", "absent", "half_day", "leave"] },
  approvalStatus: { type: String, required: true, enum: ["pending", "approved", "rejected"], default: "pending" },
  teacherRemarks: { type: String, default: "" },
  principalRemarks: { type: String, default: "" },
  submittedAt: { type: Date, required: true },
  approvedBy: { type: String, default: null },
  approvedAt: { type: Date, default: null },
  rejectedBy: { type: String, default: null },
  rejectedAt: { type: Date, default: null },
  revision: { type: Number, required: true, default: 1 },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, { collection: "teacher_attendance", versionKey: false });
teacherAttendanceSchema.index({ schoolId: 1, teacherId: 1, date: 1 }, { unique: true });
teacherAttendanceSchema.index({ schoolId: 1, id: 1 }, { unique: true });
teacherAttendanceSchema.index({ schoolId: 1, approvalStatus: 1, date: -1 });

const teacherAttendanceAuditSchema = new mongoose.Schema({
  id: { type: String, required: true }, schoolId: { type: String, required: true },
  attendanceId: { type: String, required: true }, teacherId: { type: String, required: true },
  action: { type: String, required: true }, previousStatus: { type: String, default: null },
  newStatus: { type: String, required: true }, performedBy: { type: String, required: true },
  performedByRole: { type: String, required: true }, remarks: { type: String, default: "" },
  timestamp: { type: Date, required: true },
}, { collection: "teacher_attendance_audit", versionKey: false });
teacherAttendanceAuditSchema.index({ schoolId: 1, attendanceId: 1, timestamp: 1 });
teacherAttendanceAuditSchema.index({ schoolId: 1, id: 1 }, { unique: true });

export const TeacherAttendance = mongoose.models.TeacherAttendance || mongoose.model("TeacherAttendance", teacherAttendanceSchema);
export const TeacherAttendanceAudit = mongoose.models.TeacherAttendanceAudit || mongoose.model("TeacherAttendanceAudit", teacherAttendanceAuditSchema);
