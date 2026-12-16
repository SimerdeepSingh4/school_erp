CREATE TABLE IF NOT EXISTS attendance_registers (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  attendance_date DATE NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  submitted_by BIGINT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_session_id, section_id, attendance_date),
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id)
    REFERENCES classes (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, academic_session_id, class_id, section_id)
    REFERENCES sections (school_id, academic_session_id, class_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, submitted_by)
    REFERENCES app_users (school_id, id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_registers_school_id_id
  ON attendance_registers (school_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_registers_attendance_scope
  ON attendance_registers (
    school_id, id, academic_session_id, class_id, section_id
  );

CREATE INDEX IF NOT EXISTS idx_attendance_registers_school_date
  ON attendance_registers (school_id, attendance_date DESC, section_id);

CREATE TABLE IF NOT EXISTS attendance_records (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  register_id BIGINT NOT NULL,
  enrolment_id BIGINT NOT NULL,
  placement_id BIGINT NOT NULL,
  academic_session_id BIGINT,
  class_id BIGINT,
  section_id BIGINT,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (register_id, enrolment_id),
  FOREIGN KEY (school_id, register_id)
    REFERENCES attendance_registers (school_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (school_id, enrolment_id)
    REFERENCES student_enrolments (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, placement_id)
    REFERENCES student_section_placements (school_id, id)
    ON DELETE RESTRICT
);

ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS academic_session_id BIGINT,
  ADD COLUMN IF NOT EXISTS class_id BIGINT,
  ADD COLUMN IF NOT EXISTS section_id BIGINT;

UPDATE attendance_records ar
SET academic_session_id = r.academic_session_id,
    class_id = r.class_id,
    section_id = r.section_id
FROM attendance_registers r
WHERE ar.school_id = r.school_id
  AND ar.register_id = r.id
  AND (ar.academic_session_id IS NULL OR ar.class_id IS NULL OR ar.section_id IS NULL);

ALTER TABLE attendance_records
  ALTER COLUMN academic_session_id SET NOT NULL,
  ALTER COLUMN class_id SET NOT NULL,
  ALTER COLUMN section_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_records_school_id_id
  ON attendance_records (school_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_records_history_scope
  ON attendance_records (school_id, id, register_id, enrolment_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'attendance_records_register_scope_fkey'
      AND conrelid = 'attendance_records'::regclass
  ) THEN
    ALTER TABLE attendance_records
      ADD CONSTRAINT attendance_records_register_scope_fkey
      FOREIGN KEY (school_id, register_id, academic_session_id, class_id, section_id)
      REFERENCES attendance_registers (school_id, id, academic_session_id, class_id, section_id)
      ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'attendance_records_enrolment_scope_fkey'
      AND conrelid = 'attendance_records'::regclass
  ) THEN
    ALTER TABLE attendance_records
      ADD CONSTRAINT attendance_records_enrolment_scope_fkey
      FOREIGN KEY (school_id, enrolment_id, academic_session_id)
      REFERENCES student_enrolments (school_id, id, academic_session_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'attendance_records_placement_scope_fkey'
      AND conrelid = 'attendance_records'::regclass
  ) THEN
    ALTER TABLE attendance_records
      ADD CONSTRAINT attendance_records_placement_scope_fkey
      FOREIGN KEY (school_id, placement_id, enrolment_id, academic_session_id, class_id, section_id)
      REFERENCES student_section_placements
        (school_id, id, enrolment_id, academic_session_id, class_id, section_id)
      ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_attendance_records_enrolment
  ON attendance_records (school_id, enrolment_id, register_id);

CREATE TABLE IF NOT EXISTS attendance_drafts (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  attendance_date DATE NOT NULL,
  app_user_id BIGINT NOT NULL,
  entries JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_session_id, section_id, attendance_date, app_user_id),
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions (school_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (school_id, app_user_id)
    REFERENCES app_users (school_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attendance_drafts_expiry
  ON attendance_drafts (expires_at);

CREATE TABLE IF NOT EXISTS attendance_teacher_permissions (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  attendance_date DATE NOT NULL,
  granted_by BIGINT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_by BIGINT,
  revoked_at TIMESTAMPTZ,
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id)
    REFERENCES classes (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, academic_session_id, class_id, section_id)
    REFERENCES sections (school_id, academic_session_id, class_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, granted_by)
    REFERENCES app_users (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, revoked_by)
    REFERENCES app_users (school_id, id)
    ON DELETE SET NULL (revoked_by)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_teacher_permissions_active
  ON attendance_teacher_permissions (
    school_id,
    academic_session_id,
    class_id,
    section_id,
    attendance_date
  )
  WHERE is_active;

CREATE TABLE IF NOT EXISTS attendance_correction_history (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  register_id BIGINT NOT NULL,
  attendance_record_id BIGINT NOT NULL,
  enrolment_id BIGINT NOT NULL,
  old_status TEXT NOT NULL CHECK (old_status IN ('present', 'absent')),
  new_status TEXT NOT NULL CHECK (new_status IN ('present', 'absent')),
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) > 0),
  corrected_by BIGINT NOT NULL,
  corrected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, register_id)
    REFERENCES attendance_registers (school_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (school_id, attendance_record_id)
    REFERENCES attendance_records (school_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (school_id, enrolment_id)
    REFERENCES student_enrolments (school_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, corrected_by)
    REFERENCES app_users (school_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_attendance_correction_history_register
  ON attendance_correction_history (school_id, register_id, corrected_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'attendance_correction_history_record_scope_fkey'
      AND conrelid = 'attendance_correction_history'::regclass
  ) THEN
    ALTER TABLE attendance_correction_history
      ADD CONSTRAINT attendance_correction_history_record_scope_fkey
      FOREIGN KEY (school_id, attendance_record_id, register_id, enrolment_id)
      REFERENCES attendance_records (school_id, id, register_id, enrolment_id)
      ON DELETE CASCADE;
  END IF;
END $$;
