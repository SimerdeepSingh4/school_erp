import { departmentActions } from "../../middleware/departmentAccess.js";
import { Router } from "express";
import { randomBytes, createHash } from "node:crypto";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";
import { requireRole } from "../../middleware/auth.js";
import { VALID_ROLES } from "./admin.service.js";

const digest = (value) => createHash("sha256").update(value).digest("hex");
export function invitationRouter({ requireAuth, identityAuth }) {
  const router = Router();
  router.post("/accept", identityAuth, async (req, res) => {
    const { code, kind } = req.body || {};
    if (!req.identity.verified || !req.identity.email)
      throw new AppError(
        403,
        "VERIFIED_EMAIL_REQUIRED",
        "Verify the invited email with the identity provider and sign in again.",
      );
    if (typeof code !== "string" || code.length > 200 || !["staff", "guardian", "student"].includes(kind))
      throw new AppError(400, "INVALID_INVITATION", "Enter a valid invitation.");
    const hash = digest(code.trim());
    if (kind === "student") {
      const activated = await query(
        `UPDATE student_access SET auth_subject=$1,activated_at=now(),invitation_hash=NULL
        WHERE email=$2 AND invitation_hash=$3 AND invitation_expires>now() AND revoked_at IS NULL`,
        [req.identity.subject, req.identity.email, hash],
      );
      if (!activated.rowCount)
        throw new AppError(403, "INVITATION_EXPIRED", "This invitation is unavailable.");
    } else if (kind === "guardian") {
      const r = await query(
        `UPDATE guardian_links SET invitation_hash=NULL,activated_at=now(),auth_subject=$3
        WHERE email=$1 AND invitation_hash=$2 AND invitation_expires>now() AND revoked_at IS NULL AND expires_on>=(now() AT TIME ZONE 'Asia/Kolkata')::date`,
        [req.identity.email, hash, req.identity.subject],
      );
      if (!r.rowCount) throw new AppError(403, "INVITATION_EXPIRED", "This invitation is unavailable.");
    } else
      await withTransaction(async (client) => {
        const invite = (
          await client.query(
            "SELECT * FROM staff_invitations WHERE email=$1 AND token_hash=$2 AND expires_at>now() AND accepted_at IS NULL AND revoked_at IS NULL FOR UPDATE",
            [req.identity.email, hash],
          )
        ).rows[0];
        if (!invite) throw new AppError(403, "INVITATION_EXPIRED", "This invitation is unavailable.");
        const issuer = await client.query(
          "SELECT 1 FROM app_users u JOIN role_grants g ON g.app_user_id=u.id AND g.school_id=u.school_id WHERE u.id=$1 AND u.school_id=$2 AND u.is_active AND g.role='admin'",
          [invite.issued_by, invite.school_id],
        );
        if (!issuer.rowCount)
          throw new AppError(403, "INVITATION_EXPIRED", "The school must renew this invitation.");
        const account = (
          await client.query(
            `INSERT INTO app_users(school_id,email,full_name,neon_auth_user_id) VALUES($1,$2,$3,$4)
        ON CONFLICT(neon_auth_user_id) DO UPDATE SET full_name=app_users.full_name
        WHERE app_users.school_id=excluded.school_id AND lower(app_users.email)=excluded.email AND app_users.is_active RETURNING id`,
            [invite.school_id, invite.email, invite.full_name, req.identity.subject],
          )
        ).rows[0];
        if (!account)
          throw new AppError(409, "ACCOUNT_CONFLICT", "Ask the school to review the account link.");
        await client.query(
          "INSERT INTO role_grants(school_id,app_user_id,role,granted_by) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
          [invite.school_id, account.id, invite.role, invite.issued_by],
        );
        await client.query("UPDATE staff_invitations SET accepted_at=now() WHERE id=$1", [invite.id]);
        await client.query(
          "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id,metadata) VALUES($1,$2,'staff.invitation_accepted','app_user',$3,$4)",
          [invite.school_id, account.id, account.id, JSON.stringify({ role: invite.role })],
        );
      });
    res.json({ activated: true });
  });
  router.get("/my-loans", identityAuth, async (req, res) => {
    const result = await query(
      `SELECT t.title,c.accession,l.due_on::text,l.returned_at FROM student_access a
      JOIN library_loans l ON l.student_id=a.student_id AND l.school_id=a.school_id
      JOIN library_copies c ON c.id=l.copy_id JOIN library_titles t ON t.id=c.title_id
      WHERE a.auth_subject=$1 AND a.revoked_at IS NULL AND a.activated_at IS NOT NULL
      AND EXISTS(SELECT 1 FROM student_enrolments e WHERE e.student_id=a.student_id AND e.school_id=a.school_id AND e.status='active')
      ORDER BY l.id DESC LIMIT 100`,
      [req.identity.subject],
    );
    res.set("Cache-Control", "no-store").json({ loans: result.rows });
  });
  router.get("/children", identityAuth, async (req, res) => {
    const rows = await query(
      `SELECT s.id,s.full_name,s.admission_number,g.access_scope FROM guardian_links g JOIN students s ON s.school_id=g.school_id AND s.id=g.student_id
      WHERE g.auth_subject=$1 AND g.activated_at IS NOT NULL AND g.revoked_at IS NULL AND g.expires_on>=(now() AT TIME ZONE 'Asia/Kolkata')::date`,
      [req.identity.subject],
    );
    res.set("Cache-Control", "no-store").json({ children: rows.rows });
  });
  router.use(requireAuth, requireRole("admin"));
  router.get("/", async (req, res) =>
    res.json({
      invitations: (
        await query(
          "SELECT id,email,role,expires_at,accepted_at,revoked_at FROM staff_invitations WHERE school_id=$1 ORDER BY id DESC LIMIT 100",
          [req.actor.schoolId],
        )
      ).rows,
    }),
  );
  router.post("/", async (req, res) => {
    const { email, fullName, role } = req.body || {};
    if (
      typeof email !== "string" ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      typeof fullName !== "string" ||
      !fullName.trim() ||
      !VALID_ROLES.includes(role)
    )
      throw new AppError(400, "INVALID_INVITATION", "Enter a name, email and permitted role.");
    if (email.trim().toLowerCase() === String(req.actor.email || "").trim().toLowerCase()) {
      throw new AppError(
        403,
        "SELF_INVITATION_FORBIDDEN",
        "Another authorised administrator must issue invitations for your account.",
      );
    }
    const token = randomBytes(32).toString("base64url");
    await query(
      `INSERT INTO staff_invitations(school_id,email,full_name,role,token_hash,expires_at,issued_by)
      VALUES($1,$2,$3,$4,$5,now()+interval '7 days',$6)`,
      [
        req.actor.schoolId,
        email.trim().toLowerCase(),
        fullName.trim(),
        role,
        digest(token),
        req.actor.appUserId,
      ],
    );
    res.set("Cache-Control", "no-store").status(201).json({ code: token });
  });
  router.delete("/:id", async (req, res) => {
    const r = await query(
      "UPDATE staff_invitations SET revoked_at=now() WHERE id=$1 AND school_id=$2 AND accepted_at IS NULL",
      [req.params.id, req.actor.schoolId],
    );
    if (!r.rowCount) throw new AppError(409, "INVITATION_UNAVAILABLE", "This invitation cannot be revoked.");
    res.sendStatus(204);
  });
  router.get("/permissions/department", async (req, res) => {
    const result = await query("SELECT user_id,action FROM department_action_limits WHERE school_id=$1", [
      req.actor.schoolId,
    ]);
    res.json({ actions: departmentActions, limits: result.rows });
  });
  router.put("/permissions/department", async (req, res) => {
    const { userId, action, restrict } = req.body || {};
    if (!departmentActions.includes(action) || typeof restrict !== "boolean" || !/^\d+$/.test(userId))
      throw new AppError(400, "INVALID_PERMISSION", "Choose a staff account and department action.");
    if (!restrict && String(userId) === String(req.actor.appUserId)) {
      throw new AppError(
        403,
        "SELF_PERMISSION_FORBIDDEN",
        "Another authorised administrator must lift restrictions on your account.",
      );
    }
    await withTransaction(async (client) => {
      const args = [req.actor.schoolId, userId, action];
      const target = await client.query(
        "SELECT id FROM app_users WHERE school_id=$1 AND id=$2 FOR UPDATE",
        args.slice(0, 2),
      );
      if (!target.rowCount) throw new AppError(404, "UNKNOWN_USER", "School account was not found.");
      if (restrict)
        await client.query(
          "INSERT INTO department_action_limits(school_id,user_id,action) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          args,
        );
      else
        await client.query(
          "DELETE FROM department_action_limits WHERE school_id=$1 AND user_id=$2 AND action=$3",
          args,
        );
      await client.query(
        "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id,metadata) VALUES($1,$2,'access.department_change','app_user',$3,$4)",
        [req.actor.schoolId, req.actor.appUserId, userId, JSON.stringify({ action, restrict })],
      );
    });
    res.json({ saved: true });
  });
  router.put("/permissions/session", async (req, res) => {
    const { userId, sessionId, action, grant } = req.body || {};
    if (!["progression.approve", "progression.execute"].includes(action) || typeof grant !== "boolean")
      throw new AppError(400, "INVALID_PERMISSION", "Select a permitted action.");
    if (grant && String(userId) === String(req.actor.appUserId)) {
      throw new AppError(
        403,
        "SELF_GRANT_FORBIDDEN",
        "Another authorised administrator must grant progression permissions to your account.",
      );
    }
    await withTransaction(async (client) => {
      const args = [req.actor.schoolId, sessionId, userId, action];
      if (grant) {
        const r = await client.query(
          `INSERT INTO session_action_grants SELECT a.school_id,a.id,u.id,$4 FROM academic_sessions a JOIN app_users u ON u.school_id=a.school_id
          WHERE a.school_id=$1 AND a.id=$2 AND u.id=$3 AND u.is_active AND EXISTS(SELECT 1 FROM role_grants r WHERE r.app_user_id=u.id AND r.school_id=a.school_id AND r.role IN ('admin','principal'))
          ON CONFLICT DO NOTHING`,
          args,
        );
        if (!r.rowCount)
          throw new AppError(409, "GRANT_CONFLICT", "Grant already exists or user is ineligible.");
      } else
        await client.query(
          "DELETE FROM session_action_grants WHERE school_id=$1 AND session_id=$2 AND user_id=$3 AND action=$4",
          args,
        );
      await client.query(
        "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id,metadata) VALUES($1,$2,'access.session_grant','app_user',$3,$4)",
        [req.actor.schoolId, req.actor.appUserId, userId, JSON.stringify({ action, sessionId, grant })],
      );
    });
    res.json({ saved: true });
  });
  router.get("/permissions/session", async (req, res) =>
    res.json({
      grants: (
        await query(
          "SELECT g.*,u.full_name,a.name AS session FROM session_action_grants g JOIN app_users u ON u.id=g.user_id JOIN academic_sessions a ON a.id=g.session_id WHERE g.school_id=$1 ORDER BY u.full_name",
          [req.actor.schoolId],
        )
      ).rows,
    }),
  );
  return router;
}
