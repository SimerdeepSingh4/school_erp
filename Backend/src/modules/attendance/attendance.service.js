import { query, withTransaction } from "../../db/client.js";
import { AppError } from "../../middleware/requestContext.js";

const schoolDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function schoolToday() {
  return schoolDateFormatter.format(new Date());
}

export function parseAttendanceDate(raw, { allowEmpty = true } = {}) {
  const today = schoolToday();
  if (raw === undefined || raw === null || raw === "") {
    if (!allowEmpty) {
      throw new AppError(400, "VALIDATION_ERROR", "Attendance date is required.", [
        { field: "date", message: "Attendance date is required." },
      ]);
    }
    return today;
  }

  const date = typeof raw === "string" ? raw.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid attendance date.", [
      { field: "date", message: "Use YYYY-MM-DD format." },
    ]);
  }
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid attendance date.", [
      { field: "date", message: "Provide a valid calendar date." },
    ]);
  }
  if (date > today) {
    throw new AppError(
      400,
      "FUTURE_DATE_NOT_ALLOWED",
      "Attendance cannot be marked or viewed for future dates.",
      [{ field: "date", message: "Future dates are not allowed." }],
    );
  }
  return date;
}

async function resolveSession(client, schoolId, academicSessionId) {
  const result = academicSessionId
    ? await client.query(
        `SELECT id::text AS id, name, start_date::text AS "startDate", end_date::text AS "endDate", status
         FROM academic_sessions
         WHERE school_id = $1 AND id = $2`,
        [schoolId, academicSessionId],
      )
    : await client.query(
        `SELECT id::text AS id, name, start_date::text AS "startDate", end_date::text AS "endDate", status
         FROM academic_sessions
         WHERE school_id = $1 AND (is_current = TRUE OR status = 'active')
         ORDER BY is_current DESC, id DESC
         LIMIT 1`,
        [schoolId],
      );

  if (result.rowCount === 0) {
    throw new AppError(404, "ACADEMIC_SESSION_NOT_FOUND", "Academic session not found.");
  }
  return result.rows[0];
}

function assertDateWithinSession(session, date) {
  if (date < session.startDate || date > session.endDate) {
    throw new AppError(
      400,
      "DATE_OUTSIDE_SESSION",
      `Date ${date} is outside the selected academic session (${session.startDate} to ${session.endDate}).`,
      [{ field: "date", message: "Date must fall within the academic session." }],
    );
  }
}

async function resolveSection(client, schoolId, academicSessionId, sectionId) {
  const result = await client.query(
    `SELECT
       s.id::text AS id,
       s.class_id::text AS "classId",
       c.name AS "className",
       s.name AS "sectionName",
       s.academic_session_id::text AS "academicSessionId"
     FROM sections s
     JOIN classes c
       ON c.school_id = s.school_id AND c.id = s.class_id
     WHERE s.school_id = $1
       AND s.academic_session_id = $2
       AND s.id = $3`,
    [schoolId, academicSessionId, sectionId],
  );
  if (result.rowCount === 0) {
    throw new AppError(404, "SECTION_NOT_FOUND", "Section not found for this school and session.");
  }
  return result.rows[0];
}

async function requireClassTeacherForSection(client, { schoolId, appUserId, academicSessionId, sectionId }) {
  const staffRes = await client.query(
    `SELECT si.id::text AS id
     FROM staff_identities si
     JOIN app_users u ON u.school_id = si.school_id AND u.id = si.app_user_id AND u.is_active
     JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'teacher'
     WHERE si.school_id = $1 AND si.app_user_id = $2 AND si.is_active = TRUE`,
    [schoolId, appUserId],
  );
  if (staffRes.rowCount === 0) {
    throw new AppError(403, "STAFF_IDENTITY_REQUIRED", "This teacher account has no active staff identity.");
  }
  const staffIdentityId = staffRes.rows[0].id;

  const assignmentRes = await client.query(
    `SELECT ta.id::text AS id
     FROM teacher_assignments ta
     WHERE ta.school_id = $1
       AND ta.staff_identity_id = $2
       AND ta.academic_session_id = $3
       AND ta.section_id = $4
       AND ta.is_active = TRUE
       AND ta.subject_id IS NULL
     LIMIT 1`,
    [schoolId, staffIdentityId, academicSessionId, sectionId],
  );
  if (assignmentRes.rowCount === 0) {
    throw new AppError(
      403,
      "CLASS_TEACHER_REQUIRED",
      "Only the assigned Class Teacher for this section can access or mark attendance.",
    );
  }
}

async function getEligibleRosterRows(client, { schoolId, academicSessionId, sectionId, date }) {
  const result = await client.query(
    `SELECT
       st.id::text AS "studentId",
       e.id::text AS "enrolmentId",
       p.id::text AS "placementId",
       p.roll_number AS "rollNumber",
       st.full_name AS "displayName",
       st.admission_number AS "admissionNumber"
     FROM student_section_placements p
     JOIN student_enrolments e
       ON e.school_id = p.school_id AND e.id = p.enrolment_id
     JOIN students st
       ON st.school_id = e.school_id AND st.id = e.student_id
     WHERE p.school_id = $1
       AND p.academic_session_id = $2
       AND p.section_id = $3
       AND p.effective_from <= $4::date
       AND (p.effective_to IS NULL OR $4::date < p.effective_to)
       AND (
         (e.status = 'active'
           AND (e.withdrawn_at IS NULL OR $4::date < e.withdrawn_at))
         OR (e.status = 'withdrawn'
           AND e.withdrawn_at IS NOT NULL
           AND $4::date < e.withdrawn_at)
       )
     ORDER BY
       NULLIF(regexp_replace(COALESCE(p.roll_number, ''), '[^0-9]', '', 'g'), '')::bigint NULLS LAST,
       p.roll_number NULLS LAST,
       st.full_name ASC,
       st.id ASC`,
    [schoolId, academicSessionId, sectionId, date],
  );
  return result.rows;
}

async function findActivePermission(client, { schoolId, academicSessionId, classId, sectionId, date }) {
  const result = await client.query(
    `SELECT id::text AS id, granted_at AS "grantedAt"
     FROM attendance_teacher_permissions
     WHERE school_id = $1
       AND academic_session_id = $2
       AND class_id = $3
       AND section_id = $4
       AND attendance_date = $5::date
       AND is_active = TRUE
     LIMIT 1`,
    [schoolId, academicSessionId, classId, sectionId, date],
  );
  return result.rows[0] || null;
}

export function validateDraftEntries(entries) {
  if (entries === undefined || entries === null) return {};
  if (typeof entries !== "object" || Array.isArray(entries)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Draft entries must be an object keyed by enrolment ID.",
    );
  }
  for (const [enrolmentId, isPresent] of Object.entries(entries)) {
    if (!/^[1-9]\d*$/.test(enrolmentId) || typeof isPresent !== "boolean") {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Draft entries must contain boolean Present values.",
      );
    }
  }
  return entries;
}

export function validateAttendanceRows(records) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Provide attendance records to submit.");
  }
  const seen = new Set();
  for (const row of records) {
    const enrolmentId = String(row?.enrolmentId ?? "");
    if (!/^[1-9]\d*$/.test(enrolmentId)) {
      throw new AppError(400, "VALIDATION_ERROR", "Every attendance mark must include a valid enrolment ID.");
    }
    if (seen.has(enrolmentId)) {
      throw new AppError(400, "VALIDATION_ERROR", "Attendance records cannot contain duplicate enrolments.");
    }
    if (row.status !== "present" && row.status !== "absent") {
      throw new AppError(400, "VALIDATION_ERROR", "Attendance status must be present or absent.");
    }
    seen.add(enrolmentId);
  }
  return records;
}

function requireDraftEntriesInRoster(entries, students) {
  const eligibleIds = new Set(students.map((student) => String(student.enrolmentId)));
  for (const enrolmentId of Object.keys(entries)) {
    if (!eligibleIds.has(enrolmentId)) {
      throw new AppError(400, "INVALID_ENROLMENT", `Student enrolment ${enrolmentId} is not in this section's roster for the selected date.`);
    }
  }
}

export async function getTeacherSectionRoster({ schoolId, appUserId, sectionId, academicSessionId, date }) {
  const targetDate = parseAttendanceDate(date);
  return withTransaction(async (client) => {
    const session = await resolveSession(client, schoolId, academicSessionId);
    assertDateWithinSession(session, targetDate);
    const section = await resolveSection(client, schoolId, session.id, sectionId);
    await requireClassTeacherForSection(client, {
      schoolId,
      appUserId,
      academicSessionId: session.id,
      sectionId: section.id,
    });
    const students = await getEligibleRosterRows(client, {
      schoolId,
      academicSessionId: session.id,
      sectionId: section.id,
      date: targetDate,
    });
    return { session, section, date: targetDate, students };
  });
}

export async function getTeacherAttendanceRegister({ schoolId, appUserId, sectionId, academicSessionId, date }) {
  const targetDate = parseAttendanceDate(date);
  const today = schoolToday();

  return withTransaction(async (client) => {
    await client.query(
      "DELETE FROM attendance_drafts WHERE school_id = $1 AND expires_at <= NOW()",
      [schoolId],
    );
    const session = await resolveSession(client, schoolId, academicSessionId);
    assertDateWithinSession(session, targetDate);
    const section = await resolveSection(client, schoolId, session.id, sectionId);
    await requireClassTeacherForSection(client, {
      schoolId,
      appUserId,
      academicSessionId: session.id,
      sectionId: section.id,
    });

    const students = await getEligibleRosterRows(client, {
      schoolId,
      academicSessionId: session.id,
      sectionId: section.id,
      date: targetDate,
    });

    const registerRes = await client.query(
      `SELECT id::text AS id, revision, submitted_at AS "submittedAt"
       FROM attendance_registers
       WHERE school_id = $1 AND academic_session_id = $2 AND section_id = $3 AND attendance_date = $4::date`,
      [schoolId, session.id, section.id, targetDate],
    );
    const register = registerRes.rows[0] || null;

    let records = [];
    if (register) {
      const recRes = await client.query(
        `SELECT enrolment_id::text AS "enrolmentId", placement_id::text AS "placementId", status
         FROM attendance_records
         WHERE school_id = $1 AND register_id = $2`,
        [schoolId, register.id],
      );
      records = recRes.rows;
    }

    const draftRes = await client.query(
      `SELECT entries, expires_at AS "expiresAt", updated_at AS "updatedAt"
       FROM attendance_drafts
       WHERE school_id = $1
         AND academic_session_id = $2
         AND section_id = $3
         AND attendance_date = $4::date
         AND app_user_id = $5
         AND expires_at > NOW()`,
      [schoolId, session.id, section.id, targetDate, appUserId],
    );
    const draft = draftRes.rows[0] || null;

    const permission = await findActivePermission(client, {
      schoolId,
      academicSessionId: session.id,
      classId: section.classId,
      sectionId: section.id,
      date: targetDate,
    });

    const canEdit = register ? Boolean(permission) : targetDate === today || Boolean(permission);

    return {
      session,
      section,
      date: targetDate,
      today,
      students,
      register,
      records,
      draft,
      permission,
      canEdit,
    };
  });
}

export async function saveTeacherDraft({ schoolId, appUserId, sectionId, academicSessionId, date, entries }) {
  const targetDate = parseAttendanceDate(date, { allowEmpty: false });
  const today = schoolToday();
  const validatedEntries = validateDraftEntries(entries);

  return withTransaction(async (client) => {
    await client.query(
      "DELETE FROM attendance_drafts WHERE school_id = $1 AND expires_at <= NOW()",
      [schoolId],
    );
    const session = await resolveSession(client, schoolId, academicSessionId);
    assertDateWithinSession(session, targetDate);
    const section = await resolveSection(client, schoolId, session.id, sectionId);
    await requireClassTeacherForSection(client, {
      schoolId,
      appUserId,
      academicSessionId: session.id,
      sectionId: section.id,
    });

    const students = await getEligibleRosterRows(client, {
      schoolId,
      academicSessionId: session.id,
      sectionId: section.id,
      date: targetDate,
    });
    requireDraftEntriesInRoster(validatedEntries, students);

    const permission = await findActivePermission(client, {
      schoolId,
      academicSessionId: session.id,
      classId: section.classId,
      sectionId: section.id,
      date: targetDate,
    });
    const existingReg = await client.query(
      `SELECT id FROM attendance_registers
       WHERE school_id = $1 AND academic_session_id = $2 AND section_id = $3 AND attendance_date = $4::date`,
      [schoolId, session.id, section.id, targetDate],
    );

    if (existingReg.rowCount > 0 && !permission) {
      throw new AppError(403, "EDIT_PERMISSION_REQUIRED", "Admin permission is required to edit submitted attendance.");
    }
    if (existingReg.rowCount === 0 && targetDate < today && !permission) {
      throw new AppError(403, "PAST_DATE_PERMISSION_REQUIRED", "Admin permission is required for past-date attendance.");
    }

    const res = await client.query(
      `INSERT INTO attendance_drafts (school_id, academic_session_id, section_id, attendance_date, app_user_id, entries, expires_at)
       VALUES ($1, $2, $3, $4::date, $5, $6::jsonb, NOW() + INTERVAL '24 hours')
       ON CONFLICT (school_id, academic_session_id, section_id, attendance_date, app_user_id)
       DO UPDATE SET
         entries = EXCLUDED.entries,
         expires_at = NOW() + INTERVAL '24 hours',
         updated_at = NOW()
       RETURNING expires_at AS "expiresAt", updated_at AS "updatedAt"`,
      [schoolId, session.id, section.id, targetDate, appUserId, JSON.stringify(validatedEntries)],
    );
    return res.rows[0];
  });
}

async function upsertRegisterRecords(client, {
  schoolId,
  registerId,
  academicSessionId,
  classId,
  sectionId,
  eligibleMap,
  records,
}) {
  const seenEnrolments = new Set();
  for (const row of records) {
    const enrolmentId = String(row?.enrolmentId ?? "");
    if (!/^[1-9]\d*$/.test(enrolmentId)) {
      throw new AppError(400, "VALIDATION_ERROR", "Every attendance mark must include a valid enrolment ID.");
    }
    if (seenEnrolments.has(enrolmentId)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Attendance records cannot contain duplicate enrolments.",
      );
    }
    seenEnrolments.add(enrolmentId);
    const placementId = eligibleMap.get(enrolmentId);
    if (!placementId) {
      throw new AppError(
        400,
        "INVALID_ENROLMENT",
        `Student enrolment ${enrolmentId} does not belong to this section on the selected date.`,
      );
    }
    if (row.status !== "present" && row.status !== "absent") {
      throw new AppError(400, "VALIDATION_ERROR", "Attendance status must be present or absent.");
    }
    await client.query(
      `INSERT INTO attendance_records
         (school_id, register_id, enrolment_id, placement_id,
          academic_session_id, class_id, section_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (register_id, enrolment_id)
       DO UPDATE SET status = EXCLUDED.status, placement_id = EXCLUDED.placement_id, updated_at = NOW()`,
      [schoolId, registerId, enrolmentId, placementId, academicSessionId, classId, sectionId, row.status],
    );
  }
}

export async function submitTeacherAttendance({
  schoolId,
  appUserId,
  sectionId,
  academicSessionId,
  date,
  records,
  expectedRevision,
}) {
  const targetDate = parseAttendanceDate(date, { allowEmpty: false });
  const today = schoolToday();
  validateAttendanceRows(records);

  return withTransaction(async (client) => {
    const session = await resolveSession(client, schoolId, academicSessionId);
    assertDateWithinSession(session, targetDate);
    const section = await resolveSection(client, schoolId, session.id, sectionId);
    await requireClassTeacherForSection(client, {
      schoolId,
      appUserId,
      academicSessionId: session.id,
      sectionId: section.id,
    });

    const students = await getEligibleRosterRows(client, {
      schoolId,
      academicSessionId: session.id,
      sectionId: section.id,
      date: targetDate,
    });
    const eligibleMap = new Map(students.map((s) => [s.enrolmentId, s.placementId]));

    const permission = await findActivePermission(client, {
      schoolId,
      academicSessionId: session.id,
      classId: section.classId,
      sectionId: section.id,
      date: targetDate,
    });

    const existingRes = await client.query(
      `SELECT id::text AS id, revision
       FROM attendance_registers
       WHERE school_id = $1 AND academic_session_id = $2 AND section_id = $3 AND attendance_date = $4::date
       FOR UPDATE`,
      [schoolId, session.id, section.id, targetDate],
    );

    let register;
    if (existingRes.rowCount === 0) {
      if (targetDate < today && !permission) {
        throw new AppError(403, "PAST_DATE_PERMISSION_REQUIRED", "Admin permission is required for past-date attendance.");
      }
      const insertReg = await client.query(
        `INSERT INTO attendance_registers (school_id, academic_session_id, class_id, section_id, attendance_date, submitted_by)
         VALUES ($1, $2, $3, $4, $5::date, $6)
         RETURNING id::text AS id, revision, submitted_at AS "submittedAt"`,
        [schoolId, session.id, section.classId, section.id, targetDate, appUserId],
      );
      register = insertReg.rows[0];
    } else {
      const current = existingRes.rows[0];
      if (!permission) {
        throw new AppError(403, "EDIT_PERMISSION_REQUIRED", "Admin permission is required to edit submitted attendance.");
      }
      if (expectedRevision !== undefined && Number(expectedRevision) !== current.revision) {
        throw new AppError(
          409,
          "ATTENDANCE_CONFLICT",
          "This register was updated after you opened it. Reload to review the latest marks.",
        );
      }
      const updateReg = await client.query(
        `UPDATE attendance_registers
         SET revision = revision + 1, updated_at = NOW()
         WHERE school_id = $1 AND id = $2
         RETURNING id::text AS id, revision, submitted_at AS "submittedAt"`,
        [schoolId, current.id],
      );
      register = updateReg.rows[0];
    }

    await upsertRegisterRecords(client, {
      schoolId, registerId: register.id, academicSessionId: session.id,
      classId: section.classId, sectionId: section.id, eligibleMap, records,
    });
    await client.query(
      `DELETE FROM attendance_drafts
       WHERE school_id = $1 AND academic_session_id = $2 AND section_id = $3 AND attendance_date = $4::date AND app_user_id = $5`,
      [schoolId, session.id, section.id, targetDate, appUserId],
    );

    return { register };
  });
}

export async function getAdminAttendanceRegister({ schoolId, sectionId, academicSessionId, date }) {
  const targetDate = parseAttendanceDate(date);
  return withTransaction(async (client) => {
    const session = await resolveSession(client, schoolId, academicSessionId);
    assertDateWithinSession(session, targetDate);
    const section = await resolveSection(client, schoolId, session.id, sectionId);
    const students = await getEligibleRosterRows(client, {
      schoolId,
      academicSessionId: session.id,
      sectionId: section.id,
      date: targetDate,
    });

    const regRes = await client.query(
      `SELECT id::text AS id, revision, submitted_at AS "submittedAt"
       FROM attendance_registers
       WHERE school_id = $1 AND academic_session_id = $2 AND section_id = $3 AND attendance_date = $4::date`,
      [schoolId, session.id, section.id, targetDate],
    );
    const register = regRes.rows[0] || null;
    let records = [];
    let corrections = [];
    if (register) {
      const recRes = await client.query(
        `SELECT id::text AS id, enrolment_id::text AS "enrolmentId", status
         FROM attendance_records
         WHERE school_id = $1 AND register_id = $2`,
        [schoolId, register.id],
      );
      records = recRes.rows;
      const histRes = await client.query(
        `SELECT h.id::text AS id, h.enrolment_id::text AS "enrolmentId", h.old_status AS "oldStatus",
                h.new_status AS "newStatus", h.reason, h.corrected_at AS "correctedAt", u.full_name AS "correctedByName"
         FROM attendance_correction_history h
         JOIN app_users u ON u.school_id = h.school_id AND u.id = h.corrected_by
         WHERE h.school_id = $1 AND h.register_id = $2
         ORDER BY h.corrected_at DESC`,
        [schoolId, register.id],
      );
      corrections = histRes.rows;
    }

    return { session, section, date: targetDate, students, register, records, corrections };
  });
}

export async function submitAdminAttendance({ schoolId, appUserId, sectionId, academicSessionId, date, records }) {
  const targetDate = parseAttendanceDate(date, { allowEmpty: false });
  validateAttendanceRows(records);
  if (!Array.isArray(records) || records.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Provide attendance records to submit.");
  }

  return withTransaction(async (client) => {
    const session = await resolveSession(client, schoolId, academicSessionId);
    assertDateWithinSession(session, targetDate);
    const section = await resolveSection(client, schoolId, session.id, sectionId);
    const students = await getEligibleRosterRows(client, {
      schoolId,
      academicSessionId: session.id,
      sectionId: section.id,
      date: targetDate,
    });
    const eligibleMap = new Map(students.map((s) => [s.enrolmentId, s.placementId]));

    const existing = await client.query(
      `SELECT id FROM attendance_registers
       WHERE school_id = $1 AND academic_session_id = $2 AND section_id = $3 AND attendance_date = $4::date`,
      [schoolId, session.id, section.id, targetDate],
    );
    if (existing.rowCount > 0) {
      throw new AppError(409, "ATTENDANCE_ALREADY_SUBMITTED", "Attendance is already submitted; use Admin correction.");
    }

    let register;
    try {
      const insertReg = await client.query(
        `INSERT INTO attendance_registers (school_id, academic_session_id, class_id, section_id, attendance_date, submitted_by)
         VALUES ($1, $2, $3, $4, $5::date, $6)
         RETURNING id::text AS id, revision, submitted_at AS "submittedAt"`,
        [schoolId, session.id, section.classId, section.id, targetDate, appUserId],
      );
      register = insertReg.rows[0];
    } catch (error) {
      if (error?.code === "23505") {
        throw new AppError(
          409,
          "ATTENDANCE_ALREADY_SUBMITTED",
          "Attendance is already submitted; use Admin correction.",
        );
      }
      throw error;
    }
    await upsertRegisterRecords(client, {
      schoolId, registerId: register.id, academicSessionId: session.id,
      classId: section.classId, sectionId: section.id, eligibleMap, records,
    });
    return { register };
  });
}

export async function correctAdminAttendance({ schoolId, appUserId, registerId, updates, reason }) {
  const cleanReason = typeof reason === "string" ? reason.trim() : "";
  if (!cleanReason) {
    throw new AppError(400, "VALIDATION_ERROR", "A correction reason is required.", [
      { field: "reason", message: "Correction reason is mandatory." },
    ]);
  }
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Provide at least one student mark to correct.");
  }
  const enrolmentIds = new Set();
  for (const item of updates) {
    const enrolmentId = String(item?.enrolmentId ?? "");
    if (!/^[1-9]\d*$/.test(enrolmentId)) {
      throw new AppError(400, "VALIDATION_ERROR", "Every correction must include a valid enrolment ID.");
    }
    if (enrolmentIds.has(enrolmentId)) {
      throw new AppError(400, "VALIDATION_ERROR", "A correction request cannot contain duplicate enrolment IDs.");
    }
    enrolmentIds.add(enrolmentId);
    if (item.status !== "present" && item.status !== "absent") {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid attendance status.");
    }
  }

  return withTransaction(async (client) => {
    const regRes = await client.query(
      `SELECT id::text AS id, revision
       FROM attendance_registers
       WHERE school_id = $1 AND id = $2
       FOR UPDATE`,
      [schoolId, registerId],
    );
    if (regRes.rowCount === 0) {
      throw new AppError(404, "REGISTER_NOT_FOUND", "Attendance register not found.");
    }

    for (const item of updates) {
      const recRes = await client.query(
        `SELECT id::text AS id, status
         FROM attendance_records
         WHERE school_id = $1 AND register_id = $2 AND enrolment_id = $3
         FOR UPDATE`,
        [schoolId, registerId, item.enrolmentId],
      );
      if (recRes.rowCount === 0) {
        throw new AppError(404, "RECORD_NOT_FOUND", "Attendance record not found for enrolment.");
      }
      const current = recRes.rows[0];
      if (current.status === item.status) continue;

      await client.query(
        `UPDATE attendance_records SET status = $1, updated_at = NOW() WHERE school_id = $2 AND id = $3`,
        [item.status, schoolId, current.id],
      );
      await client.query(
        `INSERT INTO attendance_correction_history
           (school_id, register_id, attendance_record_id, enrolment_id, old_status, new_status, reason, corrected_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [schoolId, registerId, current.id, item.enrolmentId, current.status, item.status, cleanReason, appUserId],
      );
    }

    const updatedReg = await client.query(
      `UPDATE attendance_registers SET revision = revision + 1, updated_at = NOW()
       WHERE school_id = $1 AND id = $2
       RETURNING id::text AS id, revision`,
      [schoolId, registerId],
    );
    return { register: updatedReg.rows[0] };
  });
}

export async function grantTeacherPermission({ schoolId, appUserId, academicSessionId, classId, sectionId, date }) {
  const targetDate = parseAttendanceDate(date, { allowEmpty: false });
  return withTransaction(async (client) => {
    const session = await resolveSession(client, schoolId, academicSessionId);
    assertDateWithinSession(session, targetDate);
    const section = await resolveSection(client, schoolId, session.id, sectionId);
    if (String(section.classId) !== String(classId)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "The selected class does not own this section.",
        [{ field: "classId", message: "Class and section must match." }],
      );
    }
    const res = await client.query(
      `INSERT INTO attendance_teacher_permissions
         (school_id, academic_session_id, class_id, section_id, attendance_date, granted_by, is_active)
       VALUES ($1, $2, $3, $4, $5::date, $6, TRUE)
       ON CONFLICT (school_id, academic_session_id, class_id, section_id, attendance_date) WHERE is_active
       DO UPDATE SET granted_by = EXCLUDED.granted_by, granted_at = NOW()
       RETURNING id::text AS id, attendance_date::text AS "attendanceDate", granted_at AS "grantedAt"`,
      [schoolId, session.id, classId, sectionId, targetDate, appUserId],
    );
    return res.rows[0];
  });
}

export async function revokeTeacherPermission({ schoolId, appUserId, permissionId }) {
  const res = await query(
    `UPDATE attendance_teacher_permissions
     SET is_active = FALSE, revoked_by = $1, revoked_at = NOW()
     WHERE school_id = $2 AND id = $3 AND is_active = TRUE
     RETURNING id::text AS id`,
    [appUserId, schoolId, permissionId],
  );
  if (res.rowCount === 0) {
    throw new AppError(404, "PERMISSION_NOT_FOUND", "Active permission not found.");
  }
  return res.rows[0];
}

export async function listTeacherPermissions({ schoolId, academicSessionId }) {
  const res = await query(
    `SELECT p.id::text AS id, p.academic_session_id::text AS "academicSessionId",
            p.class_id::text AS "classId", c.name AS "className",
            p.section_id::text AS "sectionId", s.name AS "sectionName",
            p.attendance_date::text AS "attendanceDate", p.granted_at AS "grantedAt"
     FROM attendance_teacher_permissions p
     JOIN classes c ON c.school_id = p.school_id AND c.id = p.class_id
     JOIN sections s ON s.school_id = p.school_id AND s.id = p.section_id
     WHERE p.school_id = $1
       AND ($2::bigint IS NULL OR p.academic_session_id = $2)
       AND p.is_active = TRUE
     ORDER BY p.attendance_date DESC, p.id DESC`,
    [schoolId, academicSessionId || null],
  );
  return res.rows;
}

export async function getDailyAttendanceReport({ schoolId, academicSessionId, classId, sectionId, date }) {
  const targetDate = parseAttendanceDate(date);
  const res = await query(
    `SELECT
       r.id::text AS "registerId",
       r.class_id::text AS "classId",
       c.name AS "className",
       r.section_id::text AS "sectionId",
       s.name AS "sectionName",
       r.attendance_date::text AS "attendanceDate",
       COUNT(ar.id) FILTER (WHERE ar.status = 'present')::int AS "presentCount",
       COUNT(ar.id) FILTER (WHERE ar.status = 'absent')::int AS "absentCount",
       COUNT(ar.id)::int AS "totalCount"
     FROM attendance_registers r
     JOIN classes c ON c.school_id = r.school_id AND c.id = r.class_id
     JOIN sections s ON s.school_id = r.school_id AND s.id = r.section_id
     LEFT JOIN attendance_records ar ON ar.school_id = r.school_id AND ar.register_id = r.id
     WHERE r.school_id = $1
       AND ($2::bigint IS NULL OR r.academic_session_id = $2)
       AND ($3::bigint IS NULL OR r.class_id = $3)
       AND ($4::bigint IS NULL OR r.section_id = $4)
       AND r.attendance_date = $5::date
     GROUP BY r.id, c.name, c.sort_order, s.name, s.sort_order
     ORDER BY c.sort_order, s.sort_order`,
    [schoolId, academicSessionId || null, classId || null, sectionId || null, targetDate],
  );
  return res.rows.map((row) => ({
    ...row,
    presentRatio: `${row.presentCount}/${row.totalCount}`,
    absentRatio: `${row.absentCount}/${row.totalCount}`,
  }));
}

export async function getMonthlyStudentReport({ schoolId, academicSessionId, sectionId, month }) {
  if (!/^\d{4}-\d{2}$/.test(month || "")) {
    throw new AppError(400, "VALIDATION_ERROR", "Month must use YYYY-MM format.");
  }
  const startDate = `${month}-01`;
  const res = await query(
    `SELECT
       st.id::text AS "studentId",
       st.full_name AS "displayName",
       st.admission_number AS "admissionNumber",
       p.roll_number AS "rollNumber",
       r.attendance_date::text AS "attendanceDate",
       ar.status
     FROM attendance_registers r
     JOIN attendance_records ar ON ar.school_id = r.school_id AND ar.register_id = r.id
     JOIN student_enrolments e ON e.school_id = ar.school_id AND e.id = ar.enrolment_id
     JOIN students st ON st.school_id = e.school_id AND st.id = e.student_id
     JOIN student_section_placements p ON p.school_id = ar.school_id AND p.id = ar.placement_id
     WHERE r.school_id = $1
       AND r.academic_session_id = $2
       AND r.section_id = $3
       AND r.attendance_date >= $4::date
       AND r.attendance_date < ($4::date + INTERVAL '1 month')
     ORDER BY st.full_name ASC, r.attendance_date ASC`,
    [schoolId, academicSessionId, sectionId, startDate],
  );

  const byStudent = new Map();
  for (const row of res.rows) {
    if (!byStudent.has(row.studentId)) {
      byStudent.set(row.studentId, {
        studentId: row.studentId,
        displayName: row.displayName,
        admissionNumber: row.admissionNumber,
        rollNumber: row.rollNumber,
        days: {},
        presentCount: 0,
        absentCount: 0,
      });
    }
    const entry = byStudent.get(row.studentId);
    entry.days[row.attendanceDate] = row.status === "present" ? "P" : "A";
    if (row.status === "present") entry.presentCount += 1;
    else entry.absentCount += 1;
  }

  return Array.from(byStudent.values()).map((student) => {
    const total = student.presentCount + student.absentCount;
    return {
      ...student,
      totalDays: total,
      presentRatio: `${student.presentCount}/${total}`,
      absentRatio: `${student.absentCount}/${total}`,
    };
  });
}

export async function getOwnAttendance({ schoolId, appUserId, role, date, month }) {
  const studentResult = role === "student"
    ? await query(
        `SELECT l.student_id::text AS id FROM student_account_links l
         JOIN app_users u ON u.school_id = l.school_id AND u.id = l.app_user_id AND u.is_active
         JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'student'
         WHERE l.school_id = $1 AND l.app_user_id = $2`,
        [schoolId, appUserId],
      )
    : await query(
        `SELECT l.student_id::text AS id FROM guardian_student_links l
         JOIN app_users u ON u.school_id = l.school_id AND u.id = l.guardian_app_user_id AND u.is_active
         JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'parent'
         WHERE l.school_id = $1 AND l.guardian_app_user_id = $2 AND l.is_verified = TRUE
         ORDER BY l.student_id`,
        [schoolId, appUserId],
      );

  const studentIds = studentResult.rows.map(({ id }) => id);
  if (role === "student" && studentIds.length !== 1) {
    throw new AppError(403, "STUDENT_LINK_REQUIRED", "A verified student account link is required.");
  }
  if ((date ? 1 : 0) + (month !== undefined ? 1 : 0) !== 1) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose one day or one month.");
  }
  const targetDate = date ? parseAttendanceDate(date) : null;
  let monthStart = null;
  if (month !== undefined) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new AppError(400, "VALIDATION_ERROR", "Month must use YYYY-MM format.");
    }
    monthStart = `${month}-01`;
  }
  if (role === "parent" && studentIds.length === 0) {
    return { records: [], hasVerifiedLinks: false, linkedStudentCount: 0 };
  }
  const res = await query(
    `SELECT st.id::text AS "studentId", st.full_name AS "displayName",
            r.attendance_date::text AS date, ar.status,
            s.name AS section, c.name AS class,
            r.academic_session_id::text AS "academicSessionId"
     FROM attendance_records ar
     JOIN attendance_registers r ON r.school_id = ar.school_id AND r.id = ar.register_id
     JOIN student_enrolments e ON e.school_id = ar.school_id AND e.id = ar.enrolment_id
     JOIN students st ON st.school_id = e.school_id AND st.id = e.student_id
     JOIN sections s ON s.school_id = r.school_id AND s.id = r.section_id
     JOIN classes c ON c.school_id = r.school_id AND c.id = r.class_id
     WHERE ar.school_id = $1 AND e.student_id = ANY($2::bigint[])
       AND (
         ($5 = 'student' AND EXISTS (
           SELECT 1 FROM student_account_links l
           JOIN app_users u ON u.school_id = l.school_id AND u.id = l.app_user_id AND u.is_active
           JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'student'
           WHERE l.school_id = ar.school_id AND l.app_user_id = $6 AND l.student_id = e.student_id
         )) OR
         ($5 = 'parent' AND EXISTS (
           SELECT 1 FROM guardian_student_links l
           JOIN app_users u ON u.school_id = l.school_id AND u.id = l.guardian_app_user_id AND u.is_active
           JOIN role_grants rg ON rg.school_id = u.school_id AND rg.app_user_id = u.id AND rg.role = 'parent'
           WHERE l.school_id = ar.school_id AND l.guardian_app_user_id = $6
             AND l.student_id = e.student_id AND l.is_verified = TRUE
         ))
       )
       AND ($3::date IS NULL OR r.attendance_date = $3::date)
       AND ($4::date IS NULL OR (r.attendance_date >= $4::date AND r.attendance_date < $4::date + INTERVAL '1 month'))
     ORDER BY r.attendance_date DESC, st.full_name`,
    [schoolId, studentIds, targetDate, monthStart, role, appUserId],
  );
  return {
    records: res.rows,
    hasVerifiedLinks: role === "parent",
    linkedStudentCount: role === "parent" ? studentIds.length : 1,
  };
}
