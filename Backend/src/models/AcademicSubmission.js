import mongoose from "mongoose";

const academicSubmissionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    publicationId: { type: String, required: true },
    studentId: { type: String, required: true },
    enrolmentId: { type: String, required: true },
    placementId: { type: String, required: true },
    objectKey: { type: String, required: true },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    submittedAt: { type: Date, required: true },
    marks: { type: Number, default: null },
    feedback: { type: String, default: "" },
    gradedAt: { type: Date, default: null },
    gradedBy: { type: String, default: null },
  },
  { collection: "academic_submissions", versionKey: false },
);

academicSubmissionSchema.index({ schoolId: 1, publicationId: 1, studentId: 1 }, { unique: true });

export const AcademicSubmission =
  mongoose.models.AcademicSubmission || mongoose.model("AcademicSubmission", academicSubmissionSchema);
