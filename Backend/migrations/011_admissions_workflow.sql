DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'admission_applications'
      AND column_name = 'application_number'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'admission_applications'
      AND column_name = 'application_reference'
  ) THEN
    ALTER TABLE admission_applications
      RENAME COLUMN application_number TO application_reference;
  END IF;
END $$;

ALTER TABLE admission_applications
  ADD COLUMN IF NOT EXISTS student_name TEXT,
  ADD COLUMN IF NOT EXISTS applying_class TEXT,
  ADD COLUMN IF NOT EXISTS academic_session TEXT,
  ADD COLUMN IF NOT EXISTS academic_session_id BIGINT,
  ADD COLUMN IF NOT EXISTS class_id BIGINT,
  ADD COLUMN IF NOT EXISTS section_id BIGINT,
  ADD COLUMN IF NOT EXISTS converted_student_id BIGINT,
  ADD COLUMN IF NOT EXISTS converted_enrolment_id BIGINT,
  ADD COLUMN IF NOT EXISTS approved_by BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_admission_applications_school_id_id
  ON admission_applications (school_id, id);

DO $$
DECLARE
  has_first_name BOOLEAN;
  has_last_name BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'admission_applications'
      AND column_name = 'first_name'
  ) INTO has_first_name;
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'admission_applications'
      AND column_name = 'last_name'
  ) INTO has_last_name;

  IF has_first_name AND has_last_name THEN
    UPDATE admission_applications
    SET student_name = TRIM(CONCAT_WS(' ', first_name, last_name))
    WHERE student_name IS NULL;
  ELSIF has_first_name THEN
    UPDATE admission_applications
    SET student_name = NULLIF(TRIM(first_name), '')
    WHERE student_name IS NULL;
  ELSIF has_last_name THEN
    UPDATE admission_applications
    SET student_name = NULLIF(TRIM(last_name), '')
    WHERE student_name IS NULL;
  END IF;
END $$;

UPDATE admission_applications
SET student_name = 'Student name unavailable'
WHERE student_name IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'admission_applications'
      AND column_name = 'previous_class'
  ) THEN
    UPDATE admission_applications
    SET applying_class = COALESCE(NULLIF(TRIM(previous_class), ''), 'Unknown')
    WHERE applying_class IS NULL;
  END IF;
END $$;

UPDATE admission_applications
SET applying_class = 'Unknown'
WHERE applying_class IS NULL;

UPDATE admission_applications
SET academic_session = 'Unknown'
WHERE academic_session IS NULL;

UPDATE admission_applications
SET address = 'Address unavailable'
WHERE address IS NULL;

ALTER TABLE admission_applications
  ALTER COLUMN application_reference SET NOT NULL,
  ALTER COLUMN student_name SET NOT NULL,
  ALTER COLUMN applying_class SET NOT NULL,
  ALTER COLUMN academic_session SET NOT NULL,
  ALTER COLUMN address SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admission_applications_academic_session_id_fkey'
  ) THEN
    ALTER TABLE admission_applications
      ADD CONSTRAINT admission_applications_academic_session_id_fkey
      FOREIGN KEY (school_id, academic_session_id)
      REFERENCES academic_sessions (school_id, id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admission_applications_class_id_fkey'
  ) THEN
    ALTER TABLE admission_applications
      ADD CONSTRAINT admission_applications_class_id_fkey
      FOREIGN KEY (school_id, class_id)
      REFERENCES classes (school_id, id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admission_applications_section_id_fkey'
  ) THEN
    ALTER TABLE admission_applications
      ADD CONSTRAINT admission_applications_section_id_fkey
      FOREIGN KEY (school_id, class_id, section_id)
      REFERENCES sections (school_id, class_id, id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admission_applications_approved_by_fkey'
  ) THEN
    ALTER TABLE admission_applications
      ADD CONSTRAINT admission_applications_approved_by_fkey
      FOREIGN KEY (school_id, approved_by)
      REFERENCES app_users (school_id, id)
      ON DELETE SET NULL (approved_by);
  END IF;
END $$;

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS application_id BIGINT,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS guardian_name TEXT,
  ADD COLUMN IF NOT EXISTS guardian_relationship TEXT,
  ADD COLUMN IF NOT EXISTS guardian_email TEXT,
  ADD COLUMN IF NOT EXISTS guardian_phone TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT;

DO $$
DECLARE
  has_first_name BOOLEAN;
  has_last_name BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'first_name'
  ) INTO has_first_name;
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'last_name'
  ) INTO has_last_name;

  IF has_first_name AND has_last_name THEN
    UPDATE students SET full_name = TRIM(CONCAT_WS(' ', first_name, last_name)) WHERE full_name IS NULL;
  ELSIF has_first_name THEN
    UPDATE students SET full_name = NULLIF(TRIM(first_name), '') WHERE full_name IS NULL;
  ELSIF has_last_name THEN
    UPDATE students SET full_name = NULLIF(TRIM(last_name), '') WHERE full_name IS NULL;
  END IF;
END $$;

UPDATE students
SET full_name = 'Student name unavailable'
WHERE full_name IS NULL;

UPDATE students
SET guardian_name = 'Guardian unavailable'
WHERE guardian_name IS NULL;

UPDATE students
SET guardian_relationship = 'Guardian'
WHERE guardian_relationship IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'email'
  ) THEN
    UPDATE students SET guardian_email = email WHERE guardian_email IS NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'phone'
  ) THEN
    UPDATE students SET guardian_phone = phone WHERE guardian_phone IS NULL;
  END IF;
END $$;

UPDATE students
SET guardian_phone = 'Phone unavailable'
WHERE guardian_phone IS NULL;

ALTER TABLE students
  ALTER COLUMN full_name SET NOT NULL,
  ALTER COLUMN guardian_name SET NOT NULL,
  ALTER COLUMN guardian_relationship SET NOT NULL,
  ALTER COLUMN guardian_phone SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'students_application_id_fkey'
  ) THEN
    ALTER TABLE students
      ADD CONSTRAINT students_application_id_fkey
      FOREIGN KEY (school_id, application_id)
      REFERENCES admission_applications (school_id, id)
      ON DELETE RESTRICT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_school_application
  ON students (school_id, application_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_app_users_school_id_id
  ON app_users (school_id, id);

ALTER TABLE student_enrolments
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'withdrawn', 'completed')),
  ADD COLUMN IF NOT EXISTS enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
