import { AppError } from "../middleware/requestContext.js";
import { isKnownPermission, permissionsForRoles } from "./permissions.js";

function forbidden(message = "You do not have permission to perform this action.") {
  return new AppError(403, "FORBIDDEN", message);
}

function activeGrant(grant, at) {
  if (!grant || typeof grant !== "object") return false;
  if (grant.revokedAt && new Date(grant.revokedAt) <= at) return false;
  if (grant.startsAt && new Date(grant.startsAt) > at) return false;
  if (grant.endsAt && new Date(grant.endsAt) <= at) return false;
  return true;
}

function hasPermission(actor, permission, at) {
  const explicit = Array.isArray(actor.permissions) ? actor.permissions : [];
  if (explicit.includes(permission)) return true;

  const grants = Array.isArray(actor.roleGrants) ? actor.roleGrants : null;
  if (grants) {
    return grants.some((grant) => activeGrant(grant, at)
      && (grant.permissions ?? []).includes(permission));
  }

  return permissionsForRoles(actor.roles, actor.rolePermissions).includes(permission);
}

const SCHOOL_WIDE_LEGACY_ROLES = new Set([
  "admin", "principal", "accounts", "hr", "registrar", "admissions",
  "librarian", "academic_coordinator", "examination_controller",
]);

function scopeValues(actor, scopeType) {
  const scopes = actor?.scopes && typeof actor.scopes === "object" ? actor.scopes : {};
  return Array.isArray(scopes[scopeType]) ? scopes[scopeType].map(String) : [];
}

export function assertScope(actor, scopeType, scopeId = null) {
  if (!scopeType) return true;
  const requested = (Array.isArray(scopeId) ? scopeId : [scopeId])
    .filter((value) => value !== null && value !== undefined && String(value).trim() !== "")
    .map(String);
  const values = scopeValues(actor, scopeType);
  const aliases = scopeType === "session" ? scopeValues(actor, "academic_session")
    : scopeType === "academic_session" ? scopeValues(actor, "session") : [];
  const allowed = new Set([...values, ...aliases]);
  const schoolWide = scopeValues(actor, "school").includes("school")
    || (Array.isArray(actor?.roles) && actor.roles.some((role) => SCHOOL_WIDE_LEGACY_ROLES.has(role)));
  if (schoolWide || allowed.has(scopeType) || allowed.has("*") || (!requested.length && allowed.size > 0)) return true;
  if (requested.some((value) => allowed.has(value))) return true;
  throw forbidden("This record is outside your assigned scope.");
}

/**
 * Authorize one server-side operation.
 *
 * `resource` is optional for actions that only operate on school-level data.
 * A resource with a schoolId is always checked against the actor's school.
 * `relationship` and `approval` may be booleans or async callbacks so domain
 * services can keep relationship and workflow rules next to their records.
 */
export async function authorize(actor, {
  permission,
  resource = null,
  schoolId = resource?.schoolId,
  relationship = true,
  approval = true,
  scope = null,
  at = new Date(),
} = {}) {
  if (!actor) throw new AppError(401, "UNAUTHORIZED", "Authentication required.");
  if (actor.isActive === false) throw new AppError(401, "ACCOUNT_UNAVAILABLE", "No active school account for this session.");
  if (!isKnownPermission(permission)) {
    throw new AppError(500, "UNKNOWN_PERMISSION", "The requested permission is not configured.");
  }
  if (!actor.schoolId || (schoolId && String(actor.schoolId) !== String(schoolId))) {
    throw forbidden("This record is outside your school.");
  }
  if (scope) assertScope(actor, scope.type ?? scope.scopeType, scope.id ?? scope.scopeId ?? null);
  if (!hasPermission(actor, permission, at)) throw forbidden();
  if (typeof relationship === "function" && !(await relationship(actor, resource))) throw forbidden();
  if (relationship === false) throw forbidden();
  if (typeof approval === "function" && !(await approval(actor, resource))) throw forbidden();
  if (approval === false) throw forbidden();
  return true;
}

/** Express middleware adapter for gradual route migration. */
export function requirePermission(permission, options = {}) {
  return async function permissionMiddleware(req, _res, next) {
    try {
      const resolved = typeof options === "function" ? await options(req) : options;
      await authorize(req.actor, { permission, ...resolved });
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
