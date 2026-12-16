-- Preserve existing grants while enabling the two read-only attendance roles.
CREATE UNIQUE INDEX IF NOT EXISTS uq_admission_applications_school_id_id
  ON admission_applications (school_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_users_school_id_id
  ON app_users (school_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_students_school_id_id
  ON students (school_id, id);
ALTER TABLE role_grants DROP CONSTRAINT IF EXISTS role_grants_role_check;
ALTER TABLE role_grants
  ADD CONSTRAINT role_grants_role_check
  CHECK (role IN ('admin', 'admissions', 'teacher', 'accounts', 'parent', 'student'));

-- A guardian relationship is usable for portal access only after school verification.
CREATE TABLE IF NOT EXISTS guardian_student_links (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  guardian_app_user_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  relationship TEXT NOT NULL CHECK (char_length(trim(relationship)) > 0),
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by BIGINT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((is_verified AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
      OR (NOT is_verified AND verified_by IS NULL AND verified_at IS NULL)),
  FOREIGN KEY (school_id, guardian_app_user_id)
    REFERENCES app_users(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, student_id)
    REFERENCES students(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, verified_by)
    REFERENCES app_users(school_id, id) ON DELETE RESTRICT,
  UNIQUE (school_id, guardian_app_user_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_guardian_student_links_verified
  ON guardian_student_links(school_id, guardian_app_user_id, student_id)
  WHERE is_verified;

CREATE TABLE IF NOT EXISTS admin_auth_provisioning_attempts (
  id UUID PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  requested_by BIGINT NOT NULL,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'admissions', 'teacher', 'accounts', 'parent', 'student')),
  employee_code TEXT,
  job_title TEXT,
  department TEXT,
  auth_user_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('started', 'auth_created', 'recovery_required', 'completed', 'auth_failed')),
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  FOREIGN KEY (school_id, requested_by)
    REFERENCES app_users(school_id, id) ON DELETE RESTRICT,
  CHECK ((status = 'completed' AND completed_at IS NOT NULL)
      OR (status <> 'completed' AND completed_at IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_admin_auth_provisioning_recovery
  ON admin_auth_provisioning_attempts(school_id, created_at DESC)
  WHERE status IN ('started', 'auth_created', 'recovery_required');

-- Student identities are linked explicitly; no client-provided student ID grants access.
CREATE TABLE IF NOT EXISTS student_account_links (
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  app_user_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  verified_by BIGINT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (school_id, app_user_id),
  UNIQUE (school_id, student_id),
  FOREIGN KEY (school_id, app_user_id)
    REFERENCES app_users(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, student_id)
    REFERENCES students(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, verified_by)
    REFERENCES app_users(school_id, id) ON DELETE RESTRICT
);

CREATE OR REPLACE FUNCTION enforce_attendance_portal_link_roles()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_role TEXT;
BEGIN
  target_role := CASE WHEN TG_TABLE_NAME = 'guardian_student_links' THEN 'parent' ELSE 'student' END;
  IF NOT EXISTS (
    SELECT 1 FROM role_grants
    WHERE school_id = NEW.school_id AND app_user_id = NEW.guardian_app_user_id
      AND role = target_role
  ) THEN
    RAISE EXCEPTION 'linked account must hold the % role', target_role
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guardian_student_links_role_guard ON guardian_student_links;
CREATE TRIGGER guardian_student_links_role_guard
BEFORE INSERT OR UPDATE ON guardian_student_links
FOR EACH ROW EXECUTE FUNCTION enforce_attendance_portal_link_roles();

CREATE OR REPLACE FUNCTION enforce_student_portal_link_role()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM role_grants
    WHERE school_id = NEW.school_id AND app_user_id = NEW.app_user_id AND role = 'student'
  ) THEN
    RAISE EXCEPTION 'linked account must hold the student role' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS student_account_links_role_guard ON student_account_links;
CREATE TRIGGER student_account_links_role_guard
BEFORE INSERT OR UPDATE ON student_account_links
FOR EACH ROW EXECUTE FUNCTION enforce_student_portal_link_role();
