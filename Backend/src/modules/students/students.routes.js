import { syncCloseSectionPlacement, syncOpenSectionPlacement } from "./placementSync.js";
import { requireAction } from "../../middleware/departmentAccess.js";
import { Router } from "express";
import { query, withTransaction } from "../../db/client.js";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import { validDate } from "../admissions/admissions.review.js";

const directory = `SELECT s.id AS "studentId",s.full_name AS name,s.admission_number AS "admissionNumber",
  e.id AS "enrolmentId",e.status,p.id AS "placementId",a.name AS session,c.name AS class,r.name AS section,
  a.id AS "sessionId",p.starts_on::text AS "startsOn",p.ends_before::text AS "endsBefore",p.reason,p.ended_reason AS "endReason"
  FROM students s JOIN student_enrolments e ON e.school_id=s.school_id AND e.student_id=s.id
  JOIN student_placements p ON p.school_id=e.school_id AND p.enrolment_id=e.id
  JOIN academic_sessions a ON a.id=p.session_id JOIN classes c ON c.id=p.class_id JOIN sections r ON r.id=p.section_id`;

export function createStudentsRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole("admin", "registrar", "principal"));
  router.get("/", async (req, res) => {
    const { studentId } = req.query;
    if (studentId !== undefined && (typeof studentId !== "string" || !/^[1-9]\d{0,17}$/.test(studentId)))
      throw new AppError(400, "INVALID_ID", "Invalid student ID.");
    const term = String(req.query.q || "")
      .trim()
      .slice(0, 120);
    const result = await query(
      `SELECT * FROM (SELECT DISTINCT ON (s.id) s.id AS sort_id,s.id AS "studentId",
      s.full_name AS name,s.admission_number AS "admissionNumber",e.status,a.name AS session,
      c.name AS class,r.name AS section,p.id AS "placementId",a.id AS "sessionId"
      FROM students s JOIN student_enrolments e ON e.student_id=s.id JOIN student_placements p ON p.enrolment_id=e.id
      JOIN academic_sessions a ON a.id=p.session_id JOIN classes c ON c.id=p.class_id JOIN sections r ON r.id=p.section_id
      WHERE s.school_id=$1 AND ($3::bigint IS NULL OR s.id=$3)
        AND (strpos(lower(s.full_name),lower($2))>0 OR strpos(lower(s.admission_number),lower($2))>0)
      ORDER BY s.id,p.starts_on DESC,p.id DESC) records ORDER BY name,sort_id LIMIT 100`,
      [req.actor.schoolId, term, studentId ?? null],
    );
    res.json({ students: result.rows });
  });
  router.param("id", (req, res, next, id) => {
    if (!/^[1-9]\d{0,17}$/.test(id)) throw new AppError(400, "INVALID_ID", "Invalid student ID.");
    next();
  });
  router.get("/:id/history", async (req, res) => {
    const result = await query(
      directory + " WHERE s.school_id=$1 AND s.id=$2 ORDER BY p.starts_on DESC,p.id DESC",
      [req.actor.schoolId, req.params.id],
    );
    res.json({ placements: result.rows });
  });
  router.post("/import-preview", requireRole("registrar"), requireAction("students.import_preview"), async (req, res) => {
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || rows.length > 500)
      throw new AppError(400, "INVALID_IMPORT", "Provide up to 500 rows.");
    const seen = new Set();
    const results = [];
    for (const row of rows) {
      const number = String(row?.admissionNumber || "").trim();
      const name = String(row?.name || "").trim();
      const issues = [];
      if (!number || seen.has(number)) issues.push("Missing or repeated admission number");
      seen.add(number);
      if (!name) issues.push("Missing name");
      const matches = await query(
        "SELECT admission_number FROM students WHERE school_id=$1 AND (admission_number=$2 OR lower(full_name)=lower($3)) LIMIT 3",
        [req.actor.schoolId, number, name],
      );
      if (matches.rows.some((s) => s.admission_number !== number)) issues.push("Name needs identity review");
      if (matches.rows.some((s) => s.admission_number === number)) issues.push("Existing admission number");
      const section = await query(
        "SELECT 1 FROM sections WHERE school_id=$1 AND id::text=$2 AND academic_session_id::text=$3",
        [req.actor.schoolId, row?.sectionId, row?.sessionId],
      );
      if (!section.rowCount) issues.push("Invalid section for session");
      results.push({ admissionNumber: number, issues });
    }
    res.json({ rows: results });
  });
  router.post("/:id/placement", async (req, res) => {
    const { kind, date, reason, placementId, sectionId } = req.body || {};
    if (!["transfer", "withdraw"].includes(kind)) {
      throw new AppError(400, "INVALID_PLACEMENT", "Select a placement, effective date and reason.");
    }
    if (kind === "transfer") {
      if (!req.actor.roles.some((role) => ["admin", "registrar"].includes(role))) {
        throw new AppError(403, "FORBIDDEN", "You do not have permission to perform this action.");
      }
      if (req.actor.limits.includes("students.transfer")) {
        throw new AppError(403, "ACTION_RESTRICTED", "Your school has restricted this action.");
      }
    } else {
      if (!req.actor.roles.includes("registrar")) {
        throw new AppError(403, "FORBIDDEN", "You do not have permission to perform this action.");
      }
      if (req.actor.limits.includes("students.withdraw")) {
        throw new AppError(403, "ACTION_RESTRICTED", "Your school has restricted this action.");
      }
    }
    if (
      !validDate(date) ||
      typeof reason !== "string" ||
      !reason.trim() ||
      !/^\d+$/.test(placementId)
    ) {
      throw new AppError(400, "INVALID_PLACEMENT", "Select a placement, effective date and reason.");
    }
    const school = req.actor.schoolId;
    await withTransaction(async (client) => {
      const p = (
        await client.query(
          `SELECT p.*,a.start_date::text,a.end_date::text,(now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today
        FROM student_placements p JOIN student_enrolments e ON e.id=p.enrolment_id JOIN academic_sessions a ON a.id=p.session_id
        WHERE p.school_id=$1 AND e.student_id=$2 AND p.id=$3 AND p.ends_before IS NULL AND a.status<>'closed'
        FOR UPDATE OF p,e FOR SHARE OF a`,
          [school, req.params.id, placementId],
        )
      ).rows[0];
      if (!p) throw new AppError(409, "PLACEMENT_CHANGED", "Refresh the student’s current placement.");
      if (date < p.start_date || date > p.end_date || date > p.today)
        throw new AppError(400, "INVALID_DATE", "Choose an effective date within the session through today.");
      const marked = await client.query(
        `SELECT 1 FROM attendance_marks m JOIN class_registers r ON r.id=m.register_id
        WHERE m.placement_id=$1 AND r.school_date>=$2
        UNION ALL
        SELECT 1 FROM attendance_records rec JOIN attendance_registers ar ON ar.id=rec.register_id
        WHERE rec.school_id=$3 AND rec.enrolment_id=$4 AND ar.attendance_date>=$2
        LIMIT 1`,
        [placementId, date, school, p.enrolment_id],
      );
      if (marked.rowCount)
        throw new AppError(
          409,
          "ATTENDANCE_EXISTS",
          "Choose a date after the last recorded attendance mark.",
        );
      const updated = await client.query(
        "UPDATE student_placements SET ends_before=$3,ended_reason=$4 WHERE id=$1 AND school_id=$2 AND starts_on<=$3 RETURNING id",
        [placementId, school, date, reason],
      );
      if (!updated.rowCount) throw new AppError(409, "INVALID_DATE", "The change precedes this placement.");
      await syncCloseSectionPlacement(client, {
        schoolId: school,
        enrolmentId: p.enrolment_id,
        effectiveTo: date,
        withdrawn: kind === "withdraw",
      });
      if (kind === "transfer") {
        if (!/^\d+$/.test(sectionId) || String(sectionId) === String(p.section_id))
          throw new AppError(400, "INVALID_SECTION", "Choose another section.");
        const target = (
          await client.query(
            "SELECT id,class_id,capacity FROM sections WHERE school_id=$1 AND academic_session_id=$2 AND id=$3 FOR UPDATE",
            [school, p.session_id, sectionId],
          )
        ).rows[0];
        if (!target) throw new AppError(409, "INVALID_SECTION", "Select a section in the same session.");
        const seats =
          (
            await client.query(
              "SELECT enrolled FROM section_occupancy WHERE section_id=$1 AND school_id=$2",
              [sectionId, school],
            )
          ).rows[0]?.enrolled || 0;
        if (target.capacity !== null && seats >= target.capacity)
          throw new AppError(409, "SECTION_FULL", "The destination is full.");
        await client.query(
          `INSERT INTO student_placements(school_id,enrolment_id,session_id,class_id,section_id,starts_on,reason,actor_id)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            school,
            p.enrolment_id,
            p.session_id,
            target.class_id,
            sectionId,
            date,
            reason,
            req.actor.appUserId,
          ],
        );
        await syncOpenSectionPlacement(client, {
          schoolId: school,
          enrolmentId: p.enrolment_id,
          academicSessionId: p.session_id,
          classId: target.class_id,
          sectionId,
          effectiveFrom: date,
        });
        await client.query(
          "UPDATE student_enrolments SET class_id=$2,section_id=$3,updated_at=now() WHERE school_id=$4 AND id=$1",
          [p.enrolment_id, target.class_id, sectionId, school],
        );
      } else
        await client.query(
          "UPDATE student_enrolments SET status='withdrawn',updated_at=now() WHERE id=$1 AND school_id=$2",
          [p.enrolment_id, school],
        );
      await client.query(
        `INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id,metadata)
        VALUES($1,$2,$3,'student',$4,$5)`,
        [
          school,
          req.actor.appUserId,
          "student." + kind,
          req.params.id,
          JSON.stringify({ date, reason, placementId, sectionId }),
        ],
      );
    });
    res.json({ saved: true });
  });
  return router;
}

export async function roster(req, res) {
  const { academicSessionId, date } = req.query;
  if (!validDate(date) || !/^\d+$/.test(academicSessionId) || !/^\d+$/.test(req.params.sectionId))
    throw new AppError(400, "INVALID_ROSTER", "Choose a section, session and date.");
  const result = await query(
    `SELECT a.id AS session_id,a.name AS session,s.id AS section_id,s.name AS section,s.class_id,c.name AS class_name,coalesce(reg.revision,0) AS revision,
    COALESCE((SELECT json_agg(json_build_object('placementId',p.id::text,'enrolmentId',e.id::text,'studentId',st.id::text,
      'displayName',st.full_name,'admissionNumber',st.admission_number,'mark',m.mark) ORDER BY st.full_name,st.id)
      FROM student_placements p JOIN student_enrolments e ON e.id=p.enrolment_id JOIN students st ON st.id=e.student_id
      LEFT JOIN attendance_marks m ON m.placement_id=p.id AND m.register_id=reg.id
      WHERE p.school_id=s.school_id AND p.section_id=s.id AND p.starts_on<=$5 AND (p.ends_before IS NULL OR p.ends_before>$5)),'[]') AS students
    FROM sections s JOIN academic_sessions a ON a.id=s.academic_session_id JOIN classes c ON c.id=s.class_id AND c.school_id=s.school_id LEFT JOIN class_registers reg ON reg.section_id=s.id AND reg.school_date=$5 WHERE s.school_id=$1 AND s.id=$2 AND a.id=$3
    AND $5::date BETWEEN a.start_date AND a.end_date AND (
      EXISTS (SELECT 1 FROM teacher_assignments t JOIN staff_identities si ON si.id=t.staff_identity_id
        WHERE t.school_id=s.school_id AND t.section_id=s.id AND t.academic_session_id=a.id AND t.is_active AND si.is_active AND si.app_user_id=$4
        AND (t.starts_on IS NULL OR t.starts_on<=$5) AND (t.ends_on IS NULL OR t.ends_on>=$5))
      OR EXISTS (SELECT 1 FROM teacher_substitutions ts JOIN timetable_entries te ON te.school_id=ts.school_id AND te.id=ts.timetable_entry_id
        JOIN staff_identities si ON si.school_id=ts.school_id AND si.id=ts.substitute_staff_identity_id
        WHERE ts.school_id=s.school_id AND te.section_id=s.id AND te.academic_session_id=a.id AND te.is_active
        AND ts.substitution_date=$5 AND ts.status='approved' AND si.is_active AND si.app_user_id=$4)
    )`,
    [req.actor.schoolId, req.params.sectionId, academicSessionId, req.actor.appUserId, date],
  );
  const row = result.rows[0];
  if (!row) throw new AppError(403, "ROSTER_DENIED", "No effective assignment for this section and date.");
  res.json({
    date,
    revision: row.revision,
    session: { id: row.session_id, name: row.session },
    section: {
      id: row.section_id,
      name: row.section,
      classId: row.class_id,
      className: row.class_name,
      academicSessionId: row.session_id,
      schoolId: req.actor.schoolId,
    },
    students: row.students,
  });
}
