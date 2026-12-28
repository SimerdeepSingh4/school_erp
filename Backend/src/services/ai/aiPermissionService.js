import { AppError } from "../../middleware/requestContext.js";
import { GuardianLink, StaffIdentity, StudentAccess, TeacherAssignment } from "../../models/index.js";

const ASSISTANT_ROLE_MAP = {
  school: ["admin", "principal", "accounts"],
  analytics: ["admin", "principal", "accounts"],
  teacher: ["admin", "principal", "teacher", "class_teacher", "subject_teacher"],
  student: ["student"],
  parent: ["parent"],
  content: ["admin", "principal", "teacher", "class_teacher", "subject_teacher"],
  ocr: ["admin", "principal", "accounts", "admissions", "registrar"],
  early_warning: ["admin", "principal", "teacher", "class_teacher"],
};

export function getAllowedAssistantsForRoles(roles = []) {
  const roleSet = new Set(roles);
  return Object.entries(ASSISTANT_ROLE_MAP)
    .filter(([, allowed]) => allowed.some((r) => roleSet.has(r)))
    .map(([key]) => key);
}

export function assertAssistantAccess(actor, assistantType) {
  const allowed = ASSISTANT_ROLE_MAP[assistantType];
  if (!allowed) {
    throw new AppError(400, "INVALID_ASSISTANT", `Unknown AI assistant type: ${assistantType}`);
  }
  const hasRole = (actor?.roles ?? []).some((r) => allowed.includes(r));
  if (!hasRole) {
    throw new AppError(403, "FORBIDDEN", `Your role does not have access to the ${assistantType} AI assistant.`);
  }
}

export async function resolveTeacherAcademicScope(actor) {
  const schoolId = actor.schoolId;
  if (actor.roles.some((r) => ["admin", "principal"].includes(r))) {
    return { isManager: true, isClassTeacher: true, classTeacherSectionIds: null, subjectSectionIds: null, subjectIds: null };
  }
  const staff = await StaffIdentity.findOne({ schoolId, appUserId: actor.appUserId, isActive: true }).lean();
  if (!staff) {
    return { isManager: false, isClassTeacher: false, classTeacherSectionIds: [], subjectSectionIds: [], subjectIds: [] };
  }
  const assignments = await TeacherAssignment.find({
    schoolId,
    staffIdentityId: staff.id,
    isActive: true,
  }).lean();

  // Class Teacher authority strictly requires subjectId: null
  const classTeacherSectionIds = [...new Set(assignments.filter((a) => !a.subjectId).map((a) => a.sectionId).filter(Boolean))];
  const subjectSectionIds = [...new Set(assignments.map((a) => a.sectionId).filter(Boolean))];
  const subjectIds = [...new Set(assignments.map((a) => a.subjectId).filter(Boolean))];

  return {
    isManager: false,
    staffId: staff.id,
    isClassTeacher: classTeacherSectionIds.length > 0,
    classTeacherSectionIds,
    subjectSectionIds,
    subjectIds,
  };
}

export async function resolveStudentSelfId(actor) {
  const subject = actor.authUserId || actor.authSubject || null;
  if (!subject) {
    throw new AppError(403, "STUDENT_ACCESS_NOT_LINKED", "Your student account is not linked to an active student record.");
  }
  const access = await StudentAccess.findOne({
    schoolId: actor.schoolId,
    authSubject: subject,
    activatedAt: { $ne: null },
    revokedAt: null,
  }).lean();
  if (!access) {
    throw new AppError(403, "STUDENT_ACCESS_NOT_LINKED", "Your student account is not linked to an active student record.");
  }
  return access.studentId;
}

export async function resolveParentLinkedStudentIds(actor) {
  const subject = actor.authUserId || actor.authSubject || null;
  if (!subject) return [];
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const links = await GuardianLink.find({
    schoolId: actor.schoolId,
    authSubject: subject,
    revokedAt: null,
    activatedAt: { $ne: null },
    expiresOn: { $gte: today },
  }).lean();
  return [...new Set(links.map((l) => l.studentId).filter(Boolean))];
}
