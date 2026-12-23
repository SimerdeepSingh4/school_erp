import {
  AcademicSession,
  GuardianLink,
  School,
  SchoolClass,
  Section,
  Student,
  StudentAccess,
  StudentEnrolment,
  StudentPlacement,
} from "../models/index.js";
import { AppError } from "../middleware/requestContext.js";

const schoolDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function resolveSchoolToday() {
  return schoolDateFormatter.format(new Date());
}

export function isGuardianLinkActive(link, today = resolveSchoolToday()) {
  if (!link) return false;
  if (!link.activatedAt) return false;
  if (link.revokedAt) return false;
  if (link.expiresOn && link.expiresOn < today) return false;
  return true;
}

export function extractRequestedStudentId(req) {
  const raw =
    req?.headers?.["x-student-id"] ??
    req?.query?.studentId ??
    req?.body?.studentId ??
    null;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function getActiveGuardianLinksForSubject(subject, today = resolveSchoolToday()) {
  if (!subject) return [];
  const links = await GuardianLink.find({
    authSubject: subject,
    activatedAt: { $ne: null },
    revokedAt: null,
  })
    .sort({ verifiedAt: 1, id: 1 })
    .lean();
  return links.filter((link) => isGuardianLinkActive(link, today));
}

export async function resolveStudentContext(schoolId, studentId) {
  const student = await Student.findOne({ schoolId, id: studentId }).lean();
  if (!student) return null;

  const enrolment = await StudentEnrolment.findOne({
    schoolId,
    studentId: student.id,
    status: "active",
  })
    .sort({ enrolledAt: -1 })
    .lean();
  if (!enrolment) return null;

  const placement = await StudentPlacement.findOne({
    schoolId,
    enrolmentId: enrolment.id,
    endsBefore: null,
  })
    .sort({ startsOn: -1, id: -1 })
    .lean();
  if (!placement) return null;

  const [school, session, cls, section] = await Promise.all([
    School.findOne({ id: schoolId }).lean(),
    AcademicSession.findOne({ schoolId, id: placement.sessionId }).lean(),
    SchoolClass.findOne({ schoolId, id: placement.classId }).lean(),
    Section.findOne({ schoolId, id: placement.sectionId }).lean(),
  ]);

  return {
    student,
    enrolment,
    placement,
    school,
    session,
    cls,
    section,
  };
}

/**
 * Resolves the active student scope for either a parent account (linked via GuardianLink)
 * or an optional student login account (linked via StudentAccess).
 *
 * - For parents: validates requested studentId (from x-student-id header, query, or body)
 *   against active, non-revoked, non-expired GuardianLink records. Auto-selects when the
 *   parent has exactly one linked child.
 * - For students: ignores any requested studentId so a student can never switch identity.
 */
export async function resolvePortalStudentScope(req, { requiredScope = null } = {}) {
  const subject = req?.identity?.subject;
  if (!subject) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication is required.");
  }

  const today = resolveSchoolToday();
  const guardianLinks = await getActiveGuardianLinksForSubject(subject, today);

  if (guardianLinks.length > 0) {
    const requestedStudentId = extractRequestedStudentId(req);
    let selectedLink = null;

    if (requestedStudentId) {
      selectedLink =
        guardianLinks.find((link) => link.studentId === requestedStudentId) ?? null;
      if (!selectedLink) {
        throw new AppError(
          403,
          "STUDENT_ACCESS_DENIED",
          "You do not have access to this student.",
        );
      }
    } else if (guardianLinks.length === 1) {
      selectedLink = guardianLinks[0];
    } else {
      throw new AppError(
        400,
        "CHILD_SELECTION_REQUIRED",
        "Select a child to continue.",
      );
    }

    if (
      requiredScope &&
      selectedLink.accessScope &&
      selectedLink.accessScope !== "full" &&
      selectedLink.accessScope !== requiredScope
    ) {
      throw new AppError(
        403,
        "INSUFFICIENT_GUARDIAN_SCOPE",
        "Your account does not have permission for this section.",
      );
    }

    const context = await resolveStudentContext(selectedLink.schoolId, selectedLink.studentId);
    if (!context) {
      throw new AppError(
        404,
        "ACTIVE_PLACEMENT_NOT_FOUND",
        "An active enrolment and placement were not found for this student.",
      );
    }

    return {
      actorType: "parent",
      guardianLink: selectedLink,
      access: {
        schoolId: selectedLink.schoolId,
        studentId: selectedLink.studentId,
        email: selectedLink.email,
        authSubject: selectedLink.authSubject,
      },
      ...context,
    };
  }

  const studentAccess = await StudentAccess.findOne({
    authSubject: subject,
    activatedAt: { $ne: null },
    revokedAt: null,
  }).lean();

  if (!studentAccess) {
    throw new AppError(
      403,
      "PORTAL_ACCESS_REQUIRED",
      "An activated parent or student account is required.",
    );
  }

  const context = await resolveStudentContext(studentAccess.schoolId, studentAccess.studentId);
  if (!context) {
    throw new AppError(
      403,
      "STUDENT_ACCESS_REQUIRED",
      "An activated student account with a current placement is required.",
    );
  }

  return {
    actorType: "student",
    guardianLink: null,
    access: studentAccess,
    ...context,
  };
}
