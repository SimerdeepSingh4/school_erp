import { randomUUID } from "node:crypto";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

const APPLICATION_SELECT = `
  id::text AS id,
  school_id::text AS "schoolId",
  application_reference AS "applicationReference",
  status,
  student_name AS "studentName",
  date_of_birth::text AS "dateOfBirth",
  gender,
  applying_class AS "applyingClass",
  academic_session AS "academicSession",
  guardian_name AS "guardianName",
  guardian_relationship AS "guardianRelationship",
  guardian_email AS "guardianEmail",
  guardian_phone AS "guardianPhone",
  address,
  notes,
  academic_session_id::text AS "academicSessionId",
  class_id::text AS "classId",
  section_id::text AS "sectionId",
  converted_student_id::text AS "convertedStudentId",
  converted_enrolment_id::text AS "convertedEnrolmentId",
  approved_at AS "approvedAt",
  approved_by::text AS "approvedBy",
  submitted_at AS "submittedAt",
  updated_at AS "updatedAt"
`;

const STUDENT_SELECT = `
  id::text AS id,
  school_id::text AS "schoolId",
  application_id::text AS "applicationId",
  admission_number AS "admissionNumber",
  full_name AS "fullName",
  date_of_birth::text AS "dateOfBirth",
  gender,
  guardian_name AS "guardianName",
  guardian_relationship AS "guardianRelationship",
  guardian_email AS "guardianEmail",
  guardian_phone AS "guardianPhone",
  address,
  notes,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const ENROLMENT_SELECT = `
  id::text AS id,
  school_id::text AS "schoolId",
  student_id::text AS "studentId",
  application_id::text AS "applicationId",
  academic_session_id::text AS "academicSessionId",
  class_id::text AS "classId",
  section_id::text AS "sectionId",
  created_at AS "createdAt"
`;

const VALID_STATUSES = [
  "submitted",
  "under_review",
  "documents_pending",
  "approved",
  "rejected",
];

function normalizeRequiredText(value, field) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "This field is required." },
    ]);
  }
  return text;
}

function normalizeOptionalText(value, field) {
  if (value === undefined || value === null || value === "") return null;
  return normalizeRequiredText(value, field);
}

function normalizeDate(value) {
  const date = normalizeRequiredText(value, "dateOfBirth");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid dateOfBirth.", [
      { field: "dateOfBirth", message: "Use YYYY-MM-DD." },
    ]);
  }
  const parsed = new Date(`${date}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date ||
    parsed > new Date()
  ) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid dateOfBirth.", [
      { field: "dateOfBirth", message: "Use a valid date in the past." },
    ]);
  }
  return date;
}

function normalizeEmail(value) {
  const email = normalizeOptionalText(value, "guardianEmail");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid guardianEmail.", [
      { field: "guardianEmail", message: "Use a valid email address." },
    ]);
  }
  return email;
}

function normalizeApplication(body) {
  const gender = normalizeRequiredText(body?.gender, "gender");
  const allowedGenders = ["male", "female", "other", "prefer-not-to-say"];
  if (!allowedGenders.includes(gender)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid gender.", [
      { field: "gender", message: `Use one of: ${allowedGenders.join(", ")}.` },
    ]);
  }

  return {
    schoolCode: normalizeRequiredText(body?.schoolCode, "schoolCode").toUpperCase(),
    studentName: normalizeRequiredText(body?.studentName, "studentName"),
    dateOfBirth: normalizeDate(body?.dateOfBirth),
    gender,
    applyingClass: normalizeRequiredText(body?.applyingClass, "applyingClass"),
    academicSession: normalizeRequiredText(
      body?.academicSession,
      "academicSession"
    ),
    guardianName: normalizeRequiredText(body?.guardianName, "guardianName"),
    guardianRelationship: normalizeRequiredText(
      body?.guardianRelationship,
      "guardianRelationship"
    ),
    guardianEmail: normalizeEmail(body?.guardianEmail),
    guardianPhone: normalizeRequiredText(body?.guardianPhone, "guardianPhone"),
    address: normalizeRequiredText(body?.address, "address"),
    notes: normalizeOptionalText(body?.notes, "notes"),
  };
}

function createApplicationReference() {
  const year = new Date().getUTCFullYear();
  const suffix = randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
  return `ADM-${year}-${suffix}`;
}

export async function submitAdmissionApplication(body) {
  const application = normalizeApplication(body);
  const schoolResult = await query(
    "SELECT id FROM schools WHERE UPPER(code) = $1",
    [application.schoolCode]
  );

  if (schoolResult.rowCount === 0) {
    throw new AppError(404, "SCHOOL_NOT_FOUND", "School code was not found.");
  }

  const schoolId = schoolResult.rows[0].id;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const applicationReference = createApplicationReference();
    try {
      const result = await query(
        `INSERT INTO admission_applications (
           school_id,
           application_reference,
           student_name,
           date_of_birth,
           gender,
           applying_class,
           academic_session,
           guardian_name,
           guardian_relationship,
           guardian_email,
           guardian_phone,
           address,
           notes
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING ${APPLICATION_SELECT}`,
        [
          schoolId,
          applicationReference,
          application.studentName,
          application.dateOfBirth,
          application.gender,
          application.applyingClass,
          application.academicSession,
          application.guardianName,
          application.guardianRelationship,
          application.guardianEmail,
          application.guardianPhone,
          application.address,
          application.notes,
        ]
      );
      return result.rows[0];
    } catch (error) {
      if (error?.code !== "23505") throw error;
    }
  }

  throw new AppError(
    500,
    "APPLICATION_REFERENCE_CONFLICT",
    "Could not create a unique application reference."
  );
}

export async function listAdmissionApplications(schoolId) {
  const result = await query(
    `SELECT ${APPLICATION_SELECT}
     FROM admission_applications
     WHERE school_id = $1
     ORDER BY submitted_at DESC, id DESC`,
    [schoolId]
  );
  return result.rows;
}

export async function getAdmissionApplication(schoolId, applicationId) {
  const result = await query(
    `SELECT ${APPLICATION_SELECT}
     FROM admission_applications
     WHERE school_id = $1 AND id = $2`,
    [schoolId, applicationId]
  );

  if (result.rowCount === 0) {
    throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
  }
  return result.rows[0];
}

export async function listAdmissionOptions(schoolId) {
  const [sessions, classes, sections] = await Promise.all([
    query(
      `SELECT id::text AS id, name
       FROM academic_sessions
       WHERE school_id = $1
       ORDER BY start_date DESC, name`,
      [schoolId]
    ),
    query(
      `SELECT id::text AS id, name, code
       FROM classes
       WHERE school_id = $1
       ORDER BY sort_order, name`,
      [schoolId]
    ),
    query(
      `SELECT id::text AS id, class_id::text AS "classId", name, code
       FROM sections
       WHERE school_id = $1
       ORDER BY class_id, sort_order, name`,
      [schoolId]
    ),
  ]);

  return {
    sessions: sessions.rows,
    classes: classes.rows,
    sections: sections.rows,
  };
}

export async function updateAdmissionApplicationStatus(
  schoolId,
  applicationId,
  status
) {
  if (!VALID_STATUSES.includes(status)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid application status.", [
      {
        field: "status",
        message: `Status must be one of: ${VALID_STATUSES.join(", ")}.`,
      },
    ]);
  }

  const result = await query(
    `UPDATE admission_applications
     SET status = $3, updated_at = NOW()
     WHERE school_id = $1
       AND id = $2
       AND status <> 'enrolled'
     RETURNING ${APPLICATION_SELECT}`,
    [schoolId, applicationId, status]
  );

  if (result.rowCount === 0) {
    throw new AppError(
      409,
      "APPLICATION_STATUS_CONFLICT",
      "Application is enrolled or does not exist."
    );
  }
  return result.rows[0];
}

async function getApprovalResult(client, schoolId, applicationId) {
  const applicationResult = await client.query(
    `SELECT ${APPLICATION_SELECT}
     FROM admission_applications
     WHERE school_id = $1 AND id = $2`,
    [schoolId, applicationId]
  );
  const enrolmentResult = await client.query(
    `SELECT ${ENROLMENT_SELECT}
     FROM student_enrolments
     WHERE school_id = $1 AND application_id = $2`,
    [schoolId, applicationId]
  );

  if (enrolmentResult.rowCount === 0) {
    throw new AppError(
      409,
      "ENROLMENT_MISSING",
      "The application is marked enrolled without an enrolment."
    );
  }

  const studentResult = await client.query(
    `SELECT ${STUDENT_SELECT}
     FROM students
     WHERE school_id = $1 AND id = $2`,
    [schoolId, enrolmentResult.rows[0].studentId]
  );

  return {
    application: applicationResult.rows[0],
    student: studentResult.rows[0],
    enrolment: enrolmentResult.rows[0],
  };
}

export async function approveAdmissionApplication({
  schoolId,
  actorUserId,
  applicationId,
  academicSessionId,
  classId,
  sectionId,
}) {
  return withTransaction(async (client) => {
    const applicationResult = await client.query(
      `SELECT ${APPLICATION_SELECT}
       FROM admission_applications
       WHERE school_id = $1 AND id = $2
       FOR UPDATE`,
      [schoolId, applicationId]
    );

    if (applicationResult.rowCount === 0) {
      throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
    }

    const application = applicationResult.rows[0];
    if (application.status === "rejected") {
      throw new AppError(
        409,
        "APPLICATION_REJECTED",
        "A rejected application cannot be enrolled."
      );
    }

    const existingEnrolment = await client.query(
      `SELECT id
       FROM student_enrolments
       WHERE school_id = $1 AND application_id = $2`,
      [schoolId, applicationId]
    );
    if (existingEnrolment.rowCount > 0) {
      return getApprovalResult(client, schoolId, applicationId);
    }

    const sessionResult = await client.query(
      "SELECT id FROM academic_sessions WHERE school_id = $1 AND id = $2",
      [schoolId, academicSessionId]
    );
    const classResult = await client.query(
      "SELECT id FROM classes WHERE school_id = $1 AND id = $2",
      [schoolId, classId]
    );
    const sectionResult = await client.query(
      `SELECT id
       FROM sections
       WHERE school_id = $1 AND class_id = $2 AND id = $3`,
      [schoolId, classId, sectionId]
    );

    if (sessionResult.rowCount === 0) {
      throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
    }
    if (classResult.rowCount === 0) {
      throw new AppError(404, "CLASS_NOT_FOUND", "Class not found.");
    }
    if (sectionResult.rowCount === 0) {
      throw new AppError(
        404,
        "SECTION_NOT_FOUND",
        "Section not found for the selected class."
      );
    }

    const studentResult = await client.query(
      `INSERT INTO students (
         school_id,
         application_id,
         admission_number,
         full_name,
         date_of_birth,
         gender,
         guardian_name,
         guardian_relationship,
         guardian_email,
         guardian_phone,
         address,
         notes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING ${STUDENT_SELECT}`,
      [
        schoolId,
        applicationId,
        `STU-${application.applicationReference}`,
        application.studentName,
        application.dateOfBirth,
        application.gender,
        application.guardianName,
        application.guardianRelationship,
        application.guardianEmail,
        application.guardianPhone,
        application.address,
        application.notes,
      ]
    );

    const enrolmentResult = await client.query(
      `INSERT INTO student_enrolments (
         school_id,
         student_id,
         application_id,
         academic_session_id,
         class_id,
         section_id
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${ENROLMENT_SELECT}`,
      [
        schoolId,
        studentResult.rows[0].id,
        applicationId,
        academicSessionId,
        classId,
        sectionId,
      ]
    );

    const updatedApplicationResult = await client.query(
      `UPDATE admission_applications
       SET status = 'enrolled',
           academic_session_id = $3,
           class_id = $4,
           section_id = $5,
           converted_student_id = $6,
           converted_enrolment_id = $7,
           approved_at = NOW(),
           approved_by = $8,
           updated_at = NOW()
       WHERE school_id = $1 AND id = $2
       RETURNING ${APPLICATION_SELECT}`,
      [
        schoolId,
        applicationId,
        academicSessionId,
        classId,
        sectionId,
        studentResult.rows[0].id,
        enrolmentResult.rows[0].id,
        actorUserId,
      ]
    );

    return {
      application: updatedApplicationResult.rows[0],
      student: studentResult.rows[0],
      enrolment: enrolmentResult.rows[0],
    };
  });
}