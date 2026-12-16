ALTER TABLE admission_applications ADD COLUMN test_completed_by bigint REFERENCES app_users,
  ADD COLUMN test_completed_at timestamptz;
CREATE TABLE student_access (
  school_id bigint NOT NULL, student_id bigint NOT NULL, email text NOT NULL,
  invitation_hash text UNIQUE, invitation_expires timestamptz, auth_subject text UNIQUE,
  verified_by bigint NOT NULL REFERENCES app_users, activated_at timestamptz, revoked_at timestamptz,
  PRIMARY KEY(school_id,student_id),
  FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id) ON DELETE CASCADE
);
CREATE INDEX calendar_by_session ON school_calendar_events(school_id,session_id,event_date);
CREATE INDEX student_directory_name ON students(school_id,lower(full_name),date_of_birth);
CREATE INDEX admission_duplicate_name ON admission_applications(school_id,lower(student_name),date_of_birth);

