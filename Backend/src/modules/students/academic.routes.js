import { Router } from "express";
import { createHash } from "node:crypto";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";
import { requireRole } from "../../middleware/auth.js";
import { validDate } from "../admissions/admissions.review.js";

export function academicRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  const admin = requireRole("admin"),
    teacher = requireRole("teacher");
  router.get("/calendar", requireRole("admin", "principal", "teacher"), async (req, res) => {
    const rows = await query(
      `SELECT e.id,e.title,e.kind,e.visible_to_students,e.event_date::text,e.starts_at,e.ends_at,s.name AS section,u.full_name AS teacher,room.name AS room
      FROM school_calendar_events e LEFT JOIN sections s ON s.id=e.section_id
      LEFT JOIN staff_identities si ON si.id=e.teacher_id LEFT JOIN app_users u ON u.id=si.app_user_id
      LEFT JOIN rooms room ON room.id=e.room_id
      WHERE e.school_id=$1 AND e.session_id::text=$2 AND ($3::boolean OR e.kind='notice' OR
        (u.id=$4 AND si.is_active AND EXISTS (SELECT 1 FROM teacher_assignments t WHERE t.staff_identity_id=e.teacher_id AND t.section_id=e.section_id
        AND t.is_active AND e.event_date BETWEEN coalesce(t.starts_on,e.event_date) AND coalesce(t.ends_on,e.event_date))))
      ORDER BY e.event_date,e.starts_at,e.id`,
      [
        req.actor.schoolId,
        req.query.sessionId,
        req.actor.roles.some((role) => ["admin", "principal"].includes(role)),
        req.actor.appUserId,
      ],
    );
    res.json({ events: rows.rows });
  });
  router.post("/calendar", admin, async (req, res) => {
    const { sessionId, title, date, kind, startsAt, endsAt, sectionId, teacherId, roomId } = req.body || {};
    if (
      !validDate(date) ||
      typeof title !== "string" ||
      !title.trim() ||
      title.length > 160 ||
      !["period", "event", "notice"].includes(kind)
    )
      throw new AppError(400, "INVALID_EVENT", "Enter a title, event type and valid date.");
    if (
      kind === "period" &&
      (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startsAt) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(endsAt) ||
        endsAt <= startsAt)
    )
      throw new AppError(400, "INVALID_PERIOD", "Choose a start and end time.");
    await withTransaction(async (client) => {
      const sess = await client.query(
        "SELECT id FROM academic_sessions WHERE school_id=$1 AND id=$2 AND $3::date BETWEEN start_date AND end_date AND status<>'closed' FOR SHARE",
        [req.actor.schoolId, sessionId, date],
      );
      if (!sess.rowCount)
        throw new AppError(409, "INVALID_SESSION", "Event date must be within a writable session.");
      if (kind === "period") {
        const section = await client.query(
          "SELECT id FROM sections WHERE school_id=$1 AND academic_session_id=$2 AND id=$3 FOR UPDATE",
          [req.actor.schoolId, sessionId, sectionId || null],
        );
        if (!section.rowCount) throw new AppError(400, "INVALID_SECTION", "Choose a section in the session.");
        if (teacherId) {
          const staff = await client.query(
            `SELECT si.id FROM staff_identities si JOIN teacher_assignments t ON t.staff_identity_id=si.id
            JOIN app_users u ON u.id=si.app_user_id JOIN role_grants g ON g.app_user_id=u.id AND g.school_id=u.school_id AND g.role='teacher'
            WHERE si.school_id=$1 AND si.id=$2 AND t.section_id=$3 AND si.is_active AND t.is_active AND u.is_active
            AND (t.starts_on IS NULL OR t.starts_on<=$4) AND (t.ends_on IS NULL OR t.ends_on>=$4) FOR UPDATE OF si`,
            [req.actor.schoolId, teacherId, sectionId, date],
          );
          if (!staff.rowCount)
            throw new AppError(
              409,
              "ASSIGNMENT_REQUIRED",
              "Choose a teacher assigned to this section on that date.",
            );
        }
        if (
          roomId &&
          !(
            await client.query("SELECT id FROM rooms WHERE school_id=$1 AND id=$2 FOR UPDATE", [
              req.actor.schoolId,
              roomId,
            ])
          ).rowCount
        )
          throw new AppError(409, "INVALID_ROOM", "Choose a room in the current school.");
        const overlaps = await client.query(
          "SELECT 1 FROM school_calendar_events WHERE (section_id=$1 OR teacher_id=$5 OR room_id=$6) AND event_date=$2 AND starts_at<$4 AND ends_at>$3 AND school_id=$7 AND kind='period'",
          [sectionId, date, startsAt, endsAt, teacherId || null, roomId || null, req.actor.schoolId],
        );
        if (overlaps.rowCount)
          throw new AppError(409, "OVERLAP", "The section, teacher or room is already booked at this time.");
      }
      await client.query(
        "INSERT INTO school_calendar_events(school_id,session_id,title,event_date,kind,starts_at,ends_at,section_id,teacher_id,room_id,visible_to_students) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          req.actor.schoolId,
          sessionId,
          title.trim(),
          date,
          kind,
          kind === "period" ? startsAt : null,
          kind === "period" ? endsAt : null,
          kind === "period" ? sectionId : null,
          kind === "period" ? teacherId || null : null,
          kind === "period" ? roomId || null : null,
          kind === "notice" && req.body.visibleToStudents === true,
        ],
      );
    });
    res.status(201).json({ saved: true });
  });
  router.delete("/calendar/:id", admin, async (req, res) => {
    const r = await query(
      "DELETE FROM school_calendar_events e USING academic_sessions a WHERE a.id=e.session_id AND a.status<>'closed' AND e.school_id=$1 AND e.id=$2",
      [req.actor.schoolId, req.params.id],
    );
    if (!r.rowCount) throw new AppError(409, "EVENT_UNAVAILABLE", "Event was removed or session is closed.");
    res.sendStatus(204);
  });
  router.get("/reports", requireRole("admin", "principal"), async (req, res) => {
    const { sessionId, date } = req.query;
    if (!validDate(date)) throw new AppError(400, "INVALID_DATE", "Choose a valid report date.");
    const result = await query(
      `SELECT c.name AS class,s.name AS section,r.revision,COUNT(p.id)::int AS eligible,
      COUNT(m.placement_id) FILTER(WHERE m.mark='present')::int AS present,
      COUNT(m.placement_id) FILTER(WHERE m.mark='absent')::int AS absent,
      COUNT(p.id) FILTER(WHERE m.mark IS NULL)::int AS unmarked
      FROM sections s JOIN classes c ON c.id=s.class_id LEFT JOIN class_registers r ON r.section_id=s.id AND r.school_date=$3
      LEFT JOIN student_placements p ON p.section_id=s.id AND p.starts_on<=$3 AND (p.ends_before IS NULL OR p.ends_before>$3)
      LEFT JOIN attendance_marks m ON m.register_id=r.id AND m.placement_id=p.id
      WHERE s.school_id=$1 AND s.academic_session_id=$2 GROUP BY s.id,c.name,s.name,r.revision ORDER BY c.name,s.name`,
      [req.actor.schoolId, sessionId, date],
    );
    res.json({ sections: result.rows });
  });
  router.post("/register", teacher, async (req, res) => {
    const { sectionId, sessionId, date, revision, operationId, marks, reason } = req.body || {};
    if (
      !validDate(date) ||
      !Number.isInteger(revision) ||
      !Array.isArray(marks) ||
      !marks.length ||
      marks.length > 1000 ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(operationId) ||
      marks.some((m) => !m || !/^\d+$/.test(m.placementId) || !["present", "absent"].includes(m.mark)) ||
      new Set(marks.map((m) => m.placementId)).size !== marks.length
    )
      throw new AppError(400, "INVALID_REGISTER", "Check date and attendance entries.");
    const school = req.actor.schoolId,
      actor = req.actor.appUserId;
    const result = await withTransaction(async (client) => {
      const assignment = await client.query(
        `SELECT t.class_id FROM teacher_assignments t JOIN staff_identities si ON si.id=t.staff_identity_id
        JOIN academic_sessions a ON a.id=t.academic_session_id WHERE t.school_id=$1 AND t.section_id=$2 AND a.id=$3 AND si.app_user_id=$4
        AND t.is_active AND si.is_active AND a.status<>'closed' AND $5::date BETWEEN a.start_date AND a.end_date
        AND $5::date<=(now() AT TIME ZONE 'Asia/Kolkata')::date AND (t.starts_on IS NULL OR t.starts_on<=$5)
        AND (t.ends_on IS NULL OR t.ends_on>=$5) LIMIT 1 FOR SHARE OF t,si,a`,
        [school, sectionId, sessionId, actor, date],
      );
      if (!assignment.rowCount)
        throw new AppError(403, "REGISTER_DENIED", "No effective teaching assignment for this date.");
      const reg = (
        await client.query(
          `INSERT INTO class_registers(school_id,session_id,class_id,section_id,school_date)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(school_id,session_id,section_id,school_date) DO UPDATE SET section_id=excluded.section_id RETURNING id,revision`,
          [school, sessionId, assignment.rows[0].class_id, sectionId, date],
        )
      ).rows[0];
      const hash = createHash("sha256")
        .update(JSON.stringify([actor, revision, marks, reason]))
        .digest("hex");
      const replay = (
        await client.query("SELECT * FROM register_operations WHERE register_id=$1 AND operation_id=$2", [
          reg.id,
          operationId,
        ])
      ).rows[0];
      if (replay) {
        if (replay.fingerprint !== hash) throw new AppError(409, "KEY_REUSED", "Operation changed.");
        return { revision: replay.revision };
      }
      if (revision !== reg.revision)
        throw new AppError(409, "STALE_REGISTER", "Reload the register to see recent changes.");
      if (revision && !String(reason || "").trim())
        throw new AppError(400, "REASON_REQUIRED", "Enter the reason for the correction.");
      for (const m of marks) {
        const placement = await client.query(
          "SELECT id FROM student_placements WHERE school_id=$1 AND section_id=$2 AND id=$3 AND starts_on<=$4 AND (ends_before IS NULL OR ends_before>$4) FOR SHARE",
          [school, sectionId, m.placementId, date],
        );
        if (!placement.rowCount)
          throw new AppError(403, "INELIGIBLE_STUDENT", "A student is outside this register.");
        const old = (
          await client.query("SELECT mark FROM attendance_marks WHERE register_id=$1 AND placement_id=$2", [
            reg.id,
            m.placementId,
          ])
        ).rows[0];
        await client.query(
          "INSERT INTO attendance_marks VALUES($1,$2,$3) ON CONFLICT(register_id,placement_id) DO UPDATE SET mark=excluded.mark",
          [reg.id, m.placementId, m.mark],
        );
        await client.query(
          "INSERT INTO audit_events(school_id,actor_user_id,action,target_type,target_id,metadata) VALUES($1,$2,'attendance.saved','register',$3,$4)",
          [
            school,
            actor,
            reg.id,
            JSON.stringify({ placementId: m.placementId, previous: old?.mark || null, mark: m.mark, reason }),
          ],
        );
      }
      await client.query("UPDATE class_registers SET revision=revision+1 WHERE id=$1", [reg.id]);
      await client.query("INSERT INTO register_operations VALUES($1,$2,$3,$4,$5)", [
        reg.id,
        operationId,
        actor,
        hash,
        revision + 1,
      ]);
      return { revision: revision + 1 };
    });
    res.json(result);
  });
  return router;
}
