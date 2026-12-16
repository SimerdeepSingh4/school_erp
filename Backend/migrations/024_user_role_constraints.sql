-- Keep role constraints aligned across sign-in grants and recoverable account provisioning.
ALTER TABLE role_grants DROP CONSTRAINT IF EXISTS role_grants_role_check;
ALTER TABLE role_grants
  ADD CONSTRAINT role_grants_role_check CHECK (
    role IN ('admin', 'admissions', 'teacher', 'accounts', 'parent', 'student', 'principal', 'registrar', 'librarian')
  );

ALTER TABLE admin_auth_provisioning_attempts
  ADD COLUMN IF NOT EXISTS roles TEXT[] NOT NULL DEFAULT '{}';

UPDATE admin_auth_provisioning_attempts
SET roles = ARRAY[role]::TEXT[]
WHERE cardinality(roles) = 0 AND role IS NOT NULL;

ALTER TABLE admin_auth_provisioning_attempts
  ALTER COLUMN role DROP NOT NULL;

ALTER TABLE admin_auth_provisioning_attempts
  DROP CONSTRAINT IF EXISTS admin_auth_provisioning_attempts_role_check;
ALTER TABLE admin_auth_provisioning_attempts
  ADD CONSTRAINT admin_auth_provisioning_attempts_role_check CHECK (
    role IS NULL OR role IN ('admin', 'admissions', 'teacher', 'accounts', 'parent', 'student', 'principal', 'registrar', 'librarian')
  );
