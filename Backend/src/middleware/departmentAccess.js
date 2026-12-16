import { AppError } from "./requestContext.js";

export const departmentActions = [
  "admissions.intake",
  "admissions.review",
  "admissions.enrol",
  "admissions.status_code",
  "students.transfer",
  "students.withdraw",
  "students.import_preview",
  "students.access",
  "students.certificates",
  "library.catalogue",
  "library.issue",
  "library.return",
  "assessment.release",
];

// Department limits can narrow an existing role. They never grant a role or expand its scope.
export function requireAction(action) {
  if (!departmentActions.includes(action)) throw Error("Unknown department action");
  return function checkAction(req, res, next) {
    if (req.actor.limits.includes(action))
      throw new AppError(403, "ACTION_RESTRICTED", "Your school has restricted this action.");
    next();
  };
}
