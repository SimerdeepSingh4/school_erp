ALTER TABLE student_section_placements
  DROP CONSTRAINT IF EXISTS student_section_placements_check;
ALTER TABLE student_section_placements
  ADD CONSTRAINT student_section_placements_check
  CHECK (effective_to IS NULL OR effective_to >= effective_from);

UPDATE student_enrolments e
SET withdrawn_at = COALESCE(
  e.withdrawn_at,
  (SELECT MAX(sp.ends_before) FROM student_placements sp WHERE sp.school_id = e.school_id AND sp.enrolment_id = e.id),
  (e.updated_at AT TIME ZONE 'Asia/Kolkata')::date
)
WHERE e.status = 'withdrawn' AND e.withdrawn_at IS NULL;

UPDATE student_section_placements ssp
SET effective_to = COALESCE(
      (SELECT MAX(sp.ends_before) FROM student_placements sp WHERE sp.school_id = ssp.school_id AND sp.enrolment_id = ssp.enrolment_id),
      ssp.effective_from
    ),
    updated_at = NOW()
WHERE ssp.effective_to IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM student_placements sp
    WHERE sp.school_id = ssp.school_id
      AND sp.enrolment_id = ssp.enrolment_id
      AND sp.section_id = ssp.section_id
      AND sp.ends_before IS NULL
  );

INSERT INTO student_section_placements (
  school_id, enrolment_id, academic_session_id, class_id, section_id, effective_from, effective_to
)
SELECT
  sp.school_id, sp.enrolment_id, sp.session_id, sp.class_id, sp.section_id, sp.starts_on, NULL
FROM student_placements sp
WHERE sp.ends_before IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM student_section_placements ssp
    WHERE ssp.school_id = sp.school_id
      AND ssp.enrolment_id = sp.enrolment_id
      AND ssp.effective_to IS NULL
  );
