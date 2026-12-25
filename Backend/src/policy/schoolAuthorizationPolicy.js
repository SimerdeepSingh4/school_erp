import { SchoolAuthorizationPolicy } from "../models/index.js";

export const DEFAULT_AUTHORIZATION_POLICY = {
  payroll: { principalApprovalRequired: true, accountantCanProcess: false },
  refunds: { twoPersonApprovalRequired: true, requesterCanApprove: false },
  admissions: { admissionsStaffCanConfirmEnrollment: false },
  attendance: { teachersCanCorrectPastAttendance: false },
  results: { examinationControllerReviewRequired: true },
  approvals: { sameDepartmentApprovalAllowed: false },
};

function mergePolicy(input = {}) {
  return Object.fromEntries(Object.entries(DEFAULT_AUTHORIZATION_POLICY).map(([group, fields]) => [
    group,
    Object.fromEntries(Object.entries(fields).map(([field, fallback]) => [field, typeof input?.[group]?.[field] === "boolean" ? input[group][field] : fallback])),
  ]));
}

export async function getSchoolAuthorizationPolicy(schoolId, session = null) {
  const query = SchoolAuthorizationPolicy.findOne({ schoolId });
  if (session) query.session(session);
  return mergePolicy(await query.lean());
}
