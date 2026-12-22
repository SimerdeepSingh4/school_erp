import mongoose from "mongoose";

const schoolClassSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    sortOrder: { type: Number, required: true, default: 1 },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "classes", versionKey: false },
);

schoolClassSchema.index({ schoolId: 1, code: 1 }, { unique: true });

export const SchoolClass =
  mongoose.models.SchoolClass || mongoose.model("SchoolClass", schoolClassSchema);

const sectionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    academicSessionId: { type: String, required: true },
    classId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    sortOrder: { type: Number, required: true, default: 1 },
    capacity: { type: Number, default: null },
    plannedStudentCount: { type: Number, default: null },
    homeRoomId: { type: String, default: null },
    bookingLockVersion: { type: Number, default: 0 },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "sections", versionKey: false },
);

sectionSchema.index({ schoolId: 1, academicSessionId: 1, classId: 1, id: 1 }, { unique: true });
sectionSchema.index({ schoolId: 1, academicSessionId: 1, classId: 1, code: 1 }, { unique: true });

export const Section = mongoose.models.Section || mongoose.model("Section", sectionSchema);

const classSubjectSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    academicSessionId: { type: String, required: true },
    classId: { type: String, required: true },
    subjectId: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { collection: "class_subjects", versionKey: false },
);

classSubjectSchema.index(
  { schoolId: 1, academicSessionId: 1, classId: 1, subjectId: 1 },
  { unique: true },
);

export const ClassSubject =
  mongoose.models.ClassSubject || mongoose.model("ClassSubject", classSubjectSchema);
