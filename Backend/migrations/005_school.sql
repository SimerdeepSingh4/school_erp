ALTER TABLE sections
  ADD COLUMN IF NOT EXISTS academic_session_id BIGINT,
  ADD COLUMN IF NOT EXISTS capacity INTEGER;

UPDATE sections s
SET academic_session_id = COALESCE(
  (
    SELECT a.id
    FROM academic_sessions a
    WHERE a.school_id = s.school_id AND a.is_current
    ORDER BY a.id
    LIMIT 1
  ),
  (
    SELECT a.id
    FROM academic_sessions a
    WHERE a.school_id = s.school_id
    ORDER BY a.start_date, a.id
    LIMIT 1
  )
)
WHERE s.academic_session_id IS NULL;

ALTER TABLE sections
  ALTER COLUMN academic_session_id SET NOT NULL;

ALTER TABLE sections
  ADD CONSTRAINT sections_capacity_check
  CHECK (capacity IS NULL OR capacity > 0);

ALTER TABLE sections
  ADD CONSTRAINT sections_school_academic_session_fk
  FOREIGN KEY (school_id, academic_session_id)
  REFERENCES academic_sessions (school_id, id)
  ON DELETE RESTRICT;

ALTER TABLE sections
  DROP CONSTRAINT IF EXISTS sections_school_id_class_id_name_key;

ALTER TABLE sections
  DROP CONSTRAINT IF EXISTS sections_school_id_class_id_code_key;

ALTER TABLE sections
  ADD CONSTRAINT sections_school_session_class_name_key
  UNIQUE (school_id, academic_session_id, class_id, name);

ALTER TABLE sections
  ADD CONSTRAINT sections_school_session_class_code_key
  UNIQUE (school_id, academic_session_id, class_id, code);

CREATE UNIQUE INDEX IF NOT EXISTS uq_sections_school_session_class_id
  ON sections (school_id, academic_session_id, class_id, id);

CREATE INDEX IF NOT EXISTS idx_sections_school_session_class
  ON sections (school_id, academic_session_id, class_id);

CREATE TABLE IF NOT EXISTS class_subjects (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_session_id, class_id, subject_id),
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id)
    REFERENCES classes (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, subject_id)
    REFERENCES subjects (school_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_class_subjects_school_session_class
  ON class_subjects (school_id, academic_session_id, class_id);

INSERT INTO class_subjects (
  school_id,
  academic_session_id,
  class_id,
  subject_id
)
SELECT DISTINCT
  school_id,
  academic_session_id,
  class_id,
  subject_id
FROM teacher_assignments
WHERE subject_id IS NOT NULL
ON CONFLICT (school_id, academic_session_id, class_id, subject_id)
DO NOTHING;

ALTER TABLE teacher_assignments
  DROP CONSTRAINT IF EXISTS teacher_assignments_school_id_class_id_section_id_fkey;

ALTER TABLE teacher_assignments
  ADD CONSTRAINT teacher_assignments_school_session_class_section_fk
  FOREIGN KEY (
    school_id,
    academic_session_id,
    class_id,
    section_id
  )
  REFERENCES sections (
    school_id,
    academic_session_id,
    class_id,
    id
  )
  ON DELETE RESTRICT;

ALTER TABLE teacher_assignments
  ADD CONSTRAINT teacher_assignments_class_subject_fk
  FOREIGN KEY (
    school_id,
    academic_session_id,
    class_id,
    subject_id
  )
  REFERENCES class_subjects (
    school_id,
    academic_session_id,
    class_id,
    subject_id
  )
  ON DELETE RESTRICT;
