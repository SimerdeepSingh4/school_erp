import { createHash, randomUUID } from "node:crypto";
import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";
import { syncOpenSectionPlacement } from "../students/placementSync.js";

const APPLICATION_SELECT = `
  id::text AS id,
  school_id::text AS "schoolId",
  application_reference AS "applicationReference",
  test_completed_at AS "testCompletedAt",
  channel, missing_items AS "missingItems", test_at AS "testAt",
  intake_session_id::text AS "intakeSessionId", intake_class_id::text AS "intakeClassId",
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

const APPLICATION_READ_SELECT = `${APPLICATION_SELECT},
  (SELECT s.admission_number FROM students s
   WHERE s.school_id = a.school_id AND s.id = a.converted_student_id) AS "admissionNumber"`;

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
  "waitlisted",
  "withdrawn",
  "test_scheduled",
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
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || parsed > new Date()) {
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
    academicSession: normalizeRequiredText(body?.academicSession, "academicSession"),
    guardianName: normalizeRequiredText(body?.guardianName, "guardianName"),
    guardianRelationship: normalizeRequiredText(body?.guardianRelationship, "guardianRelationship"),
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

export async function submitAdmissionApplication(body, actor) {
  const application = normalizeApplication({ ...body, schoolCode: actor ? "WALK-IN" : body?.schoolCode });
  const key =
    typeof body?.submissionKey === "string"
      ? body.submissionKey.toLowerCase()
      : (body?.submissionKey ?? null);
  if (key !== null && typeof key !== "string")
    throw new AppError(400, "INVALID_KEY", "Invalid submission key.");
  if (key !== null && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) {
    throw new AppError(400, "INVALID_KEY", "Invalid submission key.");
  }
  const hash = createHash("sha256").update(JSON.stringify(application)).digest("hex");
  const channel = actor ? "walk_in" : "online";
  return withTransaction(async (client) => {
    const school = actor
      ? actor.schoolId
      : (await client.query("SELECT id FROM schools WHERE upper(code)=$1", [application.schoolCode])).rows[0]
          ?.id;
    if (!school) throw new AppError(404, "SCHOOL_NOT_FOUND", "School code was not found.");
    if (key) {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [school + channel + key]);
      const previous = await client.query(
        `SELECT ${APPLICATION_SELECT}, submission_hash FROM admission_applications
        WHERE school_id=$1 AND channel=$2 AND submission_key=$3`,
        [school, channel, key],
      );
      if (previous.rowCount) {
        const { submission_hash, ...receipt } = previous.rows[0];
        if (submission_hash !== hash)
          throw new AppError(
            409,
            "KEY_REUSED",
            "This submission key has already been used for different details.",
          );
        return receipt;
      }
    }
    const policies = await client.query(
      `SELECT i.*, s.name AS session_name, c.name AS class_name,
      (i.is_open AND s.status <> 'closed' AND (now() AT TIME ZONE 'Asia/Kolkata')::date BETWEEN i.opens_on AND i.closes_on) AS available
      FROM admission_intakes i JOIN academic_sessions s ON s.id=i.session_id JOIN classes c ON c.id=i.class_id
      WHERE i.school_id=$1 FOR SHARE OF i,s,c`,
      [school],
    );
    const intake = policies.rows.find(
      (row) =>
        row.session_name.toLowerCase() === application.academicSession.toLowerCase() &&
        row.class_name.toLowerCase() === application.applyingClass.toLowerCase(),
    );
    if (policies.rowCount && !intake?.available)
      throw new AppError(409, "INTAKE_CLOSED", "This class and session are not open for applications.");
    const result = await client.query(
      `INSERT INTO admission_applications
      (school_id,application_reference,student_name,date_of_birth,gender,applying_class,academic_session,
       guardian_name,guardian_relationship,guardian_email,guardian_phone,address,notes,
       submission_key,submission_hash,channel,received_by,intake_session_id,intake_class_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
      RETURNING ${APPLICATION_SELECT}`,
      [
        school,
        createApplicationReference(),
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
        key,
        hash,
        channel,
        actor?.appUserId,
        intake?.session_id,
        intake?.class_id,
      ],
    );
    await recordDecision(client, school, actor?.appUserId, result.rows[0].id, null, "submitted", channel);
    return result.rows[0];
  });
}

async function recordDecision(client, school, actor, id, previous, status, reason) {
  await client.query(
    `INSERT INTO audit_events (school_id,actor_user_id,action,target_type,target_id,metadata)
    VALUES ($1,$2,'admission.decision','admission_application',$3,$4)`,
    [school, actor, id, JSON.stringify({ previous, status, reason })],
  );
}

export async function listAdmissionApplications(schoolId) {
  const result = await query(
    `SELECT ${APPLICATION_READ_SELECT}
     FROM admission_applications a
     WHERE school_id = $1
     ORDER BY submitted_at DESC, id DESC`,
    [schoolId],
  );
  return result.rows;
}

export async function getAdmissionApplication(schoolId, applicationId) {
  const result = await query(
    `SELECT ${APPLICATION_READ_SELECT}
     FROM admission_applications a
     WHERE school_id = $1 AND id = $2`,
    [schoolId, applicationId],
  );

  if (result.rowCount === 0) {
    throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
  }
  return result.rows[0];
}

export async function listAdmissionOptions(schoolId) {
  const [sessions, classes, sections, intakes] = await Promise.all([
    query(
      `SELECT
         id::text AS id,
         name,
         status,
         is_current AS "isCurrent",
         start_date::text AS "startDate",
         end_date::text AS "endDate"
       FROM academic_sessions
       WHERE school_id = $1
       ORDER BY start_date DESC, name`,
      [schoolId],
    ),
    query(
      `SELECT id::text AS id, name, code
       FROM classes
       WHERE school_id = $1
       ORDER BY sort_order, name`,
      [schoolId],
    ),
    query(
      `SELECT
         s.id::text AS id,
         s.academic_session_id::text AS "academicSessionId",
         s.class_id::text AS "classId",
         s.name,
         s.code,
         s.capacity,
         coalesce(se.enrolled,0) AS "enrolledCount"
       FROM sections s
       LEFT JOIN section_occupancy se
         ON se.school_id = s.school_id
        AND se.session_id = s.academic_session_id
        AND se.class_id = s.class_id
        AND se.section_id = s.id
       WHERE s.school_id = $1
       ORDER BY s.academic_session_id, s.class_id, s.sort_order, s.name`,
      [schoolId],
    ),
    query(
      "SELECT session_id,class_id,required_documents,payment_required,principal_required,test_required,is_open,opens_on::text,closes_on::text FROM admission_intakes WHERE school_id=$1",
      [schoolId],
    ),
  ]);

  return {
    intakes: intakes.rows,
    sessions: sessions.rows,
    classes: classes.rows,
    sections: sections.rows,
  };
}

export async function updateAdmissionApplicationStatus(schoolId, applicationId, status, actor, details = {}) {
  if (!VALID_STATUSES.includes(status)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid application status.", [
      {
        field: "status",
        message: `Status must be one of: ${VALID_STATUSES.join(", ")}.`,
      },
    ]);
  }

  const decisions = ["approved", "rejected", "waitlisted", "withdrawn"];
  if (!decisions.includes(status) && !actor.roles.includes("admissions")) {
    throw new AppError(403, "FORBIDDEN", "An Admissions Officer must process this review.");
  }

  const reason = normalizeOptionalText(details.reason, "reason");
  const missingItems = normalizeOptionalText(details.missingItems, "missingItems");
  const testAt = status === "test_scheduled" ? details.testAt : null;
  if (
    status === "test_scheduled" &&
    (typeof testAt !== "string" || !testAt || !Number.isFinite(Date.parse(testAt)))
  ) {
    throw new AppError(400, "INVALID_TEST_DATE", "Choose a test date and time.");
  }
  return withTransaction(async (client) => {
    const current = (
      await client.query(
        `SELECT a.status, i.principal_required
      FROM admission_applications a LEFT JOIN admission_intakes i ON i.school_id=a.school_id
        AND i.session_id=a.intake_session_id AND i.class_id=a.intake_class_id
      WHERE a.school_id=$1 AND a.id=$2 FOR UPDATE OF a`,
        [schoolId, applicationId],
      )
    ).rows[0];
    if (!current) throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
    if (current.status === "enrolled" || current.status === "withdrawn")
      throw new AppError(409, "FINAL_DECISION", "This application is closed.");
    if (details.expectedStatus && current.status !== details.expectedStatus)
      throw new AppError(409, "STATUS_CHANGED", "The application changed. Refresh before reviewing it.");
    if (status === "approved" && current.principal_required && !actor.roles.includes("principal")) {
      throw new AppError(403, "PRINCIPAL_REQUIRED", "This intake requires Principal approval.");
    }
    const result = await client.query(
      `UPDATE admission_applications SET status=$3, updated_at=now(),
      approved_at=CASE WHEN $3='approved' THEN now() ELSE NULL END,
      approved_by=CASE WHEN $3='approved' THEN $4::bigint ELSE NULL END,
      missing_items=CASE WHEN $3='documents_pending' THEN $5 ELSE NULL END,
      test_completed_at=CASE WHEN $3='test_scheduled' THEN NULL ELSE test_completed_at END,
      test_completed_by=CASE WHEN $3='test_scheduled' THEN NULL ELSE test_completed_by END,
      test_at=CASE WHEN $3='test_scheduled' THEN $6::timestamptz ELSE test_at END
      WHERE school_id=$1 AND id=$2 RETURNING ${APPLICATION_SELECT}`,
      [schoolId, applicationId, status, actor.appUserId, missingItems, testAt],
    );
    await recordDecision(client, schoolId, actor.appUserId, applicationId, current.status, status, reason);
    return result.rows[0];
  });
}

async function getApprovalResult(client, schoolId, applicationId) {
  const applicationResult = await client.query(
    `SELECT ${APPLICATION_SELECT}
     FROM admission_applications
     WHERE school_id = $1 AND id = $2`,
    [schoolId, applicationId],
  );
  const enrolmentResult = await client.query(
    `SELECT ${ENROLMENT_SELECT}
     FROM student_enrolments
     WHERE school_id = $1 AND application_id = $2`,
    [schoolId, applicationId],
  );

  if (enrolmentResult.rowCount === 0) {
    throw new AppError(409, "ENROLMENT_MISSING", "The application is marked enrolled without an enrolment.");
  }

  const studentResult = await client.query(
    `SELECT ${STUDENT_SELECT}
     FROM students
     WHERE school_id = $1 AND id = $2`,
    [schoolId, enrolmentResult.rows[0].studentId],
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
  duplicateReviewed,
  existingAdmissionNumber,
}) {
  return withTransaction(async (client) => {
    const applicationResult = await client.query(
      `SELECT ${APPLICATION_SELECT}
       FROM admission_applications
       WHERE school_id = $1 AND id = $2
       FOR UPDATE`,
      [schoolId, applicationId],
    );

    if (applicationResult.rowCount === 0) {
      throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
    }

    const application = applicationResult.rows[0];
    if (application.status === "rejected") {
      throw new AppError(409, "APPLICATION_REJECTED", "A rejected application cannot be enrolled.");
    }

    const existingEnrolment = await client.query(
      `SELECT id
       FROM student_enrolments
       WHERE school_id = $1 AND application_id = $2`,
      [schoolId, applicationId],
    );
    if (existingEnrolment.rowCount > 0) {
      if (
        String(academicSessionId) !== application.academicSessionId ||
        String(classId) !== application.classId ||
        String(sectionId) !== application.sectionId
      ) {
        throw new AppError(
          409,
          "PLACEMENT_CHANGED",
          "The original enrolment used another destination. Use a transfer.",
        );
      }
      return getApprovalResult(client, schoolId, applicationId);
    }

    if (application.status !== "approved")
      throw new AppError(409, "APPROVAL_REQUIRED", "Approve the application before enrolment.");
    if (
      application.intakeSessionId &&
      (application.intakeSessionId !== String(academicSessionId) ||
        application.intakeClassId !== String(classId))
    ) {
      throw new AppError(409, "INTAKE_MISMATCH", "Select the approved intake class and session.");
    }
    const policy = (
      await client.query(
        `SELECT *, (is_open AND (now() AT TIME ZONE 'Asia/Kolkata')::date BETWEEN opens_on AND closes_on) AS available FROM admission_intakes WHERE school_id=$1 AND session_id=$2 AND class_id=$3 FOR SHARE`,
        [schoolId, academicSessionId, classId],
      )
    ).rows[0];
    if (policy && !policy.available)
      throw new AppError(409, "INTAKE_CLOSED", "Reopen this intake before confirming enrolment.");
    if (
      !policy &&
      (await client.query("SELECT 1 FROM admission_intakes WHERE school_id=$1 LIMIT 1", [schoolId])).rowCount
    ) {
      throw new AppError(409, "INTAKE_MISMATCH", "Choose an open intake for this session and class.");
    }
    if (policy?.payment_required || policy?.required_documents)
      throw new AppError(
        409,
        "PROOF_REQUIRED",
        "Verified payment or protected documents are required for this intake.",
      );
    if (policy?.test_required && !application.testCompletedAt)
      throw new AppError(409, "TEST_REQUIRED", "Complete the scheduled admissions test before enrolment.");
    if (policy?.principal_required) {
      const principal = await client.query(
        "SELECT 1 FROM role_grants WHERE school_id=$1 AND app_user_id=$2 AND role='principal'",
        [schoolId, application.approvedBy],
      );
      if (!principal.rowCount || String(actorUserId) === application.approvedBy)
        throw new AppError(409, "SEPARATE_APPROVAL", "A separate Principal approval is required.");
    }
    const sessionResult = await client.query(
      "SELECT id, status FROM academic_sessions WHERE school_id = $1 AND id = $2 FOR SHARE",
      [schoolId, academicSessionId],
    );
    const classResult = await client.query("SELECT id FROM classes WHERE school_id = $1 AND id = $2", [
      schoolId,
      classId,
    ]);

    if (sessionResult.rowCount === 0) {
      throw new AppError(404, "SESSION_NOT_FOUND", "Academic session not found.");
    }
    if (sessionResult.rows[0].status === "closed") {
      throw new AppError(409, "SESSION_CLOSED", "Cannot enrol an applicant into a closed academic session.");
    }
    if (classResult.rowCount === 0) {
      throw new AppError(404, "CLASS_NOT_FOUND", "Class not found.");
    }

    const sectionResult = await client.query(
      `SELECT id, capacity
       FROM sections
       WHERE school_id = $1
         AND academic_session_id = $2
         AND class_id = $3
         AND id = $4
       FOR UPDATE`,
      [schoolId, academicSessionId, classId, sectionId],
    );
    if (sectionResult.rowCount === 0) {
      throw new AppError(404, "SECTION_NOT_FOUND", "Section not found for the selected session and class.");
    }

    const sectionCapacity = sectionResult.rows[0].capacity;
    if (sectionCapacity !== null) {
      const enrolledCountResult = await client.query(
        `SELECT COALESCE((SELECT enrolled FROM section_occupancy WHERE school_id=$1 AND session_id=$2 AND class_id=$3 AND section_id=$4),0) AS count`,
        [schoolId, academicSessionId, classId, sectionId],
      );
      if (enrolledCountResult.rows[0].count >= sectionCapacity) {
        throw new AppError(409, "SECTION_CAPACITY_FULL", "This section has reached its seat capacity.");
      }
    }

    const matchingStudent = await client.query(
      "SELECT admission_number FROM students WHERE school_id=$1 AND lower(full_name)=lower($2) AND date_of_birth=$3",
      [schoolId, application.studentName, application.dateOfBirth],
    );
    const link = typeof existingAdmissionNumber === "string" ? existingAdmissionNumber.trim() : "";
    if (link && !matchingStudent.rows.some((s) => s.admission_number === link))
      throw new AppError(
        409,
        "IDENTITY_MISMATCH",
        "Review the matching admission number, name and date of birth.",
      );
    if (matchingStudent.rowCount && !duplicateReviewed)
      throw new AppError(
        409,
        "DUPLICATE_REVIEW",
        "Review matching students and confirm this is a distinct student.",
      );
    const studentResult = link
      ? await client.query(
          `SELECT ${STUDENT_SELECT} FROM students
      WHERE school_id=$1 AND admission_number=$2 AND lower(full_name)=lower($3) AND date_of_birth=$4 FOR UPDATE`,
          [schoolId, link, application.studentName, application.dateOfBirth],
        )
      : await client.query(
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
          ],
        );

    if (!studentResult.rowCount)
      throw new AppError(409, "IDENTITY_CHANGED", "Review the student's current identity.");
    if (
      link &&
      (
        await client.query(
          "SELECT 1 FROM student_enrolments WHERE school_id=$1 AND student_id=$2 AND academic_session_id=$3",
          [schoolId, studentResult.rows[0].id, academicSessionId],
        )
      ).rowCount
    ) {
      throw new AppError(
        409,
        "ALREADY_ENROLLED",
        "This student already has an enrolment in the selected session.",
      );
    }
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
      [schoolId, studentResult.rows[0].id, applicationId, academicSessionId, classId, sectionId],
    );

    const placementResult = await client.query(
      `INSERT INTO student_placements(school_id,enrolment_id,session_id,class_id,section_id,starts_on,reason,actor_id)
      SELECT $1,$2,id,$4,$5,greatest(start_date,least(end_date,(now() AT TIME ZONE 'Asia/Kolkata')::date)),'Admission',$6
      FROM academic_sessions WHERE school_id=$1 AND id=$3
      RETURNING starts_on::text AS "startsOn"`,
      [schoolId, enrolmentResult.rows[0].id, academicSessionId, classId, sectionId, actorUserId],
    );
    if (placementResult.rows[0]) {
      await syncOpenSectionPlacement(client, {
        schoolId,
        enrolmentId: enrolmentResult.rows[0].id,
        academicSessionId,
        classId,
        sectionId,
        effectiveFrom: placementResult.rows[0].startsOn,
      });
    }
    await recordDecision(
      client,
      schoolId,
      actorUserId,
      applicationId,
      "approved",
      "enrolled",
      link
        ? "Existing identity linked"
        : matchingStudent.rowCount
          ? "Distinct identity confirmed after duplicate review"
          : "Placement confirmed",
    );
    const updatedApplicationResult = await client.query(
      `UPDATE admission_applications
       SET status = 'enrolled',
           academic_session_id = $3,
           class_id = $4,
           section_id = $5,
           converted_student_id = $6,
           converted_enrolment_id = $7,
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
      ],
    );

    return {
      application: updatedApplicationResult.rows[0],
      student: studentResult.rows[0],
      enrolment: enrolmentResult.rows[0],
    };
  });
}
