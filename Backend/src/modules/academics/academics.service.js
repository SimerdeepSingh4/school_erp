import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

const ID = /^[1-9]\d*$/;
const TYPES = new Set(["homework", "notice"]);
const AUDIENCES = new Set(["class", "section", "subject"]);

function positiveId(value, field) {
  const text = String(value ?? "");
  if (!ID.test(text)) throw new AppError(400, "VALIDATION_ERROR", `Valid ${field} is required.`);
  return text;
}

export function validateAcademicPublicationPayload(input) {
  const fields = [];
  const type = input?.type;
  const audienceType = input?.audienceType;
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  const body = typeof input?.body === "string" ? input.body.trim() : "";
  if (!TYPES.has(type)) fields.push({ field: "type", message: "Choose homework or notice." });
  if (!AUDIENCES.has(audienceType)) fields.push({ field: "audienceType", message: "Choose a supported audience." });
  if (!title || title.length > 160) fields.push({ field: "title", message: "Title must contain 1 to 160 characters." });
  if (!body || body.length > 10000) fields.push({ field: "body", message: "Content must contain 1 to 10000 characters." });
  const publicationDate = typeof input?.publicationDate === "string" ? input.publicationDate : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publicationDate) || Number.isNaN(Date.parse(`${publicationDate}T00:00:00Z`)) || new Date(`${publicationDate}T00:00:00Z`).toISOString().slice(0, 10) !== publicationDate) {
    fields.push({ field: "publicationDate", message: "Use a valid YYYY-MM-DD date." });
  }
  let dueDate = input?.dueDate || null;
  if (dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(`${dueDate}T00:00:00Z`)) || new Date(`${dueDate}T00:00:00Z`).toISOString().slice(0, 10) !== dueDate)) {
    fields.push({ field: "dueDate", message: "Use a valid YYYY-MM-DD due date." });
  }
  if (dueDate && publicationDate && dueDate < publicationDate) fields.push({ field: "dueDate", message: "Due date cannot be before the publication date." });
  if (fields.length) throw new AppError(400, "VALIDATION_ERROR", "Invalid academic publication details.", fields);
  return {
    type, audienceType, title, body, publicationDate, dueDate,
    academicSessionId: positiveId(input.academicSessionId, "academicSessionId"),
    classId: positiveId(input.classId, "classId"),
    sectionId: audienceType === "class" ? null : positiveId(input.sectionId, "sectionId"),
    subjectId: audienceType === "subject" ? positiveId(input.subjectId, "subjectId") : null,
  };
}

async function requireAudienceAssignment(client, { schoolId, appUserId, audience }) {
  const assignment = await client.query(
    `SELECT ta.id
     FROM teacher_assignments ta
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
     JOIN app_users au ON au.school_id = si.school_id AND au.id = si.app_user_id AND au.is_active
     JOIN role_grants rg ON rg.school_id = au.school_id AND rg.app_user_id = au.id AND rg.role = 'teacher'
     JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
     WHERE ta.school_id = $1 AND si.app_user_id = $2 AND si.is_active
       AND ta.is_active AND sess.status <> 'closed'
       AND ta.academic_session_id = $3 AND ta.class_id = $4
       AND ($5::bigint IS NULL OR ta.section_id = $5)
       AND (
         ($6 = 'class' AND ta.subject_id IS NULL)
         OR ($6 = 'section' AND ta.subject_id IS NULL)
         OR ($6 = 'subject' AND ta.section_id = $5 AND ta.subject_id = $7)
       )
     LIMIT 1 FOR UPDATE OF ta`,
    [schoolId, appUserId, audience.academicSessionId, audience.classId, audience.sectionId, audience.audienceType, audience.subjectId],
  );
  if (!assignment.rowCount) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "You are not assigned to publish for this audience.");
}

async function history(client, { schoolId, publicationId, actorUserId, eventType, snapshot }) {
  await client.query(
    `INSERT INTO academic_publication_history
       (school_id, publication_id, actor_app_user_id, event_type, version, snapshot)
     SELECT $1, $2, $3, $4, COALESCE(MAX(version), 0) + 1, $5::jsonb
     FROM academic_publication_history WHERE school_id = $1 AND publication_id = $2`,
    [schoolId, publicationId, actorUserId, eventType, JSON.stringify(snapshot)],
  );
}

function publicationFields(row) {
  return {
    id: String(row.id), type: row.content_type, audienceType: row.audience_type,
    academicSessionId: String(row.academic_session_id), classId: String(row.class_id),
    sectionId: row.section_id == null ? null : String(row.section_id),
    subjectId: row.subject_id == null ? null : String(row.subject_id),
    audienceLabel: row.audience_type === "class" ? row.class_name
      : row.audience_type === "section" ? `${row.class_name} · ${row.section_name}`
        : `${row.class_name} · ${row.section_name} · ${row.subject_name}`,
    title: row.title, body: row.body, publicationDate: row.publication_date,
    dueDate: row.due_date, status: row.status, publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

export async function listTeacherPublications({ schoolId, appUserId, status }) {
  const result = await query(
    `SELECT ap.id, ap.content_type, ap.audience_type, ap.academic_session_id, ap.class_id,
            ap.section_id, ap.subject_id, c.name AS class_name, s.name AS section_name, sub.name AS subject_name,
            ap.title, ap.body, ap.publication_date::text, ap.due_date::text, ap.status, ap.published_at, ap.updated_at
     FROM academic_publications ap
     JOIN classes c ON c.school_id = ap.school_id AND c.id = ap.class_id
     LEFT JOIN sections s ON s.school_id = ap.school_id AND s.id = ap.section_id
     LEFT JOIN subjects sub ON sub.school_id = ap.school_id AND sub.id = ap.subject_id
     WHERE ap.school_id = $1 AND ap.owner_app_user_id = $2 AND ($3::text IS NULL OR ap.status = $3)
     ORDER BY ap.updated_at DESC LIMIT 200`,
    [schoolId, appUserId, status || null],
  );
  return result.rows.map(publicationFields);
}

export async function saveTeacherDraft({ schoolId, appUserId, publicationId, payload }) {
  const data = validateAcademicPublicationPayload(payload);
  return withTransaction(async (client) => {
    await requireAudienceAssignment(client, { schoolId, appUserId, audience: data });
    const session = await client.query(
      `SELECT start_date::text AS start_date, end_date::text AS end_date
       FROM academic_sessions WHERE school_id = $1 AND id = $2 FOR UPDATE`,
      [schoolId, data.academicSessionId],
    );
    if (!session.rowCount || data.publicationDate < session.rows[0].start_date || data.publicationDate > session.rows[0].end_date) {
      throw new AppError(400, "DATE_OUTSIDE_SESSION", "Publication date must fall within the selected academic session.");
    }
    let result;
    if (publicationId) {
      const id = positiveId(publicationId, "publicationId");
      result = await client.query(
        `UPDATE academic_publications SET academic_session_id = $1, content_type = $2,
           audience_type = $3, class_id = $4, section_id = $5, subject_id = $6,
           title = $7, body = $8, publication_date = $9, due_date = $10, updated_at = NOW()
         WHERE school_id = $11 AND id = $12 AND owner_app_user_id = $13 AND status = 'draft'
         RETURNING *`,
        [data.academicSessionId, data.type, data.audienceType, data.classId, data.sectionId, data.subjectId,
          data.title, data.body, data.publicationDate, data.dueDate, schoolId, id, appUserId],
      );
      if (!result.rowCount) throw new AppError(404, "DRAFT_NOT_FOUND", "Editable draft not found.");
    } else {
      result = await client.query(
        `INSERT INTO academic_publications
           (school_id, academic_session_id, owner_app_user_id, content_type, audience_type,
            class_id, section_id, subject_id, title, body, publication_date, due_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [schoolId, data.academicSessionId, appUserId, data.type, data.audienceType, data.classId,
          data.sectionId, data.subjectId, data.title, data.body, data.publicationDate, data.dueDate],
      );
    }
    const item = publicationFields(result.rows[0]);
    await history(client, { schoolId, publicationId: item.id, actorUserId: appUserId, eventType: "draft_saved", snapshot: item });
    return item;
  });
}

export async function publishTeacherDraft({ schoolId, appUserId, publicationId }) {
  const id = positiveId(publicationId, "publicationId");
  return withTransaction(async (client) => {
    const current = await client.query(
      "SELECT * FROM academic_publications WHERE school_id = $1 AND id = $2 AND owner_app_user_id = $3 AND status = 'draft' FOR UPDATE",
      [schoolId, id, appUserId],
    );
    if (!current.rowCount) throw new AppError(404, "DRAFT_NOT_FOUND", "Publishable draft not found.");
    const row = current.rows[0];
    await requireAudienceAssignment(client, { schoolId, appUserId, audience: {
      academicSessionId: String(row.academic_session_id), classId: String(row.class_id), sectionId: row.section_id == null ? null : String(row.section_id),
      subjectId: row.subject_id == null ? null : String(row.subject_id), audienceType: row.audience_type,
    } });
    const published = await client.query(
      `UPDATE academic_publications SET status = 'published', published_by = $1, published_at = NOW(), updated_at = NOW()
       WHERE school_id = $2 AND id = $3 AND status = 'draft' RETURNING *`,
      [appUserId, schoolId, id],
    );
    const item = publicationFields(published.rows[0]);
    await history(client, { schoolId, publicationId: id, actorUserId: appUserId, eventType: "published", snapshot: item });
    return item;
  });
}

export async function getTeacherPublicationHistory({ schoolId, appUserId, publicationId }) {
  const id = positiveId(publicationId, "publicationId");
  const result = await query(
    `SELECT h.event_type AS "eventType", h.version, h.snapshot,
            h.occurred_at AS "occurredAt", u.full_name AS "actorName"
     FROM academic_publication_history h
     JOIN academic_publications ap ON ap.school_id = h.school_id AND ap.id = h.publication_id
     JOIN app_users u ON u.school_id = h.school_id AND u.id = h.actor_app_user_id
     WHERE h.school_id = $1 AND h.publication_id = $2 AND ap.owner_app_user_id = $3
     ORDER BY h.version DESC`,
    [schoolId, id, appUserId],
  );
  if (!result.rowCount) {
    const item = await query("SELECT 1 FROM academic_publications WHERE school_id = $1 AND id = $2 AND owner_app_user_id = $3", [schoolId, id, appUserId]);
    if (!item.rowCount) throw new AppError(404, "PUBLICATION_NOT_FOUND", "Academic content not found.");
  }
  return result.rows;
}

const studentVisibility = `EXISTS (
  SELECT 1 FROM student_account_links sal
  JOIN app_users au ON au.school_id = sal.school_id AND au.id = sal.app_user_id AND au.is_active
  JOIN role_grants rg ON rg.school_id = au.school_id AND rg.app_user_id = au.id AND rg.role = 'student'
  JOIN student_enrolments e ON e.school_id = sal.school_id AND e.student_id = sal.student_id
  JOIN student_section_placements p ON p.school_id = e.school_id AND p.enrolment_id = e.id
  WHERE sal.school_id = ap.school_id AND sal.app_user_id = $2
    AND e.academic_session_id = ap.academic_session_id
    AND ap.publication_date <= (NOW() AT TIME ZONE 'Asia/Kolkata')::date
    AND p.class_id = ap.class_id
    AND (ap.audience_type = 'class'
      OR (ap.audience_type = 'section' AND p.section_id = ap.section_id)
      OR (ap.audience_type = 'subject' AND p.section_id = ap.section_id))
    AND p.effective_from <= ap.publication_date
    AND (p.effective_to IS NULL OR ap.publication_date < p.effective_to)
    AND e.status IN ('active', 'withdrawn', 'completed')
)`;

export async function listStudentPublications({ schoolId, appUserId, type }) {
  if (type && !TYPES.has(type)) throw new AppError(400, "VALIDATION_ERROR", "Invalid publication type.");
  const result = await query(
    `SELECT ap.id, ap.content_type, ap.audience_type, ap.academic_session_id, ap.class_id,
            ap.section_id, ap.subject_id, c.name AS class_name, s.name AS section_name, sub.name AS subject_name,
            ap.title, ap.body, ap.publication_date::text,
            ap.due_date::text, ap.status, ap.published_at, ap.updated_at
     FROM academic_publications ap
     JOIN classes c ON c.school_id = ap.school_id AND c.id = ap.class_id
     LEFT JOIN sections s ON s.school_id = ap.school_id AND s.id = ap.section_id
     LEFT JOIN subjects sub ON sub.school_id = ap.school_id AND sub.id = ap.subject_id
     WHERE ap.school_id = $1 AND ap.status = 'published'
       AND ($3::text IS NULL OR ap.content_type = $3)
       AND ${studentVisibility}
     ORDER BY ap.publication_date DESC, ap.id DESC LIMIT 200`,
    [schoolId, appUserId, type || null],
  );
  return result.rows.map(publicationFields);
}

export async function getStudentPublication({ schoolId, appUserId, publicationId }) {
  const id = positiveId(publicationId, "publicationId");
  const result = await query(
    `SELECT ap.id, ap.content_type, ap.audience_type, ap.academic_session_id, ap.class_id,
            ap.section_id, ap.subject_id, c.name AS class_name, s.name AS section_name, sub.name AS subject_name,
            ap.title, ap.body, ap.publication_date::text,
            ap.due_date::text, ap.status, ap.published_at, ap.updated_at
     FROM academic_publications ap
     JOIN classes c ON c.school_id = ap.school_id AND c.id = ap.class_id
     LEFT JOIN sections s ON s.school_id = ap.school_id AND s.id = ap.section_id
     LEFT JOIN subjects sub ON sub.school_id = ap.school_id AND sub.id = ap.subject_id
     WHERE ap.school_id = $1 AND ap.id = $3 AND ap.status = 'published'
       AND ${studentVisibility}`,
    [schoolId, appUserId, id],
  );
  if (!result.rowCount) throw new AppError(404, "PUBLICATION_NOT_FOUND", "Published academic content not found.");
  return publicationFields(result.rows[0]);
}
