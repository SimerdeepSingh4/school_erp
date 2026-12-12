ALTER TABLE schools
  ADD COLUMN default_section_capacity integer NOT NULL DEFAULT 60
  CHECK (default_section_capacity > 0);

ALTER TABLE sections
  ADD COLUMN planned_student_count integer,
  ADD CONSTRAINT sections_planned_student_count_check CHECK (
    planned_student_count IS NULL OR (
      capacity IS NOT NULL AND planned_student_count BETWEEN 0 AND capacity
    )
  );
