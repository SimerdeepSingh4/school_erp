ALTER TABLE admission_applications DROP CONSTRAINT IF EXISTS admission_applications_status_check;
ALTER TABLE admission_applications
  ADD CHECK (status IN ('submitted','under_review','documents_pending','test_scheduled','waitlisted','approved','rejected','withdrawn','enrolled')),
  ADD COLUMN channel text NOT NULL DEFAULT 'online' CHECK (channel IN ('online','walk_in')),
  ADD COLUMN submission_key uuid,
  ADD COLUMN submission_hash text,
  ADD COLUMN received_by bigint REFERENCES app_users(id),
  ADD COLUMN status_token_hash text,
  ADD COLUMN status_token_expires timestamptz,
  ADD COLUMN test_at timestamptz,
  ADD COLUMN missing_items text,
  ADD UNIQUE (school_id, channel, submission_key);

ALTER TABLE role_grants DROP CONSTRAINT IF EXISTS role_grants_role_check;
ALTER TABLE role_grants ADD CHECK (role IN ('admin','admissions','teacher','accounts','principal','registrar','librarian'));

CREATE TABLE admission_intakes (
  school_id bigint NOT NULL,
  session_id bigint NOT NULL,
  class_id bigint NOT NULL,
  opens_on date NOT NULL,
  closes_on date NOT NULL CHECK (closes_on >= opens_on),
  is_open boolean NOT NULL DEFAULT true,
  required_documents text NOT NULL DEFAULT '',
  payment_required boolean NOT NULL DEFAULT false,
  principal_required boolean NOT NULL DEFAULT false,
  test_required boolean NOT NULL DEFAULT false,
  PRIMARY KEY (school_id,session_id,class_id),
  FOREIGN KEY (school_id,session_id) REFERENCES academic_sessions(school_id,id),
  FOREIGN KEY (school_id,class_id) REFERENCES classes(school_id,id)
);
ALTER TABLE admission_applications ADD COLUMN intake_session_id bigint, ADD COLUMN intake_class_id bigint,
  ADD FOREIGN KEY (school_id,intake_session_id,intake_class_id) REFERENCES admission_intakes(school_id,session_id,class_id);

CREATE TABLE student_placements (
  id bigserial PRIMARY KEY,
  school_id bigint NOT NULL,
  enrolment_id bigint NOT NULL,
  session_id bigint NOT NULL,
  class_id bigint NOT NULL,
  section_id bigint NOT NULL,
  starts_on date NOT NULL,
  ends_before date CHECK (ends_before >= starts_on),
  reason text NOT NULL,
  ended_reason text,
  actor_id bigint REFERENCES app_users(id),
  FOREIGN KEY (school_id,enrolment_id) REFERENCES student_enrolments(school_id,id) ON DELETE CASCADE,
  FOREIGN KEY (school_id,session_id,class_id,section_id) REFERENCES sections(school_id,academic_session_id,class_id,id)
);
CREATE UNIQUE INDEX student_placements_open ON student_placements(school_id,enrolment_id) WHERE ends_before IS NULL;
CREATE INDEX student_placements_roster ON student_placements(school_id,session_id,section_id,starts_on);
INSERT INTO student_placements(school_id,enrolment_id,session_id,class_id,section_id,starts_on,ends_before,reason)
SELECT e.school_id,e.id,e.academic_session_id,e.class_id,e.section_id,
  greatest(s.start_date,least(s.end_date,(e.enrolled_at AT TIME ZONE 'Asia/Kolkata')::date)),
  CASE WHEN e.status <> 'active' THEN greatest(s.start_date,least(s.end_date+1,(e.updated_at AT TIME ZONE 'Asia/Kolkata')::date+1),
    least(s.end_date,(e.enrolled_at AT TIME ZONE 'Asia/Kolkata')::date)) END,
  'Existing enrolment'
FROM student_enrolments e JOIN academic_sessions s ON s.school_id=e.school_id AND s.id=e.academic_session_id;

CREATE VIEW section_occupancy AS
 SELECT school_id,session_id,class_id,section_id,count(*)::integer AS enrolled
 FROM student_placements WHERE ends_before IS NULL GROUP BY school_id,session_id,class_id,section_id;

CREATE INDEX admission_history ON audit_events(school_id,target_id,id) WHERE target_type='admission_application';
ALTER TABLE teacher_assignments ADD COLUMN starts_on date, ADD COLUMN ends_on date,
  ADD CHECK (ends_on IS NULL OR starts_on IS NULL OR starts_on<=ends_on);

CREATE TABLE school_calendar_events (
  id bigserial PRIMARY KEY, school_id bigint NOT NULL, session_id bigint NOT NULL,
  event_date date NOT NULL, title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
  FOREIGN KEY(school_id,session_id) REFERENCES academic_sessions(school_id,id) ON DELETE CASCADE
);

