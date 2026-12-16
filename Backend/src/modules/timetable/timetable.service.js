import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

const ID = /^[1-9]\d*$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function id(value, field) {
  const result = String(value ?? "");
  if (!ID.test(result)) throw new AppError(400, "VALIDATION_ERROR", `Valid ${field} is required.`);
  return result;
}

function day(value) {
  const result = Number(value);
  if (!Number.isInteger(result) || result < 1 || result > 7) {
    throw new AppError(400, "VALIDATION_ERROR", "Weekday must be an ISO weekday from 1 (Monday) through 7 (Sunday).");
  }
  return result;
}

function validDate(value, field = "date") {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must use YYYY-MM-DD format.`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be a valid calendar date.`);
  }
  return value;
}

function interval(start, end) {
  if (typeof start !== "string" || !TIME.test(start) || typeof end !== "string" || !TIME.test(end) || end <= start) {
    throw new AppError(400, "VALIDATION_ERROR", "Provide a valid same-day start and end time; the end must be later than the start.");
  }
}

export function validateTimetableEntry(payload) {
  const teacherAssignmentId = payload?.teacherAssignmentId ? id(payload.teacherAssignmentId, "teacherAssignmentId") : null;
  const assignmentScope = teacherAssignmentId ? null : {
    academicSessionId: id(payload?.academicSessionId, "academicSessionId"),
    classId: id(payload?.classId, "classId"),
    sectionId: id(payload?.sectionId, "sectionId"),
    subjectId: id(payload?.subjectId, "subjectId"),
    staffIdentityId: id(payload?.staffIdentityId, "staffIdentityId"),
  };
  const result = {
    teacherAssignmentId,
    assignmentScope,
    roomId: payload?.roomId == null || payload.roomId === "" ? null : id(payload.roomId, "roomId"),
    dayOfWeek: day(payload?.dayOfWeek),
    startsAt: payload?.startsAt,
    endsAt: payload?.endsAt,
  };
  interval(result.startsAt, result.endsAt);
  return result;
}

async function ensureTimetableAssignment(client, { schoolId, actorUserId, scope }) {
  const eligible = await client.query(
    `SELECT si.id
     FROM academic_sessions sess
     JOIN sections sec ON sec.school_id = sess.school_id AND sec.academic_session_id = sess.id
     JOIN class_subjects cs ON cs.school_id = sess.school_id AND cs.academic_session_id = sess.id
       AND cs.class_id = sec.class_id AND cs.subject_id = $5 AND cs.is_active
     JOIN staff_identities si ON si.school_id = sess.school_id AND si.id = $6 AND si.is_active
     JOIN app_users au ON au.school_id = si.school_id AND au.id = si.app_user_id AND au.is_active
     JOIN role_grants rg ON rg.school_id = au.school_id AND rg.app_user_id = au.id AND rg.role = 'teacher'
     WHERE sess.school_id = $1 AND sess.id = $2 AND sess.status <> 'closed'
       AND sec.class_id = $3 AND sec.id = $4
     FOR SHARE OF sess, sec, cs, si, au, rg`,
    [schoolId, scope.academicSessionId, scope.classId, scope.sectionId, scope.subjectId, scope.staffIdentityId],
  );
  if (!eligible.rowCount) {
    throw new AppError(409, "TIMETABLE_ASSIGNMENT_SCOPE_INVALID", "Choose an active teacher, a section in this class and session, and a subject configured for this class.");
  }
  const inserted = await client.query(
    `INSERT INTO teacher_assignments
       (school_id, staff_identity_id, academic_session_id, class_id, section_id, subject_id, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, TRUE)
     ON CONFLICT DO NOTHING
     RETURNING id::text AS id`,
    [schoolId, scope.staffIdentityId, scope.academicSessionId, scope.classId, scope.sectionId, scope.subjectId],
  );
  if (inserted.rowCount) {
    await client.query(
      `INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'teacher_assignment.created', 'teacher_assignment', $3, $4::jsonb)`,
      [schoolId, actorUserId, inserted.rows[0].id, JSON.stringify(scope)],
    );
    return inserted.rows[0].id;
  }
  const existing = await client.query(
    `SELECT id::text AS id FROM teacher_assignments
     WHERE school_id = $1 AND staff_identity_id = $2 AND academic_session_id = $3
       AND class_id = $4 AND section_id = $5 AND subject_id = $6 AND is_active
     FOR SHARE`,
    [schoolId, scope.staffIdentityId, scope.academicSessionId, scope.classId, scope.sectionId, scope.subjectId],
  );
  if (!existing.rowCount) throw new AppError(409, "TEACHER_ASSIGNMENT_CONFLICT", "The teacher assignment changed. Reload the timetable and try again.");
  return existing.rows[0].id;
}

function overlapError(resource) {
  return new AppError(409, "TIMETABLE_CONFLICT", `This time overlaps another timetable entry for the same ${resource}.`, [
    { field: resource, message: `Choose a time that does not overlap the existing ${resource} schedule.` },
  ]);
}

async function lockScheduleDay(client, schoolId, sessionId, weekday) {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
    [`timetable:${schoolId}:${sessionId}:${weekday}`],
  );
}

async function activeAssignment(client, schoolId, assignmentId, { lock = false } = {}) {
  const result = await client.query(
    `SELECT ta.id::text AS id, ta.academic_session_id::text AS "academicSessionId",
            ta.class_id::text AS "classId", ta.section_id::text AS "sectionId",
            ta.subject_id::text AS "subjectId", ta.staff_identity_id::text AS "staffIdentityId",
            sess.start_date::text AS "sessionStart", sess.end_date::text AS "sessionEnd",
            sess.status AS "sessionStatus", c.name AS "className", s.name AS "sectionName",
            sub.name AS "subjectName", si.is_active AS "staffActive", u.is_active AS "accountActive"
     FROM teacher_assignments ta
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
     JOIN classes c ON c.school_id = ta.school_id AND c.id = ta.class_id
     JOIN sections s ON s.school_id = ta.school_id AND s.academic_session_id = ta.academic_session_id
       AND s.class_id = ta.class_id AND s.id = ta.section_id
     JOIN subjects sub ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     WHERE ta.school_id = $1 AND ta.id = $2 AND ta.is_active = TRUE
     ${lock ? "FOR SHARE OF ta, si, u, rg" : ""}`,
    [schoolId, assignmentId],
  );
  if (!result.rowCount) throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "Active subject assignment not found in this school.");
  return result.rows[0];
}

async function assertRoom(client, schoolId, roomId) {
  if (roomId === null) return;
  const result = await client.query("SELECT 1 FROM rooms WHERE school_id = $1 AND id = $2", [schoolId, roomId]);
  if (!result.rowCount) throw new AppError(400, "INVALID_ROOM", "Select a room belonging to this school.");
}

async function validateEntryConflicts(client, { schoolId, assignment, roomId, weekday, startsAt, endsAt, excludeId }) {
  const conflicts = await client.query(
    `SELECT te.id::text AS id, te.staff_identity_id::text AS "staffIdentityId",
            te.section_id::text AS "sectionId", te.room_id::text AS "roomId"
     FROM timetable_entries te
     JOIN teacher_assignments ta ON ta.school_id = te.school_id AND ta.id = te.teacher_assignment_id AND ta.is_active
     WHERE te.school_id = $1 AND te.academic_session_id = $2 AND te.day_of_week = $3
       AND te.is_active AND ($4::bigint IS NULL OR te.id <> $4)
       AND te.starts_at < $6::time AND te.ends_at > $5::time
       AND (te.staff_identity_id = $7 OR te.section_id = $8 OR ($9::bigint IS NOT NULL AND te.room_id = $9))
     LIMIT 1`,
    [schoolId, assignment.academicSessionId, weekday, excludeId ?? null, startsAt, endsAt,
      assignment.staffIdentityId, assignment.sectionId, roomId],
  );
  if (conflicts.rowCount) {
    const conflict = conflicts.rows[0];
    if (conflict.staffIdentityId === assignment.staffIdentityId) throw overlapError("teacher");
    if (conflict.sectionId === assignment.sectionId) throw overlapError("section");
    throw overlapError("room");
  }
}

const ENTRY_SELECT = `te.id::text AS id, te.teacher_assignment_id::text AS "teacherAssignmentId",
  te.academic_session_id::text AS "academicSessionId", te.class_id::text AS "classId",
  te.section_id::text AS "sectionId", te.subject_id::text AS "subjectId",
  te.staff_identity_id::text AS "staffIdentityId", te.room_id::text AS "roomId",
  te.day_of_week AS "dayOfWeek", to_char(te.starts_at, 'HH24:MI') AS "startsAt",
  to_char(te.ends_at, 'HH24:MI') AS "endsAt", c.name AS "className", s.name AS "sectionName",
  sub.name AS "subjectName", room.name AS "roomName", u.full_name AS "teacherName"`;

const ENTRY_JOINS = `FROM timetable_entries te
  JOIN teacher_assignments ta ON ta.school_id = te.school_id AND ta.id = te.teacher_assignment_id
  JOIN classes c ON c.school_id = te.school_id AND c.id = te.class_id
  JOIN sections s ON s.school_id = te.school_id AND s.academic_session_id = te.academic_session_id
    AND s.class_id = te.class_id AND s.id = te.section_id
  JOIN subjects sub ON sub.school_id = te.school_id AND sub.id = te.subject_id
  JOIN staff_identities si ON si.school_id = te.school_id AND si.id = te.staff_identity_id
  JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
  LEFT JOIN rooms room ON room.school_id = te.school_id AND room.id = te.room_id`;

export async function listAdminTimetable({ schoolId, sessionId, classId, sectionId, staffIdentityId }) {
  const result = await query(
    `SELECT ${ENTRY_SELECT} ${ENTRY_JOINS}
     WHERE te.school_id = $1 AND te.is_active AND ta.is_active
       AND ($2::bigint IS NULL OR te.academic_session_id = $2)
       AND ($3::bigint IS NULL OR te.class_id = $3)
       AND ($4::bigint IS NULL OR te.section_id = $4)
       AND ($5::bigint IS NULL OR te.staff_identity_id = $5)
     ORDER BY te.academic_session_id DESC, te.day_of_week, te.starts_at, c.sort_order, s.sort_order`,
    [schoolId, sessionId || null, classId || null, sectionId || null, staffIdentityId || null],
  );
  return result.rows;
}

export async function saveAdminTimetableEntry({ schoolId, actorUserId, entryId, payload }) {
  const { teacherAssignmentId: assignmentId, assignmentScope, roomId, dayOfWeek: weekday, startsAt, endsAt } = validateTimetableEntry(payload);
  return withTransaction(async (client) => {
    const resolvedAssignmentId = assignmentId ?? await ensureTimetableAssignment(client, { schoolId, actorUserId, scope: assignmentScope });
    const assignment = await activeAssignment(client, schoolId, resolvedAssignmentId, { lock: true });
    if (assignment.sessionStatus === "closed") throw new AppError(409, "SESSION_CLOSED", "Timetable entries cannot be changed in a closed academic session.");
    await lockScheduleDay(client, schoolId, assignment.academicSessionId, weekday);
    await assertRoom(client, schoolId, roomId);
    const current = entryId
      ? await client.query("SELECT id::text AS id FROM timetable_entries WHERE school_id = $1 AND id = $2 AND is_active FOR UPDATE", [schoolId, id(entryId, "entryId")])
      : { rowCount: 0, rows: [] };
    if (entryId && !current.rowCount) throw new AppError(404, "TIMETABLE_ENTRY_NOT_FOUND", "Active timetable entry not found.");
    await validateEntryConflicts(client, { schoolId, assignment, roomId, weekday, startsAt, endsAt, excludeId: current.rows[0]?.id });
    const result = entryId
      ? await client.query(
          `UPDATE timetable_entries SET teacher_assignment_id = $1, academic_session_id = $2,
             class_id = $3, section_id = $4, subject_id = $5, staff_identity_id = $6, room_id = $7,
             day_of_week = $8, starts_at = $9::time, ends_at = $10::time, updated_by = $11, updated_at = NOW()
           WHERE school_id = $12 AND id = $13 AND is_active RETURNING id::text AS id`,
          [assignment.id, assignment.academicSessionId, assignment.classId, assignment.sectionId, assignment.subjectId,
            assignment.staffIdentityId, roomId, weekday, startsAt, endsAt, actorUserId, schoolId, current.rows[0].id],
        )
      : await client.query(
          `INSERT INTO timetable_entries
             (school_id, teacher_assignment_id, academic_session_id, class_id, section_id, subject_id,
              staff_identity_id, room_id, day_of_week, starts_at, ends_at, created_by, updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::time,$11::time,$12,$12)
           RETURNING id::text AS id`,
          [schoolId, assignment.id, assignment.academicSessionId, assignment.classId, assignment.sectionId,
            assignment.subjectId, assignment.staffIdentityId, roomId, weekday, startsAt, endsAt, actorUserId],
        );
    const saved = await client.query(
      `SELECT ${ENTRY_SELECT} ${ENTRY_JOINS}
       WHERE te.school_id = $1 AND te.id = $2`,
      [schoolId, result.rows[0].id],
    );
    return saved.rows[0];
  });
}

export async function removeAdminTimetableEntry({ schoolId, actorUserId, entryId }) {
  const cleanId = id(entryId, "entryId");
  return withTransaction(async (client) => {
    const row = await client.query(
      "SELECT academic_session_id::text AS session_id, day_of_week FROM timetable_entries WHERE school_id = $1 AND id = $2 AND is_active FOR UPDATE",
      [schoolId, cleanId],
    );
    if (!row.rowCount) throw new AppError(404, "TIMETABLE_ENTRY_NOT_FOUND", "Active timetable entry not found.");
    await lockScheduleDay(client, schoolId, row.rows[0].session_id, row.rows[0].day_of_week);
    await client.query(
      `UPDATE teacher_substitutions SET status = 'revoked', revoked_by = $1, revoked_at = NOW()
       WHERE school_id = $2 AND timetable_entry_id = $3 AND status = 'approved'`,
      [actorUserId, schoolId, cleanId],
    );
    await client.query("UPDATE timetable_entries SET is_active = FALSE, updated_by = $1, updated_at = NOW() WHERE school_id = $2 AND id = $3", [actorUserId, schoolId, cleanId]);
    return { id: cleanId, removed: true };
  });
}

export async function listAdminSubstitutions({ schoolId, sessionId }) {
  const result = await query(
    `SELECT ts.id::text AS id, ts.timetable_entry_id::text AS "timetableEntryId",
            ts.substitution_date::text AS "substitutionDate", to_char(ts.starts_at, 'HH24:MI') AS "startsAt",
            to_char(ts.ends_at, 'HH24:MI') AS "endsAt", ts.status,
            c.name AS "className", s.name AS "sectionName", sub.name AS "subjectName",
            original.full_name AS "originalTeacherName", replacement.full_name AS "substituteTeacherName"
     FROM teacher_substitutions ts
     JOIN timetable_entries te ON te.school_id = ts.school_id AND te.id = ts.timetable_entry_id
     JOIN classes c ON c.school_id = te.school_id AND c.id = te.class_id
     JOIN sections s ON s.school_id = te.school_id AND s.academic_session_id = te.academic_session_id AND s.id = te.section_id
     JOIN subjects sub ON sub.school_id = te.school_id AND sub.id = te.subject_id
     JOIN staff_identities original_staff ON original_staff.school_id = te.school_id AND original_staff.id = te.staff_identity_id
     JOIN app_users original ON original.school_id = original_staff.school_id AND original.id = original_staff.app_user_id
     JOIN staff_identities substitute_staff ON substitute_staff.school_id = ts.school_id AND substitute_staff.id = ts.substitute_staff_identity_id
     JOIN app_users replacement ON replacement.school_id = substitute_staff.school_id AND replacement.id = substitute_staff.app_user_id
     WHERE ts.school_id = $1 AND ($2::bigint IS NULL OR te.academic_session_id = $2)
     ORDER BY ts.substitution_date DESC, ts.starts_at`,
    [schoolId, sessionId || null],
  );
  return result.rows;
}

export async function createAdminSubstitution({ schoolId, actorUserId, timetableEntryId, substituteStaffIdentityId, date, startsAt, endsAt }) {
  const entryId = id(timetableEntryId, "timetableEntryId");
  const substituteId = id(substituteStaffIdentityId, "substituteStaffIdentityId");
  const substitutionDate = validDate(date, "date");
  interval(startsAt, endsAt);
  return withTransaction(async (client) => {
    const slot = await client.query(
      `SELECT te.academic_session_id::text AS "academicSessionId", te.staff_identity_id::text AS "originalStaffIdentityId",
              te.day_of_week AS "dayOfWeek", to_char(te.starts_at, 'HH24:MI') AS "entryStart",
              to_char(te.ends_at, 'HH24:MI') AS "entryEnd", sess.start_date::text AS "sessionStart", sess.end_date::text AS "sessionEnd",
              sess.status AS "sessionStatus", te.class_id::text AS "classId", te.section_id::text AS "sectionId"
       FROM timetable_entries te
       JOIN teacher_assignments ta ON ta.school_id = te.school_id AND ta.id = te.teacher_assignment_id AND ta.is_active
       JOIN academic_sessions sess ON sess.school_id = te.school_id AND sess.id = te.academic_session_id
       WHERE te.school_id = $1 AND te.id = $2 AND te.is_active FOR UPDATE OF te, ta`,
      [schoolId, entryId],
    );
    if (!slot.rowCount) throw new AppError(404, "TIMETABLE_ENTRY_NOT_FOUND", "Active timetable entry not found.");
    const entry = slot.rows[0];
    const weekday = new Date(`${substitutionDate}T00:00:00Z`).getUTCDay() || 7;
    if (entry.sessionStatus === "closed" || substitutionDate < entry.sessionStart || substitutionDate > entry.sessionEnd || weekday !== entry.dayOfWeek) {
      throw new AppError(400, "SUBSTITUTION_DATE_INVALID", "Substitution date must match this timetable weekday and fall within its open academic session.");
    }
    if (startsAt < entry.entryStart || endsAt > entry.entryEnd) {
      throw new AppError(400, "SUBSTITUTION_INTERVAL_INVALID", "Substitution times must remain within the scheduled timetable entry.");
    }
    if (substituteId === entry.originalStaffIdentityId) throw new AppError(400, "SUBSTITUTE_MUST_DIFFER", "Choose a different teacher for substitution.");
    await lockScheduleDay(client, schoolId, entry.academicSessionId, weekday);
    const substitute = await client.query(
      `SELECT si.id FROM staff_identities si
       JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
       JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
       WHERE si.school_id = $1 AND si.id = $2 AND si.is_active FOR SHARE OF si, u, rg`,
      [schoolId, substituteId],
    );
    if (!substitute.rowCount) throw new AppError(400, "INVALID_SUBSTITUTE", "Choose an active teacher account in this school.");
    const assignedConflict = await client.query(
      `SELECT 1 FROM timetable_entries te
       JOIN teacher_assignments ta ON ta.school_id = te.school_id AND ta.id = te.teacher_assignment_id AND ta.is_active
       WHERE te.school_id = $1 AND te.academic_session_id = $2 AND te.staff_identity_id = $3
         AND te.day_of_week = $4 AND te.is_active AND te.id <> $5
         AND te.starts_at < $7::time AND te.ends_at > $6::time LIMIT 1`,
      [schoolId, entry.academicSessionId, substituteId, weekday, entryId, startsAt, endsAt],
    );
    const substitutionConflict = await client.query(
      `SELECT 1 FROM teacher_substitutions ts
       JOIN timetable_entries te ON te.school_id = ts.school_id AND te.id = ts.timetable_entry_id AND te.is_active
       WHERE ts.school_id = $1 AND ts.substitute_staff_identity_id = $2
         AND ts.substitution_date = $3::date AND ts.status = 'approved'
         AND ts.starts_at < $5::time AND ts.ends_at > $4::time LIMIT 1`,
      [schoolId, substituteId, substitutionDate, startsAt, endsAt],
    );
    const sectionConflict = await client.query(
      `SELECT 1 FROM teacher_substitutions ts
       JOIN timetable_entries te ON te.school_id = ts.school_id AND te.id = ts.timetable_entry_id AND te.is_active
       WHERE ts.school_id = $1 AND te.section_id = $2 AND ts.substitution_date = $3::date
         AND ts.status = 'approved' AND te.id <> $4 AND ts.starts_at < $6::time AND ts.ends_at > $5::time LIMIT 1`,
      [schoolId, entry.sectionId, substitutionDate, entryId, startsAt, endsAt],
    );
    if (assignedConflict.rowCount || substitutionConflict.rowCount) throw overlapError("substitute teacher");
    if (sectionConflict.rowCount) throw overlapError("section");
    try {
      const result = await client.query(
        `INSERT INTO teacher_substitutions
           (school_id, timetable_entry_id, substitute_staff_identity_id, substitution_date, starts_at, ends_at, created_by)
         VALUES ($1,$2,$3,$4::date,$5::time,$6::time,$7)
         RETURNING id::text AS id, substitution_date::text AS "substitutionDate",
                   to_char(starts_at, 'HH24:MI') AS "startsAt", to_char(ends_at, 'HH24:MI') AS "endsAt", status`,
        [schoolId, entryId, substituteId, substitutionDate, startsAt, endsAt, actorUserId],
      );
      return result.rows[0];
    } catch (error) {
      if (error?.code === "23505") throw overlapError("substitute assignment");
      throw error;
    }
  });
}

export async function revokeAdminSubstitution({ schoolId, actorUserId, substitutionId }) {
  const result = await query(
    `UPDATE teacher_substitutions SET status = 'revoked', revoked_by = $1, revoked_at = NOW()
     WHERE school_id = $2 AND id = $3 AND status = 'approved'
     RETURNING id::text AS id, status`,
    [actorUserId, schoolId, id(substitutionId, "substitutionId")],
  );
  if (!result.rowCount) throw new AppError(404, "SUBSTITUTION_NOT_FOUND", "Active substitution not found.");
  return result.rows[0];
}

async function teacherIdentity(client, schoolId, appUserId) {
  const result = await client.query(
    `SELECT si.id::text AS id FROM staff_identities si
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     WHERE si.school_id = $1 AND si.app_user_id = $2 AND si.is_active FOR SHARE OF si, u, rg`,
    [schoolId, appUserId],
  );
  if (!result.rowCount) throw new AppError(403, "STAFF_IDENTITY_REQUIRED", "An active teacher identity is required.");
  return result.rows[0].id;
}

export async function listTeacherTimetable({ schoolId, appUserId, sessionId, date }) {
  const targetDate = validDate(date);
  return withTransaction(async (client) => {
    const staffId = await teacherIdentity(client, schoolId, appUserId);
    const session = await client.query(
      `SELECT id::text AS id, name FROM academic_sessions
       WHERE school_id = $1 AND ($2::bigint IS NULL AND (is_current OR status = 'active') OR id = $2)
       ORDER BY is_current DESC, id DESC LIMIT 1`,
      [schoolId, sessionId || null],
    );
    if (!session.rowCount) throw new AppError(404, "ACADEMIC_SESSION_NOT_FOUND", "Academic session not found.");
    const entries = await client.query(
      `SELECT ${ENTRY_SELECT}, FALSE AS "isSubstitution", NULL::text AS "substitutionDate",
              replacement.full_name AS "substituteTeacherName"
       ${ENTRY_JOINS}
       LEFT JOIN teacher_substitutions ts ON ts.school_id = te.school_id AND ts.timetable_entry_id = te.id
         AND ts.substitution_date = $4::date AND ts.status = 'approved'
       LEFT JOIN staff_identities substitute_staff ON substitute_staff.school_id = ts.school_id AND substitute_staff.id = ts.substitute_staff_identity_id
       LEFT JOIN app_users replacement ON replacement.school_id = substitute_staff.school_id AND replacement.id = substitute_staff.app_user_id
       WHERE te.school_id = $1 AND te.academic_session_id = $2 AND te.staff_identity_id = $3
         AND te.is_active AND ta.is_active
       UNION ALL
       SELECT ${ENTRY_SELECT}, TRUE AS "isSubstitution", ts.substitution_date::text AS "substitutionDate",
              NULL::text AS "substituteTeacherName"
       ${ENTRY_JOINS}
       JOIN teacher_substitutions ts ON ts.school_id = te.school_id AND ts.timetable_entry_id = te.id
       WHERE te.school_id = $1 AND te.academic_session_id = $2 AND ts.substitute_staff_identity_id = $3
         AND ts.substitution_date = $4::date AND ts.status = 'approved' AND te.is_active AND ta.is_active
       ORDER BY "dayOfWeek", "startsAt", "className"`,
      [schoolId, session.rows[0].id, staffId, targetDate],
    );
    return { session: session.rows[0], date: targetDate, entries: entries.rows };
  });
}

const activeSubstitutionFor = (staffPlaceholder) => `EXISTS (
  SELECT 1 FROM teacher_substitutions ts
  JOIN timetable_entries te ON te.school_id = ts.school_id AND te.id = ts.timetable_entry_id AND te.is_active
  JOIN teacher_assignments ta ON ta.school_id = te.school_id AND ta.id = te.teacher_assignment_id AND ta.is_active
  WHERE ts.school_id = lp.school_id AND te.teacher_assignment_id = lp.teacher_assignment_id
    AND ts.substitute_staff_identity_id = $${staffPlaceholder} AND ts.substitution_date = lp.lesson_date
    AND ts.status = 'approved'
    AND ts.substitution_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
    AND (NOW() AT TIME ZONE 'Asia/Kolkata')::time >= ts.starts_at
    AND (NOW() AT TIME ZONE 'Asia/Kolkata')::time < ts.ends_at
)`;

export async function listTeacherLessonPlans({ schoolId, appUserId, date }) {
  const staffId = await withTransaction((client) => teacherIdentity(client, schoolId, appUserId));
  const result = await query(
    `SELECT lp.id::text AS id, lp.teacher_assignment_id::text AS "teacherAssignmentId",
            lp.academic_session_id::text AS "academicSessionId", lp.class_id::text AS "classId",
            lp.section_id::text AS "sectionId", lp.subject_id::text AS "subjectId",
            lp.lesson_date::text AS "lessonDate", lp.title, lp.content, lp.version,
            (lp.owner_app_user_id = $4) AS "canEdit",
            c.name AS "className", s.name AS "sectionName", sub.name AS "subjectName",
            u.full_name AS "ownerName"
     FROM teacher_lesson_plans lp
     JOIN classes c ON c.school_id = lp.school_id AND c.id = lp.class_id
     JOIN sections s ON s.school_id = lp.school_id AND s.academic_session_id = lp.academic_session_id AND s.id = lp.section_id
     JOIN subjects sub ON sub.school_id = lp.school_id AND sub.id = lp.subject_id
     JOIN app_users u ON u.school_id = lp.school_id AND u.id = lp.owner_app_user_id
     WHERE lp.school_id = $1 AND ($3::date IS NULL OR lp.lesson_date = $3::date)
       AND (lp.owner_app_user_id = $4 OR ${activeSubstitutionFor(2)})
     ORDER BY lp.lesson_date DESC, lp.updated_at DESC LIMIT 200`,
    [schoolId, staffId, date || null, appUserId],
  );
  return result.rows;
}

async function authorizedAssignment(client, { schoolId, appUserId, assignmentId, lessonDate }) {
  const own = await client.query(
    `SELECT ta.id::text AS id, ta.academic_session_id::text AS "academicSessionId", ta.class_id::text AS "classId",
            ta.section_id::text AS "sectionId", ta.subject_id::text AS "subjectId",
            sess.start_date::text AS "sessionStart", sess.end_date::text AS "sessionEnd"
     FROM teacher_assignments ta
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
     WHERE ta.school_id = $1 AND ta.id = $2 AND si.app_user_id = $3 AND si.is_active AND ta.is_active
     FOR SHARE OF ta, si, u, rg`,
    [schoolId, assignmentId, appUserId],
  );
  if (own.rowCount) return own.rows[0];
  const replacement = await client.query(
    `SELECT ta.id::text AS id, ta.academic_session_id::text AS "academicSessionId", ta.class_id::text AS "classId",
            ta.section_id::text AS "sectionId", ta.subject_id::text AS "subjectId",
            sess.start_date::text AS "sessionStart", sess.end_date::text AS "sessionEnd"
     FROM teacher_substitutions ts
     JOIN timetable_entries te ON te.school_id = ts.school_id AND te.id = ts.timetable_entry_id AND te.is_active
     JOIN teacher_assignments ta ON ta.school_id = te.school_id AND ta.id = te.teacher_assignment_id AND ta.is_active
     JOIN staff_identities si ON si.school_id = ts.school_id AND si.id = ts.substitute_staff_identity_id AND si.is_active
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
     WHERE ts.school_id = $1 AND te.teacher_assignment_id = $2 AND u.id = $3
       AND ts.status = 'approved' AND ts.substitution_date = $4::date
       AND ts.substitution_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
       AND (NOW() AT TIME ZONE 'Asia/Kolkata')::time >= ts.starts_at
       AND (NOW() AT TIME ZONE 'Asia/Kolkata')::time < ts.ends_at
     FOR SHARE OF ts, te, ta, si, u, rg`,
    [schoolId, assignmentId, appUserId, lessonDate],
  );
  if (!replacement.rowCount) throw new AppError(403, "TEACHING_ASSIGNMENT_REQUIRED", "An active assignment or substitution interval is required for this lesson date.");
  return replacement.rows[0];
}

function planPayload(payload) {
  const title = typeof payload?.title === "string" ? payload.title.trim() : "";
  const content = typeof payload?.content === "string" ? payload.content.trim() : "";
  if (!title || title.length > 160 || !content || content.length > 10000) {
    throw new AppError(400, "VALIDATION_ERROR", "Lesson title must be 1–160 characters and lesson content 1–10000 characters.");
  }
  return { title, content, assignmentId: id(payload?.teacherAssignmentId, "teacherAssignmentId"), lessonDate: validDate(payload?.lessonDate, "lessonDate") };
}

async function lessonHistory(client, { schoolId, planId, actorId, version, snapshot }) {
  await client.query(
    `INSERT INTO teacher_lesson_plan_history(school_id, lesson_plan_id, version, actor_app_user_id, snapshot)
     VALUES ($1,$2,$3,$4,$5::jsonb)`,
    [schoolId, planId, version, actorId, JSON.stringify(snapshot)],
  );
}

export async function saveTeacherLessonPlan({ schoolId, appUserId, planId, expectedVersion, payload }) {
  const data = planPayload(payload);
  return withTransaction(async (client) => {
    const assignment = await authorizedAssignment(client, { schoolId, appUserId, assignmentId: data.assignmentId, lessonDate: data.lessonDate });
    if (data.lessonDate < assignment.sessionStart || data.lessonDate > assignment.sessionEnd) throw new AppError(400, "DATE_OUTSIDE_SESSION", "Lesson date must fall within the academic session.");
    if (!planId) {
      const result = await client.query(
        `INSERT INTO teacher_lesson_plans
           (school_id, teacher_assignment_id, academic_session_id, class_id, section_id, subject_id, owner_app_user_id, lesson_date, title, content)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10)
         RETURNING id::text AS id, version`,
        [schoolId, assignment.id, assignment.academicSessionId, assignment.classId, assignment.sectionId, assignment.subjectId,
          appUserId, data.lessonDate, data.title, data.content],
      );
      const item = { id: result.rows[0].id, version: result.rows[0].version, ...data };
      await lessonHistory(client, { schoolId, planId: item.id, actorId: appUserId, version: item.version, snapshot: item });
      return item;
    }
    const existing = await client.query(
      "SELECT id::text AS id, version FROM teacher_lesson_plans WHERE school_id = $1 AND id = $2 AND owner_app_user_id = $3 FOR UPDATE",
      [schoolId, id(planId, "planId"), appUserId],
    );
    if (!existing.rowCount) throw new AppError(404, "LESSON_PLAN_NOT_FOUND", "Lesson plan not found.");
    if (!Number.isInteger(expectedVersion) || expectedVersion !== existing.rows[0].version) throw new AppError(409, "LESSON_PLAN_CONFLICT", "This lesson plan changed. Reload it before saving.");
    const nextVersion = existing.rows[0].version + 1;
    const result = await client.query(
      `UPDATE teacher_lesson_plans SET teacher_assignment_id = $1, academic_session_id = $2, class_id = $3,
         section_id = $4, subject_id = $5, lesson_date = $6::date, title = $7, content = $8,
         version = $9, updated_at = NOW()
       WHERE school_id = $10 AND id = $11 AND owner_app_user_id = $12
       RETURNING id::text AS id, version`,
      [assignment.id, assignment.academicSessionId, assignment.classId, assignment.sectionId, assignment.subjectId,
        data.lessonDate, data.title, data.content, nextVersion, schoolId, planId, appUserId],
    );
    const item = { id: result.rows[0].id, version: result.rows[0].version, ...data };
    await lessonHistory(client, { schoolId, planId: item.id, actorId: appUserId, version: item.version, snapshot: item });
    return item;
  });
}

export async function listTeacherLessonPlanHistory({ schoolId, appUserId, planId }) {
  const staffId = await withTransaction((client) => teacherIdentity(client, schoolId, appUserId));
  const result = await query(
    `SELECT h.version, h.snapshot, h.created_at AS "createdAt", u.full_name AS "actorName"
     FROM teacher_lesson_plan_history h
     JOIN teacher_lesson_plans lp ON lp.school_id = h.school_id AND lp.id = h.lesson_plan_id
     JOIN app_users u ON u.school_id = h.school_id AND u.id = h.actor_app_user_id
     WHERE h.school_id = $1 AND h.lesson_plan_id = $2
       AND (lp.owner_app_user_id = $3 OR ${activeSubstitutionFor(4)})
     ORDER BY h.version DESC`,
    [schoolId, id(planId, "planId"), appUserId, staffId],
  );
  if (!result.rowCount) {
    const plan = await query("SELECT 1 FROM teacher_lesson_plans WHERE school_id = $1 AND id = $2", [schoolId, planId]);
    if (!plan.rowCount) throw new AppError(404, "LESSON_PLAN_NOT_FOUND", "Lesson plan not found.");
    throw new AppError(403, "LESSON_PLAN_FORBIDDEN", "Lesson plan is outside your authorised assignment or substitution.");
  }
  return result.rows;
}

export async function listStudentTimetable({ schoolId, appUserId }) {
  const result = await query(
    `SELECT te.id::text AS id, sess.id::text AS "academicSessionId", sess.name AS "sessionName",
            te.day_of_week AS "dayOfWeek", to_char(te.starts_at, 'HH24:MI') AS "startsAt",
            to_char(te.ends_at, 'HH24:MI') AS "endsAt", c.name AS "className", s.name AS "sectionName",
            sub.name AS "subjectName", room.name AS "roomName",
            COALESCE(replacement.full_name, original.full_name) AS "teacherName"
     FROM student_account_links sal
     JOIN app_users student_user ON student_user.school_id = sal.school_id AND student_user.id = sal.app_user_id AND student_user.is_active
     JOIN role_grants student_role ON student_role.school_id = student_user.school_id AND student_role.app_user_id = student_user.id AND student_role.role = 'student'
     JOIN student_enrolments e ON e.school_id = sal.school_id AND e.student_id = sal.student_id AND e.status = 'active'
     JOIN academic_sessions sess ON sess.school_id = e.school_id AND sess.id = e.academic_session_id AND (sess.is_current OR sess.status = 'active')
     JOIN student_section_placements p ON p.school_id = e.school_id AND p.enrolment_id = e.id AND p.academic_session_id = e.academic_session_id
     JOIN timetable_entries te ON te.school_id = p.school_id AND te.academic_session_id = p.academic_session_id
       AND te.class_id = p.class_id AND te.section_id = p.section_id AND te.is_active
     JOIN teacher_assignments ta ON ta.school_id = te.school_id AND ta.id = te.teacher_assignment_id AND ta.is_active
     JOIN classes c ON c.school_id = te.school_id AND c.id = te.class_id
     JOIN sections s ON s.school_id = te.school_id AND s.academic_session_id = te.academic_session_id AND s.id = te.section_id
     JOIN subjects sub ON sub.school_id = te.school_id AND sub.id = te.subject_id
     JOIN staff_identities original_staff ON original_staff.school_id = te.school_id AND original_staff.id = te.staff_identity_id
     JOIN app_users original ON original.school_id = original_staff.school_id AND original.id = original_staff.app_user_id
     LEFT JOIN rooms room ON room.school_id = te.school_id AND room.id = te.room_id
     LEFT JOIN teacher_substitutions ts ON ts.school_id = te.school_id AND ts.timetable_entry_id = te.id
       AND ts.substitution_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date AND ts.status = 'approved'
     LEFT JOIN staff_identities substitute_staff ON substitute_staff.school_id = ts.school_id AND substitute_staff.id = ts.substitute_staff_identity_id
     LEFT JOIN app_users replacement ON replacement.school_id = substitute_staff.school_id AND replacement.id = substitute_staff.app_user_id
       WHERE sal.school_id = $1 AND sal.app_user_id = $2
       AND p.effective_from <= (NOW() AT TIME ZONE 'Asia/Kolkata')::date
       AND (p.effective_to IS NULL OR (NOW() AT TIME ZONE 'Asia/Kolkata')::date < p.effective_to)
     ORDER BY te.day_of_week, te.starts_at`,
    [schoolId, appUserId],
  );
  return result.rows;
}
