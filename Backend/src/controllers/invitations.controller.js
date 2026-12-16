import { createHash, randomBytes } from "node:crypto";
import { connectMongo, nextId, withMongoTransaction } from "../config/db.js";
import { departmentActions } from "../middleware/departmentAccess.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  AuditEvent,
  DepartmentActionLimit,
  GuardianLink,
  RoleGrant,
  SessionActionGrant,
  StaffInvitation,
  StudentAccess,
} from "../models/index.js";
import { VALID_ROLES } from "./admin.controller.js";

const digest = (value) => createHash("sha256").update(value).digest("hex");

export async function acceptInvitation(req, res) {
  const { code, kind } = req.body || {};
  if (!req.identity.verified || !req.identity.email) {
    throw new AppError(
      403,
      "VERIFIED_EMAIL_REQUIRED",
      "Verify the invited email with the identity provider and sign in again.",
    );
  }
  if (
    typeof code !== "string" ||
    code.length > 200 ||
    !["staff", "guardian", "student"].includes(kind)
  ) {
    throw new AppError(400, "INVALID_INVITATION", "Enter a valid invitation.");
  }
  const hash = digest(code.trim());
  if (kind === "student") {
    await withMongoTransaction(async (session) => {
      const now = new Date();
      const access = await StudentAccess.findOne({
        email: req.identity.email,
        invitationHash: hash,
        invitationExpires: { $gt: now },
        revokedAt: null,
      }).session(session);
      if (!access) {
        throw new AppError(403, "INVITATION_EXPIRED", "This invitation is unavailable.");
      }

      access.authSubject = req.identity.subject;
      access.activatedAt = now;
      access.invitationHash = null;
      await access.save({ session });

      const auditId = await nextId("audit_events", session);
      await AuditEvent.create(
        [
          {
            id: auditId,
            schoolId: access.schoolId,
            actorUserId: null,
            action: "student.invitation_accepted",
            targetType: "student",
            targetId: access.studentId,
            metadata: { email: access.email },
          },
        ],
        { session },
      );
    });
    return res.json({ activated: true, kind: "student" });
  }

  if (kind === "guardian") {
    await withMongoTransaction(async (session) => {
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      const link = await GuardianLink.findOne({
        email: req.identity.email,
        invitationHash: hash,
        invitationExpires: { $gt: now },
        revokedAt: null,
        expiresOn: { $gte: today },
      }).session(session);
      if (!link) {
        throw new AppError(403, "INVITATION_EXPIRED", "This invitation is unavailable.");
      }

      link.authSubject = req.identity.subject;
      link.activatedAt = now;
      link.invitationHash = null;
      await link.save({ session });

      const auditId = await nextId("audit_events", session);
      await AuditEvent.create(
        [
          {
            id: auditId,
            schoolId: link.schoolId,
            actorUserId: null,
            action: "guardian.invitation_accepted",
            targetType: "guardian_link",
            targetId: link.id,
            metadata: { studentId: link.studentId, email: link.email },
          },
        ],
        { session },
      );
    });
    return res.json({ activated: true, kind: "guardian" });
  }

  await withMongoTransaction(async (session) => {
    const now = new Date();
    const invite = await StaffInvitation.findOne({
      email: req.identity.email,
      tokenHash: hash,
      expiresAt: { $gt: now },
      acceptedAt: null,
      revokedAt: null,
    })
      .session(session)
      .lean();
    if (!invite) throw new AppError(403, "INVITATION_EXPIRED", "This invitation is unavailable.");

    const issuerUser = await AppUser.findOne({
      id: invite.issuedBy,
      schoolId: invite.schoolId,
      isActive: true,
    })
      .session(session)
      .lean();
    const issuerAdmin = issuerUser
      ? await RoleGrant.findOne({
          schoolId: invite.schoolId,
          appUserId: issuerUser.id,
          role: "admin",
        })
          .session(session)
          .lean()
      : null;
    if (!issuerAdmin) {
      throw new AppError(403, "INVITATION_EXPIRED", "The school must renew this invitation.");
    }

    let account = await AppUser.findOne({ neonAuthUserId: req.identity.subject })
      .session(session)
      .lean();
    if (account) {
      if (
        account.schoolId !== invite.schoolId ||
        account.email !== invite.email ||
        !account.isActive
      ) {
        throw new AppError(409, "ACCOUNT_CONFLICT", "Ask the school to review the account link.");
      }
    } else {
      const accountId = await nextId("app_users", session);
      const created = await AppUser.create(
        [
          {
            id: accountId,
            schoolId: invite.schoolId,
            email: invite.email,
            fullName: invite.fullName,
            neonAuthUserId: req.identity.subject,
            isActive: true,
          },
        ],
        { session },
      );
      account = created[0].toObject();
    }

    const existingGrant = await RoleGrant.findOne({
      schoolId: invite.schoolId,
      appUserId: account.id,
      role: invite.role,
    })
      .session(session)
      .lean();
    if (!existingGrant) {
      const grantId = await nextId("role_grants", session);
      await RoleGrant.create(
        [
          {
            id: grantId,
            schoolId: invite.schoolId,
            appUserId: account.id,
            role: invite.role,
            grantedBy: invite.issuedBy,
          },
        ],
        { session },
      );
    }

    await StaffInvitation.updateOne(
      { id: invite.id },
      { $set: { acceptedAt: new Date() } },
      { session },
    );
    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId: invite.schoolId,
          actorUserId: account.id,
          action: "staff.invitation_accepted",
          targetType: "app_user",
          targetId: account.id,
          metadata: { role: invite.role },
        },
      ],
      { session },
    );
  });

  res.json({ activated: true });
}

export async function listMyLoans(req, res) {
  await connectMongo();
  res.json({ loans: [] });
}

export async function listInvitations(req, res) {
  await connectMongo();
  const rows = await StaffInvitation.find({ schoolId: req.actor.schoolId })
    .sort({ id: -1 })
    .limit(100)
    .lean();
  res.json({
    invitations: rows.map((r) => ({
      id: r.id,
      email: r.email,
      role: r.role,
      expires_at: r.expiresAt,
      accepted_at: r.acceptedAt,
      revoked_at: r.revokedAt,
    })),
  });
}

export async function createInvitation(req, res) {
  const { email, fullName, role } = req.body || {};
  if (
    typeof email !== "string" ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    typeof fullName !== "string" ||
    !fullName.trim() ||
    !VALID_ROLES.includes(role)
  ) {
    throw new AppError(400, "INVALID_INVITATION", "Enter a name, email and permitted role.");
  }
  const cleanEmail = email.trim().toLowerCase();
  if (
    cleanEmail ===
    String(req.actor.email || "")
      .trim()
      .toLowerCase()
  ) {
    throw new AppError(
      403,
      "SELF_INVITATION_FORBIDDEN",
      "Another authorised administrator must issue invitations for your account.",
    );
  }
  await connectMongo();
  const token = randomBytes(32).toString("base64url");
  const id = await nextId("staff_invitations");
  await StaffInvitation.create({
    id,
    schoolId: req.actor.schoolId,
    email: cleanEmail,
    fullName: fullName.trim(),
    role,
    tokenHash: digest(token),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    issuedBy: req.actor.appUserId,
  });
  res.set("Cache-Control", "no-store").status(201).json({ code: token });
}

export async function revokeInvitation(req, res) {
  await connectMongo();
  const result = await StaffInvitation.updateOne(
    { id: req.params.id, schoolId: req.actor.schoolId, acceptedAt: null },
    { $set: { revokedAt: new Date() } },
  );
  if (result.matchedCount === 0) {
    throw new AppError(409, "INVITATION_UNAVAILABLE", "This invitation cannot be revoked.");
  }
  res.sendStatus(204);
}

export async function getDepartmentPermissions(req, res) {
  await connectMongo();
  const limits = await DepartmentActionLimit.find({ schoolId: req.actor.schoolId }).lean();
  res.json({
    actions: departmentActions,
    limits: limits.map((l) => ({ user_id: l.userId, action: l.action })),
  });
}

export async function updateDepartmentPermission(req, res) {
  const { userId, action, restrict } = req.body || {};
  if (
    !departmentActions.includes(action) ||
    typeof restrict !== "boolean" ||
    !/^\d+$/.test(String(userId))
  ) {
    throw new AppError(400, "INVALID_PERMISSION", "Choose a staff account and department action.");
  }
  if (!restrict && String(userId) === String(req.actor.appUserId)) {
    throw new AppError(
      403,
      "SELF_PERMISSION_FORBIDDEN",
      "Another authorised administrator must lift restrictions on your account.",
    );
  }

  await withMongoTransaction(async (session) => {
    const target = await AppUser.findOne({ schoolId: req.actor.schoolId, id: String(userId) })
      .session(session)
      .lean();
    if (!target) throw new AppError(404, "UNKNOWN_USER", "School account was not found.");

    if (restrict) {
      await DepartmentActionLimit.updateOne(
        { schoolId: req.actor.schoolId, userId: String(userId), action },
        { $setOnInsert: { schoolId: req.actor.schoolId, userId: String(userId), action } },
        { upsert: true, session },
      );
    } else {
      await DepartmentActionLimit.deleteOne(
        { schoolId: req.actor.schoolId, userId: String(userId), action },
        { session },
      );
    }

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId: req.actor.schoolId,
          actorUserId: req.actor.appUserId,
          action: "access.department_change",
          targetType: "app_user",
          targetId: String(userId),
          metadata: { action, restrict },
        },
      ],
      { session },
    );
  });
  res.json({ saved: true });
}

export async function getSessionPermissions(req, res) {
  await connectMongo();
  const grants = await SessionActionGrant.find({ schoolId: req.actor.schoolId }).lean();
  res.json({
    grants: grants.map((g) => ({
      user_id: g.userId,
      session_id: g.sessionId,
      action: g.action,
    })),
  });
}

export async function updateSessionPermission(req, res) {
  const { userId, sessionId, action, grant } = req.body || {};
  if (
    !["progression.approve", "progression.execute"].includes(action) ||
    typeof grant !== "boolean"
  ) {
    throw new AppError(400, "INVALID_PERMISSION", "Select a permitted action.");
  }
  if (grant && String(userId) === String(req.actor.appUserId)) {
    throw new AppError(
      403,
      "SELF_GRANT_FORBIDDEN",
      "Another authorised administrator must grant progression permissions to your account.",
    );
  }

  await withMongoTransaction(async (session) => {
    const user = await AppUser.findOne({
      schoolId: req.actor.schoolId,
      id: String(userId),
      isActive: true,
    })
      .session(session)
      .lean();
    const eligibleRole = user
      ? await RoleGrant.findOne({
          schoolId: req.actor.schoolId,
          appUserId: user.id,
          role: { $in: ["admin", "principal"] },
        })
          .session(session)
          .lean()
      : null;

    if (grant) {
      if (!eligibleRole) {
        throw new AppError(409, "GRANT_CONFLICT", "Grant already exists or user is ineligible.");
      }
      const existing = await SessionActionGrant.findOne({
        schoolId: req.actor.schoolId,
        sessionId: String(sessionId),
        userId: String(userId),
        action,
      })
        .session(session)
        .lean();
      if (existing) {
        throw new AppError(409, "GRANT_CONFLICT", "Grant already exists or user is ineligible.");
      }
      await SessionActionGrant.create(
        [
          {
            schoolId: req.actor.schoolId,
            sessionId: String(sessionId),
            userId: String(userId),
            action,
          },
        ],
        { session },
      );
    } else {
      await SessionActionGrant.deleteOne(
        {
          schoolId: req.actor.schoolId,
          sessionId: String(sessionId),
          userId: String(userId),
          action,
        },
        { session },
      );
    }

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create(
      [
        {
          id: auditId,
          schoolId: req.actor.schoolId,
          actorUserId: req.actor.appUserId,
          action: "access.session_grant",
          targetType: "app_user",
          targetId: String(userId),
          metadata: { action, sessionId: String(sessionId), grant },
        },
      ],
      { session },
    );
  });
  res.json({ saved: true });
}
