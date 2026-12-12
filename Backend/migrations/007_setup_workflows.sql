ALTER TABLE academic_sessions ADD COLUMN activate_on_start BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sections ADD COLUMN naming_format TEXT CHECK (naming_format IN ('letters', 'roman', 'numbers'));
ALTER TABLE class_subjects ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE subject_presets (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  UNIQUE (school_id, id)
);

CREATE UNIQUE INDEX uq_subject_presets_school_name ON subject_presets (school_id, lower(name));

CREATE TABLE subject_preset_items (
  school_id BIGINT NOT NULL,
  preset_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  PRIMARY KEY (school_id, preset_id, subject_id),
  FOREIGN KEY (school_id, preset_id) REFERENCES subject_presets (school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, subject_id) REFERENCES subjects (school_id, id)
);
