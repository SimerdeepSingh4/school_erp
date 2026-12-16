import { Router } from "express";
import { query } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

// All dashboard reads start with the verified subject and the current dated placement.
const currentStudent = `SELECT s.id, s.full_name AS "fullName", s.admission_number AS "admissionNumber",
    s.school_id, k.name AS school, e.id AS enrolment_id, p.session_id, a.name AS session,
    c.name AS class, r.name AS section, a.start_date, a.end_date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date AS today
  FROM student_access link
  JOIN students s ON s.school_id=link.school_id AND s.id=link.student_id
  JOIN schools k ON k.id=s.school_id
  JOIN student_enrolments e ON e.school_id=s.school_id AND e.student_id=s.id AND e.status='active'
  JOIN student_placements p ON p.school_id=e.school_id AND p.enrolment_id=e.id
  JOIN academic_sessions a ON a.school_id=p.school_id AND a.id=p.session_id
  JOIN classes c ON c.school_id=p.school_id AND c.id=p.class_id
  JOIN sections r ON r.school_id=p.school_id AND r.id=p.section_id
  WHERE link.auth_subject=$1 AND link.activated_at IS NOT NULL AND link.revoked_at IS NULL
    AND (now() AT TIME ZONE 'Asia/Kolkata')::date BETWEEN a.start_date AND a.end_date
    AND a.status<>'closed' AND p.starts_on<=(now() AT TIME ZONE 'Asia/Kolkata')::date
    AND (p.ends_before IS NULL OR p.ends_before>(now() AT TIME ZONE 'Asia/Kolkata')::date)
  ORDER BY a.is_current DESC, a.start_date DESC, p.starts_on DESC, p.id DESC LIMIT 1`;

const profile = `id, "fullName", "admissionNumber", school, session, class, section`;

const dashboard = `WITH me AS (${currentStudent}), placements AS (
    SELECT p.* FROM me JOIN student_placements p ON p.school_id=me.school_id
      AND p.enrolment_id=me.enrolment_id AND p.session_id=me.session_id
  )
  SELECT ${profile}, today::text,
    ARRAY(SELECT row_to_json(day) FROM (
      SELECT reg.school_date::text AS date, m.mark
      FROM placements p JOIN class_registers reg ON reg.school_id=p.school_id AND reg.session_id=p.session_id
        AND reg.class_id=p.class_id AND reg.section_id=p.section_id AND reg.school_date>=p.starts_on
        AND (p.ends_before IS NULL OR reg.school_date<p.ends_before)
      LEFT JOIN attendance_marks m ON m.register_id=reg.id AND m.placement_id=p.id
      WHERE reg.revision>0 AND reg.school_date BETWEEN me.start_date AND me.today
      ORDER BY reg.school_date DESC LIMIT 10
    ) day) AS attendance,
    ARRAY(SELECT row_to_json(period) FROM (
      SELECT ev.id::text AS id, ev.event_date::text AS date, ev.title, to_char(ev.starts_at,'HH24:MI') AS "startsAt",
        to_char(ev.ends_at,'HH24:MI') AS "endsAt", rm.name AS room
      FROM placements p JOIN school_calendar_events ev ON ev.school_id=p.school_id AND ev.session_id=p.session_id
        AND ev.section_id=p.section_id AND ev.event_date>=p.starts_on
        AND (p.ends_before IS NULL OR ev.event_date<p.ends_before)
      LEFT JOIN rooms rm ON rm.school_id=ev.school_id AND rm.id=ev.room_id
      WHERE ev.kind='period' AND ev.event_date BETWEEN me.today AND least(me.today+6,me.end_date)
      ORDER BY ev.event_date,ev.starts_at,ev.id
    ) period) AS timetable,
    ARRAY(SELECT row_to_json(notice) FROM (
      SELECT ev.id::text AS id,ev.title,ev.event_date::text AS date FROM school_calendar_events ev
      WHERE ev.school_id=me.school_id AND ev.session_id=me.session_id AND ev.kind='notice'
        AND ev.visible_to_students AND ev.section_id IS NULL AND ev.event_date BETWEEN me.start_date AND me.today
      ORDER BY ev.event_date DESC,ev.id DESC LIMIT 10
    ) notice) AS notices
  FROM me`;

export function studentDashboardRouter({ identityAuth }) {
  const router = Router();
  router.use(identityAuth);
  async function readStudent(sql, subject) {
    const { rows } = await query(sql, [subject]);
    if (!rows.length) throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "An activated student account with a current placement is required.");
    return rows[0];
  }
  router.get("/me", async (req, res) => {
    const user = await readStudent(`SELECT ${profile} FROM (${currentStudent}) me`, req.identity.subject);
    res.set("Cache-Control", "no-store").json({ user });
  });
  router.get("/dashboard", async (req, res) => {
    const { attendance, timetable, notices, today, ...student } = await readStudent(dashboard, req.identity.subject);
    // Replace null with student-visible exam releases when assessment is merged.
    res.set("Cache-Control", "no-store").json({ student, today, attendance, timetable, notices, results: null });
  });
  return router;
}
