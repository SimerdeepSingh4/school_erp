import { randomUUID } from "node:crypto";
import config from "../../config/config.js";
import { query, withTransaction } from "../../db/client.js";
import { deleteObject, downloadObject, uploadObject } from "../../integrations/storage.js";
import { AppError } from "../../middleware/requestContext.js";

const MAX_BYTES = 10 * 1024 * 1024;
const PDF_TYPE = "application/pdf";

function parseId(value, field) {
  const result = String(value ?? "");
  if (!/^[1-9]\d*$/.test(result)) throw new AppError(400, "VALIDATION_ERROR", `Valid ${field} is required.`);
  return result;
}

function safeFileName(value) {
  const decoded = (() => {
    try { return typeof value === "string" ? decodeURIComponent(value) : ""; }
    catch { throw new AppError(400, "INVALID_FILE", "File name encoding is invalid."); }
  })();
  const name = decoded.normalize("NFC").replace(/[\\/\r\n\0]/g, "_").trim();
  if (!name || name.length > 180 || !name.toLowerCase().endsWith(".pdf")) {
    throw new AppError(400, "INVALID_FILE", "Upload a PDF with a file name up to 180 characters.");
  }
  return name;
}

export function validateAcademicPdf({ bytes, contentType, fileName }) {
  const name = safeFileName(fileName);
  if (contentType !== PDF_TYPE) throw new AppError(415, "UNSUPPORTED_FILE_TYPE", "Only PDF documents are supported.");
  if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > MAX_BYTES) {
    throw new AppError(413, "FILE_SIZE_INVALID", "PDF must be between 1 byte and 10 MB.");
  }
  if (bytes.length < 8 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-" || !bytes.subarray(-1024).includes(Buffer.from("%%EOF"))) {
    throw new AppError(400, "INVALID_FILE", "The uploaded file is not a valid PDF document.");
  }
  return name;
}

async function persistObject(client, { schoolId, objectKey, bytes }) {
  const result = await client.query(
    `INSERT INTO stored_objects (school_id, bucket, object_key, content_type, size_bytes, audience, published)
     VALUES ($1, $2, $3, $4, $5, 'private', FALSE)
     RETURNING id::text AS id`,
    [schoolId, config.STORAGE_BUCKET, objectKey, PDF_TYPE, bytes.length],
  );
  return result.rows[0].id;
}

async function uploadAndPersist({ schoolId, bytes, contentType, fileName, persist }) {
  const cleanName = validateAcademicPdf({ bytes, contentType, fileName });
  const objectKey = `school/${schoolId}/academic-materials/${randomUUID()}.pdf`;
  await uploadObject(objectKey, bytes, { contentType: PDF_TYPE, cacheControl: "private, no-store" });
  try {
    return await withTransaction((client) => persist(client, { objectKey, fileName: cleanName }));
  } catch (error) {
    try { await deleteObject(objectKey); } catch { /* Keep the database error; object cleanup is best effort. */ }
    throw error;
  }
}

async function requireTeacherAssignment(client, { schoolId, appUserId, assignmentId }) {
  const result = await client.query(
    `SELECT ta.id::text AS id, ta.academic_session_id::text AS "academicSessionId",
            ta.class_id::text AS "classId", ta.section_id::text AS "sectionId",
            ta.subject_id::text AS "subjectId", sess.name AS "sessionName",
            c.name AS "className", s.name AS "sectionName", sub.name AS "subjectName"
     FROM teacher_assignments ta
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.is_active
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id AND sess.status <> 'closed'
     JOIN classes c ON c.school_id = ta.school_id AND c.id = ta.class_id
     JOIN sections s ON s.school_id = ta.school_id AND s.academic_session_id = ta.academic_session_id
       AND s.class_id = ta.class_id AND s.id = ta.section_id
     JOIN subjects sub ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     WHERE ta.school_id = $1 AND si.app_user_id = $2 AND ta.id = $3 AND ta.is_active
     FOR SHARE OF ta, si, u, rg`,
    [schoolId, appUserId, assignmentId],
  );
  if (!result.rowCount) throw new AppError(403, "TEACHER_ASSIGNMENT_REQUIRED", "An active subject assignment is required for this document.");
  return result.rows[0];
}

export async function listTeacherSyllabi({ schoolId, appUserId }) {
  const result = await query(
    `SELECT ta.id::text AS "teacherAssignmentId", ta.academic_session_id::text AS "academicSessionId",
            sess.name AS "sessionName", ta.class_id::text AS "classId", c.name AS "className",
            ta.section_id::text AS "sectionId", s.name AS "sectionName", ta.subject_id::text AS "subjectId",
            sub.name AS "subjectName", sy.id::text AS "syllabusId", sv.id::text AS "versionId",
            sv.version, sv.file_name AS "fileName", sv.size_bytes AS "sizeBytes",
            sv.uploaded_at AS "uploadedAt"
     FROM teacher_assignments ta
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.is_active
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id AND sess.status <> 'closed'
     JOIN classes c ON c.school_id = ta.school_id AND c.id = ta.class_id
     JOIN sections s ON s.school_id = ta.school_id AND s.academic_session_id = ta.academic_session_id AND s.id = ta.section_id
     JOIN subjects sub ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     LEFT JOIN teacher_syllabi sy ON sy.school_id = ta.school_id AND sy.teacher_assignment_id = ta.id
      AND sy.is_active
     LEFT JOIN teacher_syllabus_versions sv ON sv.school_id = sy.school_id AND sv.syllabus_id = sy.id AND sv.version = sy.current_version
     WHERE ta.school_id = $1 AND si.app_user_id = $2 AND ta.is_active
     ORDER BY sess.start_date DESC, c.sort_order, s.sort_order, sub.name`,
    [schoolId, appUserId],
  );
  return result.rows;
}

export async function listTeacherSyllabusHistory({ schoolId, appUserId, teacherAssignmentId }) {
  const result = await query(
    `SELECT sv.id::text AS "versionId", sv.version, sv.file_name AS "fileName",
            sv.size_bytes AS "sizeBytes", sv.uploaded_at AS "uploadedAt",
            sv.uploaded_by::text AS "uploadedBy"
     FROM teacher_syllabus_versions sv
     JOIN teacher_syllabi sy ON sy.school_id = sv.school_id AND sy.id = sv.syllabus_id
     JOIN teacher_assignments ta ON ta.school_id = sy.school_id AND ta.id = sy.teacher_assignment_id AND ta.is_active
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.is_active
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     WHERE sv.school_id = $1 AND si.app_user_id = $2 AND ta.id = $3
     ORDER BY sv.version DESC`,
    [schoolId, appUserId, parseId(teacherAssignmentId, "teacherAssignmentId")],
  );
  return result.rows;
}

export async function uploadTeacherSyllabus({ schoolId, appUserId, teacherAssignmentId, bytes, contentType, fileName }) {
  const assignmentId = parseId(teacherAssignmentId, "teacherAssignmentId");
  await withTransaction((client) => requireTeacherAssignment(client, { schoolId, appUserId, assignmentId }));
  return uploadAndPersist({ schoolId, bytes, contentType, fileName, persist: async (client, file) => {
    const assignment = await requireTeacherAssignment(client, { schoolId, appUserId, assignmentId });
    await client.query(
      `INSERT INTO teacher_syllabi (school_id, teacher_assignment_id, owner_app_user_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (school_id, teacher_assignment_id) DO NOTHING`,
      [schoolId, assignmentId, appUserId],
    );
    const syllabus = await client.query(
      `SELECT id::text AS id, current_version AS version, is_active AS "isActive" FROM teacher_syllabi
       WHERE school_id = $1 AND teacher_assignment_id = $2 FOR UPDATE`,
      [schoolId, assignmentId],
    );
    if (!syllabus.rows[0].isActive) throw new AppError(409, "SYLLABUS_DISABLED", "An administrator disabled this syllabus. Ask an administrator to restore it before replacing the file.");
    const version = syllabus.rows[0].version + 1;
    const objectId = await persistObject(client, { schoolId, objectKey: file.objectKey, bytes });
    const row = await client.query(
      `INSERT INTO teacher_syllabus_versions
         (school_id, syllabus_id, version, stored_object_id, file_name, content_type, size_bytes, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id::text AS "versionId", uploaded_at AS "uploadedAt"`,
      [schoolId, syllabus.rows[0].id, version, objectId, file.fileName, PDF_TYPE, bytes.length, appUserId],
    );
    await client.query(
      `UPDATE teacher_syllabi SET current_version = $1, updated_at = NOW()
       WHERE school_id = $2 AND id = $3`,
      [version, schoolId, syllabus.rows[0].id],
    );
    return { syllabusId: syllabus.rows[0].id, versionId: row.rows[0].versionId, version, uploadedAt: row.rows[0].uploadedAt, ...assignment, fileName: file.fileName };
  } });
}

export async function uploadTeacherLessonMaterial({ schoolId, appUserId, lessonPlanId, bytes, contentType, fileName }) {
  const cleanPlanId = parseId(lessonPlanId, "lessonPlanId");
  const authorization = await query(
    `SELECT lp.id FROM teacher_lesson_plans lp
     JOIN teacher_assignments ta ON ta.school_id = lp.school_id AND ta.id = lp.teacher_assignment_id AND ta.is_active
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.is_active
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     WHERE lp.school_id = $1 AND lp.id = $2 AND lp.owner_app_user_id = $3 AND si.app_user_id = $3`,
    [schoolId, cleanPlanId, appUserId],
  );
  if (!authorization.rowCount) throw new AppError(404, "LESSON_PLAN_NOT_FOUND", "An owned lesson plan with an active assignment is required.");
  return uploadAndPersist({ schoolId, bytes, contentType, fileName, persist: async (client, file) => {
    const plan = await client.query(
      `SELECT lp.id::text AS id FROM teacher_lesson_plans lp
       JOIN teacher_assignments ta ON ta.school_id = lp.school_id AND ta.id = lp.teacher_assignment_id AND ta.is_active
       JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.is_active
       JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
       JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
       WHERE lp.school_id = $1 AND lp.id = $2 AND lp.owner_app_user_id = $3 AND si.app_user_id = $3
       FOR SHARE OF lp, ta, si, u, rg`,
      [schoolId, cleanPlanId, appUserId],
    );
    if (!plan.rowCount) throw new AppError(404, "LESSON_PLAN_NOT_FOUND", "An owned lesson plan with an active assignment is required.");
    const objectId = await persistObject(client, { schoolId, objectKey: file.objectKey, bytes });
    const result = await client.query(
      `INSERT INTO teacher_lesson_materials
         (school_id, lesson_plan_id, stored_object_id, file_name, content_type, size_bytes, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id::text AS id, file_name AS "fileName", size_bytes AS "sizeBytes", uploaded_at AS "uploadedAt"`,
      [schoolId, cleanPlanId, objectId, file.fileName, PDF_TYPE, bytes.length, appUserId],
    );
    return result.rows[0];
  } });
}

export async function listTeacherLessonMaterials({ schoolId, appUserId, lessonPlanId }) {
  const result = await query(
    `SELECT m.id::text AS id, m.file_name AS "fileName", m.size_bytes AS "sizeBytes", m.uploaded_at AS "uploadedAt"
     FROM teacher_lesson_materials m
     JOIN teacher_lesson_plans lp ON lp.school_id = m.school_id AND lp.id = m.lesson_plan_id
     JOIN teacher_assignments ta ON ta.school_id = lp.school_id AND ta.id = lp.teacher_assignment_id AND ta.is_active
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.is_active
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     WHERE m.school_id = $1 AND lp.id = $2 AND lp.owner_app_user_id = $3 AND si.app_user_id = $3
     ORDER BY m.uploaded_at DESC`,
    [schoolId, parseId(lessonPlanId, "lessonPlanId"), appUserId],
  );
  return result.rows;
}

export async function listStudentSyllabi({ schoolId, appUserId }) {
  const result = await query(
    `SELECT sy.id::text AS id, sv.id::text AS "versionId", sv.file_name AS "fileName",
            sv.size_bytes AS "sizeBytes", sv.uploaded_at AS "uploadedAt",
            sess.id::text AS "academicSessionId", sess.name AS "sessionName",
            c.name AS "className", s.name AS "sectionName", sub.name AS "subjectName"
     FROM student_account_links sal
     JOIN app_users au ON au.school_id = sal.school_id AND au.id = sal.app_user_id AND au.is_active
     JOIN role_grants rg ON rg.school_id = au.school_id AND rg.app_user_id = au.id AND rg.role = 'student'
     JOIN student_enrolments e ON e.school_id = sal.school_id AND e.student_id = sal.student_id AND e.status = 'active'
     JOIN student_section_placements p ON p.school_id = e.school_id AND p.enrolment_id = e.id AND p.academic_session_id = e.academic_session_id
     JOIN teacher_assignments ta ON ta.school_id = p.school_id AND ta.academic_session_id = p.academic_session_id
       AND ta.class_id = p.class_id AND ta.section_id = p.section_id AND ta.is_active
     JOIN teacher_syllabi sy ON sy.school_id = ta.school_id AND sy.teacher_assignment_id = ta.id AND sy.is_active
     JOIN teacher_syllabus_versions sv ON sv.school_id = sy.school_id AND sv.syllabus_id = sy.id AND sv.version = sy.current_version
     JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id AND (sess.is_current OR sess.status = 'active')
     JOIN classes c ON c.school_id = ta.school_id AND c.id = ta.class_id
     JOIN sections s ON s.school_id = ta.school_id AND s.academic_session_id = ta.academic_session_id AND s.id = ta.section_id
     JOIN subjects sub ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     WHERE sal.school_id = $1 AND sal.app_user_id = $2
       AND p.effective_from <= (NOW() AT TIME ZONE 'Asia/Kolkata')::date
       AND (p.effective_to IS NULL OR (NOW() AT TIME ZONE 'Asia/Kolkata')::date < p.effective_to)
     ORDER BY sess.start_date DESC, c.sort_order, s.sort_order, sub.name`,
    [schoolId, appUserId],
  );
  return result.rows;
}

export async function listStudentLessonMaterials({ schoolId, appUserId }) {
  const result = await query(
    `SELECT m.id::text AS id, m.file_name AS "fileName", m.size_bytes AS "sizeBytes",
            m.uploaded_at AS "uploadedAt", lp.id::text AS "lessonPlanId", lp.lesson_date::text AS "lessonDate",
            lp.title AS "lessonTitle", sess.id::text AS "academicSessionId", sess.name AS "sessionName",
            c.name AS "className", s.name AS "sectionName", sub.name AS "subjectName"
     FROM student_account_links sal
     JOIN app_users au ON au.school_id = sal.school_id AND au.id = sal.app_user_id AND au.is_active
     JOIN role_grants rg ON rg.school_id = au.school_id AND rg.app_user_id = au.id AND rg.role = 'student'
     JOIN student_enrolments e ON e.school_id = sal.school_id AND e.student_id = sal.student_id AND e.status = 'active'
     JOIN student_section_placements p ON p.school_id = e.school_id AND p.enrolment_id = e.id
       AND p.academic_session_id = e.academic_session_id
     JOIN teacher_lesson_plans lp ON lp.school_id = p.school_id AND lp.academic_session_id = p.academic_session_id
       AND lp.class_id = p.class_id AND lp.section_id = p.section_id
     JOIN teacher_assignments ta ON ta.school_id = lp.school_id AND ta.id = lp.teacher_assignment_id AND ta.is_active
     JOIN teacher_lesson_materials m ON m.school_id = lp.school_id AND m.lesson_plan_id = lp.id
     JOIN academic_sessions sess ON sess.school_id = lp.school_id AND sess.id = lp.academic_session_id AND (sess.is_current OR sess.status = 'active')
     JOIN classes c ON c.school_id = lp.school_id AND c.id = lp.class_id
     JOIN sections s ON s.school_id = lp.school_id AND s.academic_session_id = lp.academic_session_id AND s.id = lp.section_id
     JOIN subjects sub ON sub.school_id = lp.school_id AND sub.id = lp.subject_id
     WHERE sal.school_id = $1 AND sal.app_user_id = $2
       AND p.effective_from <= (NOW() AT TIME ZONE 'Asia/Kolkata')::date
       AND (p.effective_to IS NULL OR (NOW() AT TIME ZONE 'Asia/Kolkata')::date < p.effective_to)
     ORDER BY lp.lesson_date DESC, m.uploaded_at DESC`,
    [schoolId, appUserId],
  );
  return result.rows;
}

async function scopedFileQuery({ schoolId, fileId, actor, kind }) {
  const id = parseId(fileId, "documentId");
  const result = kind === "syllabus"
    ? await query(
        `SELECT sv.file_name AS "fileName", sv.content_type AS "contentType", so.object_key AS "objectKey"
         FROM teacher_syllabus_versions sv
         JOIN teacher_syllabi sy ON sy.school_id = sv.school_id AND sy.id = sv.syllabus_id AND sy.current_version = sv.version
         JOIN stored_objects so ON so.school_id = sv.school_id AND so.id = sv.stored_object_id AND so.audience = 'private' AND NOT so.published
         JOIN teacher_assignments ta ON ta.school_id = sy.school_id AND ta.id = sy.teacher_assignment_id AND ta.is_active
         WHERE sv.school_id = $1 AND sy.id = $2 AND (
           ($3 = 'admin') OR
           ($3 <> 'admin' AND sy.is_active AND (
           ($3 = 'teacher' AND EXISTS (
             SELECT 1 FROM staff_identities si JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
             JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
             JOIN academic_sessions active_session ON active_session.school_id = ta.school_id AND active_session.id = ta.academic_session_id
               AND (active_session.is_current OR active_session.status = 'active')
             WHERE si.school_id = ta.school_id AND si.app_user_id = $4 AND si.id = ta.staff_identity_id AND si.is_active AND u.is_active
           )) OR
           ($3 = 'student' AND EXISTS (
             SELECT 1 FROM student_account_links sal JOIN app_users au ON au.school_id = sal.school_id AND au.id = sal.app_user_id AND au.is_active
             JOIN role_grants sr ON sr.school_id = au.school_id AND sr.app_user_id = au.id AND sr.role = 'student'
             JOIN student_enrolments e ON e.school_id = sal.school_id AND e.student_id = sal.student_id AND e.status = 'active'
             JOIN student_section_placements p ON p.school_id = e.school_id AND p.enrolment_id = e.id
             JOIN academic_sessions active_session ON active_session.school_id = ta.school_id AND active_session.id = ta.academic_session_id
               AND (active_session.is_current OR active_session.status = 'active')
             WHERE sal.school_id = ta.school_id AND sal.app_user_id = $4 AND e.academic_session_id = ta.academic_session_id
               AND p.class_id = ta.class_id AND p.section_id = ta.section_id
               AND p.effective_from <= (NOW() AT TIME ZONE 'Asia/Kolkata')::date
               AND (p.effective_to IS NULL OR (NOW() AT TIME ZONE 'Asia/Kolkata')::date < p.effective_to)
           )))
         )`,
        [schoolId, id, actor.role, actor.appUserId],
      )
    : await query(
        `SELECT m.file_name AS "fileName", m.content_type AS "contentType", so.object_key AS "objectKey"
         FROM teacher_lesson_materials m
         JOIN teacher_lesson_plans lp ON lp.school_id = m.school_id AND lp.id = m.lesson_plan_id
         JOIN teacher_assignments ta ON ta.school_id = lp.school_id AND ta.id = lp.teacher_assignment_id AND ta.is_active
         JOIN academic_sessions active_session ON active_session.school_id = lp.school_id AND active_session.id = lp.academic_session_id
           AND (active_session.is_current OR active_session.status = 'active')
         JOIN stored_objects so ON so.school_id = m.school_id AND so.id = m.stored_object_id AND so.audience = 'private' AND NOT so.published
         WHERE m.school_id = $1 AND m.id = $2 AND (
           ($3 = 'teacher' AND lp.owner_app_user_id = $4 AND EXISTS (
             SELECT 1 FROM staff_identities si JOIN app_users au ON au.school_id = si.school_id AND au.id = si.app_user_id AND au.is_active
             JOIN role_grants rg ON rg.school_id = au.school_id AND rg.app_user_id = au.id AND rg.role = 'teacher'
             WHERE si.school_id = ta.school_id AND si.id = ta.staff_identity_id AND si.app_user_id = $4 AND si.is_active
           )) OR
           ($3 = 'student' AND EXISTS (
             SELECT 1 FROM student_account_links sal JOIN app_users au ON au.school_id = sal.school_id AND au.id = sal.app_user_id AND au.is_active
             JOIN role_grants rg ON rg.school_id = au.school_id AND rg.app_user_id = au.id AND rg.role = 'student'
             JOIN student_enrolments e ON e.school_id = sal.school_id AND e.student_id = sal.student_id AND e.status = 'active'
             JOIN student_section_placements p ON p.school_id = e.school_id AND p.enrolment_id = e.id
             WHERE sal.school_id = lp.school_id AND sal.app_user_id = $4 AND e.academic_session_id = lp.academic_session_id
               AND p.class_id = lp.class_id AND p.section_id = lp.section_id
               AND p.effective_from <= (NOW() AT TIME ZONE 'Asia/Kolkata')::date
               AND (p.effective_to IS NULL OR (NOW() AT TIME ZONE 'Asia/Kolkata')::date < p.effective_to)
           ))
         )`,
        [schoolId, id, actor.role, actor.appUserId],
      );
  if (!result.rowCount) throw new AppError(404, "DOCUMENT_NOT_FOUND", "The document is unavailable.");
  const { bytes, contentType } = await downloadObject(result.rows[0].objectKey);
  return { bytes, contentType: result.rows[0].contentType || contentType || PDF_TYPE, fileName: result.rows[0].fileName };
}

export function downloadSyllabus({ schoolId, syllabusId, actor }) {
  return scopedFileQuery({ schoolId, fileId: syllabusId, actor, kind: "syllabus" });
}

export function downloadLessonMaterial({ schoolId, materialId, actor }) {
  return scopedFileQuery({ schoolId, fileId: materialId, actor, kind: "material" });
}

export async function listAdminSyllabi({ schoolId }) {
  const result = await query(
    `SELECT sy.id::text AS id, sv.id::text AS "versionId", sv.file_name AS "fileName",
            sv.version, sv.uploaded_at AS "uploadedAt", sy.is_active AS "isActive", sess.id::text AS "academicSessionId",
            sess.name AS "sessionName", c.name AS "className", s.name AS "sectionName",
            sub.name AS "subjectName", u.full_name AS "teacherName"
     FROM teacher_syllabi sy
     JOIN teacher_assignments ta ON ta.school_id = sy.school_id AND ta.id = sy.teacher_assignment_id
     JOIN staff_identities si ON si.school_id = ta.school_id AND si.id = ta.staff_identity_id
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id
     JOIN academic_sessions sess ON sess.school_id = ta.school_id AND sess.id = ta.academic_session_id
     JOIN classes c ON c.school_id = ta.school_id AND c.id = ta.class_id
     JOIN sections s ON s.school_id = ta.school_id AND s.academic_session_id = ta.academic_session_id AND s.id = ta.section_id
     JOIN subjects sub ON sub.school_id = ta.school_id AND sub.id = ta.subject_id
     JOIN teacher_syllabus_versions sv ON sv.school_id = sy.school_id AND sv.syllabus_id = sy.id AND sv.version = sy.current_version
     WHERE sy.school_id = $1 ORDER BY sess.start_date DESC, c.sort_order, s.sort_order, sub.name`,
    [schoolId],
  );
  return result.rows;
}

export async function setAdminSyllabusActive({ schoolId, actorUserId, syllabusId, isActive }) {
  const cleanId = parseId(syllabusId, "syllabusId");
  if (typeof isActive !== "boolean") throw new AppError(400, "VALIDATION_ERROR", "isActive must be true or false.");
  const result = await query(
    `UPDATE teacher_syllabi SET is_active = $1, managed_by = $2, managed_at = NOW(), updated_at = NOW()
     WHERE school_id = $3 AND id = $4
     RETURNING id::text AS id, is_active AS "isActive", managed_at AS "managedAt"`,
    [isActive, actorUserId, schoolId, cleanId],
  );
  if (!result.rowCount) throw new AppError(404, "SYLLABUS_NOT_FOUND", "Syllabus record not found.");
  return result.rows[0];
}
