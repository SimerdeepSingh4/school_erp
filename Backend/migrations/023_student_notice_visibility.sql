ALTER TABLE school_calendar_events
  ADD COLUMN visible_to_students boolean NOT NULL DEFAULT false,
  ADD CHECK (NOT visible_to_students OR kind = 'notice');
