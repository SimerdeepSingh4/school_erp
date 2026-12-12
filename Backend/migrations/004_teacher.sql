CREATE TABLE IF NOT EXISTS staff_identities (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  app_user_id BIGINT NOT NULL,
  employee_code TEXT NOT NULL CHECK (char_length(trim(employee_code)) > 0),
  job_title TEXT,
  department TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, app_user_id),
  UNIQUE (school_id, employee_code),
  FOREIGN KEY (school_id, app_user_id)
    REFERENCES app_users (school_id, id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_identities_school_id_id
  ON staff_identities (school_id, id);

CREATE TABLE IF NOT EXISTS teacher_assignments (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_identity_id BIGINT NOT NULL,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  subject_id BIGINT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, staff_identity_id)
    REFERENCES staff_identities (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id)
    REFERENCES classes (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id, section_id)
    REFERENCES sections (school_id, class_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, subject_id)
    REFERENCES subjects (school_id, id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_assignments_active
  ON teacher_assignments (
    school_id,
    staff_identity_id,
    academic_session_id,
    class_id,
    section_id,
    COALESCE(subject_id, 0)
  )
  WHERE is_active;

CREATE INDEX IF NOT EXISTS idx_teacher_assignments_school_session_class_section
  ON teacher_assignments (
    school_id,
    academic_session_id,
    class_id,
    section_id
  );
