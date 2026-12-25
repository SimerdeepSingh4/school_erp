import mongoose from "mongoose";

const examResultSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    examCode: { type: String, required: true, trim: true },
    plan: mongoose.Schema.Types.Mixed,
    sheet: { type: mongoose.Schema.Types.Mixed, select: false },
    publishedSheet: { type: mongoose.Schema.Types.Mixed, select: false },
    sheetNotice: { type: String, default: "" },
    sheetVersion: { type: Number, default: 0 },
    seatingPlan: { type: mongoose.Schema.Types.Mixed, select: false },
    seatingPublished: { type: Boolean, default: false },
    seatingVersion: { type: Number, default: 0 },
    resultDate: { type: String, default: null },
    isWindowOpen: { type: Boolean, required: true, default: true },
    status: { type: String, required: true, enum: ["draft", "released"], default: "draft" },
    releasedBy: { type: String, default: null },
    releasedAt: { type: Date, default: null },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "exam_results", versionKey: false },
);

examResultSchema.index({ schoolId: 1, sessionId: 1, examCode: 1 }, { unique: true });

export const ExamResult =
  mongoose.models.ExamResult || mongoose.model("ExamResult", examResultSchema);

const examResultSubjectSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    resultId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    subjectId: { type: String, required: true },
    staffIdentityId: { type: String, required: true },
    maxMarks: { type: Number, required: true, default: 100 },
    pattern: mongoose.Schema.Types.Mixed,
    allowRemarks: { type: Boolean, default: true },
    passingMarks: { type: Number, required: true, default: 33 },
    status: { type: String, required: true, enum: ["pending", "submitted"], default: "pending" },
    submittedBy: { type: String, default: null },
    submittedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "exam_result_subjects", versionKey: false },
);

examResultSubjectSchema.index(
  { schoolId: 1, resultId: 1, sectionId: 1, subjectId: 1 },
  { unique: true },
);

export const ExamResultSubject =
  mongoose.models.ExamResultSubject || mongoose.model("ExamResultSubject", examResultSubjectSchema);

const examMarkSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    resultId: { type: String, required: true },
    resultSubjectId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    sectionId: { type: String, required: true },
    subjectId: { type: String, required: true },
    studentId: { type: String, required: true },
    enrolmentId: { type: String, required: true },
    marksObtained: { type: Number, min: 0, default: null },
    isAbsent: { type: Boolean, default: false },
    gradeValue: String,
    scores: { type: [Number], default: undefined },
    rawScores: { type: [Number], default: undefined },
    remarks: { type: String, default: "" }, // Optional teacher feedback
    isDraft: { type: Boolean, required: true, default: false },
    updatedBy: { type: String, required: true },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "exam_marks", versionKey: false },
);

examMarkSchema.index({ schoolId: 1, resultSubjectId: 1, studentId: 1 }, { unique: true });
examMarkSchema.index({ schoolId: 1, studentId: 1, resultId: 1 });

export const ExamMark = mongoose.models.ExamMark || mongoose.model("ExamMark", examMarkSchema);
