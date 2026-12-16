-- Offline examination results and teacher marks entry. Review and publication
-- remain explicitly disabled until their independent permission grant policy is approved.
CREATE UNIQUE INDEX IF NOT EXISTS uq_student_placements_school_id_enrolment
  ON student_section_placements (school_id, id, enrolment_id);

CREATE TABLE IF NOT EXISTS assessment_results (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  result_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_progress', 'submitted')),
  review_status TEXT NOT NULL DEFAULT 'disabled' CHECK (review_status = 'disabled'),
  publication_status TEXT NOT NULL DEFAULT 'disabled' CHECK (publication_status = 'disabled'),
  created_by BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_session_id, section_id, name),
  UNIQUE (school_id, id),
  UNIQUE (school_id, id, academic_session_id, class_id, section_id),
  FOREIGN KEY (school_id, academic_session_id) REFERENCES academic_sessions (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id) REFERENCES classes (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, academic_session_id, class_id, section_id)
    REFERENCES sections (school_id, academic_session_id, class_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, created_by) REFERENCES app_users (school_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS assessment_result_subjects (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL,
  result_id BIGINT NOT NULL,
  academic_session_id BIGINT NOT NULL,
  class_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  teacher_assignment_id BIGINT NOT NULL,
  maximum_marks NUMERIC(8,2) NOT NULL CHECK (maximum_marks > 0),
  passing_marks NUMERIC(8,2) NOT NULL CHECK (passing_marks >= 0 AND passing_marks <= maximum_marks),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
  submitted_by BIGINT,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, result_id, subject_id),
  UNIQUE (school_id, id),
  UNIQUE (school_id, id, result_id),
  FOREIGN KEY (school_id, result_id, academic_session_id, class_id, section_id)
    REFERENCES assessment_results (school_id, id, academic_session_id, class_id, section_id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, teacher_assignment_id, academic_session_id, class_id, section_id, subject_id)
    REFERENCES teacher_assignments (school_id, id, academic_session_id, class_id, section_id, subject_id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, submitted_by) REFERENCES app_users (school_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS assessment_marks (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL,
  result_id BIGINT NOT NULL,
  result_subject_id BIGINT NOT NULL,
  enrolment_id BIGINT NOT NULL,
  placement_id BIGINT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('missing', 'marked', 'absent')),
  marks_obtained NUMERIC(8,2),
  updated_by BIGINT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'marked' AND marks_obtained IS NOT NULL AND marks_obtained >= 0)
      OR (status IN ('missing', 'absent') AND marks_obtained IS NULL)),
  UNIQUE (school_id, result_subject_id, enrolment_id),
  FOREIGN KEY (school_id, result_subject_id, result_id)
    REFERENCES assessment_result_subjects (school_id, id, result_id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, enrolment_id)
    REFERENCES student_enrolments (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, placement_id, enrolment_id)
    REFERENCES student_section_placements (school_id, id, enrolment_id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, updated_by) REFERENCES app_users (school_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS assessment_mark_history (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL,
  result_id BIGINT NOT NULL,
  result_subject_id BIGINT NOT NULL,
  enrolment_id BIGINT NOT NULL,
  previous_status TEXT CHECK (previous_status IS NULL OR previous_status IN ('missing', 'marked', 'absent')),
  previous_marks NUMERIC(8,2),
  current_status TEXT NOT NULL CHECK (current_status IN ('missing', 'marked', 'absent')),
  current_marks NUMERIC(8,2),
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) BETWEEN 1 AND 500),
  changed_by BIGINT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, result_subject_id, result_id)
    REFERENCES assessment_result_subjects (school_id, id, result_id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, enrolment_id) REFERENCES student_enrolments (school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, changed_by) REFERENCES app_users (school_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_assessment_results_section
  ON assessment_results (school_id, academic_session_id, class_id, section_id, result_date DESC);
CREATE INDEX IF NOT EXISTS idx_assessment_subject_tasks
  ON assessment_result_subjects (school_id, teacher_assignment_id, status, result_id);
CREATE INDEX IF NOT EXISTS idx_assessment_marks_result
  ON assessment_marks (school_id, result_subject_id, enrolment_id);
CREATE INDEX IF NOT EXISTS idx_assessment_mark_history_result
  ON assessment_mark_history (school_id, result_subject_id, enrolment_id, changed_at DESC);

