ALTER TABLE academic_sessions
  ADD COLUMN IF NOT EXISTS status TEXT,
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_by BIGINT;

UPDATE academic_sessions
SET status = CASE WHEN is_current THEN 'active' ELSE 'closed' END
WHERE status IS NULL;

ALTER TABLE academic_sessions
  ALTER COLUMN status SET DEFAULT 'upcoming',
  ALTER COLUMN status SET NOT NULL;

ALTER TABLE academic_sessions
  ADD CONSTRAINT academic_sessions_status_check
  CHECK (status IN ('upcoming', 'active', 'closed'));

ALTER TABLE academic_sessions
  ADD CONSTRAINT academic_sessions_closed_by_fk
  FOREIGN KEY (school_id, closed_by)
  REFERENCES app_users(school_id, id)
  ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_sessions_one_active
  ON academic_sessions (school_id)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS academic_session_history (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_session_id BIGINT NOT NULL,
  actor_user_id BIGINT REFERENCES app_users(id) ON DELETE SET NULL,
  previous_status TEXT NOT NULL CHECK (
    previous_status IN ('upcoming', 'active', 'closed')
  ),
  next_status TEXT NOT NULL CHECK (
    next_status IN ('upcoming', 'active', 'closed')
  ),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (school_id, academic_session_id)
    REFERENCES academic_sessions (school_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (school_id, actor_user_id)
    REFERENCES app_users (school_id, id)
    ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_academic_session_history_session
  ON academic_session_history (
    school_id,
    academic_session_id,
    created_at DESC
  );
