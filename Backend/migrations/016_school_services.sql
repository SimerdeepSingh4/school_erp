CREATE TABLE school_service_policies (
  school_id bigint PRIMARY KEY REFERENCES schools ON DELETE CASCADE,
  loan_limit int NOT NULL DEFAULT 2 CHECK(loan_limit BETWEEN 1 AND 20),
  loan_days int NOT NULL DEFAULT 14 CHECK(loan_days BETWEEN 1 AND 180),
  transfer_library_clearance boolean NOT NULL DEFAULT true,
  separate_promotion_approval boolean NOT NULL DEFAULT false
);
CREATE TABLE library_titles (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL REFERENCES schools ON DELETE CASCADE,
  title text NOT NULL,author text NOT NULL, UNIQUE(school_id,title,author), UNIQUE(school_id,id)
);
CREATE TABLE library_copies (
  id bigserial PRIMARY KEY, school_id bigint NOT NULL,title_id bigint NOT NULL, accession text NOT NULL,
  reference_only boolean NOT NULL DEFAULT false, UNIQUE(school_id,accession), UNIQUE(school_id,id),
  FOREIGN KEY(school_id,title_id) REFERENCES library_titles(school_id,id) ON DELETE CASCADE
);
CREATE TABLE library_loans (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL,copy_id bigint NOT NULL,student_id bigint NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),due_on date NOT NULL,returned_at timestamptz,
  issued_by bigint REFERENCES app_users,returned_by bigint REFERENCES app_users,
  FOREIGN KEY(school_id,copy_id) REFERENCES library_copies(school_id,id),
  FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id)
);
CREATE UNIQUE INDEX library_one_loan_per_copy ON library_loans(copy_id) WHERE returned_at IS NULL;
CREATE INDEX library_student_loans ON library_loans(school_id,student_id);
CREATE TABLE academic_certificates (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL,student_id bigint NOT NULL,issue_key uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('academic','bonafide','transfer')),snapshot jsonb NOT NULL,
  issued_by bigint REFERENCES app_users, issued_at timestamptz NOT NULL DEFAULT now(),UNIQUE(school_id,issue_key),
  FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id)
);
CREATE TABLE guardian_links (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL,student_id bigint NOT NULL,email text NOT NULL,
  relationship text NOT NULL, verified_by bigint NOT NULL REFERENCES app_users,
  verified_at timestamptz NOT NULL DEFAULT now(),expires_on date NOT NULL,revoked_at timestamptz,
  access_scope text NOT NULL DEFAULT 'academic_summary', invitation_hash text, invitation_expires timestamptz,
  activated_at timestamptz, auth_subject text, UNIQUE(school_id,student_id,email),
  FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id)
);
ALTER TABLE student_enrolments ALTER COLUMN application_id DROP NOT NULL;
CREATE TABLE released_progression_outcomes (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL,enrolment_id bigint NOT NULL,version int NOT NULL,
  decision text NOT NULL CHECK(decision IN ('promote','retain')),released_at timestamptz NOT NULL,
  UNIQUE(school_id,enrolment_id,version),
  FOREIGN KEY(school_id,enrolment_id) REFERENCES student_enrolments(school_id,id)
);
CREATE TABLE progression_decisions (
  id bigserial PRIMARY KEY,school_id bigint NOT NULL,source_id bigint NOT NULL,session_id bigint NOT NULL,
  outcome_id bigint NOT NULL REFERENCES released_progression_outcomes, section_id bigint NOT NULL,
  decision text NOT NULL, approved_by bigint REFERENCES app_users,executed_by bigint REFERENCES app_users,
  destination_id bigint, UNIQUE(school_id,source_id,session_id),
  FOREIGN KEY(school_id,source_id) REFERENCES student_enrolments(school_id,id),
  FOREIGN KEY(school_id,destination_id) REFERENCES student_enrolments(school_id,id),
  FOREIGN KEY(school_id,session_id) REFERENCES academic_sessions(school_id,id)
);

