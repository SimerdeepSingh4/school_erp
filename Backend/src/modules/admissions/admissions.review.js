import { randomBytes, createHash } from "node:crypto";
import { requireAction } from "../../middleware/departmentAccess.js";
import { Router } from "express";
import { query, withTransaction } from "../../db/client.js";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";

const digest = (text) => createHash("sha256").update(text).digest("hex");
export function publicLimit() {
  const clients = new Map();
  return function limit(req, res, next) {
    const now = Date.now();
    const key = req.ip;
    for (const [ip, value] of clients) if (value.expires <= now) clients.delete(ip);
    const entry = clients.get(key) || { count: 0, expires: now + 60000 };
    entry.count += 1;
    clients.set(key, entry);
    if (entry.count > 30) {
      res.set("Retry-After", String(Math.ceil((entry.expires - now) / 1000)));
      throw new AppError(429, "TOO_MANY_REQUESTS", "Please try again in a minute.");
    }
    next();
  };
}

export async function lookup(req, res) {
  const { reference, accessCode } = req.body || {};
  if (typeof reference !== "string" || typeof accessCode !== "string")
    throw new AppError(400, "INVALID_LOOKUP", "Enter the reference and private access code.");
  const result = await query(
    `SELECT application_reference AS reference,status FROM admission_applications
    WHERE application_reference=$1 AND status_token_hash=$2 AND status_token_expires>now()`,
    [reference.trim(), digest(accessCode.trim())],
  );
  if (!result.rowCount)
    throw new AppError(404, "LOOKUP_UNAVAILABLE", "Check the reference and access code with the school.");
  res.set("Cache-Control", "no-store").json(result.rows[0]);
}

export function reviewRouter() {
  const router = Router();
  router.param("id", (req, res, next, id) => {
    if (!/^[1-9]\d{0,17}$/.test(id)) throw new AppError(400, "INVALID_ID", "Invalid application ID.");
    next();
  });
  router.get("/intakes", async (req, res) => {
    const result = await query(
      `SELECT i.*,s.name AS session,c.name AS class,i.opens_on::text AS opens_on,i.closes_on::text AS closes_on
      FROM admission_intakes i JOIN academic_sessions s ON s.id=i.session_id JOIN classes c ON c.id=i.class_id
      WHERE i.school_id=$1 ORDER BY s.start_date DESC,c.sort_order`,
      [req.actor.schoolId],
    );
    res.json({ intakes: result.rows });
  });
  router.put("/intakes", requireRole("admin"), async (req, res) => {
    const b = req.body;
    if (
      !b ||
      !/^\d+$/.test(b.sessionId) ||
      !/^\d+$/.test(b.classId) ||
      !validDate(b.opensOn) ||
      !validDate(b.closesOn) ||
      b.opensOn > b.closesOn ||
      typeof b.documents !== "string" ||
      b.documents.length > 1000 ||
      [b.open, b.payment, b.principal, b.test].some((value) => typeof value !== "boolean")
    ) {
      throw new AppError(
        400,
        "INVALID_INTAKE",
        "Choose a session, class, valid date range and intake rules.",
      );
    }
    const result = await query(
      `INSERT INTO admission_intakes
      (school_id,session_id,class_id,opens_on,closes_on,is_open,required_documents,payment_required,principal_required,test_required)
      SELECT s.school_id,s.id,c.id,$4,$5,$6,$7,$8,$9,$10 FROM academic_sessions s JOIN classes c ON c.school_id=s.school_id
      WHERE s.school_id=$1 AND s.id=$2 AND c.id=$3 AND s.status<>'closed'
      ON CONFLICT(school_id,session_id,class_id) DO UPDATE SET opens_on=excluded.opens_on,closes_on=excluded.closes_on,
      is_open=excluded.is_open,required_documents=excluded.required_documents,payment_required=excluded.payment_required,
      principal_required=excluded.principal_required,test_required=excluded.test_required RETURNING session_id`,
      [
        req.actor.schoolId,
        b.sessionId,
        b.classId,
        b.opensOn,
        b.closesOn,
        b.open,
        b.documents.trim(),
        b.payment,
        b.principal,
        b.test,
      ],
    );
    if (!result.rowCount)
      throw new AppError(409, "INVALID_INTAKE", "Choose a class and writable session in this school.");
    res.json({ saved: true });
  });
  router.get("/applications/:id/review", async (req, res) => {
    const application = (
      await query(
        "SELECT student_name,date_of_birth FROM admission_applications WHERE school_id=$1 AND id=$2",
        [req.actor.schoolId, req.params.id],
      )
    ).rows[0];
    if (!application) throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
    const history = await query(
      `SELECT a.metadata,a.created_at,u.full_name AS actor FROM audit_events a LEFT JOIN app_users u ON u.id=a.actor_user_id
      WHERE a.school_id=$1 AND a.target_type='admission_application' AND a.target_id=$2 ORDER BY a.id DESC`,
      [req.actor.schoolId, req.params.id],
    );
    if (!req.actor.roles.includes("admissions") || req.actor.limits.includes("admissions.review")) {
      return res.json({ history: history.rows });
    }
    const matches = await query(
      `SELECT application_reference AS reference,'Application' AS kind FROM admission_applications
      WHERE school_id=$1 AND lower(student_name)=lower($3) AND date_of_birth=$4 AND id<>$2
      UNION ALL SELECT admission_number,'Student' FROM students WHERE school_id=$1 AND lower(full_name)=lower($3) AND date_of_birth=$4 AND application_id<>$2 LIMIT 30`,
      [req.actor.schoolId, req.params.id, application.student_name, application.date_of_birth],
    );
    res.json({ history: history.rows, matches: matches.rows });
  });
  router.post("/applications/:id/test-completion", requireRole("admissions"), requireAction("admissions.review"), async (req, res) => {
    const reason = req.body?.reason;
    if (typeof reason !== "string" || !reason.trim())
      throw new AppError(400, "MISSING_RESULT", "Record the test or interview outcome.");
    await withTransaction(async (client) => {
      const result = await client.query(
        `UPDATE admission_applications SET test_completed_by=$3,test_completed_at=now(),updated_at=now()
        WHERE school_id=$1 AND id=$2 AND test_at<=now() AND test_completed_at IS NULL AND status NOT IN ('enrolled','withdrawn','rejected') RETURNING id`,
        [req.actor.schoolId, req.params.id, req.actor.appUserId],
      );
      if (!result.rowCount)
        throw new AppError(409, "TEST_UNAVAILABLE", "Check the scheduled time and previous test completion.");
      await client.query(
        "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id,metadata) VALUES($1,$2,'admission.test_completed','admission_application',$3,$4)",
        [
          req.actor.schoolId,
          req.actor.appUserId,
          req.params.id,
          JSON.stringify({ status: "Test completed", reason }),
        ],
      );
    });
    res.json({ saved: true });
  });
  router.post(
    "/applications/:id/status-access",
    requireAction("admissions.status_code"),
    async (req, res) => {
      if (req.body?.verified !== true)
        throw new AppError(400, "VERIFY_CONTACT", "Verify the applicant contact before issuing a code.");
      const code = randomBytes(24).toString("base64url");
      await withTransaction(async (client) => {
        const result = await client.query(
          `UPDATE admission_applications SET status_token_hash=$3,status_token_expires=now()+interval '7 days'
        WHERE school_id=$1 AND id=$2`,
          [req.actor.schoolId, req.params.id, digest(code)],
        );
        if (!result.rowCount) throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
        await client.query(
          `INSERT INTO audit_events(school_id,actor_user_id,target_id,target_type,action) VALUES($1,$2,$3,'admission_application','admission.status_access_issued')`,
          [req.actor.schoolId, req.actor.appUserId, req.params.id],
        );
      });
      res.set("Cache-Control", "no-store").json({ code });
    },
  );
  return router;
}

export function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
