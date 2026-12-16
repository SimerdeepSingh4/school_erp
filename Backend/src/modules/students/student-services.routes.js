import { requireAction } from "../../middleware/departmentAccess.js";
import { Router } from "express";
import { randomBytes, createHash } from "node:crypto";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";
import { requireRole } from "../../middleware/auth.js";
import { validDate } from "../admissions/admissions.review.js";

const defaults = {
  loan_limit: 2,
  loan_days: 14,
  transfer_library_clearance: true,
  separate_promotion_approval: false,
};
export async function servicePolicy(client, school) {
  return (
    (await client.query("SELECT * FROM school_service_policies WHERE school_id=$1 FOR SHARE", [school]))
      .rows[0] || defaults
  );
}
function input(value, label) {
  if (typeof value !== "string" || !value.trim() || value.length > 200)
    throw new AppError(400, "INVALID_FIELD", "Enter a valid " + label + ".");
  return value.trim();
}
const fail = (message) => new AppError(409, "WORKFLOW_CONFLICT", message);
export function studentServicesRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  for (const parameter of ["id", "copyId"])
    router.param(parameter, (req, res, next, id) => {
      if (!/^[1-9]\d{0,17}$/.test(id)) throw new AppError(400, "INVALID_ID", "Invalid record ID.");
      next();
    });
  const library = requireRole("librarian");
  const registrar = requireRole("registrar");
  const studentRecordsRead = requireRole("admin", "registrar", "principal");
  router.get("/policy", requireRole("admin", "librarian", "registrar", "principal"), async (req, res) =>
    res.json(await servicePolicy({ query }, req.actor.schoolId)),
  );
  router.put("/policy", requireRole("admin"), async (req, res) => {
    const { loan_limit, loan_days, transfer_library_clearance, separate_promotion_approval } = req.body || {};
    if (
      !Number.isInteger(loan_limit) ||
      loan_limit < 1 ||
      loan_limit > 20 ||
      !Number.isInteger(loan_days) ||
      loan_days < 1 ||
      loan_days > 180 ||
      typeof transfer_library_clearance !== "boolean" ||
      typeof separate_promotion_approval !== "boolean"
    )
      throw new AppError(400, "INVALID_POLICY", "Check policy limits and approval settings.");
    await query(
      `INSERT INTO school_service_policies VALUES($1,$2,$3,$4,$5) ON CONFLICT(school_id) DO UPDATE SET
      loan_limit=excluded.loan_limit,loan_days=excluded.loan_days,transfer_library_clearance=excluded.transfer_library_clearance,
      separate_promotion_approval=excluded.separate_promotion_approval`,
      [req.actor.schoolId, loan_limit, loan_days, transfer_library_clearance, separate_promotion_approval],
    );
    res.json({ saved: true });
  });
  router.get("/library", library, async (req, res) => {
    const result = await query(
      `SELECT c.id,c.accession,t.title,t.author,c.reference_only,l.id AS loan_id,
      l.due_on::text,s.full_name,s.admission_number FROM library_copies c JOIN library_titles t ON t.id=c.title_id
      LEFT JOIN library_loans l ON c.id=l.copy_id AND l.returned_at IS NULL LEFT JOIN students s ON s.id=l.student_id
      WHERE c.school_id=$1 AND (strpos(lower(t.title),lower($2))>0 OR strpos(lower(c.accession),lower($2))>0)
      ORDER BY t.title,c.accession LIMIT 100`,
      [req.actor.schoolId, String(req.query.q || "").slice(0, 120)],
    );
    res.json({ copies: result.rows });
  });
  router.post("/library/copies", library, requireAction("library.catalogue"), async (req, res) => {
    const school = req.actor.schoolId,
      b = req.body || {};
    await withTransaction(async (client) => {
      const title = await client.query(
        `INSERT INTO library_titles(school_id,title,author) VALUES($1,$2,$3)
        ON CONFLICT(school_id,title,author) DO UPDATE SET title=excluded.title RETURNING id`,
        [school, input(b.title, "title"), input(b.author, "author")],
      );
      const copy = await client.query(
        `INSERT INTO library_copies(school_id,title_id,accession,reference_only)
        VALUES($1,$2,$3,$4) ON CONFLICT(school_id,accession) DO NOTHING`,
        [school, title.rows[0].id, input(b.accession, "accession number"), b.referenceOnly === true],
      );
      if (!copy.rowCount) throw fail("This accession number already exists.");
    });
    res.status(201).json({ saved: true });
  });
  router.post("/library/:copyId/issue", library, requireAction("library.issue"), async (req, res) => {
    const school = req.actor.schoolId;
    const loan = await withTransaction(async (client) => {
      const student = (
        await client.query("SELECT id FROM students WHERE school_id=$1 AND admission_number=$2 FOR UPDATE", [
          school,
          input(req.body?.admissionNumber, "admission number"),
        ])
      ).rows[0];
      if (!student) throw fail("Student admission number was not found.");
      const eligible = await client.query(
        "SELECT 1 FROM student_enrolments WHERE school_id=$1 AND student_id=$2 AND status='active' LIMIT 1 FOR SHARE",
        [school, student.id],
      );
      if (!eligible.rowCount) throw fail("Only enrolled students can borrow books.");
      const copy = (
        await client.query("SELECT * FROM library_copies WHERE school_id=$1 AND id=$2 FOR UPDATE", [
          school,
          req.params.copyId,
        ])
      ).rows[0];
      if (!copy || copy.reference_only) throw fail("Choose a circulating copy.");
      const policy = await servicePolicy(client, school);
      const active = await client.query(
        "SELECT count(*)::int AS count FROM library_loans WHERE school_id=$1 AND student_id=$2 AND returned_at IS NULL",
        [school, student.id],
      );
      if (active.rows[0].count >= policy.loan_limit)
        throw fail("The student has reached the school loan limit.");
      const result = await client.query(
        `INSERT INTO library_loans(school_id,copy_id,student_id,due_on,issued_by)
        VALUES($1,$2,$3,(now() AT TIME ZONE 'Asia/Kolkata')::date+$4::int,$5)
        ON CONFLICT(copy_id) WHERE returned_at IS NULL DO NOTHING RETURNING id,due_on::text`,
        [school, copy.id, student.id, policy.loan_days, req.actor.appUserId],
      );
      if (!result.rowCount) throw fail("This copy is already on loan.");
      return result.rows[0];
    });
    res.status(201).json(loan);
  });
  router.post("/loans/:id/return", library, requireAction("library.return"), async (req, res) => {
    const result = await query(
      `UPDATE library_loans SET returned_at=coalesce(returned_at,now()),returned_by=coalesce(returned_by,$3)
      WHERE school_id=$1 AND id=$2 RETURNING id`,
      [req.actor.schoolId, req.params.id, req.actor.appUserId],
    );
    if (!result.rowCount) throw fail("Loan was not found.");
    res.json({ returned: true });
  });
  router.get("/students/:id/records", studentRecordsRead, async (req, res) => {
    const args = [req.actor.schoolId, req.params.id];
    const [guardians, certificates, loans] = await Promise.all([
      query(
        "SELECT id,email,relationship,expires_on::text,revoked_at,invitation_expires,activated_at,access_scope FROM guardian_links WHERE school_id=$1 AND student_id=$2 ORDER BY id",
        args,
      ),
      query(
        "SELECT id,kind,issued_at,snapshot FROM academic_certificates WHERE school_id=$1 AND student_id=$2 ORDER BY id DESC",
        args,
      ),
      query(
        "SELECT c.accession,t.title,l.due_on::text,l.returned_at FROM library_loans l JOIN library_copies c ON c.id=l.copy_id JOIN library_titles t ON t.id=c.title_id WHERE l.school_id=$1 AND l.student_id=$2 ORDER BY l.id DESC LIMIT 100",
        args,
      ),
    ]);
    res.json({ guardians: guardians.rows, certificates: certificates.rows, loans: loans.rows });
  });
  router.post("/students/:id/access", registrar, requireAction("students.access"), async (req, res) => {
    const { email, verified } = req.body || {};
    if (verified !== true || typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email))
      throw new AppError(400, "VERIFICATION_REQUIRED", "Verify the student's identity and email.");
    const invitation = randomBytes(32).toString("base64url");
    const result = await query(
      `INSERT INTO student_access(school_id,student_id,email,invitation_hash,invitation_expires,verified_by)
      SELECT school_id,id,$3,$4,now()+interval '7 days',$5 FROM students WHERE school_id=$1 AND id=$2
      ON CONFLICT(school_id,student_id) DO UPDATE SET email=excluded.email,invitation_hash=excluded.invitation_hash,
      invitation_expires=excluded.invitation_expires,verified_by=excluded.verified_by,activated_at=NULL,auth_subject=NULL,revoked_at=NULL`,
      [
        req.actor.schoolId,
        req.params.id,
        email.trim().toLowerCase(),
        createHash("sha256").update(invitation).digest("hex"),
        req.actor.appUserId,
      ],
    );
    if (!result.rowCount) throw fail("Student not found.");
    res.set("Cache-Control", "no-store").json({ invitation });
  });
  router.delete("/students/:id/access", registrar, requireAction("students.access"), async (req, res) => {
    await query(
      "UPDATE student_access SET revoked_at=now(),invitation_hash=NULL,auth_subject=NULL WHERE school_id=$1 AND student_id=$2",
      [req.actor.schoolId, req.params.id],
    );
    res.sendStatus(204);
  });
  router.post("/students/:id/guardians", registrar, requireAction("students.access"), async (req, res) => {
    const b = req.body || {};
    if (
      b.verified !== true ||
      !validDate(b.expiresOn) ||
      typeof b.email !== "string" ||
      !/^\S+@\S+\.\S+$/.test(b.email)
    )
      throw new AppError(
        400,
        "VERIFICATION_REQUIRED",
        "Verify the identity, email, relationship and expiry.",
      );
    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    const result = await query(
      `INSERT INTO guardian_links(school_id,student_id,email,relationship,verified_by,expires_on,invitation_hash,invitation_expires)
      SELECT school_id,id,$3,$4,$5,$6,$7,least(now()+interval '7 days',($6::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')
      FROM students WHERE school_id=$1 AND id=$2 AND $6::date >= (now() AT TIME ZONE 'Asia/Kolkata')::date
      ON CONFLICT(school_id,student_id,email) DO UPDATE SET relationship=excluded.relationship,verified_by=excluded.verified_by,
      verified_at=now(),expires_on=excluded.expires_on,revoked_at=NULL,invitation_hash=excluded.invitation_hash,
      invitation_expires=excluded.invitation_expires,activated_at=NULL,auth_subject=NULL RETURNING id`,
      [
        req.actor.schoolId,
        req.params.id,
        b.email.trim().toLowerCase(),
        input(b.relationship, "relationship"),
        req.actor.appUserId,
        b.expiresOn,
        hash,
      ],
    );
    if (!result.rowCount) throw fail("Choose a current expiry and a student in this school.");
    res.set("Cache-Control", "no-store").json({ invitation: token });
  });
  router.post("/guardian-links/:id/revoke", registrar, requireAction("students.access"), async (req, res) => {
    const r = await query(
      "UPDATE guardian_links SET revoked_at=now(),invitation_hash=NULL WHERE school_id=$1 AND id=$2 RETURNING id",
      [req.actor.schoolId, req.params.id],
    );
    if (!r.rowCount) throw fail("Link not found.");
    res.json({ revoked: true });
  });
  router.post(
    "/students/:id/certificates",
    registrar,
    requireAction("students.certificates"),
    async (req, res) => {
      const { kind, issueKey } = req.body || {};
      if (
        !["academic", "bonafide", "transfer"].includes(kind) ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(issueKey)
      )
        throw new AppError(400, "INVALID_ISSUE", "Choose a certificate type and issue key.");
      const school = req.actor.schoolId;
      const certificate = await withTransaction(async (client) => {
        const student = (
          await client.query(
            "SELECT s.id,s.full_name,s.admission_number,k.name AS school FROM students s JOIN schools k ON k.id=s.school_id WHERE s.school_id=$1 AND s.id=$2 FOR UPDATE OF s",
            [school, req.params.id],
          )
        ).rows[0];
        if (!student) throw fail("Student not found.");
        const prior = (
          await client.query("SELECT * FROM academic_certificates WHERE school_id=$1 AND issue_key=$2", [
            school,
            issueKey,
          ])
        ).rows[0];
        if (prior) {
          if (prior.kind !== kind || prior.student_id !== student.id) throw fail("Issue key already used.");
          return prior;
        }
        const policy = await servicePolicy(client, school);
        const placement = (
          await client.query(
            `SELECT a.name AS session,c.name AS class,r.name AS section,e.status,e.id AS enrolment
        FROM student_enrolments e JOIN academic_sessions a ON a.id=e.academic_session_id JOIN classes c ON c.id=e.class_id JOIN sections r ON r.id=e.section_id
        WHERE e.school_id=$1 AND e.student_id=$2 ORDER BY a.start_date DESC,e.id DESC LIMIT 1 FOR SHARE OF e`,
            [school, student.id],
          )
        ).rows[0];
        if (!placement || (kind === "transfer" && placement.status !== "withdrawn"))
          throw fail("Transfer certification requires recorded withdrawal.");
        if (
          kind === "transfer" &&
          policy.transfer_library_clearance &&
          (
            await client.query(
              "SELECT 1 FROM library_loans WHERE school_id=$1 AND student_id=$2 AND returned_at IS NULL LIMIT 1",
              [school, student.id],
            )
          ).rowCount
        )
          throw fail("Return outstanding library copies before transfer clearance.");
        const outcome =
          kind === "academic"
            ? (
                await client.query(
                  "SELECT decision,version,released_at FROM released_progression_outcomes WHERE school_id=$1 AND enrolment_id=$2 ORDER BY version DESC LIMIT 1",
                  [school, placement.enrolment],
                )
              ).rows[0]
            : null;
        if (kind === "academic" && !outcome)
          throw fail("Academic certificates require a released assessment outcome.");
        const result = await client.query(
          "INSERT INTO academic_certificates(school_id,student_id,kind,issue_key,snapshot,issued_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
          [
            school,
            student.id,
            kind,
            issueKey,
            JSON.stringify({
              ...student,
              ...placement,
              outcome,
              libraryClearance: kind === "transfer" && policy.transfer_library_clearance,
            }),
            req.actor.appUserId,
          ],
        );
        await client.query(
          "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id) VALUES($1,$2,'certificate.issued','certificate',$3)",
          [school, req.actor.appUserId, result.rows[0].id],
        );
        return result.rows[0];
      });
      res.json({ certificate });
    },
  );
  return router;
}
