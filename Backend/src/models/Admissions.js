import mongoose from "mongoose";

const admissionIntakeSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    opensOn: { type: String, required: true },
    closesOn: { type: String, required: true },
    isOpen: { type: Boolean, required: true, default: true },
    requiredDocuments: { type: String, default: "" },
    paymentRequired: { type: Boolean, required: true, default: false },
    principalRequired: { type: Boolean, required: true, default: false },
    testRequired: { type: Boolean, required: true, default: false },
  },
  { collection: "admission_intakes", versionKey: false },
);

admissionIntakeSchema.index({ schoolId: 1, sessionId: 1, classId: 1 }, { unique: true });

export const AdmissionIntake =
  mongoose.models.AdmissionIntake || mongoose.model("AdmissionIntake", admissionIntakeSchema);

const admissionApplicationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    applicationReference: { type: String, required: true },
    status: {
      type: String,
      requirxed: true,
      enum: [
        "submitted",
        "under_review",
        "documents_pending",
        "test_scheduled",
        "waitlisted",
        "approved",
        "rejected",
        "withdrawn",
        "enrolled",
      ],
      default: "submitted",
    },
    channel: { type: String, required: true, enum: ["online", "walk_in"], default: "online" },
    submissionKey: { type: String, default: null },
    submissionHash: { type: String, default: null },
    studentName: { type: String, required: true, trim: true },
    studentMobile: { type: String, default: null, trim: true },
    studentEmail: { type: String, default: null, lowercase: true, trim: true },
    dateOfBirth: { type: String, required: true },
    gender: {
      type: String,
      required: true,
      enum: ["male", "female", "other", "prefer-not-to-say"],
    },
    applyingClass: { type: String, required: true, trim: true },
    academicSession: { type: String, required: true, trim: true },
    guardianName: { type: String, required: true, trim: true },
    guardianRelationship: { type: String, required: true, trim: true },
    guardianEmail: { type: String, default: null },
    guardianPhone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    permanentAddress: { type: String, default: null, trim: true },
    fatherName: { type: String, default: null, trim: true },
    fatherPhone: { type: String, default: null, trim: true },
    fatherOccupation: { type: String, default: null, trim: true },
    motherName: { type: String, default: null, trim: true },
    motherPhone: { type: String, default: null, trim: true },
    motherOccupation: { type: String, default: null, trim: true },
    guardianOccupation: { type: String, default: null, trim: true },
    category: { type: String, default: null, trim: true },
    religion: { type: String, default: null, trim: true },
    caste: { type: String, default: null, trim: true },
    bloodGroup: { type: String, default: null, trim: true },
    previousSchool: { type: String, default: null, trim: true },
    notes: { type: String, default: null },
    intakeSessionId: { type: String, default: null },
    intakeClassId: { type: String, default: null },
    academicSessionId: { type: String, default: null },
    classId: { type: String, default: null },
    sectionId: { type: String, default: null },
    convertedStudentId: { type: String, default: null },
    convertedEnrolmentId: { type: String, default: null },
    receivedBy: { type: String, default: null },
    approvedBy: { type: String, default: null },
    approvedAt: { type: Date, default: null },
    missingItems: { type: String, default: null },
    testAt: { type: Date, default: null },
    testCompletedBy: { type: String, default: null },
    testCompletedAt: { type: Date, default: null },
    statusTokenHash: { type: String, default: null },
    statusTokenExpires: { type: Date, default: null },
    documentsChecklist: {
      type: [
        new mongoose.Schema(
          {
            id: { type: String, required: true },
            name: { type: String, required: true },
            required: { type: Boolean, default: true },
            status: {
              type: String,
              enum: ["pending", "submitted", "verified", "rejected"],
              default: "pending",
            },
            fileObjectKey: { type: String, default: null },
            fileName: { type: String, default: null },
            contentType: { type: String, default: null },
            sizeBytes: { type: Number, default: null },
            note: { type: String, default: "" },
            verifiedByName: { type: String, default: null },
            verifiedAt: { type: Date, default: null },
            updatedAt: { type: Date, default: () => new Date() },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    submittedAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "admission_applications", versionKey: false },
);

admissionApplicationSchema.index({ schoolId: 1, applicationReference: 1 }, { unique: true });
admissionApplicationSchema.index(
  { schoolId: 1, channel: 1, submissionKey: 1 },
  { unique: true, partialFilterExpression: { submissionKey: { $type: "string" } } },
);

export const AdmissionApplication =
  mongoose.models.AdmissionApplication ||
  mongoose.model("AdmissionApplication", admissionApplicationSchema);
