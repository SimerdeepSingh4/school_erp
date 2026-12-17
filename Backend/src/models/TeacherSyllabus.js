import mongoose from "mongoose";

const teacherSyllabusSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    academicSessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    subjectId: { type: String, required: true },
    staffIdentityId: { type: String, required: true },
    teacherAssignmentId: { type: String, required: true },
    objectKey: { type: String, required: true },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true, enum: ["application/pdf"] },
    sizeBytes: { type: Number, required: true },
    version: { type: Number, required: true, default: 1 },
    isActive: { type: Boolean, required: true, default: true },
    uploadedBy: { type: String, required: true },
    uploadedAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "teacher_syllabi", versionKey: false },
);

teacherSyllabusSchema.index({ schoolId: 1, teacherAssignmentId: 1 }, { unique: true });
teacherSyllabusSchema.index({ schoolId: 1, academicSessionId: 1, classId: 1, sectionId: 1, subjectId: 1, isActive: 1 });

const teacherSyllabusVersionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    syllabusId: { type: String, required: true },
    version: { type: Number, required: true },
    objectKey: { type: String, required: true },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true, enum: ["application/pdf"] },
    sizeBytes: { type: Number, required: true },
    uploadedBy: { type: String, required: true },
    uploadedAt: { type: Date, required: true },
  },
  { collection: "teacher_syllabus_versions", versionKey: false },
);

teacherSyllabusVersionSchema.index({ schoolId: 1, syllabusId: 1, version: -1 }, { unique: true });

export const TeacherSyllabus = mongoose.models.TeacherSyllabus || mongoose.model("TeacherSyllabus", teacherSyllabusSchema);
export const TeacherSyllabusVersion = mongoose.models.TeacherSyllabusVersion || mongoose.model("TeacherSyllabusVersion", teacherSyllabusVersionSchema);
