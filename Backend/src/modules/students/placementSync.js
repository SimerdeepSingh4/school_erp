export async function syncOpenSectionPlacement(
  client,
  { schoolId, enrolmentId, academicSessionId, classId, sectionId, effectiveFrom },
) {
  await client.query(
    `INSERT INTO student_section_placements (
       school_id, enrolment_id, academic_session_id, class_id, section_id, effective_from
     )
     SELECT $1, $2, $3, $4, $5, $6
     WHERE NOT EXISTS (
       SELECT 1 FROM student_section_placements
       WHERE school_id = $1 AND enrolment_id = $2 AND effective_to IS NULL
     )`,
    [schoolId, enrolmentId, academicSessionId, classId, sectionId, effectiveFrom],
  );
}

export async function syncCloseSectionPlacement(
  client,
  { schoolId, enrolmentId, effectiveTo, withdrawn = false },
) {
  await client.query(
    `UPDATE student_section_placements
     SET effective_to = GREATEST(effective_from, $3::date),
         updated_at = NOW()
     WHERE school_id = $1 AND enrolment_id = $2 AND effective_to IS NULL`,
    [schoolId, enrolmentId, effectiveTo],
  );
  if (withdrawn) {
    await client.query(
      `UPDATE student_enrolments
       SET withdrawn_at = COALESCE(withdrawn_at, $3::date)
       WHERE school_id = $1 AND id = $2`,
      [schoolId, enrolmentId, effectiveTo],
    );
  }
}
