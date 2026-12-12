import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

const SESSION_SELECT = `
  id,
  school_id AS "schoolId",
  name,
  start_date::text AS "startDate",
  end_date::text AS "endDate",
  is_current AS "isCurrent",
  status,
  closed_at AS "closedAt",
  closed_by AS "closedBy",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const CLASS_SELECT = `
  id,
  school_id AS "schoolId",
  name,
  code,
  sort_order AS "sortOrder",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const SECTION_SELECT = `
  s.id,
  s.school_id AS "schoolId",
  s.class_id AS "classId",
  c.name AS "className",
  s.academic_session_id AS "academicSessionId",
  s.name,
  s.code,
  s.sort_order AS "sortOrder",
  s.capacity,
  s.created_at AS "createdAt",
  s.updated_at AS "updatedAt"
`;

const SUBJECT_SELECT = `
  id,
  school_id AS "schoolId",
  name,
  code,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const ROOM_SELECT = `
  id,
  school_id AS "schoolId",
  name,
  code,
  capacity,
  location,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const STAFF_SELECT = `
  si.id,
  si.school_id AS "schoolId",
  si.app_user_id AS "appUserId",
  u.full_name AS "fullName",
  u.email,
  si.employee_code AS "employeeCode",
  si.job_title AS "jobTitle",
  si.department,
  si.is_active AS "isActive",
  si.created_at AS "createdAt",
  si.updated_at AS "updatedAt"
`;

const ASSIGNMENT_SELECT = `
  ta.id,
  ta.school_id AS "schoolId",
  ta.staff_identity_id AS "staffIdentityId",
  si.employee_code AS "employeeCode",
  u.full_name AS "staffName",
  ta.academic_session_id AS "academicSessionId",
  sess.name AS "sessionName",
  ta.class_id AS "classId",
  c.name AS "className",
  ta.section_id AS "sectionId",
  s.name AS "sectionName",
  ta.subject_id AS "subjectId",
  sub.name AS "subjectName",
  ta.is_active AS "isActive",
  ta.created_at AS "createdAt",
  ta.updated_at AS "updatedAt"
`;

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
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return { error: "capacity must be a positive integer." };
  }
  return { value: parsed };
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
  throwIfFields(fields, "Invalid academic session payload.");
  if (endDate < startDate) {
    throw validationError(
      [{ field: "endDate", message: "endDate cannot precede startDate." }],
      "Invalid academic session dates."
    );
  }
  return { name, startDate, endDate, isCurrent };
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
  throwIfFields(fields, "Invalid section payload.");
  return { academicSessionId, classId, name, code, sortOrder, capacity };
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
  throwIfFields(fields, "Invalid teacher assignment payload.");
  return {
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

async function findSection(client, schoolId, sectionId) {
  const result = await client.query(
    `SELECT ${SECTION_SELECT}
     FROM sections s
     JOIN classes c ON c.school_id = s.school_id AND c.id = s.class_id
     WHERE s.school_id = $1 AND s.id = $2`,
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
       ON s.school_id = ta.school_id AND s.class_id = ta.class_id AND s.id = ta.section_id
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
           (school_id, name, start_date, end_date, is_current, status)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${SESSION_SELECT}`,
        [
          schoolId,
          data.name,
          data.startDate,
          data.endDate,
          data.isCurrent,
          data.isCurrent ? "active" : "upcoming",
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

export async function listAcademicSessions(schoolId) {
  const result = await query(
    `SELECT ${SESSION_SELECT}
     FROM academic_sessions
     WHERE school_id = $1
     ORDER BY start_date DESC, id DESC`,
    [schoolId]
  );
  return result.rows;
}

export async function getAcademicSession(schoolId, sessionId) {
  const result = await query(
    `SELECT ${SESSION_SELECT}
     FROM academic_sessions
     WHERE school_id = $1 AND id = $2`,
    [schoolId, sessionId]
  );
  return requireFound(
    result.rows[0],
    "ACADEMIC_SESSION_NOT_FOUND",
    "Academic session not found."
  );
}

export async function getCurrentAcademicSession(schoolId) {
  const result = await query(
    `SELECT ${SESSION_SELECT}
     FROM academic_sessions
     WHERE school_id = $1 AND is_current = TRUE`,
    [schoolId]
  );
  return requireFound(
    result.rows[0],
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

export async function createClass(schoolId, body) {
  const data = classData(body);
  try {
    const result = await query(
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
  const result = await query(
    `SELECT ${CLASS_SELECT}
     FROM classes
     WHERE school_id = $1
     ORDER BY sort_order ASC, name ASC`,
    [schoolId]
  );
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

export async function createSection(schoolId, body) {
  const data = sectionData(body);
  try {
    return await withTransaction(async (client) => {
      const session = await requireReference(
        client,
        "SELECT id, status FROM academic_sessions WHERE school_id = $1 AND id = $2",
        [schoolId, data.academicSessionId],
        "ACADEMIC_SESSION_NOT_FOUND",
        "Academic session not found."
      );
      if (session.status === "closed") {
        throw new AppError(
          409,
          "ACADEMIC_SESSION_CLOSED",
          "New sections cannot be created for a closed academic session."
        );
      }
      await requireReference(
        client,
        "SELECT id FROM classes WHERE school_id = $1 AND id = $2",
        [schoolId, data.classId],
        "CLASS_NOT_FOUND",
        "Class not found."
      );
      const result = await client.query(
        `INSERT INTO sections
           (school_id, academic_session_id, class_id, name, code, sort_order, capacity)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          schoolId,
          data.academicSessionId,
          data.classId,
          data.name,
          data.code,
          data.sortOrder,
          data.capacity,
        ]
      );
      return findSection(client, schoolId, result.rows[0].id);
    });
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
    `SELECT ${SECTION_SELECT}
     FROM sections s
     JOIN classes c ON c.school_id = s.school_id AND c.id = s.class_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY s.sort_order ASC, s.name ASC`,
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
       NULL::integer AS "enrolledCount",
       NULL::integer AS "availableSeats",
       'enrollment_tracking_unavailable' AS "enrollmentStatus"
     FROM sections s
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
    enrolledCount: null,
    availableSeats: null,
    enrollmentStatus: "enrollment_tracking_unavailable",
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
    enrolledCount: null,
    availableSeats: null,
    enrollmentStatus: "enrollment_tracking_unavailable",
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
  throwIfFields(fields, "Invalid section update.");
  ensureChanges(values, "Invalid section update.");
  try {
    return await withTransaction(async (client) => {
      const current = await findSection(client, schoolId, sectionId);
      requireFound(current, "SECTION_NOT_FOUND", "Section not found.");
      if (values.academicSessionId !== undefined) {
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
             updated_at = NOW()
         WHERE school_id = $6 AND id = $7`,
        [
          values.academicSessionId ?? current.academicSessionId,
          values.name ?? current.name,
          values.code ?? current.code,
          values.sortOrder ?? current.sortOrder,
          values.capacity !== undefined ? values.capacity : current.capacity,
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
        "SELECT id FROM classes WHERE school_id = $1 AND id = $2",
        [schoolId, classId],
        "CLASS_NOT_FOUND",
        "Class not found."
      );
      const session = await requireReference(
        client,
        "SELECT id, status FROM academic_sessions WHERE school_id = $1 AND id = $2",
        [schoolId, data.academicSessionId],
        "ACADEMIC_SESSION_NOT_FOUND",
        "Academic session not found."
      );
      if (session.status === "closed") {
        throw new AppError(
          409,
          "ACADEMIC_SESSION_CLOSED",
          "New class subjects cannot be configured for a closed academic session."
        );
      }
      for (const subjectId of data.subjectIds) {
        await requireReference(
          client,
          "SELECT id FROM subjects WHERE school_id = $1 AND id = $2",
          [schoolId, subjectId],
          "SUBJECT_NOT_FOUND",
          "Subject not found."
        );
      }

      await client.query(
        `DELETE FROM class_subjects
         WHERE school_id = $1
           AND class_id = $2
           AND academic_session_id = $3`,
        [schoolId, classId, data.academicSessionId]
      );
      for (const subjectId of data.subjectIds) {
        await client.query(
          `INSERT INTO class_subjects
             (school_id, academic_session_id, class_id, subject_id)
           VALUES ($1, $2, $3, $4)`,
          [schoolId, data.academicSessionId, classId, subjectId]
        );
      }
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
  const result = await query(
    `SELECT ${SUBJECT_SELECT}
     FROM subjects
     WHERE school_id = $1
     ORDER BY name ASC`,
    [schoolId]
  );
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

export async function createRoom(schoolId, body) {
  const data = roomData(body);
  try {
    const result = await query(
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
  const result = await query(
    `SELECT ${ROOM_SELECT}
     FROM rooms
     WHERE school_id = $1
     ORDER BY name ASC`,
    [schoolId]
  );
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

export async function createStaffIdentity(schoolId, body) {
  const data = staffData(body);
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
  const result = await query(
    `SELECT ${STAFF_SELECT}
     FROM staff_identities si
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
     WHERE si.school_id = $1
     ORDER BY si.employee_code ASC`,
    [schoolId]
  );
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
  const staff = await requireReference(
    client,
    "SELECT id, is_active FROM staff_identities WHERE school_id = $1 AND id = $2",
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
  const session = await requireReference(
    client,
    "SELECT id, status FROM academic_sessions WHERE school_id = $1 AND id = $2",
    [schoolId, data.academicSessionId],
    "ACADEMIC_SESSION_NOT_FOUND",
    "Academic session not found."
  );
  if (session.status === "closed") {
    throw new AppError(
      409,
      "ACADEMIC_SESSION_CLOSED",
      "New assignments cannot be created for a closed academic session."
    );
  }
  await requireReference(
    client,
    "SELECT id FROM classes WHERE school_id = $1 AND id = $2",
    [schoolId, data.classId],
    "CLASS_NOT_FOUND",
    "Class not found."
  );
  await requireReference(
    client,
    `SELECT id
     FROM sections
     WHERE school_id = $1 AND class_id = $2 AND id = $3`,
    [schoolId, data.classId, data.sectionId],
    "SECTION_NOT_FOUND",
    "Section not found in this class."
  );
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
         AND subject_id = $4`,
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
           (school_id, staff_identity_id, academic_session_id, class_id, section_id, subject_id, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          schoolId,
          data.staffIdentityId,
          data.academicSessionId,
          data.classId,
          data.sectionId,
          data.subjectId,
          data.isActive,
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
              class_id, section_id, subject_id, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id`,
          [
            schoolId,
            data.staffIdentityId,
            data.academicSessionId,
            data.classId,
            data.sectionId,
            data.subjectId,
            data.isActive,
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
       ON s.school_id = ta.school_id AND s.class_id = ta.class_id AND s.id = ta.section_id
     LEFT JOIN subjects sub
       ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY sess.start_date DESC, c.sort_order ASC, s.sort_order ASC, si.employee_code ASC`,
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
       ON s.school_id = ta.school_id AND s.class_id = ta.class_id AND s.id = ta.section_id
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
  return { session, assignments };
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
       ON s.school_id = ta.school_id AND s.class_id = ta.class_id AND s.id = ta.section_id
     LEFT JOIN subjects sub
       ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     WHERE ta.school_id = $1
       AND ta.staff_identity_id = $2
       AND ta.academic_session_id = $3
       AND ta.class_id = $4
       AND ta.section_id = $5
       AND ta.is_active = TRUE
       ${subjectClause}
     ORDER BY ta.id ASC
     LIMIT 1`,
    values
  );
  return result.rows[0] || null;
}
