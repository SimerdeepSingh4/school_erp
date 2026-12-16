CREATE TABLE IF NOT EXISTS admission_applications (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  application_reference TEXT NOT NULL
    CHECK (char_length(trim(application_reference)) > 0),
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (
      status IN (
        'submitted',
        'under_review',
        'documents_pending',
        'approved',
        'rejected',
        'enrolled'
      )
    ),
  student_name TEXT NOT NULL CHECK (char_length(trim(student_name)) > 0),
  date_of_birth DATE NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female', 'other', 'prefer-not-to-say')),
  applying_class TEXT NOT NULL CHECK (char_length(trim(applying_class)) > 0),
  academic_session TEXT NOT NULL CHECK (char_length(trim(academic_session)) > 0),
  guardian_name TEXT NOT NULL CHECK (char_length(trim(guardian_name)) > 0),
  guardian_relationship TEXT NOT NULL
    CHECK (char_length(trim(guardian_relationship)) > 0),
  guardian_email TEXT,
  guardian_phone TEXT NOT NULL CHECK (char_length(trim(guardian_phone)) > 0),
  address TEXT NOT NULL CHECK (char_length(trim(address)) > 0),
  notes TEXT,
  academic_session_id BIGINT,
  class_id BIGINT,
  section_id BIGINT,
  converted_student_id BIGINT,
  converted_enrolment_id BIGINT,
  approved_at TIMESTAMPTZ,
  approved_by BIGINT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, application_reference),
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id)
    REFERENCES classes (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id, section_id)
    REFERENCES sections (school_id, class_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, approved_by)
    REFERENCES app_users (school_id, id)
    ON DELETE SET NULL
);

-- Composite key required by tenant-scoped foreign keys from enrolments.
CREATE UNIQUE INDEX IF NOT EXISTS uq_admission_applications_school_id_id
  ON admission_applications (school_id, id);

CREATE INDEX IF NOT EXISTS idx_admission_applications_school_submitted
  ON admission_applications (school_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS students (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  admission_number TEXT NOT NULL
    CHECK (char_length(trim(admission_number)) > 0),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) > 0),
  date_of_birth DATE NOT NULL,
  gender TEXT NOT NULL
    CHECK (gender IN ('male', 'female', 'other', 'prefer-not-to-say')),
  guardian_name TEXT NOT NULL CHECK (char_length(trim(guardian_name)) > 0),
  guardian_relationship TEXT NOT NULL
    CHECK (char_length(trim(guardian_relationship)) > 0),
  guardian_email TEXT,
  guardian_phone TEXT NOT NULL CHECK (char_length(trim(guardian_phone)) > 0),
  address TEXT NOT NULL CHECK (char_length(trim(address)) > 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, admission_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_school_id_id
  ON students (school_id, id);

CREATE TABLE IF NOT EXISTS student_enrolments (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id BIGINT NOT NULL,
  application_id BIGINT NOT NULL,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, student_id)
    REFERENCES students (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, application_id)
    REFERENCES admission_applications (school_id, id)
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
  UNIQUE (school_id, application_id),
  UNIQUE (school_id, student_id, academic_session_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_enrolments_school_id_id
  ON student_enrolments (school_id, id);
