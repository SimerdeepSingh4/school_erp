import crypto from "node:crypto";
import { query } from "../../src/db/client.js";

export const CONTRACT_VERSION = "1.1.0";

/**
 * Seed a synthetic, isolated multi-school dataset for Stage 1 contract tests:
 * - Two schools (School A, School B)
 * - Two sessions in School A (previous closed 2025-2026 + active 2026-2027)
 * - Repeated section label "Class 1 · A" in both sessions, plus empty "Class 1 · B"
 * - Same-name students ("Aarav Sharma" x2), a transfer candidate, and a withdrawn enrolment
 * - Active teacher, revoked assignment teacher, closed-session teacher, and unassigned teacher
 */
export async function seedSharedContractFixtures() {
  const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();

  const schoolARes = await query(
    `INSERT INTO schools (code, name)
     VALUES ($1, $2)
     RETURNING id::text AS id, code, name`,
    [`CTR_A_${suffix}`, `Contract School A ${suffix}`]
  );
  const schoolBRes = await query(
    `INSERT INTO schools (code, name)
     VALUES ($1, $2)
     RETURNING id::text AS id, code, name`,
    [`CTR_B_${suffix}`, `Contract School B ${suffix}`]
  );

  const schoolA = schoolARes.rows[0];
  const schoolB = schoolBRes.rows[0];

  const userRows = await query(
    `INSERT INTO app_users (school_id, neon_auth_user_id, email, full_name)
     VALUES
       ($1, $3, $4, 'Contract Admin A'),
       ($1, $5, $6, 'Active Teacher A'),
       ($1, $7, $8, 'Revoked Teacher A'),
       ($1, $9, $10, 'Unassigned Teacher A'),
       ($2, $11, $12, 'School B Teacher')
     RETURNING id::text AS id, neon_auth_user_id AS "authSub", school_id::text AS "schoolId"`,
    [
      schoolA.id,
      schoolB.id,
      `ctr_admin_a_${suffix}`,
      `admin_a_${suffix}@school.test`,
      `ctr_teacher_active_${suffix}`,
      `teacher_active_${suffix}@school.test`,
      `ctr_teacher_revoked_${suffix}`,
      `teacher_revoked_${suffix}@school.test`,
      `ctr_teacher_unassigned_${suffix}`,
      `teacher_unassigned_${suffix}@school.test`,
      `ctr_teacher_b_${suffix}`,
      `teacher_b_${suffix}@school.test`,
    ]
  );

  const [adminA, activeTeacherA, revokedTeacherA, unassignedTeacherA, teacherB] =
    userRows.rows;

  await query(
    `INSERT INTO role_grants (school_id, app_user_id, role, granted_by)
     VALUES
       ($1, $3, 'admin', $3),
       ($1, $4, 'teacher', $3),
       ($1, $5, 'teacher', $3),
       ($1, $6, 'teacher', $3),
       ($2, $7, 'teacher', $7)`,
    [
      schoolA.id,
      schoolB.id,
      adminA.id,
      activeTeacherA.id,
      revokedTeacherA.id,
      unassignedTeacherA.id,
      teacherB.id,
    ]
  );

  const staffRows = await query(
    `INSERT INTO staff_identities (school_id, app_user_id, employee_code, job_title)
     VALUES
       ($1, $3, $4, 'Class Teacher'),
       ($1, $5, $6, 'Former Teacher'),
       ($1, $7, $8, 'Floating Teacher'),
       ($2, $9, $10, 'School B Teacher')
     RETURNING id::text AS id, app_user_id::text AS "appUserId"`,
    [
      schoolA.id,
      schoolB.id,
      activeTeacherA.id,
      `EMP_ACT_${suffix}`,
      revokedTeacherA.id,
      `EMP_REV_${suffix}`,
      unassignedTeacherA.id,
      `EMP_UNA_${suffix}`,
      teacherB.id,
      `EMP_B_${suffix}`,
    ]
  );

  const [staffActiveA, staffRevokedA] = staffRows.rows;

  const sessionRows = await query(
    `INSERT INTO academic_sessions (school_id, name, start_date, end_date, is_current, status)
     VALUES
       ($1, $3, '2025-04-01', '2026-03-31', FALSE, 'closed'),
       ($1, $4, '2026-04-01', '2027-03-31', TRUE, 'active'),
       ($2, $5, '2026-04-01', '2027-03-31', TRUE, 'active')
     RETURNING id::text AS id, school_id::text AS "schoolId", name, status`,
    [
      schoolA.id,
      schoolB.id,
      `2025-2026-${suffix}`,
      `2026-2027-${suffix}`,
      `2026-2027-B-${suffix}`,
    ]
  );

  const [previousSessionA, activeSessionA, activeSessionB] = sessionRows.rows;

  const classRows = await query(
    `INSERT INTO classes (school_id, name, code, sort_order)
     VALUES
       ($1, 'Class 1', 'C1', 1),
       ($2, 'Class 1', 'C1', 1)
     RETURNING id::text AS id, school_id::text AS "schoolId", name`,
    [schoolA.id, schoolB.id]
  );

  const [classA, classB] = classRows.rows;

  // Repeated section label "A" across two sessions in School A, plus empty section "B" in active session, plus section "A" in School B.
  const sectionRows = await query(
    `INSERT INTO sections (school_id, academic_session_id, class_id, name, code, sort_order, capacity)
     VALUES
       ($1, $3, $4, 'A', 'A', 1, 40),
       ($1, $5, $4, 'A', 'A', 1, 40),
       ($1, $5, $4, 'B', 'B', 2, 40),
       ($2, $6, $7, 'A', 'A', 1, 40)
     RETURNING id::text AS id, school_id::text AS "schoolId", academic_session_id::text AS "academicSessionId", name`,
    [
      schoolA.id,
      schoolB.id,
      previousSessionA.id,
      classA.id,
      activeSessionA.id,
      activeSessionB.id,
      classB.id,
    ]
  );

  const [prevSectionAA, activeSectionAA, emptySectionAB, sectionBA] =
    sectionRows.rows;

  const assignmentRows = await query(
    `INSERT INTO teacher_assignments (
       school_id, staff_identity_id, academic_session_id, class_id, section_id, is_active
     )
     VALUES
       ($1, $2, $3, $4, $5, TRUE),
       ($1, $2, $3, $4, $6, TRUE),
       ($1, $2, $7, $4, $8, TRUE),
       ($1, $9, $3, $4, $5, FALSE)
     RETURNING id::text AS id, section_id::text AS "sectionId", is_active AS "isActive"`,
    [
      schoolA.id,
      staffActiveA.id,
      activeSessionA.id,
      classA.id,
      activeSectionAA.id,
      emptySectionAB.id,
      previousSessionA.id,
      prevSectionAA.id,
      staffRevokedA.id,
    ]
  );

  // Two same-name students ("Aarav Sharma"), one transfer case, and one withdrawn student.
  const appRows = await query(
    `INSERT INTO admission_applications (
       school_id, application_reference, status, student_name, date_of_birth, gender,
       applying_class, academic_session, guardian_name, guardian_relationship,
       guardian_phone, address, academic_session_id, class_id, section_id
     )
     VALUES
       ($1, $2, 'enrolled', 'Aarav Sharma', '2018-04-10', 'male', 'Class 1', $6, 'Ritu Sharma', 'Mother', '+919800000001', '10 Main St', $7, $8, $9),
       ($1, $3, 'enrolled', 'Aarav Sharma', '2018-08-19', 'male', 'Class 1', $6, 'Vikram Sharma', 'Father', '+919800000002', '22 North Ave', $7, $8, $9),
       ($1, $4, 'enrolled', 'Meera Nair', '2018-02-05', 'female', 'Class 1', $6, 'Suresh Nair', 'Father', '+919800000003', '35 West Rd', $7, $8, $9),
       ($1, $5, 'enrolled', 'Kabir Das', '2018-11-12', 'male', 'Class 1', $6, 'Ananya Das', 'Mother', '+919800000004', '48 South Blvd', $7, $8, $9)
     RETURNING id::text AS id, application_reference AS "applicationReference", student_name AS "studentName"`,
    [
      schoolA.id,
      `ADM-CTR-1-${suffix}`,
      `ADM-CTR-2-${suffix}`,
      `ADM-CTR-3-${suffix}`,
      `ADM-CTR-4-${suffix}`,
      activeSessionA.name,
      activeSessionA.id,
      classA.id,
      activeSectionAA.id,
    ]
  );

  const [appAarav1, appAarav2, appTransfer, appWithdrawn] = appRows.rows;

  const studentRows = await query(
    `INSERT INTO students (
       school_id, application_id, admission_number, full_name, date_of_birth, gender,
       guardian_name, guardian_relationship, guardian_phone, address
     )
     VALUES
       ($1, $2, $6, 'Aarav Sharma', '2018-04-10', 'male', 'Ritu Sharma', 'Mother', '+919800000001', '10 Main St'),
       ($1, $3, $7, 'Aarav Sharma', '2018-08-19', 'male', 'Vikram Sharma', 'Father', '+919800000002', '22 North Ave'),
       ($1, $4, $8, 'Meera Nair', '2018-02-05', 'female', 'Suresh Nair', 'Father', '+919800000003', '35 West Rd'),
       ($1, $5, $9, 'Kabir Das', '2018-11-12', 'male', 'Ananya Das', 'Mother', '+919800000004', '48 South Blvd')
     RETURNING id::text AS id, application_id::text AS "applicationId", admission_number AS "admissionNumber", full_name AS "fullName"`,
    [
      schoolA.id,
      appAarav1.id,
      appAarav2.id,
      appTransfer.id,
      appWithdrawn.id,
      `STU-1-${suffix}`,
      `STU-2-${suffix}`,
      `STU-3-${suffix}`,
      `STU-4-${suffix}`,
    ]
  );

  const [stuAarav1, stuAarav2, stuTransfer, stuWithdrawn] = studentRows.rows;

  const enrolmentRows = await query(
    `INSERT INTO student_enrolments (
       school_id, student_id, application_id, academic_session_id, class_id, section_id, status
     )
     VALUES
       ($1, $2, $3, $10, $11, $12, 'active'),
       ($1, $4, $5, $10, $11, $12, 'active'),
       ($1, $6, $7, $10, $11, $12, 'active'),
       ($1, $8, $9, $10, $11, $12, 'withdrawn')
     RETURNING id::text AS id, student_id::text AS "studentId", status`,
    [
      schoolA.id,
      stuAarav1.id,
      appAarav1.id,
      stuAarav2.id,
      appAarav2.id,
      stuTransfer.id,
      appTransfer.id,
      stuWithdrawn.id,
      appWithdrawn.id,
      activeSessionA.id,
      classA.id,
      activeSectionAA.id,
    ]
  );

  const [enrAarav1, enrAarav2, enrTransfer, enrWithdrawn] = enrolmentRows.rows;

  const placementRows = await query(
    `INSERT INTO student_placements (
       school_id, enrolment_id, session_id, class_id, section_id, starts_on, ends_before, reason, ended_reason, actor_id
     )
     VALUES
       ($1, $2, $6, $7, $8, '2026-04-01', NULL, 'Enrolment', NULL, $9),
       ($1, $3, $6, $7, $8, '2026-04-01', NULL, 'Enrolment', NULL, $9),
       ($1, $4, $6, $7, $8, '2026-04-01', NULL, 'Enrolment', NULL, $9),
       ($1, $5, $6, $7, $8, '2026-04-01', '2026-04-10', 'Enrolment', 'Withdrawn', $9)
     RETURNING id::text AS id, enrolment_id::text AS "enrolmentId"`,
    [
      schoolA.id,
      enrAarav1.id,
      enrAarav2.id,
      enrTransfer.id,
      enrWithdrawn.id,
      activeSessionA.id,
      classA.id,
      activeSectionAA.id,
      adminA.id,
    ]
  );

  return {
    version: CONTRACT_VERSION,
    schools: { schoolA, schoolB },
    users: {
      adminA,
      activeTeacherA,
      revokedTeacherA,
      unassignedTeacherA,
      teacherB,
    },
    sessions: { previousSessionA, activeSessionA, activeSessionB },
    classes: { classA, classB },
    sections: { prevSectionAA, activeSectionAA, emptySectionAB, sectionBA },
    assignments: {
      activeSectionAssignment: assignmentRows.rows[0],
      emptySectionAssignment: assignmentRows.rows[1],
      closedSessionAssignment: assignmentRows.rows[2],
      revokedAssignment: assignmentRows.rows[3],
    },
    students: { stuAarav1, stuAarav2, stuTransfer, stuWithdrawn },
    enrolments: enrolmentRows.rows,
    placements: placementRows.rows,
    async cleanup() {
      for (const sid of [schoolA.id, schoolB.id]) {
        await query("DELETE FROM student_placements WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM student_enrolments WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM students WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM admission_applications WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM teacher_assignments WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM staff_identities WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM sections WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM classes WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM academic_sessions WHERE school_id = $1", [sid]).catch(() => {});
        await query("DELETE FROM schools WHERE id = $1", [sid]).catch(() => {});
      }
    },
  };
}
