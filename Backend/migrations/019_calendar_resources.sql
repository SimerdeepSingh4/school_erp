ALTER TABLE school_calendar_events
  ADD COLUMN room_id bigint,
  ADD COLUMN teacher_id bigint,
  ADD FOREIGN KEY(school_id,room_id) REFERENCES rooms(school_id,id),
  ADD FOREIGN KEY(school_id,teacher_id) REFERENCES staff_identities(school_id,id);
CREATE INDEX period_resources ON school_calendar_events(school_id,event_date) WHERE kind='period';
