import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

const ID = /^[1-9]\d*$/;
const MARK_STATUSES = new Set(["missing", "marked", "absent"]);

function cleanId(value, field) {
  const text = String(value ?? "");
  if (!ID.test(text)) throw new AppError(400, "VALIDATION_ERROR", `Valid ${field} is required.`, [{ field, message: "Use a positive identifier." }]);
  return text;
}

function cleanDate(value) {
  const date = String(value ?? "");
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new AppError(400, "VALIDATION_ERROR", "A valid result date is required.", [{ field: "resultDate", message: "Use a valid YYYY-MM-DD date." }]);
  }
  return date;
}

function cleanSubjects(subjects) {
  if (!Array.isArray(subjects) || subjects.length === 0) throw new AppError(400, "VALIDATION_ERROR", "Add at least one subject.", [{ field: "subjects", message: "At least one subject is required." }]);
  const seen = new Set();
  return subjects.map((subject, index) => {
    const subjectId = cleanId(subject?.subjectId, `subjects.${index}.subjectId`);
    const teacherAssignmentId = cleanId(subject?.teacherAssignmentId, `subjects.${index}.teacherAssignmentId`);
    const maximumMarks = Number(subject?.maximumMarks);
    const passingMarks = Number(subject?.passingMarks);
    if (seen.has(subjectId)) throw new AppError(400, "VALIDATION_ERROR", "A subject can only be configured once.", [{ field: `subjects.${index}.subjectId`, message: "Remove duplicate subjects." }]);
    seen.add(subjectId);
    if (!Number.isFinite(maximumMarks) || maximumMarks <= 0 || !Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > maximumMarks) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid marks configuration.", [{ field: `subjects.${index}`, message: "Maximum marks must be positive and passing marks must be between zero and maximum." }]);
    }
    return { subjectId, teacherAssignmentId, maximumMarks, passingMarks };
  });
}

export function validateResultPayload(payload) {
  const name = String(payload?.name ?? "").trim();
  if (!name || name.length > 120) throw new AppError(400, "VALIDATION_ERROR", "Result name is required.", [{ field: "name", message: "Use 1 to 120 characters." }]);
  return {
    academicSessionId: cleanId(payload?.academicSessionId, "academicSessionId"),
    classId: cleanId(payload?.classId, "classId"),
    sectionId: cleanId(payload?.sectionId, "sectionId"),
    name,
    resultDate: cleanDate(payload?.resultDate),
    subjects: cleanSubjects(payload?.subjects),
  };
}

export function validateMarksEntries(entries) {
  if (!Array.isArray(entries) || entries.length === 0) throw new AppError(400, "VALIDATION_ERROR", "Marks entries are required.", [{ field: "entries", message: "Enter or clear at least one student row." }]);
  const seen = new Set();
  return entries.map((entry, index) => {
    const enrolmentId = cleanId(entry?.enrolmentId, `entries.${index}.enrolmentId`);
    if (seen.has(enrolmentId)) throw new AppError(400, "VALIDATION_ERROR", "Duplicate student entries are not allowed.", [{ field: `entries.${index}.enrolmentId`, message: "Each student can appear only once." }]);
    seen.add(enrolmentId);
    const status = entry?.status;
    if (!MARK_STATUSES.has(status)) throw new AppError(400, "VALIDATION_ERROR", "Invalid marks status.", [{ field: `entries.${index}.status`, message: "Choose marks, absent, or missing." }]);
    if (status !== "marked") return { enrolmentId, status, marksObtained: null };
    if (entry?.marksObtained === null || entry?.marksObtained === undefined || entry?.marksObtained === "") throw new AppError(400, "VALIDATION_ERROR", "Marks must be zero or greater.", [{ field: `entries.${index}.marksObtained`, message: "Enter a non-negative numeric mark." }]);
    const marksObtained = Number(entry.marksObtained);
    if (!Number.isFinite(marksObtained) || marksObtained < 0) throw new AppError(400, "VALIDATION_ERROR", "Marks must be zero or greater.", [{ field: `entries.${index}.marksObtained`, message: "Enter a non-negative numeric mark." }]);
    return { enrolmentId, status, marksObtained };
  });
}

export function validateMarksAgainstMaximum(entries, maximumMarks) {
  const maximum = Number(maximumMarks);
  const exceeded = entries.find((entry) => entry.status === "marked" && entry.marksObtained > maximum);
  if (exceeded) throw new AppError(400, "MARKS_EXCEED_MAXIMUM", "Marks cannot exceed the configured maximum.", [{ field: "marksObtained", message: `Maximum marks are ${maximumMarks}.` }]);
  return entries;
}

export async function createResult({ schoolId, actorUserId, payload }) {
  const value = validateResultPayload(payload);
  return withTransaction(async (client) => {
    const section = await client.query(
      `SELECT 1 FROM sections s JOIN academic_sessions sess
         ON sess.school_id = s.school_id AND sess.id = s.academic_session_id
       WHERE s.school_id = $1 AND s.academic_session_id = $2 AND s.class_id = $3 AND s.id = $4
         AND $5::date BETWEEN sess.start_date AND sess.end_date`,
      [schoolId, value.academicSessionId, value.classId, value.sectionId, value.resultDate],
    );
    if (!section.rowCount) throw new AppError(400, "RESULT_SCOPE_INVALID", "The class, section, and academic session do not match.");
    const assignments = await client.query(
      `SELECT ta.id::text AS id, ta.subject_id::text AS subject_id
       FROM teacher_assignments ta
       JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.is_active
       JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
       WHERE ta.school_id = $1 AND ta.academic_session_id = $2 AND ta.class_id = $3 AND ta.section_id = $4 AND ta.is_active
         AND ta.subject_id IS NOT NULL AND ta.id = ANY($5::bigint[])
         AND EXISTS (SELECT 1 FROM role_grants rg WHERE rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher')`,
      [schoolId, value.academicSessionId, value.classId, value.sectionId, value.subjects.map(({ teacherAssignmentId }) => teacherAssignmentId)],
    );
    const assignmentSubjects = new Map(assignments.rows.map((row) => [row.id, row.subject_id]));
    for (const subject of value.subjects) {
      if (assignmentSubjects.get(subject.teacherAssignmentId) !== subject.subjectId) {
        throw new AppError(400, "TEACHER_ASSIGNMENT_INVALID", "Each subject must use an active teacher assignment for this session, class, and section.");
      }
    }
    const inserted = await client.query(
      `INSERT INTO assessment_results (school_id, academic_session_id, class_id, section_id, name, result_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6::date,$7) RETURNING id::text AS id`,
      [schoolId, value.academicSessionId, value.classId, value.sectionId, value.name, value.resultDate, actorUserId],
    );
    const resultId = inserted.rows[0].id;
    for (const subject of value.subjects) {
      await client.query(
        `INSERT INTO assessment_result_subjects
           (school_id, result_id, academic_session_id, class_id, section_id, subject_id, teacher_assignment_id, maximum_marks, passing_marks)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [schoolId, resultId, value.academicSessionId, value.classId, value.sectionId, subject.subjectId,
          subject.teacherAssignmentId, subject.maximumMarks, subject.passingMarks],
      );
    }
    return { id: resultId, ...value, status: "draft", reviewStatus: "disabled", publicationStatus: "disabled" };
  });
}

const ADMIN_RESULT_SELECT = `SELECT r.id::text AS id, r.academic_session_id::text AS "academicSessionId",
  sess.name AS "sessionName", r.class_id::text AS "classId", c.name AS "className",
  r.section_id::text AS "sectionId", s.name AS "sectionName", r.name, r.result_date::text AS "resultDate",
  r.status, r.review_status AS "reviewStatus", r.publication_status AS "publicationStatus", r.created_at AS "createdAt",
  COUNT(DISTINCT rs.id)::int AS "subjectCount",
  COUNT(DISTINCT rs.id) FILTER (WHERE rs.status = 'submitted')::int AS "submittedSubjects",
  COUNT(DISTINCT rs.id) FILTER (WHERE rs.status = 'draft')::int AS "pendingSubjects",
  COALESCE(jsonb_agg(DISTINCT jsonb_build_object('subjectId', rs.subject_id::text, 'subjectName', sub.name,
    'teacherName', u.full_name, 'status', rs.status)) FILTER (WHERE rs.id IS NOT NULL), '[]'::jsonb) AS subjects
  FROM assessment_results r
  JOIN academic_sessions sess ON sess.school_id = r.school_id AND sess.id = r.academic_session_id
  JOIN classes c ON c.school_id = r.school_id AND c.id = r.class_id
  JOIN sections s ON s.school_id = r.school_id AND s.academic_session_id = r.academic_session_id AND s.id = r.section_id
  LEFT JOIN assessment_result_subjects rs ON rs.school_id = r.school_id AND rs.result_id = r.id
  LEFT JOIN subjects sub ON sub.school_id = rs.school_id AND sub.id = rs.subject_id
  LEFT JOIN teacher_assignments ta ON ta.school_id = rs.school_id AND ta.id = rs.teacher_assignment_id
  LEFT JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
  LEFT JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id`;

export async function listAdminResults({ schoolId, academicSessionId }) {
  const result = await query(
    `${ADMIN_RESULT_SELECT} WHERE r.school_id = $1 AND ($2::bigint IS NULL OR r.academic_session_id = $2)
     GROUP BY r.id, sess.id, c.id, s.id ORDER BY r.result_date DESC, r.id DESC`,
    [schoolId, academicSessionId || null],
  );
  return result.rows;
}

export async function listTeacherResultTasks({ schoolId, appUserId, academicSessionId }) {
  const result = await query(
    `SELECT r.id::text AS "resultId", rs.id::text AS "resultSubjectId", r.name AS "resultName",
       sess.name AS "sessionName", r.academic_session_id::text AS "academicSessionId", r.result_date::text AS "resultDate",
       r.class_id::text AS "classId", c.name AS "className", r.section_id::text AS "sectionId", s.name AS "sectionName",
       rs.subject_id::text AS "subjectId", sub.name AS "subjectName", rs.maximum_marks AS "maximumMarks",
       rs.passing_marks AS "passingMarks", rs.status,
       (SELECT COUNT(*)::int FROM student_section_placements p
          JOIN student_enrolments e ON e.school_id = p.school_id AND e.id = p.enrolment_id
          LEFT JOIN assessment_marks m ON m.school_id = e.school_id AND m.result_subject_id = rs.id AND m.enrolment_id = e.id
        WHERE p.school_id = rs.school_id AND p.academic_session_id = r.academic_session_id AND p.class_id = r.class_id
          AND p.section_id = r.section_id AND p.effective_from <= r.result_date
          AND (p.effective_to IS NULL OR r.result_date < p.effective_to)
          AND ((e.status = 'active' AND (e.withdrawn_at IS NULL OR r.result_date < e.withdrawn_at))
            OR (e.status = 'withdrawn' AND e.withdrawn_at IS NOT NULL AND r.result_date < e.withdrawn_at))
          AND (m.id IS NULL OR m.status = 'missing')) AS "missingCount"
     FROM assessment_result_subjects rs JOIN assessment_results r ON r.school_id = rs.school_id AND r.id = rs.result_id
     JOIN teacher_assignments ta ON ta.school_id = rs.school_id AND ta.id = rs.teacher_assignment_id
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
     JOIN academic_sessions sess ON sess.school_id = r.school_id AND sess.id = r.academic_session_id
     JOIN classes c ON c.school_id = r.school_id AND c.id = r.class_id
     JOIN sections s ON s.school_id = r.school_id AND s.academic_session_id = r.academic_session_id AND s.id = r.section_id
     JOIN subjects sub ON sub.school_id = r.school_id AND sub.id = rs.subject_id
     WHERE rs.school_id = $1 AND si.app_user_id = $2 AND si.is_active AND ta.is_active
       AND ($3::bigint IS NULL OR r.academic_session_id = $3)
     ORDER BY r.result_date DESC, r.id DESC, sub.name`,
    [schoolId, appUserId, academicSessionId || null],
  );
  return result.rows;
}

async function findAssignedTask(client, { schoolId, appUserId, resultSubjectId }) {
  const result = await client.query(
    `SELECT rs.id::text AS "resultSubjectId", rs.result_id::text AS "resultId", rs.status,
       rs.maximum_marks AS "maximumMarks", r.result_date::text AS "resultDate", r.academic_session_id::text AS "academicSessionId",
       r.class_id::text AS "classId", c.name AS "className", r.section_id::text AS "sectionId", s.name AS "sectionName",
       r.name AS "resultName", rs.subject_id::text AS "subjectId", sub.name AS "subjectName", rs.passing_marks AS "passingMarks"
     FROM assessment_result_subjects rs JOIN assessment_results r ON r.school_id = rs.school_id AND r.id = rs.result_id
     JOIN teacher_assignments ta ON ta.school_id = rs.school_id AND ta.id = rs.teacher_assignment_id AND ta.is_active
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.is_active
     JOIN classes c ON c.school_id = r.school_id AND c.id = r.class_id
     JOIN sections s ON s.school_id = r.school_id AND s.academic_session_id = r.academic_session_id AND s.id = r.section_id
     JOIN subjects sub ON sub.school_id = rs.school_id AND sub.id = rs.subject_id
     WHERE rs.school_id = $1 AND rs.id = $2 AND si.app_user_id = $3 FOR UPDATE OF rs`,
    [schoolId, resultSubjectId, appUserId],
  );
  if (!result.rowCount) throw new AppError(404, "RESULT_TASK_NOT_FOUND", "Marks-entry task not found.");
  return result.rows[0];
}

export async function getTeacherResultTask({ schoolId, appUserId, resultSubjectId }) {
  const cleanTaskId = cleanId(resultSubjectId, "resultSubjectId");
  return withTransaction(async (client) => {
    const task = await findAssignedTask(client, { schoolId, appUserId, resultSubjectId: cleanTaskId });
    const roster = await client.query(
      `SELECT e.id::text AS "enrolmentId", p.id::text AS "placementId", p.roll_number AS "rollNumber",
         st.full_name AS "studentName", st.admission_number AS "admissionNumber",
         COALESCE(m.status, 'missing') AS status, m.marks_obtained AS "marksObtained"
       FROM student_section_placements p JOIN student_enrolments e ON e.school_id = p.school_id AND e.id = p.enrolment_id
       JOIN students st ON st.school_id = e.school_id AND st.id = e.student_id
       LEFT JOIN assessment_marks m ON m.school_id = e.school_id AND m.enrolment_id = e.id AND m.result_subject_id = $5
       WHERE p.school_id = $1 AND p.academic_session_id = $2 AND p.class_id = $3 AND p.section_id = $4
         AND p.effective_from <= $6::date AND (p.effective_to IS NULL OR $6::date < p.effective_to)
         AND ((e.status = 'active' AND (e.withdrawn_at IS NULL OR $6::date < e.withdrawn_at))
           OR (e.status = 'withdrawn' AND e.withdrawn_at IS NOT NULL AND $6::date < e.withdrawn_at))
       ORDER BY NULLIF(regexp_replace(COALESCE(p.roll_number, ''), '[^0-9]', '', 'g'), '')::bigint NULLS LAST,
         p.roll_number NULLS LAST, st.full_name, st.id`,
      [schoolId, task.academicSessionId, task.classId, task.sectionId, cleanTaskId, task.resultDate],
    );
    return { task, students: roster.rows };
  });
}

export async function saveTeacherMarksDraft({ schoolId, appUserId, resultSubjectId, entries }) {
  const cleanTaskId = cleanId(resultSubjectId, "resultSubjectId");
  const values = validateMarksEntries(entries);
  return withTransaction(async (client) => {
    const task = await findAssignedTask(client, { schoolId, appUserId, resultSubjectId: cleanTaskId });
    if (task.status !== "draft") throw new AppError(409, "RESULT_SUBMITTED", "Submitted marks are locked for teacher editing.");
    validateMarksAgainstMaximum(values, task.maximumMarks);
    const eligible = await client.query(
      `SELECT e.id::text AS enrolment_id, p.id::text AS placement_id FROM student_section_placements p
       JOIN student_enrolments e ON e.school_id = p.school_id AND e.id = p.enrolment_id
       WHERE p.school_id = $1 AND p.academic_session_id = $2 AND p.class_id = $3 AND p.section_id = $4
         AND p.effective_from <= $5::date AND (p.effective_to IS NULL OR $5::date < p.effective_to)
         AND ((e.status = 'active' AND (e.withdrawn_at IS NULL OR $5::date < e.withdrawn_at))
           OR (e.status = 'withdrawn' AND e.withdrawn_at IS NOT NULL AND $5::date < e.withdrawn_at))`,
      [schoolId, task.academicSessionId, task.classId, task.sectionId, task.resultDate],
    );
    const placementByEnrolment = new Map(eligible.rows.map((row) => [row.enrolment_id, row.placement_id]));
    for (const entry of values) {
      if (!placementByEnrolment.has(entry.enrolmentId)) throw new AppError(400, "STUDENT_PLACEMENT_INVALID", "A student is not eligible for this result's class, section, and date.");
      const previous = await client.query(
        `SELECT status, marks_obtained FROM assessment_marks WHERE school_id = $1 AND result_subject_id = $2 AND enrolment_id = $3 FOR UPDATE`,
        [schoolId, cleanTaskId, entry.enrolmentId],
      );
      const old = previous.rows[0] || null;
      if (old && old.status === entry.status && String(old.marks_obtained ?? "") === String(entry.marksObtained ?? "")) continue;
      await client.query(
        `INSERT INTO assessment_marks (school_id, result_id, result_subject_id, enrolment_id, placement_id, status, marks_obtained, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (school_id, result_subject_id, enrolment_id) DO UPDATE SET
           placement_id = EXCLUDED.placement_id, status = EXCLUDED.status, marks_obtained = EXCLUDED.marks_obtained,
           updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
        [schoolId, task.resultId, cleanTaskId, entry.enrolmentId, placementByEnrolment.get(entry.enrolmentId), entry.status, entry.marksObtained, appUserId],
      );
      await client.query(
        `INSERT INTO assessment_mark_history
           (school_id, result_id, result_subject_id, enrolment_id, previous_status, previous_marks, current_status, current_marks, reason, changed_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [schoolId, task.resultId, cleanTaskId, entry.enrolmentId, old?.status ?? null, old?.marks_obtained ?? null,
          entry.status, entry.marksObtained, old ? "Teacher updated draft marks" : "Teacher entered draft marks", appUserId],
      );
    }
    await client.query(
      `UPDATE assessment_results SET status = 'in_progress', updated_at = NOW() WHERE school_id = $1 AND id = $2 AND status = 'draft'`,
      [schoolId, task.resultId],
    );
    return { resultSubjectId: cleanTaskId, saved: values.length };
  });
}

export async function submitTeacherMarks({ schoolId, appUserId, resultSubjectId }) {
  const cleanTaskId = cleanId(resultSubjectId, "resultSubjectId");
  return withTransaction(async (client) => {
    const task = await findAssignedTask(client, { schoolId, appUserId, resultSubjectId: cleanTaskId });
    if (task.status !== "draft") throw new AppError(409, "RESULT_SUBMITTED", "This subject's marks were already submitted.");
    const missing = await client.query(
      `SELECT COUNT(*)::int AS count FROM student_section_placements p
       JOIN student_enrolments e ON e.school_id = p.school_id AND e.id = p.enrolment_id
       LEFT JOIN assessment_marks m ON m.school_id = e.school_id AND m.result_subject_id = $6 AND m.enrolment_id = e.id
       WHERE p.school_id = $1 AND p.academic_session_id = $2 AND p.class_id = $3 AND p.section_id = $4
         AND p.effective_from <= $5::date AND (p.effective_to IS NULL OR $5::date < p.effective_to)
         AND ((e.status = 'active' AND (e.withdrawn_at IS NULL OR $5::date < e.withdrawn_at))
           OR (e.status = 'withdrawn' AND e.withdrawn_at IS NOT NULL AND $5::date < e.withdrawn_at))
         AND (m.id IS NULL OR m.status = 'missing')`,
      [schoolId, task.academicSessionId, task.classId, task.sectionId, task.resultDate, cleanTaskId],
    );
    if (missing.rows[0].count > 0) throw new AppError(409, "RESULT_MARKS_INCOMPLETE", "Enter marks or mark each eligible student absent before submitting.");
    await client.query(
      `UPDATE assessment_result_subjects SET status = 'submitted', submitted_by = $1, submitted_at = NOW(), updated_at = NOW()
       WHERE school_id = $2 AND id = $3 AND status = 'draft'`,
      [appUserId, schoolId, cleanTaskId],
    );
    await client.query(
      `UPDATE assessment_results r SET status = CASE WHEN NOT EXISTS (
           SELECT 1 FROM assessment_result_subjects pending WHERE pending.school_id = r.school_id AND pending.result_id = r.id AND pending.status = 'draft'
         ) THEN 'submitted' ELSE 'in_progress' END, updated_at = NOW()
       WHERE r.school_id = $1 AND r.id = $2`,
      [schoolId, task.resultId],
    );
    return { resultSubjectId: cleanTaskId, status: "submitted", reviewStatus: "disabled", publicationStatus: "disabled" };
  });
}
