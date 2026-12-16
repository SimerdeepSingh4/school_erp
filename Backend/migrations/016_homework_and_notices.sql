CREATE TABLE IF NOT EXISTS academic_publications (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id BIGINT NOT NULL,
  owner_app_user_id BIGINT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('homework', 'notice')),
  audience_type TEXT NOT NULL CHECK (audience_type IN ('class', 'section', 'subject')),
  class_id BIGINT NOT NULL,
  section_id BIGINT,
  subject_id BIGINT,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 10000),
  publication_date DATE NOT NULL,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_by BIGINT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (audience_type = 'class' AND section_id IS NULL AND subject_id IS NULL)
    OR (audience_type = 'section' AND section_id IS NOT NULL AND subject_id IS NULL)
    OR (audience_type = 'subject' AND section_id IS NOT NULL AND subject_id IS NOT NULL)
  ),
  CHECK (due_date IS NULL OR due_date >= publication_date),
  CHECK ((status = 'draft' AND published_by IS NULL AND published_at IS NULL)
      OR (status = 'published' AND published_by IS NOT NULL AND published_at IS NOT NULL)),
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions(school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, owner_app_user_id)
    REFERENCES app_users(school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, class_id)
    REFERENCES classes(school_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, academic_session_id, class_id, section_id)
    REFERENCES sections(school_id, academic_session_id, class_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, academic_session_id, class_id, subject_id)
    REFERENCES class_subjects(school_id, academic_session_id, class_id, subject_id) ON DELETE RESTRICT,
  FOREIGN KEY (school_id, published_by)
    REFERENCES app_users(school_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_publications_school_id_id
  ON academic_publications(school_id, id);
CREATE INDEX IF NOT EXISTS idx_academic_publications_teacher_drafts
  ON academic_publications(school_id, owner_app_user_id, updated_at DESC)
  WHERE status = 'draft';
CREATE INDEX IF NOT EXISTS idx_academic_publications_student_audience
  ON academic_publications(school_id, academic_session_id, class_id, section_id, subject_id, publication_date DESC)
  WHERE status = 'published';

CREATE TABLE IF NOT EXISTS academic_publication_history (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  publication_id BIGINT NOT NULL,
  actor_app_user_id BIGINT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('draft_saved', 'published')),
  version INTEGER NOT NULL CHECK (version >= 1),
  snapshot JSONB NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, publication_id)
    REFERENCES academic_publications(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, actor_app_user_id)
    REFERENCES app_users(school_id, id) ON DELETE RESTRICT,
  UNIQUE (school_id, publication_id, version)
);

CREATE INDEX IF NOT EXISTS idx_academic_publication_history_item
  ON academic_publication_history(school_id, publication_id, version DESC);
