import mongoose from "mongoose";

const teacherAssignmentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    staffIdentityId: { type: String, required: true },
    academicSessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    subjectId: { type: String, default: null },
    startsOn: { type: String, default: null },
    endsOn: { type: String, default: null },
    isActive: { type: Boolean, required: true, default: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "teacher_assignments", versionKey: false },
);

teacherAssignmentSchema.index({
  schoolId: 1,
  staffIdentityId: 1,
  academicSessionId: 1,
  sectionId: 1,
});

export const TeacherAssignment =
  mongoose.models.TeacherAssignment || mongoose.model("TeacherAssignment", teacherAssignmentSchema);
