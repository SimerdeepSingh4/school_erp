import mongoose from "mongoose";

const schoolAuthorizationPolicySchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true, unique: true },
    payroll: {
      principalApprovalRequired: { type: Boolean, required: true, default: true },
      accountantCanProcess: { type: Boolean, required: true, default: false },
    },
    refunds: {
      twoPersonApprovalRequired: { type: Boolean, required: true, default: true },
      requesterCanApprove: { type: Boolean, required: true, default: false },
    },
    admissions: {
      admissionsStaffCanConfirmEnrollment: { type: Boolean, required: true, default: false },
    },
    attendance: {
      teachersCanCorrectPastAttendance: { type: Boolean, required: true, default: false },
    },
    results: {
      examinationControllerReviewRequired: { type: Boolean, required: true, default: true },
    },
    approvals: {
      sameDepartmentApprovalAllowed: { type: Boolean, required: true, default: false },
    },
    updatedBy: { type: String, default: null },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "school_authorization_policies", versionKey: false },
);

export const SchoolAuthorizationPolicy = mongoose.models.SchoolAuthorizationPolicy
  || mongoose.model("SchoolAuthorizationPolicy", schoolAuthorizationPolicySchema);
