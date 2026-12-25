import { AppError } from "./requestContext.js";
import { permissionsForRoles, permissionsForRouteRoles } from "../policy/permissions.js";

/**
 * Compatibility adapter for legacy route declarations.
 *
 * Route modules still pass their historical role names, but access is now
 * resolved from the central permission catalog. This keeps existing clients
 * working while allowing a custom role with equivalent permissions to use the
 * same workflow without inheriting a legacy role name.
 * @param {...string} allowedRoles
 */
export function requireRole(...allowedRoles) {
  return function checkRole(req, _res, next) {
    if (!req.actor) {
      return next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
    }

    const requiredPermissions = permissionsForRouteRoles(allowedRoles);
    const actorPermissions = Array.isArray(req.actor.permissions) && req.actor.permissions.length
      ? req.actor.permissions
      : permissionsForRoles(req.actor.roles);
    const hasPermission = requiredPermissions.some((permission) => actorPermissions.includes(permission));
    if (!hasPermission) {
      return next(
        new AppError(403, "FORBIDDEN", "You do not have permission to perform this action.")
      );
    }

    return next();
  };
}
