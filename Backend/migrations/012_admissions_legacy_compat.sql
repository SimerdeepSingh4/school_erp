DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'admission_applications'
      AND column_name = 'first_name'
  ) THEN
    ALTER TABLE admission_applications
      ALTER COLUMN first_name DROP NOT NULL,
      ALTER COLUMN last_name DROP NOT NULL,
      ALTER COLUMN phone DROP NOT NULL,
      ALTER COLUMN academic_history DROP NOT NULL,
      ALTER COLUMN documents DROP NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'students'
      AND column_name = 'first_name'
  ) THEN
    ALTER TABLE students
      ALTER COLUMN first_name DROP NOT NULL,
      ALTER COLUMN last_name DROP NOT NULL,
      ALTER COLUMN phone DROP NOT NULL;
  END IF;
END $$;
