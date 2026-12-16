import { createRemoteJWKSet, jwtVerify } from "jose";
import config from "../config/config.js";
import { query } from "../db/client.js";
import { AppError } from "./requestContext.js";

const jwks = createRemoteJWKSet(new URL(config.NEON_AUTH_JWKS_URL));
const authOrigin = new URL(config.NEON_AUTH_BASE_URL).origin;

/**
 * Extract a Bearer token from the Authorization header.
 * @param {import("express").Request} req
 */
function readBearerToken(req) {
  const header = req.get("authorization");
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token) {
    return null;
  }
  return token.trim();
}

/**
 * Verify a Neon Auth JWT and load the corresponding school user and roles.
 * Accepts an optional verifier in tests.
 */
export function createRequireAuth({ verifyToken, includeSchool = false, identityOnly = false } = {}) {
  const verify =
    verifyToken ||
    (async (token) => {
      const { payload } = await jwtVerify(token, jwks, {
        algorithms: ["EdDSA"],
        issuer: [config.NEON_AUTH_BASE_URL, authOrigin],
      });
      return payload;
    });

  return async function requireAuth(req, _res, next) {
    try {
      const token = readBearerToken(req);
      if (!token) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required.");
      }

      let payload;
      try {
        payload = await verify(token);
      } catch {
        throw new AppError(401, "INVALID_SESSION", "Session is invalid or expired.");
      }

      const authUserId = typeof payload?.sub === "string" ? payload.sub : "";
      if (!authUserId) {
        throw new AppError(401, "INVALID_SESSION", "Session subject is missing.");
      }

      if (identityOnly) {
        req.identity={subject:authUserId,email:typeof payload.email==="string"?payload.email.trim().toLowerCase():"",verified:payload.email_verified===true || payload.emailVerified===true};
        return next();
      }
      const result = await query(
        `SELECT
           u.id AS app_user_id,
           u.school_id,
           u.neon_auth_user_id,
           u.email,
           u.full_name,
           u.is_active,
           ARRAY(SELECT action FROM department_action_limits WHERE school_id=u.school_id AND user_id=u.id) AS limits,
           COALESCE(
             ARRAY_AGG(r.role) FILTER (WHERE r.role IS NOT NULL),
             '{}'
           ) AS roles
           ${includeSchool ? `, json_build_object(
             'id', s.id::text, 'code', s.code, 'name', s.name, 'created_at', s.created_at
           ) AS school` : ""}
         FROM app_users u
         ${includeSchool ? "JOIN schools s ON s.id = u.school_id" : ""}
         LEFT JOIN role_grants r ON r.app_user_id = u.id AND r.school_id=u.school_id
         WHERE u.neon_auth_user_id = $1
         GROUP BY u.id${includeSchool ? ", s.id" : ""}`,
        [authUserId]
      );

      if (result.rowCount === 0 || !result.rows[0].is_active) {
        throw new AppError(401, "ACCOUNT_UNAVAILABLE", "No active school account for this session.");
      }

      const row = result.rows[0];
      req.actor = {
        appUserId: row.app_user_id,
        schoolId: row.school_id,
        authUserId: row.neon_auth_user_id,
        email: row.email,
        fullName: row.full_name,
        roles: row.roles,
        limits: row.limits,
        ...(includeSchool && row.roles.includes("admin") ? { school: row.school } : {}),
      };

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export const requireAuth = createRequireAuth();

/**
 * Restrict a route to actors holding at least one of the listed roles.
 * @param {...string} allowedRoles
 */
export function requireRole(...allowedRoles) {
  return function checkRole(req, _res, next) {
    if (!req.actor) {
      return next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
    }

    const hasRole = req.actor.roles.some((role) => allowedRoles.includes(role));
    if (!hasRole) {
      return next(
        new AppError(403, "FORBIDDEN", "You do not have permission to perform this action.")
      );
    }

    return next();
  };
}
