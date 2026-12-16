CREATE UNIQUE INDEX IF NOT EXISTS uq_stored_objects_school_id_id
  ON stored_objects (school_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_assignments_school_id_id
  ON teacher_assignments (school_id, id);

CREATE TABLE IF NOT EXISTS teacher_syllabi (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL,
  teacher_assignment_id BIGINT NOT NULL,
  owner_app_user_id BIGINT NOT NULL,
  current_version INTEGER NOT NULL DEFAULT 0 CHECK (current_version >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  managed_by BIGINT,
  managed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, teacher_assignment_id),
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, teacher_assignment_id)
    REFERENCES teacher_assignments (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, owner_app_user_id)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, managed_by)
    REFERENCES app_users (school_id, id) ON DELETE SET NULL (managed_by)
);

CREATE TABLE IF NOT EXISTS teacher_syllabus_versions (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL,
  syllabus_id BIGINT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  stored_object_id BIGINT NOT NULL,
  file_name TEXT NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 180),
  content_type TEXT NOT NULL CHECK (content_type = 'application/pdf'),
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  uploaded_by BIGINT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, syllabus_id, version),
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, syllabus_id)
    REFERENCES teacher_syllabi (school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, stored_object_id)
    REFERENCES stored_objects (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, uploaded_by)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS teacher_lesson_materials (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL,
  lesson_plan_id BIGINT NOT NULL,
  stored_object_id BIGINT NOT NULL,
  file_name TEXT NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 180),
  content_type TEXT NOT NULL CHECK (content_type = 'application/pdf'),
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  uploaded_by BIGINT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, lesson_plan_id)
    REFERENCES teacher_lesson_plans (school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, stored_object_id)
    REFERENCES stored_objects (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, uploaded_by)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_teacher_syllabi_assignment
  ON teacher_syllabi (school_id, teacher_assignment_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_teacher_lesson_materials_plan
  ON teacher_lesson_materials (school_id, lesson_plan_id, uploaded_at DESC);
