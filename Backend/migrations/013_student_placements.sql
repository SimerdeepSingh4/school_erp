ALTER TABLE student_enrolments
  ADD COLUMN IF NOT EXISTS withdrawn_at DATE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_enrolments_attendance_scope
  ON student_enrolments (school_id, id, academic_session_id, class_id, section_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_enrolments_session_scope
  ON student_enrolments (school_id, id, academic_session_id);

CREATE TABLE IF NOT EXISTS student_section_placements (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  enrolment_id BIGINT NOT NULL,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE,
  roll_number TEXT CHECK (roll_number IS NULL OR char_length(trim(roll_number)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_to IS NULL OR effective_to > effective_from),
  FOREIGN KEY (school_id, enrolment_id)
    REFERENCES student_enrolments (school_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id)
    REFERENCES classes (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, academic_session_id, class_id, section_id)
    REFERENCES sections (school_id, academic_session_id, class_id, id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_section_placements_school_id_id
  ON student_section_placements (school_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_section_placements_attendance_scope
  ON student_section_placements (
    school_id, id, enrolment_id, academic_session_id, class_id, section_id
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'student_section_placements_enrolment_scope_fkey'
      AND conrelid = 'student_section_placements'::regclass
  ) THEN
    ALTER TABLE student_section_placements
      ADD CONSTRAINT student_section_placements_enrolment_scope_fkey
      -- Placements may move between classes/sections, but remain within the enrolment session.
      FOREIGN KEY (school_id, enrolment_id, academic_session_id)
      REFERENCES student_enrolments (school_id, id, academic_session_id)
      ON DELETE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_section_placements_one_active
  ON student_section_placements (school_id, enrolment_id)
  WHERE effective_to IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_section_placements_active_roll
  ON student_section_placements (school_id, academic_session_id, section_id, roll_number)
  WHERE effective_to IS NULL AND roll_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_section_placements_roster_lookup
  ON student_section_placements (
    school_id,
    academic_session_id,
    section_id,
    effective_from,
    effective_to
  );

INSERT INTO student_section_placements (
  school_id,
  enrolment_id,
  academic_session_id,
  class_id,
  section_id,
  effective_from,
  effective_to,
  roll_number
)
SELECT
  e.school_id,
  e.id,
  e.academic_session_id,
  e.class_id,
  e.section_id,
  COALESCE(e.enrolled_at::date, s.start_date),
  NULL,
  NULL
FROM student_enrolments e
JOIN academic_sessions s
  ON s.school_id = e.school_id AND s.id = e.academic_session_id
WHERE NOT EXISTS (
  SELECT 1
  FROM student_section_placements p
  WHERE p.school_id = e.school_id
    AND p.enrolment_id = e.id
);
