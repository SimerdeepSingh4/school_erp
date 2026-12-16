-- Older installations recorded 010 before it included this index.
-- Placement and promotion foreign keys reference both the school and enrolment.
CREATE UNIQUE INDEX IF NOT EXISTS uq_student_enrolments_school_id_id
  ON student_enrolments (school_id, id);
