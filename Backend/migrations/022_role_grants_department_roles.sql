ALTER TABLE role_grants DROP CONSTRAINT IF EXISTS role_grants_role_check;
ALTER TABLE role_grants
  ADD CONSTRAINT role_grants_role_check
  CHECK (role IN ('admin','admissions','teacher','accounts','principal','registrar','librarian'));
