import mongoose from "mongoose";

const teacherAttendancePermissionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    schoolDate: { type: String, required: true },
    grantedBy: { type: String, required: true },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "teacher_attendance_permissions", versionKey: false },
);

teacherAttendancePermissionSchema.index({ schoolId: 1, sessionId: 1, sectionId: 1, schoolDate: 1 });

export const TeacherAttendancePermission =
  mongoose.models.TeacherAttendancePermission ||
  mongoose.model("TeacherAttendancePermission", teacherAttendancePermissionSchema);
