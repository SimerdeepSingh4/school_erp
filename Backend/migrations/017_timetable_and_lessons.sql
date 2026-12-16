-- Timetable slots use explicit weekday/time ranges; no bell-period policy is implied.
CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_assignments_timetable_scope
  ON teacher_assignments (
    school_id, id, academic_session_id, class_id, section_id, subject_id, staff_identity_id
  );
CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_assignments_lesson_scope
  ON teacher_assignments (school_id, id, academic_session_id, class_id, section_id, subject_id);

CREATE TABLE IF NOT EXISTS timetable_entries (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  teacher_assignment_id BIGINT NOT NULL,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  staff_identity_id BIGINT NOT NULL,
  room_id BIGINT,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  starts_at TIME NOT NULL,
  ends_at TIME NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT NOT NULL,
  updated_by BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at),
  FOREIGN KEY (school_id, teacher_assignment_id, academic_session_id, class_id, section_id, subject_id, staff_identity_id)
    REFERENCES teacher_assignments (school_id, id, academic_session_id, class_id, section_id, subject_id, staff_identity_id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, room_id)
    REFERENCES rooms (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, created_by)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, updated_by)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_timetable_entries_school_id_id
  ON timetable_entries (school_id, id);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_section_time
  ON timetable_entries (school_id, academic_session_id, section_id, day_of_week, starts_at)
  WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_timetable_entries_teacher_time
  ON timetable_entries (school_id, academic_session_id, staff_identity_id, day_of_week, starts_at)
  WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_timetable_entries_room_time
  ON timetable_entries (school_id, academic_session_id, room_id, day_of_week, starts_at)
  WHERE is_active AND room_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS teacher_substitutions (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  timetable_entry_id BIGINT NOT NULL,
  substitute_staff_identity_id BIGINT NOT NULL,
  substitution_date DATE NOT NULL,
  starts_at TIME NOT NULL,
  ends_at TIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'revoked')),
  created_by BIGINT NOT NULL,
  revoked_by BIGINT,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at),
  CHECK ((status = 'approved' AND revoked_by IS NULL AND revoked_at IS NULL)
      OR (status = 'revoked' AND revoked_by IS NOT NULL AND revoked_at IS NOT NULL)),
  FOREIGN KEY (school_id, timetable_entry_id)
    REFERENCES timetable_entries (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, substitute_staff_identity_id)
    REFERENCES staff_identities (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, created_by)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, revoked_by)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT,
  UNIQUE (school_id, timetable_entry_id, substitution_date)
);

CREATE INDEX IF NOT EXISTS idx_teacher_substitutions_staff_date
  ON teacher_substitutions (school_id, substitute_staff_identity_id, substitution_date, starts_at)
  WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS idx_teacher_substitutions_entry_date
  ON teacher_substitutions (school_id, timetable_entry_id, substitution_date, starts_at);

CREATE TABLE IF NOT EXISTS teacher_lesson_plans (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  teacher_assignment_id BIGINT NOT NULL,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  owner_app_user_id BIGINT NOT NULL,
  lesson_date DATE NOT NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  content TEXT NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 10000),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, teacher_assignment_id, academic_session_id, class_id, section_id, subject_id)
    REFERENCES teacher_assignments (school_id, id, academic_session_id, class_id, section_id, subject_id)
    ON DELETE RESTRICT,
  FOREIGN KEY (school_id, owner_app_user_id)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_lesson_plans_school_id_id
  ON teacher_lesson_plans (school_id, id);
CREATE INDEX IF NOT EXISTS idx_teacher_lesson_plans_owner_date
  ON teacher_lesson_plans (school_id, owner_app_user_id, lesson_date DESC);

CREATE TABLE IF NOT EXISTS teacher_lesson_plan_history (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  lesson_plan_id BIGINT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  actor_app_user_id BIGINT NOT NULL,
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, lesson_plan_id)
    REFERENCES teacher_lesson_plans (school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, actor_app_user_id)
    REFERENCES app_users (school_id, id) ON DELETE RESTRICT,
  UNIQUE (school_id, lesson_plan_id, version)
);

CREATE INDEX IF NOT EXISTS idx_teacher_lesson_plan_history_plan
  ON teacher_lesson_plan_history (school_id, lesson_plan_id, version DESC);
