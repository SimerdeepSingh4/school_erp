import { randomUUID } from "node:crypto";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";
import { VALID_ROLES } from "../admin/admin.service.js";

const SESSION_SELECT = `
  id::text AS id,
  school_id::text AS "schoolId",
  name,
  start_date::text AS "startDate",
  end_date::text AS "endDate",
  is_current AS "isCurrent",
  activate_on_start AS "activateOnStart",
  status,
  closed_at AS "closedAt",
  closed_by::text AS "closedBy",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const CLASS_SELECT = `
  id::text AS id,
  school_id::text AS "schoolId",
  name,
  code,
  sort_order AS "sortOrder",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const SECTION_SELECT = `
  s.id::text AS id,
  s.school_id::text AS "schoolId",
  s.class_id::text AS "classId",
  c.name AS "className",
  s.academic_session_id::text AS "academicSessionId",
  s.name,
  s.code,
  s.sort_order AS "sortOrder",
  s.capacity,
  COALESCE((SELECT enrolled FROM section_occupancy o WHERE o.school_id=s.school_id AND o.section_id=s.id),0) AS "enrolledCount",
  s.planned_student_count AS "plannedStudentCount",
  s.naming_format AS "namingFormat",
  s.created_at AS "createdAt",
  s.updated_at AS "updatedAt"
`;

const SUBJECT_SELECT = `
  id::text AS id,
  school_id::text AS "schoolId",
  name,
  code,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const ROOM_SELECT = `
  id::text AS id,
  school_id::text AS "schoolId",
  name,
  code,
  capacity,
  location,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const STAFF_SELECT = `
  si.id::text AS id,
  si.school_id::text AS "schoolId",
  si.app_user_id::text AS "appUserId",
  u.full_name AS "fullName",
  u.email,
  u.is_active AS "isAccountActive",
  ARRAY(SELECT role FROM role_grants WHERE school_id = si.school_id AND app_user_id = si.app_user_id ORDER BY role) AS roles,
  si.employee_code AS "employeeCode",
  si.job_title AS "jobTitle",
  si.department,
  si.is_active AS "isActive",
  si.created_at AS "createdAt",
  si.updated_at AS "updatedAt"
`;

const ASSIGNMENT_SELECT = `
  ta.id::text AS id,
  ta.school_id::text AS "schoolId",
  ta.staff_identity_id::text AS "staffIdentityId",
  si.employee_code AS "employeeCode",
  u.full_name AS "staffName",
  ta.academic_session_id::text AS "academicSessionId",
  sess.name AS "sessionName",
  ta.class_id::text AS "classId",
  c.name AS "className",
  ta.section_id::text AS "sectionId",
  s.name AS "sectionName",
  s.capacity AS "sectionCapacity",
  ta.subject_id::text AS "subjectId",
  sub.name AS "subjectName",
  ta.starts_on::text AS "startsOn",ta.ends_on::text AS "endsOn",
  ta.is_active AS "isActive",
  ta.created_at AS "createdAt",
  ta.updated_at AS "updatedAt"
`;

const SESSIONS_BY_SCHOOL = `SELECT ${SESSION_SELECT} FROM academic_sessions
  WHERE school_id = $1 ORDER BY start_date DESC, academic_sessions.id DESC`;
const CLASSES_BY_SCHOOL = `SELECT ${CLASS_SELECT} FROM classes
  WHERE school_id = $1 ORDER BY sort_order, name`;
const SUBJECTS_BY_SCHOOL = `SELECT ${SUBJECT_SELECT} FROM subjects
  WHERE school_id = $1 ORDER BY name`;
const ROOMS_BY_SCHOOL = `SELECT ${ROOM_SELECT} FROM rooms
  WHERE school_id = $1 ORDER BY name`;
const STAFF_BY_SCHOOL = `SELECT ${STAFF_SELECT} FROM staff_identities si
  JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
  WHERE si.school_id = $1 ORDER BY si.employee_code`;
const SECTION_ROWS = `SELECT ${SECTION_SELECT} FROM sections s
  JOIN classes c ON c.school_id = s.school_id AND c.id = s.class_id`;
const SECTION_ORDER = "ORDER BY s.sort_order, s.name";
const ASSIGNMENT_ROWS = `SELECT ${ASSIGNMENT_SELECT} FROM teacher_assignments ta
  JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
  JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
  JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
  JOIN classes c ON c.school_id = ta.school_id AND c.id = ta.class_id
  JOIN sections s ON s.school_id = ta.school_id AND s.class_id = ta.class_id AND s.id = ta.section_id
  LEFT JOIN subjects sub ON sub.school_id = ta.school_id AND sub.id = ta.subject_id`;
const ASSIGNMENT_ORDER = "ORDER BY sess.start_date DESC, c.sort_order, s.sort_order, si.employee_code";
const PRESET_ROWS = `SELECT p.id::text AS id, p.name, ARRAY_AGG(i.subject_id::text ORDER BY i.subject_id) AS "subjectIds"
  FROM subject_presets p
  JOIN subject_preset_items i ON i.school_id = p.school_id AND i.preset_id = p.id`;

function aggregateRows(sql) {
  return `ARRAY(SELECT row_to_json(entry) FROM (${sql}) entry)`;
}

function validationError(fields, message = "Invalid request payload.") {
  return new AppError(400, "VALIDATION_ERROR", message, fields);
}

function requiredText(value, field, maxLength) {
  if (typeof value !== "string" || !value.trim()) {
    return { error: `${field} is required.` };
  }
  const text = value.trim();
  if (text.length > maxLength) {
    return { error: `${field} must be at most ${maxLength} characters.` };
  }
  return { value: text };
}

function optionalText(value, field, maxLength) {
  if (value === undefined || value === null) return { value: null };
  if (typeof value !== "string") {
    return { error: `${field} must be text.` };
  }
  const text = value.trim();
  if (!text) return { value: null };
  if (text.length > maxLength) {
    return { error: `${field} must be at most ${maxLength} characters.` };
  }
  return { value: text };
}

function parseDate(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { error: `${field} must use YYYY-MM-DD.` };
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    Number.isNaN(parsed.valueOf()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    return { error: `${field} must be a valid date.` };
  }
  return { value };
}

function parsePositiveId(value, field) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return { error: `${field} must be a positive integer.` };
  }
  return { value: parsed };
}

function parseOptionalPositiveId(value, field) {
  if (value === undefined || value === null) return { value: null };
  return parsePositiveId(value, field);
}

function parseBoolean(value, field) {
  if (typeof value !== "boolean") {
    return { error: `${field} must be true or false.` };
  }
  return { value };
}

function parseSortOrder(value) {
  if (value === undefined || value === null) return { value: 0 };
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return { error: "sortOrder must be a non-negative integer." };
  }
  return { value: parsed };
}

function parseCapacity(value) {
  if (value === undefined || value === null) return { value: null };
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 2147483647) {
    return { error: "capacity must be an integer from 1 to 2147483647." };
  }
  return { value: parsed };
}

function parsePlannedStudentCount(value) {
  if (value == null) return { value: null };
  if (!Number.isInteger(value) || value < 0 || value > 2147483647) {
    return { error: "Enter a non-negative whole number of planned students." };
  }
  return { value };
}

function validateSectionPlan(capacity, plannedStudentCount) {
  if (plannedStudentCount !== null && (capacity === null || plannedStudentCount > capacity)) {
    throw validationError([
      { field: "plannedStudentCount", message: "Planned students must fit within the section capacity." },
    ]);
  }
}

function collect(fields, field, result) {
  if (result.error) {
    fields.push({ field, message: result.error });
  }
  return result.value;
}

function throwIfFields(fields, message) {
  if (fields.length > 0) throw validationError(fields, message);
}

function mapConflict(error, code, message) {
  if (error && typeof error === "object" && error.code === "23505") {
    throw new AppError(409, code, message);
  }
  throw error;
}

function mapDeleteConflict(error, code, message) {
  if (error.code === "23001" || error.code === "23503") {
    throw new AppError(409, code, message);
  }
  throw error;
}

function requireFound(row, code, message) {
  if (!row) throw new AppError(404, code, message);
  return row;
}

async function writeAuditEvent(
  client,
  schoolId,
  actorUserId,
  action,
  targetType,
  targetId,
  metadata
) {
  await client.query(
    `INSERT INTO audit_events
       (school_id, actor_user_id, action, target_type, target_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      schoolId,
      actorUserId,
      action,
      targetType,
      targetId,
      JSON.stringify(metadata),
    ]
  );
}

async function requireReference(client, sql, params, code, message) {
  const result = await client.query(sql, params);
  return requireFound(result.rows[0], code, message);
}

function sessionData(body) {
  const fields = [];
  const name = collect(fields, "name", requiredText(body?.name, "name", 120));
  const startDate = collect(
    fields,
    "startDate",
    parseDate(body?.startDate, "startDate")
  );
  const endDate = collect(
    fields,
    "endDate",
    parseDate(body?.endDate, "endDate")
  );
  const isCurrent = collect(
    fields,
    "isCurrent",
    body?.isCurrent === undefined
      ? { value: false }
      : parseBoolean(body.isCurrent, "isCurrent")
  );
  const activateOnStart = collect(fields, "activateOnStart",
    body?.activateOnStart === undefined ? { value: false } : parseBoolean(body.activateOnStart, "activateOnStart")
  );
  throwIfFields(fields, "Invalid academic session payload.");
  if (endDate < startDate) {
    throw validationError(
      [{ field: "endDate", message: "endDate cannot precede startDate." }],
      "Invalid academic session dates."
    );
  }
  return { name, startDate, endDate, isCurrent, activateOnStart };
}

function classData(body) {
  const fields = [];
  const name = collect(fields, "name", requiredText(body?.name, "name", 120));
  const code = collect(fields, "code", requiredText(body?.code, "code", 40));
  const sortOrder = collect(fields, "sortOrder", parseSortOrder(body?.sortOrder));
  throwIfFields(fields, "Invalid class payload.");
  return { name, code, sortOrder };
}

function sectionData(body) {
  const fields = [];
  const academicSessionId = collect(
    fields,
    "academicSessionId",
    parsePositiveId(body?.academicSessionId, "academicSessionId")
  );
  const classId = collect(
    fields,
    "classId",
    parsePositiveId(body?.classId, "classId")
  );
  const name = collect(fields, "name", requiredText(body?.name, "name", 120));
  const code = collect(fields, "code", requiredText(body?.code, "code", 40));
  const sortOrder = collect(fields, "sortOrder", parseSortOrder(body?.sortOrder));
  const capacity = collect(fields, "capacity", parseCapacity(body?.capacity));
  const plannedStudentCount = collect(fields, "plannedStudentCount", parsePlannedStudentCount(body?.plannedStudentCount));
  throwIfFields(fields, "Invalid section payload.");
  validateSectionPlan(capacity, plannedStudentCount);
  return { academicSessionId, classId, name, code, sortOrder, capacity, plannedStudentCount };
}

function subjectData(body) {
  const fields = [];
  const name = collect(fields, "name", requiredText(body?.name, "name", 120));
  const code = collect(fields, "code", requiredText(body?.code, "code", 40));
  throwIfFields(fields, "Invalid subject payload.");
  return { name, code };
}

function roomData(body) {
  const fields = [];
  const name = collect(fields, "name", requiredText(body?.name, "name", 120));
  const code = collect(fields, "code", requiredText(body?.code, "code", 40));
  const capacity = collect(fields, "capacity", parseCapacity(body?.capacity));
  const location = collect(
    fields,
    "location",
    optionalText(body?.location, "location", 200)
  );
  throwIfFields(fields, "Invalid room payload.");
  return { name, code, capacity, location };
}

function staffData(body) {
  const fields = [];
  const appUserId = collect(
    fields,
    "appUserId",
    parsePositiveId(body?.appUserId, "appUserId")
  );
  const employeeCode = collect(
    fields,
    "employeeCode",
    requiredText(body?.employeeCode, "employeeCode", 40)
  );
  const jobTitle = collect(
    fields,
    "jobTitle",
    optionalText(body?.jobTitle, "jobTitle", 120)
  );
  const department = collect(
    fields,
    "department",
    optionalText(body?.department, "department", 120)
  );
  const isActive = collect(
    fields,
    "isActive",
    body?.isActive === undefined
      ? { value: true }
      : parseBoolean(body.isActive, "isActive")
  );
  throwIfFields(fields, "Invalid staff identity payload.");
  return { appUserId, employeeCode, jobTitle, department, isActive };
}

function assignmentData(body) {
  const fields = [];
  const staffIdentityId = collect(
    fields,
    "staffIdentityId",
    parsePositiveId(body?.staffIdentityId, "staffIdentityId")
  );
  const academicSessionId = collect(
    fields,
    "academicSessionId",
    parsePositiveId(body?.academicSessionId, "academicSessionId")
  );
  const classId = collect(
    fields,
    "classId",
    parsePositiveId(body?.classId, "classId")
  );
  const sectionId = collect(
    fields,
    "sectionId",
    parsePositiveId(body?.sectionId, "sectionId")
  );
  const subjectId = collect(
    fields,
    "subjectId",
    parseOptionalPositiveId(body?.subjectId, "subjectId")
  );
  const isActive = collect(
    fields,
    "isActive",
    body?.isActive === undefined
      ? { value: true }
      : parseBoolean(body.isActive, "isActive")
  );
  const startsOn=body?.startsOn ? collect(fields,"startsOn",parseDate(body.startsOn,"startsOn")) : null;
  const endsOn=body?.endsOn ? collect(fields,"endsOn",parseDate(body.endsOn,"endsOn")) : null;
  if(startsOn && endsOn && startsOn>endsOn) fields.push({field:"endsOn",message:"End date precedes start."});
  throwIfFields(fields, "Invalid teacher assignment payload.");
  return { startsOn, endsOn,
    staffIdentityId,
    academicSessionId,
    classId,
    sectionId,
    subjectId,
    isActive,
  };
}

function updateSessionData(body, current) {
  const fields = [];
  const changes = {};
  if (body?.name !== undefined) {
    const parsed = requiredText(body.name, "name", 120);
    if (parsed.error) fields.push({ field: "name", message: parsed.error });
    else changes.name = parsed.value;
  }
  if (body?.startDate !== undefined) {
    const parsed = parseDate(body.startDate, "startDate");
    if (parsed.error) fields.push({ field: "startDate", message: parsed.error });
    else changes.startDate = parsed.value;
  }
  if (body?.endDate !== undefined) {
    const parsed = parseDate(body.endDate, "endDate");
    if (parsed.error) fields.push({ field: "endDate", message: parsed.error });
    else changes.endDate = parsed.value;
  }
  if (body?.isCurrent !== undefined) {
    const parsed = parseBoolean(body.isCurrent, "isCurrent");
    if (parsed.error) fields.push({ field: "isCurrent", message: parsed.error });
    else changes.isCurrent = parsed.value;
  }
  throwIfFields(fields, "Invalid academic session update.");
  if (Object.keys(changes).length === 0) {
    throw validationError(
      [{ field: "name", message: "Provide at least one field to update." }],
      "Invalid academic session update."
    );
  }
  const startDate = changes.startDate ?? current.startDate;
  const endDate = changes.endDate ?? current.endDate;
  if (endDate < startDate) {
    throw validationError(
      [{ field: "endDate", message: "endDate cannot precede startDate." }],
      "Invalid academic session dates."
    );
  }
  return changes;
}

function updateTextData(body, fields, values) {
  if (body?.name !== undefined) {
    const parsed = requiredText(body.name, "name", 120);
    if (parsed.error) fields.push({ field: "name", message: parsed.error });
    else values.name = parsed.value;
  }
  if (body?.code !== undefined) {
    const parsed = requiredText(body.code, "code", 40);
    if (parsed.error) fields.push({ field: "code", message: parsed.error });
    else values.code = parsed.value;
  }
}

function updateSortOrder(body, fields, values) {
  if (body?.sortOrder !== undefined) {
    const parsed = parseSortOrder(body.sortOrder);
    if (parsed.error) fields.push({ field: "sortOrder", message: parsed.error });
    else values.sortOrder = parsed.value;
  }
}

function ensureChanges(values, message) {
  if (Object.keys(values).length === 0) {
    throw validationError(
      [{ field: "name", message: "Provide at least one field to update." }],
      message
    );
  }
}

async function findSession(client, schoolId, sessionId) {
  const result = await client.query(
    `SELECT ${SESSION_SELECT}
     FROM academic_sessions
     WHERE school_id = $1 AND id = $2`,
    [schoolId, sessionId]
  );
  return result.rows[0] || null;
}

async function findClass(client, schoolId, classId) {
  const result = await client.query(
    `SELECT ${CLASS_SELECT}
     FROM classes
     WHERE school_id = $1 AND id = $2`,
    [schoolId, classId]
  );
  return result.rows[0] || null;
}

async function findSection(client, schoolId, sectionId, lock = false) {
  const result = await client.query(
    `SELECT ${SECTION_SELECT}
     FROM sections s
     JOIN classes c ON c.school_id = s.school_id AND c.id = s.class_id
     WHERE s.school_id = $1 AND s.id = $2 ${lock ? "FOR NO KEY UPDATE OF s" : ""}`,
    [schoolId, sectionId]
  );
  return result.rows[0] || null;
}

async function findSubject(client, schoolId, subjectId) {
  const result = await client.query(
    `SELECT ${SUBJECT_SELECT}
     FROM subjects
     WHERE school_id = $1 AND id = $2`,
    [schoolId, subjectId]
  );
  return result.rows[0] || null;
}

async function findRoom(client, schoolId, roomId) {
  const result = await client.query(
    `SELECT ${ROOM_SELECT}
     FROM rooms
     WHERE school_id = $1 AND id = $2`,
    [schoolId, roomId]
  );
  return result.rows[0] || null;
}

async function findStaffIdentity(client, schoolId, staffIdentityId) {
  const result = await client.query(
    `SELECT ${STAFF_SELECT}
     FROM staff_identities si
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
     WHERE si.school_id = $1 AND si.id = $2`,
    [schoolId, staffIdentityId]
  );
  return result.rows[0] || null;
}

async function findAssignment(client, schoolId, assignmentId) {
  const result = await client.query(
    `SELECT ${ASSIGNMENT_SELECT}
     FROM teacher_assignments ta
     JOIN staff_identities si
       ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
     JOIN app_users u
       ON u.school_id = si.school_id AND u.id = si.app_user_id
     JOIN academic_sessions sess
       ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
     JOIN classes c
       ON c.school_id = ta.school_id AND c.id = ta.class_id
     JOIN sections s
       ON s.school_id = ta.school_id
      AND s.academic_session_id = ta.academic_session_id
      AND s.class_id = ta.class_id
      AND s.id = ta.section_id
     LEFT JOIN subjects sub
       ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     WHERE ta.school_id = $1 AND ta.id = $2`,
    [schoolId, assignmentId]
  );
  return result.rows[0] || null;
}

export async function createAcademicSession(schoolId, actorUserId, body) {
  const data = sessionData(body);
  try {
    return await withTransaction(async (client) => {
      if (data.isCurrent) {
        const previous = await client.query(
          `SELECT id, status
           FROM academic_sessions
           WHERE school_id = $1 AND status = 'active'
           FOR UPDATE`,
          [schoolId]
        );
        await client.query(
          `UPDATE academic_sessions
           SET is_current = FALSE,
               status = 'closed',
               closed_at = NOW(),
               closed_by = $2,
               updated_at = NOW()
           WHERE school_id = $1 AND status = 'active'`,
          [schoolId, actorUserId]
        );
        for (const row of previous.rows) {
          await writeSessionHistory(
            client,
            schoolId,
            actorUserId,
            row.id,
            row.status,
            "closed",
            { reason: "new_session_activated" }
          );
        }
      }
      const result = await client.query(
        `INSERT INTO academic_sessions
           (school_id, name, start_date, end_date, is_current, status, activate_on_start)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ${SESSION_SELECT}`,
        [
          schoolId,
          data.name,
          data.startDate,
          data.endDate,
          data.isCurrent,
          data.isCurrent ? "active" : "upcoming",
          data.activateOnStart,
        ]
      );
      if (data.isCurrent) {
        await writeSessionHistory(
          client,
          schoolId,
          actorUserId,
          result.rows[0].id,
          "upcoming",
          "active",
          { reason: "session_created_current" }
        );
      }
      await writeAuditEvent(
        client,
        schoolId,
        actorUserId,
        "academic_session.created",
        "academic_session",
        String(result.rows[0].id),
        { status: result.rows[0].status }
      );
      return result.rows[0];
    });
  } catch (error) {
    return mapConflict(
      error,
      "ACADEMIC_SESSION_CONFLICT",
      "An academic session with that name already exists."
    );
  }
}

const schoolDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});

function schoolToday() {
  return schoolDateFormatter.format(new Date());
}

function resolveAcademicSessions(sessions, today) {
  const current = sessions.find((session) =>
    session.activateOnStart && session.status !== "closed" && session.startDate <= today && today <= session.endDate
  ) ?? (!sessions.some((session) => session.activateOnStart && session.startDate <= today)
    ? sessions.find((session) => !session.activateOnStart && session.isCurrent)
    : undefined);
  return sessions.map((session) => {
    const isCurrent = session.id === current?.id;
    const ended = session.activateOnStart && session.endDate < today;
    const status = isCurrent ? "active" : session.status === "closed" || ended ? "closed" : "upcoming";
    return { ...session, isCurrent, status };
  });
}

export async function listAcademicSessions(schoolId) {
  const { rows } = await query(SESSIONS_BY_SCHOOL, [schoolId]);
  return resolveAcademicSessions(rows, schoolToday());
}

export async function getAcademicSession(schoolId, sessionId) {
  const sessions = await listAcademicSessions(schoolId);
  return requireFound(
    sessions.find((session) => session.id === String(sessionId)),
    "ACADEMIC_SESSION_NOT_FOUND",
    "Academic session not found."
  );
}

export async function getCurrentAcademicSession(schoolId) {
  const sessions = await listAcademicSessions(schoolId);
  return requireFound(
    sessions.find((session) => session.isCurrent),
    "CURRENT_SESSION_NOT_FOUND",
    "No current academic session is configured."
  );
}

export async function updateAcademicSession(
  schoolId,
  actorUserId,
  sessionId,
  body
) {
  try {
    return await withTransaction(async (client) => {
      const current = await findSession(client, schoolId, sessionId);
      requireFound(
        current,
        "ACADEMIC_SESSION_NOT_FOUND",
        "Academic session not found."
      );
      const changes = updateSessionData(body, current);
      if (changes.isCurrent !== undefined) {
        throw new AppError(
          409,
          "SESSION_LIFECYCLE_REQUIRED",
          "Use the activate-session or close-session endpoint for lifecycle changes."
        );
      }
      if (current.status === "closed") {
        throw new AppError(
          409,
          "ACADEMIC_SESSION_CLOSED",
          "Closed academic sessions cannot be modified."
        );
      }
      const result = await client.query(
        `UPDATE academic_sessions
         SET name = $1,
             start_date = $2,
             end_date = $3,
             is_current = $4,
             status = $5,
             updated_at = NOW()
         WHERE school_id = $6 AND id = $7
         RETURNING ${SESSION_SELECT}`,
        [
          changes.name ?? current.name,
          changes.startDate ?? current.startDate,
          changes.endDate ?? current.endDate,
          current.isCurrent,
          current.status,
          schoolId,
          sessionId,
        ]
      );
      await writeAuditEvent(
        client,
        schoolId,
        actorUserId,
        "academic_session.updated",
        "academic_session",
        String(sessionId),
        {
          previousStatus: current.status,
          nextStatus: result.rows[0].status,
          changes,
        }
      );
      return result.rows[0];
    });
  } catch (error) {
    return mapConflict(
      error,
      "ACADEMIC_SESSION_CONFLICT",
      "An academic session with that name already exists."
    );
  }
}

async function writeSessionHistory(
  client,
  schoolId,
  actorUserId,
  sessionId,
  previousStatus,
  nextStatus,
  metadata
) {
  await client.query(
    `INSERT INTO academic_session_history
       (school_id, academic_session_id, actor_user_id,
        previous_status, next_status, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      schoolId,
      sessionId,
      actorUserId,
      previousStatus,
      nextStatus,
      JSON.stringify(metadata),
    ]
  );
}

export async function activateAcademicSession(
  schoolId,
  actorUserId,
  sessionId
) {
  try {
    return await withTransaction(async (client) => {
      const target = await findSession(client, schoolId, sessionId);
      requireFound(
        target,
        "ACADEMIC_SESSION_NOT_FOUND",
        "Academic session not found."
      );
      if (target.status === "active") {
        return target;
      }

      const previous = await client.query(
        `SELECT id, status
         FROM academic_sessions
         WHERE school_id = $1 AND status = 'active' AND id <> $2
         FOR UPDATE`,
        [schoolId, sessionId]
      );
      for (const row of previous.rows) {
        await client.query(
          `UPDATE academic_sessions
           SET is_current = FALSE,
               status = 'closed',
               closed_at = NOW(),
               closed_by = $3,
               updated_at = NOW()
           WHERE school_id = $1 AND id = $2`,
          [schoolId, row.id, actorUserId]
        );
        await writeSessionHistory(
          client,
          schoolId,
          actorUserId,
          row.id,
          row.status,
          "closed",
          { reason: "new_session_activated" }
        );
      }

      await client.query(
        `UPDATE academic_sessions
         SET is_current = FALSE,
             status = 'closed',
             closed_at = NOW(),
             closed_by = $3,
             updated_at = NOW()
         WHERE school_id = $1 AND status = 'active' AND id <> $2`,
        [schoolId, sessionId, actorUserId]
      );
      const result = await client.query(
        `UPDATE academic_sessions
         SET is_current = TRUE,
             status = 'active',
             closed_at = NULL,
             closed_by = NULL,
             updated_at = NOW()
         WHERE school_id = $1 AND id = $2
         RETURNING ${SESSION_SELECT}`,
        [schoolId, sessionId]
      );
      await writeSessionHistory(
        client,
        schoolId,
        actorUserId,
        sessionId,
        target.status,
        "active",
        { reason: "session_activated" }
      );
      await writeAuditEvent(
        client,
        schoolId,
        actorUserId,
        "academic_session.activated",
        "academic_session",
        String(sessionId),
        { previousStatus: target.status, nextStatus: "active" }
      );
      return result.rows[0];
    });
  } catch (error) {
    return mapConflict(
      error,
      "ACADEMIC_SESSION_CONFLICT",
      "The academic session could not be activated."
    );
  }
}

export async function closeAcademicSession(
  schoolId,
  actorUserId,
  sessionId
) {
  try {
    return await withTransaction(async (client) => {
      const current = await findSession(client, schoolId, sessionId);
      requireFound(
        current,
        "ACADEMIC_SESSION_NOT_FOUND",
        "Academic session not found."
      );
      if (current.status === "closed") {
        return current;
      }
      const result = await client.query(
        `UPDATE academic_sessions
         SET is_current = FALSE,
             status = 'closed',
             closed_at = NOW(),
             closed_by = $3,
             updated_at = NOW()
         WHERE school_id = $1 AND id = $2
         RETURNING ${SESSION_SELECT}`,
        [schoolId, sessionId, actorUserId]
      );
      await writeSessionHistory(
        client,
        schoolId,
        actorUserId,
        sessionId,
        current.status,
        "closed",
        { reason: "session_closed" }
      );
      await writeAuditEvent(
        client,
        schoolId,
        actorUserId,
        "academic_session.closed",
        "academic_session",
        String(sessionId),
        { previousStatus: current.status, nextStatus: "closed" }
      );
      return result.rows[0];
    });
  } catch (error) {
    return mapConflict(
      error,
      "ACADEMIC_SESSION_CONFLICT",
      "The academic session could not be closed."
    );
  }
}

export async function getAcademicSessionHistory(schoolId, sessionId) {
  await getAcademicSession(schoolId, sessionId);
  const result = await query(
    `SELECT
       h.id,
       h.school_id AS "schoolId",
       h.academic_session_id AS "academicSessionId",
       h.actor_user_id AS "actorUserId",
       u.full_name AS "actorName",
       h.previous_status AS "previousStatus",
       h.next_status AS "nextStatus",
       h.metadata,
       h.created_at AS "createdAt"
     FROM academic_session_history h
     LEFT JOIN app_users u
       ON u.school_id = h.school_id AND u.id = h.actor_user_id
     WHERE h.school_id = $1 AND h.academic_session_id = $2
     ORDER BY h.created_at DESC, h.id DESC`,
    [schoolId, sessionId]
  );
  return result.rows;
}

export async function createClass(schoolId, body, client = { query }) {
  const data = classData(body);
  try {
    const result = await client.query(
      `INSERT INTO classes (school_id, name, code, sort_order)
       VALUES ($1, $2, $3, $4)
       RETURNING ${CLASS_SELECT}`,
      [schoolId, data.name, data.code, data.sortOrder]
    );
    return result.rows[0];
  } catch (error) {
    return mapConflict(error, "CLASS_CONFLICT", "Class name or code already exists.");
  }
}

export async function listClasses(schoolId) {
  const result = await query(CLASSES_BY_SCHOOL, [schoolId]);
  return result.rows;
}

export async function getClass(schoolId, classId) {
  const result = await query(
    `SELECT ${CLASS_SELECT}
     FROM classes
     WHERE school_id = $1 AND id = $2`,
    [schoolId, classId]
  );
  return requireFound(result.rows[0], "CLASS_NOT_FOUND", "Class not found.");
}

export async function deleteClass(schoolId, actorUserId, classId) {
  try {
    const result = await query(
      `WITH deleted AS (
         DELETE FROM classes WHERE school_id = $1 AND id = $2 RETURNING school_id, id, name
       )
       INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
       SELECT school_id, $3, 'class.deleted', 'class', id::text, jsonb_build_object('name', name)
       FROM deleted RETURNING target_id`,
      [schoolId, classId, actorUserId],
    );
    requireFound(result.rows[0], "CLASS_NOT_FOUND", "Class not found.");
  } catch (error) {
    mapDeleteConflict(
      error,
      "CLASS_IN_USE",
      "This class is linked to sections, subjects, or other school records and cannot be deleted.",
    );
  }
}

export async function updateClass(schoolId, classId, body) {
  const fields = [];
  const values = {};
  updateTextData(body, fields, values);
  updateSortOrder(body, fields, values);
  throwIfFields(fields, "Invalid class update.");
  ensureChanges(values, "Invalid class update.");
  try {
    return await withTransaction(async (client) => {
      const current = await findClass(client, schoolId, classId);
      requireFound(current, "CLASS_NOT_FOUND", "Class not found.");
      const result = await client.query(
        `UPDATE classes
         SET name = $1, code = $2, sort_order = $3, updated_at = NOW()
         WHERE school_id = $4 AND id = $5
         RETURNING ${CLASS_SELECT}`,
        [
          values.name ?? current.name,
          values.code ?? current.code,
          values.sortOrder ?? current.sortOrder,
          schoolId,
          classId,
        ]
      );
      return result.rows[0];
    });
  } catch (error) {
    return mapConflict(error, "CLASS_CONFLICT", "Class name or code already exists.");
  }
}

async function requireWritableSession(client, schoolId, sessionId) {
  const session = await requireReference(
    client,
    `SELECT status, activate_on_start AS "activateOnStart", end_date::text AS "endDate"
     FROM academic_sessions WHERE school_id = $1 AND id = $2 FOR SHARE`,
    [schoolId, sessionId],
    "ACADEMIC_SESSION_NOT_FOUND",
    "Academic session not found."
  );
  if (session.status === "closed" || (session.activateOnStart && session.endDate < schoolToday())) {
    throw new AppError(409, "ACADEMIC_SESSION_CLOSED", "This academic session is closed.");
  }
}

export async function createSection(schoolId, body, transaction) {
  const data = sectionData(body);
  const namingFormat = body?.namingFormat ?? null;
  if (namingFormat !== null && !["letters", "roman", "numbers"].includes(namingFormat)) {
    throw validationError([{ field: "namingFormat", message: "Invalid section naming format." }]);
  }
  const insert = async (client) => {
      await requireWritableSession(client, schoolId, data.academicSessionId);
      await requireReference(
        client,
        "SELECT id FROM classes WHERE school_id = $1 AND id = $2",
        [schoolId, data.classId],
        "CLASS_NOT_FOUND",
        "Class not found."
      );
      const result = await client.query(
        `INSERT INTO sections
           (school_id, academic_session_id, class_id, name, code, sort_order, capacity, naming_format, planned_student_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          schoolId,
          data.academicSessionId,
          data.classId,
          data.name,
          data.code,
          data.sortOrder,
          data.capacity,
          namingFormat,
          data.plannedStudentCount,
        ]
      );
      return findSection(client, schoolId, result.rows[0].id);
  };
  try {
    return await (transaction ? insert(transaction) : withTransaction(insert));
  } catch (error) {
    return mapConflict(
      error,
      "SECTION_CONFLICT",
      "Section name or code already exists for this class."
    );
  }
}

export async function listSections(
  schoolId,
  classId,
  academicSessionId
) {
  const values = [schoolId];
  const clauses = ["s.school_id = $1"];
  if (classId !== undefined) {
    values.push(classId);
    clauses.push(`s.class_id = $${values.length}`);
  }
  if (academicSessionId !== undefined) {
    values.push(academicSessionId);
    clauses.push(`s.academic_session_id = $${values.length}`);
  }
  const result = await query(
    `${SECTION_ROWS} WHERE ${clauses.join(" AND ")} ${SECTION_ORDER}`,
    values
  );
  return result.rows;
}

export async function getSectionCapacitySummary(
  schoolId,
  academicSessionId
) {
  const values = [schoolId];
  const clauses = ["s.school_id = $1"];
  if (academicSessionId !== undefined) {
    values.push(academicSessionId);
    clauses.push(`s.academic_session_id = $${values.length}`);
  }
  const result = await query(
    `SELECT
       s.id AS "sectionId",
       s.school_id AS "schoolId",
       s.academic_session_id AS "academicSessionId",
       s.class_id AS "classId",
       c.name AS "className",
       s.name AS "sectionName",
       s.code AS "sectionCode",
       s.capacity,
       coalesce(o.enrolled,0) AS "enrolledCount",
       s.capacity-coalesce(o.enrolled,0) AS "availableSeats",
       'available' AS "enrollmentStatus"
     FROM sections s LEFT JOIN section_occupancy o ON o.school_id=s.school_id AND o.section_id=s.id
     JOIN classes c
       ON c.school_id = s.school_id AND c.id = s.class_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY s.academic_session_id DESC, c.sort_order ASC, s.sort_order ASC`,
    values
  );
  return result.rows;
}

export async function getSectionCapacity(schoolId, sectionId) {
  const section = await getSection(schoolId, sectionId);
  return {
    sectionId: section.id,
    academicSessionId: section.academicSessionId,
    capacity: section.capacity,
    enrolledCount: section.enrolledCount,
    availableSeats: section.capacity === null ? null : section.capacity - section.enrolledCount,
    enrollmentStatus: "available",
  };
}

export async function updateSectionCapacity(schoolId, sectionId, body) {
  const parsed = parseCapacity(body?.capacity);
  if (parsed.error) {
    throw validationError(
      [{ field: "capacity", message: parsed.error }],
      "Invalid section capacity."
    );
  }
  const section = await updateSection(schoolId, sectionId, {
    capacity: parsed.value,
  });
  return {
    sectionId: section.id,
    academicSessionId: section.academicSessionId,
    capacity: section.capacity,
    enrolledCount: section.enrolledCount,
    availableSeats: section.capacity === null ? null : section.capacity - section.enrolledCount,
    enrollmentStatus: "available",
  };
}

export async function getSection(schoolId, sectionId) {
  const result = await query(
    `SELECT ${SECTION_SELECT}
     FROM sections s
     JOIN classes c ON c.school_id = s.school_id AND c.id = s.class_id
     WHERE s.school_id = $1 AND s.id = $2`,
    [schoolId, sectionId]
  );
  return requireFound(result.rows[0], "SECTION_NOT_FOUND", "Section not found.");
}

export async function deleteSection(schoolId, actorUserId, sectionId) {
  try {
    const { rows: [{ error }] } = await query(
      `SELECT delete_school_setup_section($1, $2, $3, $4) AS error`,
      [schoolId, sectionId, actorUserId, schoolToday()],
    );
    if (error === "SECTION_NOT_FOUND") throw new AppError(404, error, "Section not found.");
    if (error === "ACADEMIC_SESSION_NOT_FOUND") throw new AppError(404, error, "Academic session not found.");
    if (error === "ACADEMIC_SESSION_CLOSED") throw new AppError(409, error, "This academic session is closed.");
  } catch (error) {
    mapDeleteConflict(
      error,
      "SECTION_IN_USE",
      "This section is linked to teacher assignments or other school records and cannot be deleted.",
    );
  }
}

export async function updateSection(schoolId, sectionId, body) {
  const fields = [];
  const values = {};
  updateTextData(body, fields, values);
  updateSortOrder(body, fields, values);
  if (body?.academicSessionId !== undefined) {
    const parsed = parsePositiveId(body.academicSessionId, "academicSessionId");
    if (parsed.error) {
      fields.push({ field: "academicSessionId", message: parsed.error });
    } else {
      values.academicSessionId = parsed.value;
    }
  }
  if (body?.capacity !== undefined) {
    const parsed = parseCapacity(body.capacity);
    if (parsed.error) fields.push({ field: "capacity", message: parsed.error });
    else values.capacity = parsed.value;
  }
  if (body?.plannedStudentCount !== undefined) {
    values.plannedStudentCount = collect(fields, "plannedStudentCount", parsePlannedStudentCount(body.plannedStudentCount));
  }
  throwIfFields(fields, "Invalid section update.");
  ensureChanges(values, "Invalid section update.");
  try {
    return await withTransaction(async (client) => {
      const current = await findSection(client, schoolId, sectionId, true);
      requireFound(current, "SECTION_NOT_FOUND", "Section not found.");
      const capacity = values.capacity === undefined ? current.capacity : values.capacity;
      const plannedStudentCount = values.plannedStudentCount === undefined
        ? current.plannedStudentCount : values.plannedStudentCount;
      const occupancy = await client.query("SELECT enrolled FROM section_occupancy WHERE school_id=$1 AND section_id=$2",[schoolId,sectionId]);
      if (capacity !== null && capacity < (occupancy.rows[0]?.enrolled ?? 0)) throw new AppError(409,"OCCUPIED_SEATS","Capacity must cover all enrolled students.");
      validateSectionPlan(capacity, plannedStudentCount);
      if (values.plannedStudentCount !== undefined) {
        await requireWritableSession(client, schoolId, values.academicSessionId ?? current.academicSessionId);
      } else if (values.academicSessionId !== undefined) {
        await requireReference(
          client,
          "SELECT id FROM academic_sessions WHERE school_id = $1 AND id = $2",
          [schoolId, values.academicSessionId],
          "ACADEMIC_SESSION_NOT_FOUND",
          "Academic session not found."
        );
      }
      await client.query(
        `UPDATE sections
         SET academic_session_id = $1,
             name = $2,
             code = $3,
             sort_order = $4,
             capacity = $5,
             planned_student_count = $6,
             updated_at = NOW()
         WHERE school_id = $7 AND id = $8`,
        [
          values.academicSessionId ?? current.academicSessionId,
          values.name ?? current.name,
          values.code ?? current.code,
          values.sortOrder ?? current.sortOrder,
          capacity,
          plannedStudentCount,
          schoolId,
          sectionId,
        ]
      );
      return findSection(client, schoolId, sectionId);
    });
  } catch (error) {
    return mapConflict(
      error,
      "SECTION_CONFLICT",
      "Section name or code already exists for this class."
    );
  }
}

function classSubjectsData(body) {
  const fields = [];
  const academicSessionId = collect(
    fields,
    "academicSessionId",
    parsePositiveId(body?.academicSessionId, "academicSessionId")
  );
  let subjectIds = [];
  if (!Array.isArray(body?.subjectIds)) {
    fields.push({
      field: "subjectIds",
      message: "subjectIds must be an array.",
    });
  } else {
    const seen = new Set();
    for (let index = 0; index < body.subjectIds.length; index += 1) {
      const parsed = parsePositiveId(
        body.subjectIds[index],
        `subjectIds[${index}]`
      );
      if (parsed.error) {
        fields.push({
          field: `subjectIds[${index}]`,
          message: parsed.error,
        });
      } else if (seen.has(parsed.value)) {
        fields.push({
          field: `subjectIds[${index}]`,
          message: "Subject identifiers must be unique.",
        });
      } else {
        seen.add(parsed.value);
        subjectIds.push(parsed.value);
      }
    }
  }
  throwIfFields(fields, "Invalid class subject payload.");
  subjectIds = subjectIds.sort((left, right) => left - right);
  return { academicSessionId, subjectIds };
}

async function findClassSubjects(
  client,
  schoolId,
  classId,
  academicSessionId
) {
  const result = await client.query(
    `SELECT
       cs.id,
       cs.school_id AS "schoolId",
       cs.academic_session_id AS "academicSessionId",
       cs.class_id AS "classId",
       cs.subject_id AS "subjectId",
       sub.name AS "subjectName",
       sub.code AS "subjectCode",
       cs.created_at AS "createdAt",
       cs.updated_at AS "updatedAt"
     FROM class_subjects cs
     JOIN subjects sub
       ON sub.school_id = cs.school_id AND sub.id = cs.subject_id
     WHERE cs.school_id = $1
       AND cs.class_id = $2
       AND cs.academic_session_id = $3
       AND cs.is_active
     ORDER BY sub.name ASC`,
    [schoolId, classId, academicSessionId]
  );
  return result.rows;
}

export async function listClassSubjects(
  schoolId,
  classId,
  academicSessionId
) {
  return withTransaction(async (client) => {
    await requireReference(
      client,
      "SELECT id FROM classes WHERE school_id = $1 AND id = $2",
      [schoolId, classId],
      "CLASS_NOT_FOUND",
      "Class not found."
    );
    await requireReference(
      client,
      "SELECT id FROM academic_sessions WHERE school_id = $1 AND id = $2",
      [schoolId, academicSessionId],
      "ACADEMIC_SESSION_NOT_FOUND",
      "Academic session not found."
    );
    return findClassSubjects(client, schoolId, classId, academicSessionId);
  });
}

export async function setClassSubjects(schoolId, classId, body) {
  const data = classSubjectsData(body);
  try {
    return await withTransaction(async (client) => {
      await requireReference(
        client,
        "SELECT id FROM classes WHERE school_id = $1 AND id = $2 FOR UPDATE",
        [schoolId, classId],
        "CLASS_NOT_FOUND",
        "Class not found."
      );
      await requireWritableSession(client, schoolId, data.academicSessionId);
      for (const subjectId of data.subjectIds) {
        await requireReference(
          client,
          "SELECT id FROM subjects WHERE school_id = $1 AND id = $2",
          [schoolId, subjectId],
          "SUBJECT_NOT_FOUND",
          "Subject not found."
        );
      }

      const assignments = await client.query(
        `SELECT 1 FROM teacher_assignments
         WHERE school_id = $1 AND class_id = $2 AND academic_session_id = $3
           AND is_active AND NOT (subject_id = ANY($4::bigint[]))
         LIMIT 1`,
        [schoolId, classId, data.academicSessionId, data.subjectIds]
      );
      if (assignments.rowCount) {
        throw new AppError(409, "CLASS_SUBJECT_IN_USE", "Deactivate its teacher assignments before removing a subject.");
      }
      await client.query(
        `UPDATE class_subjects SET is_active = FALSE, updated_at = NOW()
         WHERE school_id = $1
           AND class_id = $2
           AND academic_session_id = $3
           AND is_active AND NOT (subject_id = ANY($4::bigint[]))`,
        [schoolId, classId, data.academicSessionId, data.subjectIds]
      );
      await client.query(
        `INSERT INTO class_subjects (school_id, academic_session_id, class_id, subject_id)
         SELECT $1, $2, $3, id FROM unnest($4::bigint[]) AS requested(id)
         ON CONFLICT (school_id, academic_session_id, class_id, subject_id)
         DO UPDATE SET is_active = TRUE, updated_at = NOW()
         WHERE NOT class_subjects.is_active`,
        [schoolId, data.academicSessionId, classId, data.subjectIds]
      );
      return findClassSubjects(
        client,
        schoolId,
        classId,
        data.academicSessionId
      );
    });
  } catch (error) {
    if (error && typeof error === "object" && error.code === "23503") {
      throw new AppError(
        409,
        "CLASS_SUBJECT_IN_USE",
        "A subject in this list is used by an existing teacher assignment."
      );
    }
    return mapConflict(
      error,
      "CLASS_SUBJECT_CONFLICT",
      "The class subject list could not be saved."
    );
  }
}

export async function createSubject(schoolId, body) {
  const data = subjectData(body);
  try {
    const result = await query(
      `INSERT INTO subjects (school_id, name, code)
       VALUES ($1, $2, $3)
       RETURNING ${SUBJECT_SELECT}`,
      [schoolId, data.name, data.code]
    );
    return result.rows[0];
  } catch (error) {
    return mapConflict(
      error,
      "SUBJECT_CONFLICT",
      "Subject name or code already exists."
    );
  }
}

export async function listSubjects(schoolId) {
  const result = await query(SUBJECTS_BY_SCHOOL, [schoolId]);
  return result.rows;
}

export async function getSubject(schoolId, subjectId) {
  const result = await query(
    `SELECT ${SUBJECT_SELECT}
     FROM subjects
     WHERE school_id = $1 AND id = $2`,
    [schoolId, subjectId]
  );
  return requireFound(result.rows[0], "SUBJECT_NOT_FOUND", "Subject not found.");
}

export async function updateSubject(schoolId, subjectId, body) {
  const fields = [];
  const values = {};
  updateTextData(body, fields, values);
  throwIfFields(fields, "Invalid subject update.");
  ensureChanges(values, "Invalid subject update.");
  try {
    return await withTransaction(async (client) => {
      const current = await findSubject(client, schoolId, subjectId);
      requireFound(current, "SUBJECT_NOT_FOUND", "Subject not found.");
      const result = await client.query(
        `UPDATE subjects
         SET name = $1, code = $2, updated_at = NOW()
         WHERE school_id = $3 AND id = $4
         RETURNING ${SUBJECT_SELECT}`,
        [
          values.name ?? current.name,
          values.code ?? current.code,
          schoolId,
          subjectId,
        ]
      );
      return result.rows[0];
    });
  } catch (error) {
    return mapConflict(
      error,
      "SUBJECT_CONFLICT",
      "Subject name or code already exists."
    );
  }
}

export async function createRoom(schoolId, body, client = { query }) {
  const data = roomData(body);
  try {
    const result = await client.query(
      `INSERT INTO rooms (school_id, name, code, capacity, location)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${ROOM_SELECT}`,
      [schoolId, data.name, data.code, data.capacity, data.location]
    );
    return result.rows[0];
  } catch (error) {
    return mapConflict(error, "ROOM_CONFLICT", "Room name or code already exists.");
  }
}

export async function listRooms(schoolId) {
  const result = await query(ROOMS_BY_SCHOOL, [schoolId]);
  return result.rows;
}

export async function getRoom(schoolId, roomId) {
  const result = await query(
    `SELECT ${ROOM_SELECT}
     FROM rooms
     WHERE school_id = $1 AND id = $2`,
    [schoolId, roomId]
  );
  return requireFound(result.rows[0], "ROOM_NOT_FOUND", "Room not found.");
}

export async function updateRoom(schoolId, roomId, body) {
  const fields = [];
  const values = {};
  updateTextData(body, fields, values);
  if (body?.capacity !== undefined) {
    const parsed = parseCapacity(body.capacity);
    if (parsed.error) fields.push({ field: "capacity", message: parsed.error });
    else values.capacity = parsed.value;
  }
  if (body?.location !== undefined) {
    const parsed = optionalText(body.location, "location", 200);
    if (parsed.error) fields.push({ field: "location", message: parsed.error });
    else values.location = parsed.value;
  }
  throwIfFields(fields, "Invalid room update.");
  ensureChanges(values, "Invalid room update.");
  try {
    return await withTransaction(async (client) => {
      const current = await findRoom(client, schoolId, roomId);
      requireFound(current, "ROOM_NOT_FOUND", "Room not found.");
      const result = await client.query(
        `UPDATE rooms
         SET name = $1, code = $2, capacity = $3, location = $4, updated_at = NOW()
         WHERE school_id = $5 AND id = $6
         RETURNING ${ROOM_SELECT}`,
        [
          values.name ?? current.name,
          values.code ?? current.code,
          values.capacity !== undefined ? values.capacity : current.capacity,
          values.location !== undefined ? values.location : current.location,
          schoolId,
          roomId,
        ]
      );
      return result.rows[0];
    });
  } catch (error) {
    return mapConflict(error, "ROOM_CONFLICT", "Room name or code already exists.");
  }
}

export async function createStaffIdentity(schoolId, body, actorUserId) {
  const data = staffData(body);
  const roles = body?.roles ?? [];
  if (!Array.isArray(roles) || roles.some((role) => !VALID_ROLES.includes(role))) {
    throw validationError([{ field: "roles", message: "Select valid school roles." }]);
  }
  try {
    return await withTransaction(async (client) => {
      await requireReference(
        client,
        "SELECT id FROM app_users WHERE school_id = $1 AND id = $2",
        [schoolId, data.appUserId],
        "USER_NOT_FOUND",
        "User not found in this school."
      );
      const result = await client.query(
        `INSERT INTO staff_identities
           (school_id, app_user_id, employee_code, job_title, department, is_active)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
          schoolId,
          data.appUserId,
          data.employeeCode,
          data.jobTitle,
          data.department,
          data.isActive,
        ]
      );
      const grants = await client.query(
        `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
         SELECT $1, $2, role, $3 FROM unnest($4::text[]) AS requested(role)
         ON CONFLICT (school_id, app_user_id, role) DO NOTHING
         RETURNING role`,
        [schoolId, data.appUserId, actorUserId ?? null, [...new Set(roles)]]
      );
      for (const { role } of grants.rows) {
        await writeAuditEvent(client, schoolId, actorUserId, "role.granted", "app_user", String(data.appUserId), { role });
      }
      return findStaffIdentity(client, schoolId, result.rows[0].id);
    });
  } catch (error) {
    return mapConflict(
      error,
      "STAFF_IDENTITY_CONFLICT",
      "Staff identity already exists for this user or employee code."
    );
  }
}

export async function listStaffIdentities(schoolId) {
  const result = await query(STAFF_BY_SCHOOL, [schoolId]);
  return result.rows;
}

export async function getStaffIdentity(schoolId, staffIdentityId) {
  const result = await query(
    `SELECT ${STAFF_SELECT}
     FROM staff_identities si
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
     WHERE si.school_id = $1 AND si.id = $2`,
    [schoolId, staffIdentityId]
  );
  return requireFound(
    result.rows[0],
    "STAFF_IDENTITY_NOT_FOUND",
    "Staff identity not found."
  );
}

export async function updateStaffIdentity(schoolId, staffIdentityId, body) {
  const fields = [];
  const values = {};
  if (body?.employeeCode !== undefined) {
    const parsed = requiredText(body.employeeCode, "employeeCode", 40);
    if (parsed.error) fields.push({ field: "employeeCode", message: parsed.error });
    else values.employeeCode = parsed.value;
  }
  if (body?.jobTitle !== undefined) {
    const parsed = optionalText(body.jobTitle, "jobTitle", 120);
    if (parsed.error) fields.push({ field: "jobTitle", message: parsed.error });
    else values.jobTitle = parsed.value;
  }
  if (body?.department !== undefined) {
    const parsed = optionalText(body.department, "department", 120);
    if (parsed.error) fields.push({ field: "department", message: parsed.error });
    else values.department = parsed.value;
  }
  if (body?.isActive !== undefined) {
    const parsed = parseBoolean(body.isActive, "isActive");
    if (parsed.error) fields.push({ field: "isActive", message: parsed.error });
    else values.isActive = parsed.value;
  }
  throwIfFields(fields, "Invalid staff identity update.");
  ensureChanges(values, "Invalid staff identity update.");
  try {
    return await withTransaction(async (client) => {
      const current = await findStaffIdentity(client, schoolId, staffIdentityId);
      requireFound(
        current,
        "STAFF_IDENTITY_NOT_FOUND",
        "Staff identity not found."
      );
      await client.query(
        `UPDATE staff_identities
         SET employee_code = $1,
             job_title = $2,
             department = $3,
             is_active = $4,
             updated_at = NOW()
         WHERE school_id = $5 AND id = $6`,
        [
          values.employeeCode ?? current.employeeCode,
          values.jobTitle !== undefined ? values.jobTitle : current.jobTitle,
          values.department !== undefined
            ? values.department
            : current.department,
          values.isActive ?? current.isActive,
          schoolId,
          staffIdentityId,
        ]
      );
      return findStaffIdentity(client, schoolId, staffIdentityId);
    });
  } catch (error) {
    return mapConflict(
      error,
      "STAFF_IDENTITY_CONFLICT",
      "Employee code already exists."
    );
  }
}

async function verifyAssignmentReferences(client, schoolId, data) {
  if(data.startsOn || data.endsOn) await requireReference(client,
    "SELECT id FROM academic_sessions WHERE school_id=$1 AND id=$2 AND coalesce($3::date,start_date) BETWEEN start_date AND end_date AND coalesce($4::date,end_date) BETWEEN start_date AND end_date",
    [schoolId,data.academicSessionId,data.startsOn,data.endsOn],"INVALID_DATES","Assignment dates must fall within the session.");
  const staff = await requireReference(
    client,
    `SELECT si.is_active AND u.is_active AS is_active,
            EXISTS (SELECT 1 FROM role_grants
                    WHERE school_id = si.school_id AND app_user_id = si.app_user_id AND role = 'teacher') AS is_teacher
     FROM staff_identities si
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
     WHERE si.school_id = $1 AND si.id = $2`,
    [schoolId, data.staffIdentityId],
    "STAFF_IDENTITY_NOT_FOUND",
    "Staff identity not found."
  );
  if (!staff.is_active) {
    throw new AppError(
      409,
      "STAFF_IDENTITY_INACTIVE",
      "Cannot assign an inactive staff identity."
    );
  }
  if (!staff.is_teacher) {
    throw new AppError(409, "TEACHER_ROLE_REQUIRED", "Assign the Teacher role before assigning a section.");
  }
  await requireReference(
    client,
    "SELECT id FROM classes WHERE school_id = $1 AND id = $2 FOR UPDATE",
    [schoolId, data.classId],
    "CLASS_NOT_FOUND",
    "Class not found."
  );
  await requireWritableSession(client, schoolId, data.academicSessionId);
  const section = await requireReference(
    client,
    `SELECT id, academic_session_id
     FROM sections
     WHERE school_id = $1 AND class_id = $2 AND id = $3`,
    [schoolId, data.classId, data.sectionId],
    "SECTION_NOT_FOUND",
    "Section not found in this class."
  );
  if (section.academic_session_id !== String(data.academicSessionId)) {
    throw new AppError(409, "TEACHER_ASSIGNMENT_SCOPE_CONFLICT", "The section belongs to a different academic session.");
  }
  if (data.subjectId !== null) {
    await requireReference(
      client,
      "SELECT id FROM subjects WHERE school_id = $1 AND id = $2",
      [schoolId, data.subjectId],
      "SUBJECT_NOT_FOUND",
      "Subject not found."
    );
    const configured = await client.query(
      `SELECT id
       FROM class_subjects
       WHERE school_id = $1
         AND academic_session_id = $2
         AND class_id = $3
         AND subject_id = $4 AND is_active`,
      [
        schoolId,
        data.academicSessionId,
        data.classId,
        data.subjectId,
      ]
    );
    if (configured.rowCount === 0) {
      throw new AppError(
        409,
        "SUBJECT_NOT_CONFIGURED",
        "Subject is not configured for this class and session."
      );
    }
  }
}

export async function createTeacherAssignment(
  schoolId,
  actorUserId,
  body
) {
  const data = assignmentData(body);
  try {
    return await withTransaction(async (client) => {
      await verifyAssignmentReferences(client, schoolId, data);
      const result = await client.query(
        `INSERT INTO teacher_assignments
           (school_id, staff_identity_id, academic_session_id, class_id, section_id, subject_id, is_active,starts_on,ends_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7,$8,$9)
         RETURNING id`,
        [
          schoolId,
          data.staffIdentityId,
          data.academicSessionId,
          data.classId,
          data.sectionId,
          data.subjectId,
          data.isActive,data.startsOn,data.endsOn,
        ]
      );
      await writeAuditEvent(
        client,
        schoolId,
        actorUserId,
        "teacher_assignment.created",
        "teacher_assignment",
        String(result.rows[0].id),
        {
          staffIdentityId: data.staffIdentityId,
          academicSessionId: data.academicSessionId,
          classId: data.classId,
          sectionId: data.sectionId,
          subjectId: data.subjectId,
          isActive: data.isActive,
        }
      );
      return findAssignment(client, schoolId, result.rows[0].id);
    });
  } catch (error) {
    if (error && typeof error === "object" && error.code === "23503") {
      throw new AppError(
        409,
        "TEACHER_ASSIGNMENT_SCOPE_CONFLICT",
        "The section and subject do not belong to this class and session."
      );
    }
    return mapConflict(
      error,
      "TEACHER_ASSIGNMENT_CONFLICT",
      "This active teacher assignment already exists."
    );
  }
}

function bulkAssignmentsData(body) {
  if (!Array.isArray(body?.assignments)) {
    throw validationError(
      [{ field: "assignments", message: "assignments must be an array." }],
      "Invalid bulk assignment payload."
    );
  }
  if (body.assignments.length === 0) {
    throw validationError(
      [{ field: "assignments", message: "assignments cannot be empty." }],
      "Invalid bulk assignment payload."
    );
  }
  if (body.assignments.length > 100) {
    throw validationError(
      [{ field: "assignments", message: "A maximum of 100 assignments is allowed." }],
      "Invalid bulk assignment payload."
    );
  }
  return body.assignments.map((item, index) => {
    try {
      return assignmentData(item);
    } catch (error) {
      if (error instanceof AppError && error.fields) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          `Invalid assignment at index ${index}.`,
          error.fields.map((field) => ({
            field: `assignments[${index}].${field.field}`,
            message: field.message,
          }))
        );
      }
      throw error;
    }
  });
}

export async function createTeacherAssignmentsBulk(
  schoolId,
  actorUserId,
  body
) {
  const assignments = bulkAssignmentsData(body);
  try {
    return await withTransaction(async (client) => {
      const created = [];
      for (const data of assignments) {
        await verifyAssignmentReferences(client, schoolId, data);
        const result = await client.query(
          `INSERT INTO teacher_assignments
             (school_id, staff_identity_id, academic_session_id,
              class_id, section_id, subject_id, is_active,starts_on,ends_on)
           VALUES ($1, $2, $3, $4, $5, $6, $7,$8,$9)
           RETURNING id`,
          [
            schoolId,
            data.staffIdentityId,
            data.academicSessionId,
            data.classId,
            data.sectionId,
            data.subjectId,
            data.isActive,data.startsOn,data.endsOn,
          ]
        );
        const assignmentId = result.rows[0].id;
        await writeAuditEvent(
          client,
          schoolId,
          actorUserId,
          "teacher_assignment.created",
          "teacher_assignment",
          String(assignmentId),
          data
        );
        created.push(await findAssignment(client, schoolId, assignmentId));
      }
      return { assignments: created, createdCount: created.length };
    });
  } catch (error) {
    if (error && typeof error === "object" && error.code === "23503") {
      throw new AppError(
        409,
        "TEACHER_ASSIGNMENT_SCOPE_CONFLICT",
        "One assignment references a section or subject outside its class and session."
      );
    }
    return mapConflict(
      error,
      "TEACHER_ASSIGNMENT_CONFLICT",
      "One active teacher assignment already exists."
    );
  }
}

export async function getTeacherAssignmentHistory(schoolId, assignmentId) {
  await getTeacherAssignment(schoolId, assignmentId);
  const result = await query(
    `SELECT
       e.id,
       e.action,
       e.target_type AS "targetType",
       e.target_id AS "targetId",
       e.metadata,
       e.actor_user_id AS "actorUserId",
       u.full_name AS "actorName",
       e.created_at AS "createdAt"
     FROM audit_events e
     LEFT JOIN app_users u
       ON u.school_id = e.school_id AND u.id = e.actor_user_id
     WHERE e.school_id = $1
       AND e.target_type = 'teacher_assignment'
       AND e.target_id = $2
     ORDER BY e.created_at DESC, e.id DESC`,
    [schoolId, String(assignmentId)]
  );
  return result.rows;
}

export async function getTeacherWorkload(
  schoolId,
  { academicSessionId, staffIdentityId } = {}
) {
  const session =
    academicSessionId !== undefined
      ? await getAcademicSession(schoolId, academicSessionId)
      : await getCurrentAcademicSession(schoolId);
  if (staffIdentityId !== undefined) {
    await getStaffIdentity(schoolId, staffIdentityId);
  }
  const values = [schoolId, session.id];
  const clauses = ["si.school_id = $1", "si.is_active = TRUE"];
  if (staffIdentityId !== undefined) {
    values.push(staffIdentityId);
    clauses.push(`si.id = $${values.length}`);
  }
  const result = await query(
    `SELECT
       si.id AS "staffIdentityId",
       si.employee_code AS "employeeCode",
       u.full_name AS "staffName",
       COUNT(ta.id)::integer AS "assignmentCount",
       COUNT(DISTINCT ta.class_id)::integer AS "classCount",
       COUNT(DISTINCT ta.section_id)::integer AS "sectionCount",
       COUNT(DISTINCT ta.subject_id)::integer AS "subjectCount"
     FROM staff_identities si
     JOIN app_users u
       ON u.school_id = si.school_id AND u.id = si.app_user_id
     LEFT JOIN teacher_assignments ta
       ON ta.school_id = si.school_id
      AND ta.staff_identity_id = si.id
      AND ta.academic_session_id = $2
      AND ta.is_active = TRUE
     WHERE ${clauses.join(" AND ")}
     GROUP BY si.id, si.employee_code, u.full_name
     ORDER BY u.full_name ASC, si.employee_code ASC`,
    values
  );
  return { session, workload: result.rows };
}

export async function listAuditEvents(
  schoolId,
  { action, targetType, targetId, limit = 50, beforeId } = {}
) {
  const values = [schoolId];
  const clauses = ["e.school_id = $1"];
  const addFilter = (column, value) => {
    if (value !== undefined) {
      values.push(value);
      clauses.push(`${column} = $${values.length}`);
    }
  };
  addFilter("e.action", action);
  addFilter("e.target_type", targetType);
  addFilter("e.target_id", targetId);
  if (beforeId !== undefined) {
    values.push(beforeId);
    clauses.push(`e.id < $${values.length}`);
  }
  values.push(limit);
  const result = await query(
    `SELECT
       e.id,
       e.school_id AS "schoolId",
       e.actor_user_id AS "actorUserId",
       u.full_name AS "actorName",
       e.action,
       e.target_type AS "targetType",
       e.target_id AS "targetId",
       e.metadata,
       e.created_at AS "createdAt"
     FROM audit_events e
     LEFT JOIN app_users u
       ON u.school_id = e.school_id AND u.id = e.actor_user_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY e.id DESC
     LIMIT $${values.length}`,
    values
  );
  return result.rows;
}

export async function getAuditEvent(schoolId, auditId) {
  const result = await query(
    `SELECT
       e.id,
       e.school_id AS "schoolId",
       e.actor_user_id AS "actorUserId",
       u.full_name AS "actorName",
       e.action,
       e.target_type AS "targetType",
       e.target_id AS "targetId",
       e.metadata,
       e.created_at AS "createdAt"
     FROM audit_events e
     LEFT JOIN app_users u
       ON u.school_id = e.school_id AND u.id = e.actor_user_id
     WHERE e.school_id = $1 AND e.id = $2`,
    [schoolId, auditId]
  );
  return requireFound(result.rows[0], "AUDIT_EVENT_NOT_FOUND", "Audit event not found.");
}

export async function getAuditRecordHistory(
  schoolId,
  targetType,
  targetId
) {
  return listAuditEvents(schoolId, { targetType, targetId, limit: 100 });
}

export async function listTeacherAssignments(schoolId, filters = {}) {
  const values = [schoolId];
  const clauses = ["ta.school_id = $1"];
  const addFilter = (column, value) => {
    if (value !== undefined) {
      values.push(value);
      clauses.push(`${column} = $${values.length}`);
    }
  };
  addFilter("ta.staff_identity_id", filters.staffIdentityId);
  addFilter("ta.academic_session_id", filters.academicSessionId);
  addFilter("ta.class_id", filters.classId);
  addFilter("ta.section_id", filters.sectionId);
  addFilter("ta.subject_id", filters.subjectId);
  addFilter("ta.is_active", filters.isActive);
  const result = await query(
    `${ASSIGNMENT_ROWS} WHERE ${clauses.join(" AND ")} ${ASSIGNMENT_ORDER}`,
    values
  );
  return result.rows;
}

export async function getTeacherAssignment(schoolId, assignmentId) {
  const result = await query(
    `SELECT ${ASSIGNMENT_SELECT}
     FROM teacher_assignments ta
     JOIN staff_identities si
       ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
     JOIN app_users u
       ON u.school_id = si.school_id AND u.id = si.app_user_id
     JOIN academic_sessions sess
       ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
     JOIN classes c
       ON c.school_id = ta.school_id AND c.id = ta.class_id
     JOIN sections s
       ON s.school_id = ta.school_id
      AND s.academic_session_id = ta.academic_session_id
      AND s.class_id = ta.class_id
      AND s.id = ta.section_id
     LEFT JOIN subjects sub
       ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     WHERE ta.school_id = $1 AND ta.id = $2`,
    [schoolId, assignmentId]
  );
  return requireFound(
    result.rows[0],
    "TEACHER_ASSIGNMENT_NOT_FOUND",
    "Teacher assignment not found."
  );
}

export async function updateTeacherAssignment(
  schoolId,
  actorUserId,
  assignmentId,
  body
) {
  const parsed = parseBoolean(body?.isActive, "isActive");
  if (parsed.error) {
    throw validationError(
      [{ field: "isActive", message: parsed.error }],
      "Invalid teacher assignment update."
    );
  }
  try {
    return await withTransaction(async (client) => {
      const current = await findAssignment(client, schoolId, assignmentId);
      requireFound(
        current,
        "TEACHER_ASSIGNMENT_NOT_FOUND",
        "Teacher assignment not found."
      );
      if (parsed.value && !current.isActive) {
        await verifyAssignmentReferences(client, schoolId, current);
      }
      await client.query(
        `UPDATE teacher_assignments
         SET is_active = $1, updated_at = NOW()
         WHERE school_id = $2 AND id = $3`,
        [parsed.value, schoolId, assignmentId]
      );
      await writeAuditEvent(
        client,
        schoolId,
        actorUserId,
        parsed.value
          ? "teacher_assignment.activated"
          : "teacher_assignment.deactivated",
        "teacher_assignment",
        String(assignmentId),
        { previousIsActive: current.isActive, nextIsActive: parsed.value }
      );
      return findAssignment(client, schoolId, assignmentId);
    });
  } catch (error) {
    return mapConflict(
      error,
      "TEACHER_ASSIGNMENT_CONFLICT",
      "This active teacher assignment already exists."
    );
  }
}

async function findActiveStaffIdentityForAppUser(client, schoolId, appUserId) {
  const result = await client.query(
    `SELECT ${STAFF_SELECT}
     FROM staff_identities si
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
     WHERE si.school_id = $1 AND si.app_user_id = $2 AND si.is_active = TRUE`,
    [schoolId, appUserId]
  );
  return result.rows[0] || null;
}

export async function listAssignmentsForTeacher({
  schoolId,
  appUserId,
  academicSessionId,
}) {
  const session =
    academicSessionId !== undefined
      ? await getAcademicSession(schoolId, academicSessionId)
      : await getCurrentAcademicSession(schoolId);
  const staff = await withTransaction(async (client) =>
    findActiveStaffIdentityForAppUser(client, schoolId, appUserId)
  );
  if (!staff) {
    throw new AppError(
      403,
      "STAFF_IDENTITY_REQUIRED",
      "This teacher account has no active staff identity."
    );
  }
  const assignments = await listTeacherAssignments(schoolId, {
    staffIdentityId: staff.id,
    academicSessionId: session.id,
    isActive: true,
  });
  const today=schoolToday();
  return { session, assignments:assignments.filter(a=>(!a.startsOn||a.startsOn<=today)&&(!a.endsOn||a.endsOn>=today)) };
}

export async function checkTeacherAssignment({
  schoolId,
  appUserId,
  academicSessionId,
  classId,
  sectionId,
  subjectId,
}) {
  const session =
    academicSessionId !== undefined
      ? await getAcademicSession(schoolId, academicSessionId)
      : await getCurrentAcademicSession(schoolId);
  const staff = await withTransaction(async (client) =>
    findActiveStaffIdentityForAppUser(client, schoolId, appUserId)
  );
  if (!staff) {
    throw new AppError(
      403,
      "STAFF_IDENTITY_REQUIRED",
      "This teacher account has no active staff identity."
    );
  }
  const values = [schoolId, staff.id, session.id, classId, sectionId];
  const subjectClause =
    subjectId === undefined ? "" : `AND ta.subject_id = $${values.push(subjectId)}`;
  const result = await query(
    `SELECT ${ASSIGNMENT_SELECT}
     FROM teacher_assignments ta
     JOIN staff_identities si
       ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
     JOIN app_users u
       ON u.school_id = si.school_id AND u.id = si.app_user_id
     JOIN academic_sessions sess
       ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
     JOIN classes c
       ON c.school_id = ta.school_id AND c.id = ta.class_id
     JOIN sections s
       ON s.school_id = ta.school_id
      AND s.academic_session_id = ta.academic_session_id
      AND s.class_id = ta.class_id
      AND s.id = ta.section_id
     LEFT JOIN subjects sub
       ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     WHERE ta.school_id = $1
       AND ta.staff_identity_id = $2
       AND ta.academic_session_id = $3
       AND ta.class_id = $4
       AND ta.section_id = $5
       AND ta.is_active = TRUE
       AND (ta.starts_on IS NULL OR ta.starts_on<=(now() AT TIME ZONE 'Asia/Kolkata')::date)
       AND (ta.ends_on IS NULL OR ta.ends_on>=(now() AT TIME ZONE 'Asia/Kolkata')::date)
       ${subjectClause}
     ORDER BY ta.id ASC
     LIMIT 1`,
    values
  );
  return result.rows[0] || null;
}

function batchItems(items, field) {
  if (!Array.isArray(items) || items.length === 0) {
    throw validationError([{ field, message: "Provide at least one item." }]);
  }
  return items;
}

export async function createClassSetup(schoolId, body) {
  const groups = batchItems(body?.classes, "classes");
  const defaultCapacity = parseCapacity(body?.defaultSectionCapacity);
  if (body?.defaultSectionCapacity !== undefined && (defaultCapacity.error || defaultCapacity.value === null)) {
    throw validationError([{ field: "defaultSectionCapacity", message: "Enter a positive whole number for the school section capacity." }]);
  }
  try {
    return await withTransaction(async (client) => {
      if (defaultCapacity.value != null) {
        await client.query(
          `UPDATE schools SET default_section_capacity = $2 WHERE id = $1
           AND default_section_capacity IS DISTINCT FROM $2`,
          [schoolId, defaultCapacity.value],
        );
      }
      const createdClasses = [];
      const sections = [];
      for (const group of groups) {
        let classId = group?.classId;
        if (classId == null) {
          const created = await createClass(schoolId, group, client);
          createdClasses.push(created);
          classId = created.id;
        } else {
          const parsed = parsePositiveId(classId, "classId");
          if (parsed.error) throw validationError([{ field: "classId", message: parsed.error }]);
          requireFound(await findClass(client, schoolId, parsed.value), "CLASS_NOT_FOUND", "Class not found.");
        }
        if (group.sections !== undefined) {
          for (const section of batchItems(group.sections, "sections")) {
            const data = sectionData({ ...section, academicSessionId: body.academicSessionId, classId });
            const namingFormat = section.namingFormat ?? null;
            if (namingFormat !== null && !["letters", "roman", "numbers"].includes(namingFormat)) {
              throw validationError([{ field: "namingFormat", message: "Invalid section naming format." }]);
            }
            sections.push({ ...data, namingFormat });
          }
        }
      }
      if (sections.length) {
        const sessionId = sections[0].academicSessionId;
        await requireWritableSession(client, schoolId, sessionId);
        await client.query(
          `INSERT INTO sections
             (school_id, academic_session_id, class_id, name, code, sort_order, capacity, naming_format, planned_student_count)
           SELECT $1, $2, "classId", name, code, "sortOrder", capacity, "namingFormat", "plannedStudentCount"
           FROM jsonb_to_recordset($3::jsonb)
           AS entries("classId" bigint, name text, code text, "sortOrder" integer, capacity integer,
                      "namingFormat" text, "plannedStudentCount" integer)`,
          [schoolId, sessionId, JSON.stringify(sections)]
        );
      }
      return { createdClasses, sectionCount: sections.length };
    });
  } catch (error) {
    return mapConflict(error, "SECTION_CONFLICT", "A section name or code already exists for this class and session.");
  }
}

export async function createRoomsBulk(schoolId, body) {
  const rows = batchItems(body?.rooms, "rooms").map(roomData);
  try {
    const result = await query(
      `INSERT INTO rooms (school_id, name, code, capacity, location)
       SELECT $1, name, code, capacity, location
       FROM jsonb_to_recordset($2::jsonb)
       AS items(name text, code text, capacity integer, location text)
       RETURNING ${ROOM_SELECT}`,
      [schoolId, JSON.stringify(rows)]
    );
    return result.rows;
  } catch (error) {
    return mapConflict(error, "ROOM_CONFLICT", "A room name or code already exists.");
  }
}

async function fetchPresets(client, schoolId, presetId = null) {
  const result = await client.query(
    `${PRESET_ROWS}
     WHERE p.school_id = $1 AND ($2::bigint IS NULL OR p.id = $2)
     GROUP BY p.id
     ORDER BY p.name`,
    [schoolId, presetId]
  );
  return result.rows;
}

async function replacePresetSubjects(client, schoolId, presetId, subjectIds) {
  await client.query(
    "DELETE FROM subject_preset_items WHERE school_id = $1 AND preset_id = $2",
    [schoolId, presetId]
  );
  await client.query(
    `INSERT INTO subject_preset_items (school_id, preset_id, subject_id)
     SELECT $1, $2, id FROM unnest($3::bigint[]) AS requested(id)`,
    [schoolId, presetId, subjectIds]
  );
  return (await fetchPresets(client, schoolId, presetId))[0];
}

export async function saveSubjectPreset(schoolId, body, presetId = null) {
  const fields = [];
  const name = collect(fields, "name", requiredText(body?.name, "name", 120));
  const ids = batchItems(body?.subjectIds, "subjectIds").map((id, index) =>
    collect(fields, `subjectIds[${index}]`, parsePositiveId(id, "subjectId"))
  );
  throwIfFields(fields);
  const subjectIds = [...new Set(ids)];
  try {
    return await withTransaction(async (client) => {
      const subjects = await client.query(
        "SELECT id FROM subjects WHERE school_id = $1 AND id = ANY($2::bigint[])",
        [schoolId, subjectIds]
      );
      if (subjects.rowCount !== subjectIds.length) {
        throw new AppError(404, "SUBJECT_NOT_FOUND", "One or more subjects were not found.");
      }
      const result = presetId === null
        ? await client.query("INSERT INTO subject_presets (school_id, name) VALUES ($1, $2) RETURNING id", [schoolId, name])
        : await client.query("UPDATE subject_presets SET name = $2 WHERE school_id = $1 AND id = $3 RETURNING id", [schoolId, name, presetId]);
      const preset = requireFound(result.rows[0], "PRESET_NOT_FOUND", "Subject preset not found.");
      return replacePresetSubjects(client, schoolId, preset.id, subjectIds);
    });
  } catch (error) {
    return mapConflict(error, "PRESET_CONFLICT", "A preset with this name already exists.");
  }
}

export async function createCommonPreset(schoolId) {
  return withTransaction(async (client) => {
    // Preset creation serializes repeated starter requests without overwriting an edited list.
    const created = await client.query(
      `INSERT INTO subject_presets (school_id, name) VALUES ($1, 'Common subjects')
       ON CONFLICT (school_id, lower(name)) DO NOTHING RETURNING id`,
      [schoolId]
    );
    if (!created.rowCount) {
      return (await fetchPresets(client, schoolId)).find((preset) => preset.name.toLowerCase() === "common subjects");
    }
    const ids = [];
    for (const name of ["English", "Mathematics", "Science", "Social Science"]) {
      const existing = await client.query(
        "SELECT id FROM subjects WHERE school_id = $1 AND lower(name) = lower($2) ORDER BY id LIMIT 1",
        [schoolId, name]
      );
      if (existing.rowCount) {
        ids.push(existing.rows[0].id);
        continue;
      }
      const subject = await client.query(
        `INSERT INTO subjects (school_id, name, code) VALUES ($1, $2, $3)
         ON CONFLICT (school_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [schoolId, name, `SUB-${randomUUID()}`]
      );
      ids.push(subject.rows[0].id);
    }
    return replacePresetSubjects(client, schoolId, created.rows[0].id, ids);
  });
}

export async function clearSchoolSetup(schoolId, actorUserId) {
  try {
    const { rows: [{ cleared }] } = await query(
      `SELECT clear_school_setup($1, $2) AS cleared`, [schoolId, actorUserId],
    );
    requireFound(cleared, "SCHOOL_NOT_FOUND", "School not found.");
  } catch (error) {
    if (error.code === "40P01" || error.code === "40001") {
      throw new AppError(409, "SETUP_CHANGED", "School setup changed during the reset. Try again.");
    }
    mapDeleteConflict(error, "SETUP_IN_USE", "School setup is linked to records outside the setup workspace and could not be cleared.");
  }
}

export async function getSchoolSetup(schoolId) {
  const { rows: [workspace] } = await query(
    `SELECT
       (SELECT default_section_capacity FROM schools WHERE id = $1) AS "defaultSectionCapacity",
       ${aggregateRows(SESSIONS_BY_SCHOOL)} AS sessions,
       ${aggregateRows(CLASSES_BY_SCHOOL)} AS classes,
       ${aggregateRows(`${SECTION_ROWS} WHERE s.school_id = $1 ${SECTION_ORDER}`)} AS sections,
       ${aggregateRows(SUBJECTS_BY_SCHOOL)} AS subjects,
       ${aggregateRows(ROOMS_BY_SCHOOL)} AS rooms,
       ${aggregateRows(STAFF_BY_SCHOOL)} AS staff,
       ${aggregateRows(`${ASSIGNMENT_ROWS} WHERE ta.school_id = $1 AND ta.is_active ${ASSIGNMENT_ORDER}`)} AS assignments,
       ${aggregateRows(`${PRESET_ROWS} WHERE p.school_id = $1 GROUP BY p.id ORDER BY p.name`)} AS "subjectPresets",
       ${aggregateRows(`SELECT academic_session_id::text AS "sessionId", class_id::text AS "classId",
                               ARRAY_AGG(subject_id::text ORDER BY subject_id) AS "subjectIds"
                        FROM class_subjects WHERE school_id = $1 AND is_active
                        GROUP BY academic_session_id, class_id`)} AS "classSubjects",
       ${aggregateRows(`SELECT u.id::text AS id, u.full_name AS "fullName", u.email,
                               ARRAY(SELECT r.role FROM role_grants r
                                     WHERE r.school_id = u.school_id AND r.app_user_id = u.id ORDER BY r.role) AS roles
                        FROM app_users u WHERE u.school_id = $1 AND u.is_active
                        AND NOT EXISTS (SELECT 1 FROM staff_identities si
                                        WHERE si.school_id = u.school_id AND si.app_user_id = u.id)
                        ORDER BY u.full_name, u.id`)} AS accounts`,
    [schoolId],
  );
  const today = schoolToday();
  return { ...workspace, today, sessions: resolveAcademicSessions(workspace.sessions, today) };
}

export async function getTeacherWorkspace(schoolId, appUserId) {
  const { rows: [{ sessions, assignments, staffLinked }] } = await query(
    `SELECT
       EXISTS (SELECT 1 FROM staff_identities
               WHERE school_id = $1 AND app_user_id = $2 AND is_active) AS "staffLinked",
       ${aggregateRows(SESSIONS_BY_SCHOOL)} AS sessions,
       ${aggregateRows(`${ASSIGNMENT_ROWS}
                        WHERE ta.school_id = $1 AND si.app_user_id = $2 AND si.is_active AND ta.is_active
                        AND (ta.starts_on IS NULL OR ta.starts_on<=(now() AT TIME ZONE 'Asia/Kolkata')::date)
                        AND (ta.ends_on IS NULL OR ta.ends_on>=(now() AT TIME ZONE 'Asia/Kolkata')::date)
                        ${ASSIGNMENT_ORDER}`)} AS assignments`,
    [schoolId, appUserId],
  );
  const assignedSessions = new Set(assignments.map((assignment) => assignment.academicSessionId));
  return {
    staffLinked,
    sessions: resolveAcademicSessions(sessions, schoolToday())
      .filter((session) => session.isCurrent || assignedSessions.has(session.id)),
    assignments,
  };
}
