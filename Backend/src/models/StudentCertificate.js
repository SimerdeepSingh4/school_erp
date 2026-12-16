import mongoose from "mongoose";

const studentCertificateSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    kind: { type: String, required: true, enum: ["academic", "bonafide", "transfer"] },
    issueKey: { type: String, required: true },
    certificateNumber: { type: String, required: true },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    issuedBy: { type: String, required: true },
    issuedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "student_certificates", versionKey: false },
);

studentCertificateSchema.index({ schoolId: 1, issueKey: 1 }, { unique: true });
studentCertificateSchema.index({ schoolId: 1, studentId: 1, issuedAt: -1 });

export const StudentCertificate =
  mongoose.models.StudentCertificate ||
  mongoose.model("StudentCertificate", studentCertificateSchema);
