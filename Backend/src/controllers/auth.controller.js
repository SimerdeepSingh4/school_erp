import crypto from "node:crypto";
import bcrypt from "bcrypt";
import { jwtVerify, SignJWT } from "jose";
import config from "../config/config.js";
import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  AuditEvent,
  AuthActionToken,
  AuthCredential,
  AuthSession,
  AdminConfig,
  RoleDefinition,
  RolePermission,
  RoleScopeAssignment,
  UserRoleAssignment,
  DepartmentActionLimit,
  GuardianLink,
  StaffInvitation,
  RoleGrant,
  School,
  StudentAccess,
} from "../models/index.js";
import { addExplicitPermissions, permissionsForRoles } from "../policy/permissions.js";

const REFRESH_COOKIE_NAME = "erp_refresh";
const fallbackDevSecret = crypto.randomBytes(32).toString("hex");

function getSigningKey() {
  const secret = config.JWT_SECRET || fallbackDevSecret;
  return new TextEncoder().encode(secret);
}

const digest = (value) => crypto.createHash("sha256").update(value).digest("hex");

// Simple in-memory sliding-window rate limiter for auth endpoints
const rateBuckets = new Map();
export function rateLimitAuth(bucketKey, maxAttempts = 20, windowMs = 60_000) {
  return (req, _res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${bucketKey}:${ip}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || now > entry.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > maxAttempts) {
      return next(
        new AppError(429, "RATE_LIMITED", "Too many authentication requests. Try again shortly."),
      );
    }
    return next();
  };
}

export function assertValidPassword(password) {
  if (typeof password !== "string" || password.length < 8) {
    throw new AppError(400, "INVALID_PASSWORD", "Password must be at least 8 characters.");
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new AppError(400, "PASSWORD_TOO_LONG", "Password must not exceed 72 UTF-8 bytes.");
  }
}

function readBearerToken(req) {
  const header = req.get("authorization");
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token) return null;
  return token.trim();
}

function setRefreshCookie(res, refreshToken) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
  });
}

export async function signAccessJwt({ subject, email, emailVerified, sessionId }) {
  return new SignJWT({
    email,
    email_verified: Boolean(emailVerified),
    sid: sessionId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setIssuer(config.ERP_AUTH_ISSUER)
    .setAudience(config.ERP_AUTH_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${config.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(getSigningKey());
}

export function createMongoRequireAuth({
  verifyToken,
  includeSchool = false,
  identityOnly = false,
} = {}) {
  const verify =
    verifyToken ||
    (async (token) => {
      const { payload } = await jwtVerify(token, getSigningKey(), {
        algorithms: ["HS256"], issuer: config.ERP_AUTH_ISSUER, audience: config.ERP_AUTH_AUDIENCE, requiredClaims: ["sub", "sid", "exp"],
      });
      return payload;
    });

  return async function requireMongoAuth(req, _res, next) {
    try {
      const token = readBearerToken(req);
      if (!token) throw new AppError(401, "UNAUTHORIZED", "Authentication required.");

      let payload;
      try {
        payload = await verify(token);
      } catch {
        throw new AppError(401, "INVALID_SESSION", "Session is invalid or expired.");
      }

      const authUserId = typeof payload?.sub === "string" ? payload.sub : "";
      if (!authUserId) throw new AppError(401, "INVALID_SESSION", "Session subject is missing.");

      await connectMongo();

      if (typeof payload?.sid === "string" && payload.sid) {
        const activeSession = await AuthSession.findOne({
          id: payload.sid,
          subject: authUserId,
          revokedAt: null,
          expiresAt: { $gt: new Date() },
        }).lean();
        if (!activeSession) {
          throw new AppError(401, "INVALID_SESSION", "Session has been revoked or expired.");
        }
      }

      if (identityOnly) {
        req.identity = {
          subject: authUserId,
          email: typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "",
          verified: payload.email_verified === true || payload.emailVerified === true,
        };
        return next();
      }

      const user = await AppUser.findOne({ neonAuthUserId: authUserId }).lean();
      if (!user || !user.isActive) {
        throw new AppError(
          401,
          "ACCOUNT_UNAVAILABLE",
          "No active school account for this session.",
        );
      }

      const [grantDocs, limitDocs, schoolDoc, adminConfig] = await Promise.all([
        RoleGrant.find({ schoolId: user.schoolId, appUserId: user.id }).lean(),
        DepartmentActionLimit.find({ schoolId: user.schoolId, userId: user.id }).lean(),
        includeSchool ? School.findOne({ id: user.schoolId }).lean() : Promise.resolve(null),
        AdminConfig.findOne({ schoolId: user.schoolId }).select("rolePermissions").lean(),
      ]);

      const roles = grantDocs.map((g) => g.role);
      const limits = limitDocs.map((l) => l.action);
      const now = new Date();
      const roleAssignments = await UserRoleAssignment.find({
        schoolId: user.schoolId,
        appUserId: user.id,
        revokedAt: null,
        startsAt: { $lte: now },
        $or: [{ endsAt: null }, { endsAt: { $gt: now } }],
      }).lean();
      const roleDefinitionIds = roleAssignments.map((assignment) => assignment.roleDefinitionId);
      const [assignedDefinitions, builtInDefinitions, scopeAssignments] = await Promise.all([
        roleDefinitionIds.length
          ? RoleDefinition.find({ schoolId: user.schoolId, id: { $in: roleDefinitionIds }, isActive: true }).lean()
          : Promise.resolve([]),
        roles.length
          ? RoleDefinition.find({ schoolId: user.schoolId, key: { $in: roles }, kind: "built_in", isActive: true }).lean()
          : Promise.resolve([]),
        roleAssignments.length
          ? RoleScopeAssignment.find({ schoolId: user.schoolId, userRoleAssignmentId: { $in: roleAssignments.map((assignment) => assignment.id) }, startsAt: { $lte: now }, $or: [{ endsAt: null }, { endsAt: { $gt: now } }] }).lean()
          : Promise.resolve([]),
      ]);
      const definitionMap = new Map();
      for (const definition of [...builtInDefinitions, ...assignedDefinitions]) {
        definitionMap.set(definition.id, definition);
      }
      const allActiveDefinitions = [...definitionMap.values()];
      const allActiveDefinitionIds = allActiveDefinitions.map((definition) => definition.id);
      const customPermissions = allActiveDefinitionIds.length
        ? await RolePermission.find({ schoolId: user.schoolId, roleDefinitionId: { $in: allActiveDefinitionIds } }).lean()
        : [];
      const customRoles = assignedDefinitions.map((definition) => definition.key);
      const rolePermissionOverrides = {};
      for (const definition of allActiveDefinitions) {
        if (definition.kind === "custom" || definition.permissionsConfigured === true) {
          rolePermissionOverrides[definition.key] = [];
        }
      }
      for (const permission of customPermissions) {
        const definition = definitionMap.get(permission.roleDefinitionId);
        if (definition && Object.prototype.hasOwnProperty.call(rolePermissionOverrides, definition.key)) {
          rolePermissionOverrides[definition.key].push(permission.permission);
        }
      }
      const permissions = addExplicitPermissions(
        permissionsForRoles([...roles, ...customRoles], {
          ...(adminConfig?.rolePermissions ?? {}),
          ...rolePermissionOverrides,
        }),
        [],
      );
      const schoolWideLegacyRole = roles.some((role) => [
        "admin", "principal", "accounts", "hr", "registrar", "admissions",
        "librarian", "academic_coordinator", "examination_controller",
      ].includes(role));
      const scopes = schoolWideLegacyRole ? { school: ["school"] } : {};
      if (roles.includes("student")) scopes.own = ["own"];
      if (roles.includes("parent")) scopes.linked_children = ["linked_children"];
      for (const scope of scopeAssignments) {
        scopes[scope.scopeType] = [...new Set([...(scopes[scope.scopeType] ?? []), scope.scopeId ?? scope.scopeType])];
      }

      req.actor = {
        appUserId: user.id,
        schoolId: user.schoolId,
        authUserId: user.neonAuthUserId,
        sessionId: typeof payload?.sid === "string" ? payload.sid : null,
        email: user.email,
        fullName: user.fullName,
        roles: [...new Set([...roles, ...customRoles])],
        limits,
        permissions,
        scopes,
        ...(includeSchool && roles.includes("admin") && schoolDoc
          ? {
              school: {
                id: schoolDoc.id,
                code: schoolDoc.code,
                name: schoolDoc.name,
                created_at: schoolDoc.createdAt,
              },
            }
          : {}),
      };

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

async function hasPendingInvitation(email) {
  const now = new Date();
  const pending = await Promise.all([
    StaffInvitation.exists({ email, revokedAt: null, acceptedAt: null, expiresAt: { $gt: now } }),
    StudentAccess.exists({ email, revokedAt: null, invitationHash: { $type: "string" }, invitationExpires: { $gt: now } }),
    GuardianLink.exists({ email, revokedAt: null, invitationHash: { $type: "string" }, invitationExpires: { $gt: now } }),
  ]);
  return pending.some(Boolean);
}

export async function login(req, res) {
  await connectMongo();
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || !password) {
    throw new AppError(400, "VALIDATION_ERROR", "Email and password are required.");
  }

  const cred = await AuthCredential.findOne({ email });
  if (!cred) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }
  if (cred.lockedUntil && cred.lockedUntil > new Date()) {
    throw new AppError(429, "ACCOUNT_LOCKED", "Too many failed attempts. Try again later.");
  }

  const ok = await bcrypt.compare(password, cred.passwordHash);
  if (!ok) {
    const nextFailed = cred.failedAttempts + 1;
    cred.failedAttempts = nextFailed;
    if (nextFailed >= 10) {
      cred.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
    }
    cred.updatedAt = new Date();
    await cred.save();
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }

  const [appUser, studentAccess, guardianLink] = await Promise.all([
    AppUser.findOne({ neonAuthUserId: cred.subject }).lean(),
    StudentAccess.findOne({
      authSubject: cred.subject,
      activatedAt: { $ne: null },
      revokedAt: null,
    }).lean(),
    GuardianLink.findOne({
      authSubject: cred.subject,
      activatedAt: { $ne: null },
      revokedAt: null,
    }).lean(),
  ]);

  if (appUser && !appUser.isActive) {
    throw new AppError(401, "ACCOUNT_UNAVAILABLE", "No active school account for this session.");
  }
  if (!appUser && !studentAccess && !guardianLink && !(cred.emailVerified && await hasPendingInvitation(cred.email))) {
    throw new AppError(401, "ACCOUNT_UNAVAILABLE", "No active school account for this session.");
  }

  const now = new Date();
  if (cred.failedAttempts > 0 || cred.lockedUntil) {
    cred.failedAttempts = 0;
    cred.lockedUntil = null;
    cred.updatedAt = now;
    await cred.save();
  }

  const sessionId = await nextId("auth_sessions");
  const familyId = `fam_${crypto.randomUUID()}`;
  const refreshToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = digest(refreshToken);
  const expiresAt = new Date(now.getTime() + config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  await AuthSession.create({
    id: sessionId,
    subject: cred.subject,
    familyId,
    tokenHash,
    previousTokenHash: null,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });

  const accessToken = await signAccessJwt({
    subject: cred.subject,
    email: cred.email,
    emailVerified: cred.emailVerified,
    sessionId,
  });

  setRefreshCookie(res, refreshToken);

  if (appUser) {
    const [grantDocs, limitDocs] = await Promise.all([
      RoleGrant.find({ schoolId: appUser.schoolId, appUserId: appUser.id }).lean(),
      DepartmentActionLimit.find({ schoolId: appUser.schoolId, userId: appUser.id }).lean(),
    ]);
    return res.status(200).json({
      token: accessToken,
      accessToken,
      user: {
        id: appUser.id,
        schoolId: appUser.schoolId,
        email: appUser.email,
        fullName: appUser.fullName,
        roles: grantDocs.map((g) => g.role),
        limits: limitDocs.map((l) => l.action),
      },
    });
  }

  res.status(200).json({
    token: accessToken,
    accessToken,
    user: {
      id: studentAccess ? studentAccess.studentId : guardianLink.id,
      schoolId: studentAccess ? studentAccess.schoolId : guardianLink.schoolId,
      email: cred.email,
      roles: [studentAccess ? "student" : "parent"],
      limits: [],
    },
  });
}

export async function refresh(req, res) {
  await connectMongo();
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken || "";
  if (typeof rawToken !== "string" || !rawToken.trim()) {
    throw new AppError(401, "INVALID_SESSION", "Refresh token is required.");
  }

  const presentedHash = digest(rawToken.trim());
  const now = new Date();

  const reused = await AuthSession.findOne({ previousTokenHash: presentedHash }).lean();
  if (reused) {
    await AuthSession.updateMany(
      { familyId: reused.familyId, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "token_reuse_detected", updatedAt: now } },
    );
    clearRefreshCookie(res);
    throw new AppError(
      401,
      "TOKEN_REUSE_DETECTED",
      "Refresh token reuse detected. Session revoked.",
    );
  }

  const session = await AuthSession.findOne({ tokenHash: presentedHash });
  if (!session || session.revokedAt || session.expiresAt <= now) {
    clearRefreshCookie(res);
    throw new AppError(401, "INVALID_SESSION", "Refresh session is invalid or expired.");
  }

  const cred = await AuthCredential.findOne({ subject: session.subject }).lean();
  const appUser = await AppUser.findOne({ neonAuthUserId: session.subject }).lean();
  if (!cred || (appUser && !appUser.isActive)) {
    session.revokedAt = now;
    session.revokedReason = "account_unavailable";
    session.updatedAt = now;
    await session.save();
    clearRefreshCookie(res);
    throw new AppError(401, "ACCOUNT_UNAVAILABLE", "Account is unavailable.");
  }

  const nextRefresh = crypto.randomBytes(32).toString("base64url");
  session.previousTokenHash = presentedHash;
  session.tokenHash = digest(nextRefresh);
  session.updatedAt = now;
  await session.save();

  const accessToken = await signAccessJwt({
    subject: cred.subject,
    email: cred.email,
    emailVerified: cred.emailVerified,
    sessionId: session.id,
  });

  setRefreshCookie(res, nextRefresh);
  res.status(200).json({ token: accessToken, accessToken });
}

export async function logout(req, res) {
  await connectMongo();
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken || "";
  const now = new Date();

  if (typeof rawToken === "string" && rawToken.trim()) {
    const hash = digest(rawToken.trim());
    await AuthSession.updateMany(
      { $or: [{ tokenHash: hash }, { previousTokenHash: hash }], revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "logout", updatedAt: now } },
    );
  }
  if (req.actor?.sessionId) {
    await AuthSession.updateOne(
      { id: req.actor.sessionId, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "logout", updatedAt: now } },
    );
  }

  clearRefreshCookie(res);
  res.status(200).json({ loggedOut: true });
}

export async function issueAuthActionToken({ subject, email, purpose, ttlMinutes = 60 }) {
  await connectMongo();
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = digest(rawToken);
  const id = await nextId("auth_action_tokens");
  const now = new Date();
  await AuthActionToken.create({
    id,
    subject,
    email: email.trim().toLowerCase(),
    purpose,
    tokenHash,
    expiresAt: new Date(now.getTime() + ttlMinutes * 60 * 1000),
    createdAt: now,
  });
  return rawToken;
}

export async function activateAccount(req, res) {
  await connectMongo();
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const password = req.body?.password;
  if (!token) throw new AppError(400, "INVALID_TOKEN", "Activation token is required.");
  assertValidPassword(password);

  const passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);
  const tokenHash = digest(token);

  await withMongoTransaction(async (session) => {
    const now = new Date();
    const actionToken = await AuthActionToken.findOneAndUpdate(
      {
        tokenHash,
        purpose: "activate",
        consumedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { consumedAt: now } },
      { session, returnDocument: "before" },
    ).lean();

    if (!actionToken) {
      throw new AppError(400, "INVALID_TOKEN", "Activation link is invalid or expired.");
    }

    const existingCred = await AuthCredential.findOne({ subject: actionToken.subject }, null, {
      session,
    }).lean();
    const credId = existingCred ? existingCred.id : await nextId("auth_credentials", session);

    await AuthCredential.updateOne(
      { subject: actionToken.subject },
      {
        $setOnInsert: { id: credId, createdAt: now },
        $set: {
          email: actionToken.email,
          passwordHash,
          emailVerified: true,
          passwordUpdatedAt: now,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: now,
        },
      },
      { upsert: true, session },
    );

    await AuthSession.updateMany(
      { subject: actionToken.subject, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "account_activated", updatedAt: now } },
      { session },
    );
  });

  res.status(200).json({ activated: true });
}

export function createForgotPasswordHandler({ onTokenIssued } = {}) {
  return async function forgotPassword(req, res) {
    await connectMongo();
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email) {
      return res.status(200).json({ sent: true });
    }

    if (typeof onTokenIssued !== "function") throw new AppError(503, "RECOVERY_UNAVAILABLE", "Contact your school administrator for password recovery.");
    const cred = await AuthCredential.findOne({ email }).lean();
    if (cred) {
      const rawToken = await issueAuthActionToken({
        subject: cred.subject,
        email: cred.email,
        purpose: "reset",
        ttlMinutes: 30,
      });
      if (typeof onTokenIssued === "function") {
        await onTokenIssued({ email: cred.email, subject: cred.subject, token: rawToken });
      }
    }

    // Identical response for registered and unknown addresses
    return res.status(200).json({ sent: true });
  };
}

export async function resetPassword(req, res) {
  await connectMongo();
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const password = req.body?.password;
  if (!token) throw new AppError(400, "INVALID_TOKEN", "Reset token is required.");
  assertValidPassword(password);

  const passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);
  const tokenHash = digest(token);

  await withMongoTransaction(async (session) => {
    const now = new Date();
    const actionToken = await AuthActionToken.findOneAndUpdate(
      {
        tokenHash,
        purpose: "reset",
        consumedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { consumedAt: now } },
      { session, returnDocument: "before" },
    ).lean();

    if (!actionToken) {
      throw new AppError(400, "INVALID_TOKEN", "Password reset link is invalid or expired.");
    }

    await AuthCredential.updateOne(
      { subject: actionToken.subject },
      {
        $set: {
          passwordHash,
          passwordUpdatedAt: now,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: now,
        },
      },
      { session },
    );

    // Invalidate all active sessions on password reset
    await AuthSession.updateMany(
      { subject: actionToken.subject, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "password_reset", updatedAt: now } },
      { session },
    );

    const appUser = await AppUser.findOne({ neonAuthUserId: actionToken.subject }, null, {
      session,
    }).lean();
    if (appUser) {
      const auditId = await nextId("audit_events", session);
      await AuditEvent.create(
        [
          {
            id: auditId,
            schoolId: appUser.schoolId,
            actorUserId: appUser.id,
            action: "auth.password_reset",
            targetType: "app_user",
            targetId: appUser.id,
            metadata: {},
            createdAt: now,
          },
        ],
        { session },
      );
    }
  });

  clearRefreshCookie(res);
  res.status(200).json({ reset: true });
}

export async function verifyEmail(req, res) {
  await connectMongo();
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  if (!token) throw new AppError(400, "INVALID_TOKEN", "Verification token is required.");

  const tokenHash = digest(token);
  const now = new Date();
  const actionToken = await AuthActionToken.findOneAndUpdate(
    {
      tokenHash,
      purpose: "verify_email",
      consumedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { consumedAt: now } },
    { returnDocument: "before" },
  ).lean();

  if (!actionToken) {
    throw new AppError(400, "INVALID_TOKEN", "Verification link is invalid or expired.");
  }

  await AuthCredential.updateOne(
    { subject: actionToken.subject },
    { $set: { emailVerified: true, updatedAt: now } },
  );

  res.status(200).json({ verified: true });
}

export function getMe(req, res) {
  res.status(200).json({
    user: {
      id: req.actor.appUserId,
      schoolId: req.actor.schoolId,
      email: req.actor.email,
      fullName: req.actor.fullName,
      roles: req.actor.roles,
      limits: req.actor.limits,
      permissions: req.actor.permissions ?? [],
      scopes: req.actor.scopes ?? {},
    },
    ...(req.actor.school ? { school: req.actor.school } : {}),
  });
}
