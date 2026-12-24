import { AppError } from "./requestContext.js";

/**
 * Restrict a route to actors holding at least one of the listed roles.
 * @param {...string} allowedRoles
 */
export function requireRole(...allowedRoles) {
  return function checkRole(req, _res, next) {
    if (!req.actor) {
      return next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
    }

    const teacherRoles = new Set(["teacher", "class_teacher", "subject_teacher"]);
    const hasRole = req.actor.roles.some((role) =>
      allowedRoles.includes(role) || (allowedRoles.includes("teacher") && teacherRoles.has(role))
    );
    if (!hasRole) {
      return next(
        new AppError(403, "FORBIDDEN", "You do not have permission to perform this action.")
      );
    }

    return next();
  };
}
