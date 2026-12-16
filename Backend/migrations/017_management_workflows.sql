CREATE TABLE staff_invitations (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL REFERENCES schools ON DELETE CASCADE,
  email text NOT NULL,full_name text NOT NULL,role text NOT NULL,token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,issued_by bigint REFERENCES app_users,accepted_at timestamptz,revoked_at timestamptz
);
CREATE TABLE session_action_grants (
  school_id bigint NOT NULL,session_id bigint NOT NULL,user_id bigint NOT NULL,action text NOT NULL
  CHECK(action IN ('progression.execute','progression.approve')),
  PRIMARY KEY(school_id,session_id,user_id,action),
  FOREIGN KEY(school_id,session_id) REFERENCES academic_sessions(school_id,id) ON DELETE CASCADE,
  FOREIGN KEY(school_id,user_id) REFERENCES app_users(school_id,id) ON DELETE CASCADE
);
ALTER TABLE progression_decisions ADD COLUMN reviewed_by bigint REFERENCES app_users;
CREATE TABLE assessment_recommendations (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL,enrolment_id bigint NOT NULL,
  decision text NOT NULL CHECK(decision IN ('promote','retain')),evidence text NOT NULL,submitted_by bigint REFERENCES app_users,
  created_at timestamptz NOT NULL DEFAULT now(),released_by bigint REFERENCES app_users,
  FOREIGN KEY(school_id,enrolment_id) REFERENCES student_enrolments(school_id,id)
);
ALTER TABLE released_progression_outcomes ADD COLUMN recommendation_id bigint UNIQUE REFERENCES assessment_recommendations;
CREATE TABLE class_registers (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL,session_id bigint NOT NULL,class_id bigint NOT NULL,section_id bigint NOT NULL,
  school_date date NOT NULL,revision int NOT NULL DEFAULT 0,
  UNIQUE(school_id,session_id,section_id,school_date),
  FOREIGN KEY(school_id,session_id,class_id,section_id) REFERENCES sections(school_id,academic_session_id,class_id,id)
);
CREATE TABLE attendance_marks (
  register_id bigint REFERENCES class_registers ON DELETE CASCADE,placement_id bigint REFERENCES student_placements,
  mark text NOT NULL CHECK(mark IN ('present','absent')),PRIMARY KEY(register_id,placement_id)
);
CREATE TABLE register_operations (
  register_id bigint REFERENCES class_registers ON DELETE CASCADE,operation_id uuid NOT NULL,actor_id bigint REFERENCES app_users,
  fingerprint text NOT NULL,revision int NOT NULL,PRIMARY KEY(register_id,operation_id)
);
ALTER TABLE school_calendar_events ADD COLUMN kind text NOT NULL DEFAULT 'event' CHECK(kind IN ('event','period','notice')),
  ADD COLUMN starts_at time, ADD COLUMN ends_at time,ADD COLUMN section_id bigint REFERENCES sections;

