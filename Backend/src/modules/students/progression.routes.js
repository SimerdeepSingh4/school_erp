import { syncOpenSectionPlacement } from "./placementSync.js";
import { requireAction } from "../../middleware/departmentAccess.js";
import { Router } from "express";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";
import { requireRole } from "../../middleware/auth.js";
import { servicePolicy } from "./student-services.routes.js";

function conflict(message) {
  return new AppError(409, "PROGRESSION_CONFLICT", message);
}
export function progressionRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.post("/recommendations", requireRole("teacher"), async (req, res) => {
    const { enrolmentId, decision, evidence } = req.body || {};
    if (
      !["promote", "retain"].includes(decision) ||
      typeof evidence !== "string" ||
      !evidence.trim() ||
      evidence.length > 1500
    )
      throw new AppError(400, "INVALID_EVIDENCE", "Record the assessed outcome and supporting evidence.");
    const result = await query(
      `INSERT INTO assessment_recommendations(school_id,enrolment_id,decision,evidence,submitted_by)
      SELECT e.school_id,e.id,$4,$5,$3 FROM student_enrolments e JOIN academic_sessions a ON a.id=e.academic_session_id WHERE e.id=$2 AND e.school_id=$1 AND e.status='active'
      AND a.status<>'closed' AND EXISTS(SELECT 1 FROM teacher_assignments t JOIN staff_identities si ON si.id=t.staff_identity_id
      WHERE t.school_id=e.school_id AND t.section_id=e.section_id AND t.academic_session_id=e.academic_session_id AND si.app_user_id=$3
      AND si.is_active AND t.is_active AND t.subject_id IS NULL AND (t.starts_on IS NULL OR t.starts_on<=(now() AT TIME ZONE 'Asia/Kolkata')::date)
      AND (t.ends_on IS NULL OR t.ends_on>=(now() AT TIME ZONE 'Asia/Kolkata')::date)) RETURNING id`,
      [req.actor.schoolId, enrolmentId, req.actor.appUserId, decision, evidence.trim()],
    );
    if (!result.rowCount)
      throw new AppError(403, "ASSIGNMENT_REQUIRED", "A current class teacher assignment is required.");
    res.status(201).json({ id: result.rows[0].id });
  });
  router.use(requireRole("admin", "principal"));
  router.get("/recommendations", async (req, res) =>
    res.json({
      rows: (
        await query(
          `SELECT r.id,r.evidence,r.decision,r.released_by,s.full_name,s.admission_number FROM assessment_recommendations r
    JOIN student_enrolments e ON e.id=r.enrolment_id JOIN students s ON s.id=e.student_id WHERE r.school_id=$1 AND e.academic_session_id=$2 ORDER BY r.id DESC LIMIT 200`,
          [req.actor.schoolId, req.query.sessionId],
        )
      ).rows,
    }),
  );
  router.post(
    "/recommendations/:id/release",
    requireRole("principal"),
    requireAction("assessment.release"),
    async (req, res) => {
      await withTransaction(async (client) => {
        const r = (
          await client.query(
            "SELECT * FROM assessment_recommendations WHERE school_id=$1 AND id=$2 FOR UPDATE",
            [req.actor.schoolId, req.params.id],
          )
        ).rows[0];
        if (!r) throw conflict("Recommendation not found.");
        if (r.released_by) return;
        if (r.submitted_by === req.actor.appUserId)
          throw conflict("An independent Principal must review the recommendation.");
        await client.query("SELECT id FROM student_enrolments WHERE id=$1 FOR UPDATE", [r.enrolment_id]);
        await client.query(
          `INSERT INTO released_progression_outcomes(school_id,enrolment_id,decision,version,released_at,recommendation_id)
        SELECT $1,$2,$3,coalesce(max(version),0)+1,now(),$4 FROM released_progression_outcomes WHERE enrolment_id=$2`,
          [r.school_id, r.enrolment_id, r.decision, r.id],
        );
        await client.query("UPDATE assessment_recommendations SET released_by=$2 WHERE id=$1", [
          r.id,
          req.actor.appUserId,
        ]);
        await client.query(
          "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id) VALUES($1,$2,'assessment.released','recommendation',$3)",
          [r.school_id, req.actor.appUserId, r.id],
        );
      });
      res.json({ released: true });
    },
  );
  router.post("/", async (req, res) => {
    const { mode, sourceSessionId, sectionId, rows } = req.body || {};
    if (
      mode !== "preview" &&
      (!Array.isArray(rows) ||
        !rows.length ||
        rows.some((row) => !row || !/^\d+$/.test(row.id) || !/^\d+$/.test(row.outcomeId)))
    )
      throw new AppError(400, "INVALID_ROWS", "Select students with released outcomes.");
    if (
      !["preview", "approve", "execute"].includes(mode) ||
      !/^\d+$/.test(sourceSessionId) ||
      !/^\d+$/.test(sectionId) ||
      (!Array.isArray(rows) && mode !== "preview") ||
      (rows && (!Array.isArray(rows) || rows.length > 100))
    )
      throw new AppError(400, "INVALID_BATCH", "Choose sessions and up to 100 students.");
    const school = req.actor.schoolId,
      actor = req.actor.appUserId;
    const destination = (
      await query(
        "SELECT s.*,a.start_date::text,a.status FROM sections s JOIN academic_sessions a ON a.id=s.academic_session_id WHERE s.school_id=$1 AND s.id=$2",
        [school, sectionId],
      )
    ).rows[0];
    if (!destination) throw conflict("Choose a destination in this school.");
    const grants = await query(
      "SELECT action FROM session_action_grants WHERE school_id=$1 AND user_id=$2 AND session_id=$3",
      [school, actor, destination.academic_session_id],
    );
    const canApprove =
      req.actor.roles.includes("principal") && grants.rows.some((g) => g.action === "progression.approve");
    const canExecute = grants.rows.some((g) => g.action === "progression.execute");
    if (!canApprove && !canExecute)
      throw new AppError(
        403,
        "ACTION_REQUIRED",
        "Ask the administrator for destination session progression permission.",
      );
    const candidates = await query(
      `SELECT e.id,s.id AS student_id,s.admission_number,s.full_name,c.name AS class,r.name AS section,
      o.id AS outcome_id,o.version,o.decision,existing.id AS existing_id,existing.section_id AS existing_section,
      d.destination_id,d.approved_by,d.outcome_id AS reviewed_outcome,d.section_id AS reviewed_section,
      coalesce(cap.enrolled,0) AS occupied,e.class_id
      FROM student_enrolments e JOIN students s ON s.id=e.student_id JOIN academic_sessions a ON a.id=e.academic_session_id
      JOIN classes c ON c.id=e.class_id JOIN sections r ON r.id=e.section_id
      LEFT JOIN LATERAL(SELECT * FROM released_progression_outcomes WHERE enrolment_id=e.id ORDER BY version DESC LIMIT 1)o ON true
      LEFT JOIN student_enrolments existing ON existing.student_id=e.student_id AND existing.academic_session_id=$4
      LEFT JOIN progression_decisions d ON d.source_id=e.id AND d.session_id=$4
      LEFT JOIN section_occupancy cap ON cap.section_id=$5
      WHERE e.school_id=$1 AND e.academic_session_id=$2 AND a.end_date<$3 AND e.status<>'withdrawn' AND e.id>$6
      ORDER BY e.id LIMIT 100`,
      [
        school,
        sourceSessionId,
        destination.start_date,
        destination.academic_session_id,
        sectionId,
        /^\d+$/.test(req.body.afterId) ? req.body.afterId : 0,
      ],
    );
    if (mode === "preview") {
      res.json({
        canApprove,
        canExecute,
        separateApproval: (await servicePolicy({ query }, school)).separate_promotion_approval,
        capacity: destination.capacity,
        occupied: candidates.rows[0]?.occupied || 0,
        rows: candidates.rows.map((row) => ({
          ...row,
          conflict: row.destination_id
            ? "Completed"
            : destination.status === "closed"
              ? "Destination session closed"
              : row.existing_id
                ? "Already enrolled"
                : !row.outcome_id
                  ? "Awaiting released outcome"
                  : (row.decision === "retain") !== (row.class_id === destination.class_id)
                    ? "Destination class conflicts with decision"
                    : destination.capacity !== null && row.occupied >= destination.capacity
                      ? "No seats available"
                      : null,
        })),
      });
      return;
    }
    const action = mode === "approve" ? "progression.approve" : "progression.execute";
    if (mode === "approve" && !req.actor.roles.includes("principal"))
      throw new AppError(403, "PRINCIPAL_REQUIRED", "Principal approval is required.");
    if ((mode === "approve" && !canApprove) || (mode === "execute" && !canExecute))
      throw new AppError(403, "ACTION_REQUIRED", "Destination session permission is required.");
    const results = [];
    for (const item of rows) {
      try {
        const result = await withTransaction(async (client) => {
          const permitted = await client.query(
            "SELECT 1 FROM session_action_grants WHERE school_id=$1 AND user_id=$2 AND session_id=$3 AND action=$4 FOR SHARE",
            [school, actor, destination.academic_session_id, action],
          );
          if (!permitted.rowCount)
            throw new AppError(403, "ACTION_REQUIRED", "Destination-session permission is required.");
          const e = (
            await client.query(
              `SELECT e.*,a.end_date::text FROM student_enrolments e JOIN academic_sessions a ON a.id=e.academic_session_id
            WHERE e.school_id=$1 AND e.id=$2 AND e.academic_session_id=$3 FOR UPDATE OF e`,
              [school, item.id, sourceSessionId],
            )
          ).rows[0];
          if (!e || e.status === "withdrawn" || e.end_date >= destination.start_date)
            throw conflict("Source enrolment or destination dates changed.");
          const d = (
            await client.query(
              "SELECT * FROM progression_decisions WHERE school_id=$1 AND source_id=$2 AND session_id=$3",
              [school, e.id, destination.academic_session_id],
            )
          ).rows[0];
          if (d?.destination_id) {
            if (d.section_id !== String(sectionId) || d.outcome_id !== String(item.outcomeId))
              throw conflict("A different move already completed.");
            return { enrolmentId: d.destination_id };
          }
          const section = (
            await client.query(
              "SELECT s.capacity,a.status,a.start_date::text FROM sections s JOIN academic_sessions a ON a.id=s.academic_session_id WHERE s.school_id=$1 AND s.id=$2 AND s.academic_session_id=$3 FOR UPDATE OF s FOR SHARE OF a",
              [school, sectionId, destination.academic_session_id],
            )
          ).rows[0];
          if (!section || section.status === "closed" || section.start_date <= e.end_date)
            throw conflict("Destination session unavailable.");
          const evidence = (
            await client.query(
              "SELECT * FROM released_progression_outcomes WHERE school_id=$1 AND enrolment_id=$2 ORDER BY version DESC LIMIT 1",
              [school, e.id],
            )
          ).rows[0];
          if (!evidence || evidence.id !== String(item.outcomeId))
            throw conflict("Refresh the released outcome.");
          if ((evidence.decision === "retain") !== (e.class_id === destination.class_id))
            throw conflict("Choose the class appropriate to the released decision.");
          const occupied =
            (
              await client.query(
                "SELECT enrolled FROM section_occupancy WHERE school_id=$1 AND section_id=$2",
                [school, sectionId],
              )
            ).rows[0]?.enrolled || 0;
          if (section.capacity !== null && occupied >= section.capacity)
            throw conflict("Destination section is full.");
          if (mode === "approve") {
            await client.query(
              `INSERT INTO progression_decisions(school_id,source_id,session_id,outcome_id,section_id,decision,approved_by)
              VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(school_id,source_id,session_id) DO UPDATE SET
              outcome_id=excluded.outcome_id,section_id=excluded.section_id,decision=excluded.decision,approved_by=excluded.approved_by`,
              [
                school,
                e.id,
                destination.academic_session_id,
                evidence.id,
                sectionId,
                evidence.decision,
                actor,
              ],
            );
            await client.query(
              "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id,metadata) VALUES($1,$2,'progression.approved','enrolment',$3,$4)",
              [school, actor, e.id, JSON.stringify({ sectionId, outcomeId: evidence.id })],
            );
            return { approved: true };
          }
          const policy = await servicePolicy(client, school);
          if (policy.separate_promotion_approval && d?.approved_by) {
            const valid = await client.query(
              "SELECT 1 FROM session_action_grants g JOIN app_users u ON u.id=g.user_id JOIN role_grants r ON r.app_user_id=u.id AND r.school_id=g.school_id WHERE g.school_id=$1 AND g.session_id=$2 AND g.user_id=$3 AND g.action='progression.approve' AND r.role='principal' AND u.is_active",
              [school, destination.academic_session_id, d.approved_by],
            );
            if (!valid.rowCount) throw conflict("Principal approval must be renewed.");
          }
          if (
            policy.separate_promotion_approval &&
            (!d?.approved_by ||
              d.approved_by === actor ||
              d.outcome_id !== evidence.id ||
              d.section_id !== String(sectionId))
          )
            throw conflict("Separate Principal approval is required for this selection.");
          const inserted = await client.query(
            `INSERT INTO student_enrolments(school_id,student_id,academic_session_id,class_id,section_id)
            VALUES($1,$2,$3,$4,$5) ON CONFLICT(school_id,student_id,academic_session_id) DO NOTHING RETURNING id`,
            [school, e.student_id, destination.academic_session_id, destination.class_id, sectionId],
          );
          if (!inserted.rowCount) throw conflict("The student already has an enrolment in this session.");
          const enrolmentId = inserted.rows[0].id;
          await client.query(
            `INSERT INTO student_placements(school_id,enrolment_id,session_id,class_id,section_id,starts_on,reason,actor_id)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              school,
              enrolmentId,
              destination.academic_session_id,
              destination.class_id,
              sectionId,
              section.start_date,
              evidence.decision,
              actor,
            ],
          );
          await syncOpenSectionPlacement(client, {
            schoolId: school,
            enrolmentId,
            academicSessionId: destination.academic_session_id,
            classId: destination.class_id,
            sectionId,
            effectiveFrom: section.start_date,
          });
          await client.query(
            `INSERT INTO progression_decisions(school_id,source_id,session_id,outcome_id,section_id,decision,executed_by,destination_id)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(school_id,source_id,session_id) DO UPDATE SET
            outcome_id=excluded.outcome_id,section_id=excluded.section_id,decision=excluded.decision,executed_by=excluded.executed_by,destination_id=excluded.destination_id`,
            [
              school,
              e.id,
              destination.academic_session_id,
              evidence.id,
              sectionId,
              evidence.decision,
              actor,
              enrolmentId,
            ],
          );
          await client.query(
            "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id,metadata) VALUES($1,$2,'progression.executed','enrolment',$3,$4)",
            [school, actor, e.id, JSON.stringify({ enrolmentId, outcomeId: evidence.id })],
          );
          return { enrolmentId };
        });
        results.push({ id: item.id, ...result });
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        results.push({ id: item.id, error: error.message });
      }
    }
    res.json({ rows: results });
  });
  return router;
}
