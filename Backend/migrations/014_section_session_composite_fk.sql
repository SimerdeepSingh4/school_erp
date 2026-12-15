ALTER TABLE admission_applications
  DROP CONSTRAINT IF EXISTS admission_applications_school_id_class_id_section_id_fkey;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admission_applications_school_session_class_section_fk'
  ) THEN
    ALTER TABLE admission_applications
      ADD CONSTRAINT admission_applications_school_session_class_section_fk
      FOREIGN KEY (school_id, academic_session_id, class_id, section_id)
      REFERENCES sections (school_id, academic_session_id, class_id, id)
      ON DELETE RESTRICT;
  END IF;
END $$;

ALTER TABLE student_enrolments
  DROP CONSTRAINT IF EXISTS student_enrolments_school_id_class_id_section_id_fkey;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'student_enrolments_school_session_class_section_fk'
  ) THEN
    ALTER TABLE student_enrolments
      ADD CONSTRAINT student_enrolments_school_session_class_section_fk
      FOREIGN KEY (school_id, academic_session_id, class_id, section_id)
      REFERENCES sections (school_id, academic_session_id, class_id, id)
      ON DELETE RESTRICT;
  END IF;
END $$;
