-- Execute each audited deletion in one database call. The functions use the
-- caller's database privileges and inherit the transaction of that call.
CREATE FUNCTION delete_school_setup_section(
  school bigint, section bigint, actor bigint, today date
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  target sections%ROWTYPE;
  academic_session academic_sessions%ROWTYPE;
BEGIN
  SELECT * INTO target FROM sections
  WHERE school_id = school AND id = section FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN 'SECTION_NOT_FOUND';
  END IF;

  SELECT * INTO academic_session FROM academic_sessions
  WHERE school_id = school AND id = target.academic_session_id FOR SHARE;
  IF NOT FOUND THEN
    RETURN 'ACADEMIC_SESSION_NOT_FOUND';
  END IF;
  IF academic_session.status = 'closed'
     OR (academic_session.activate_on_start AND academic_session.end_date < today) THEN
    RETURN 'ACADEMIC_SESSION_CLOSED';
  END IF;

  DELETE FROM sections WHERE school_id = school AND id = section;
  INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
  VALUES (school, actor, 'section.deleted', 'section', section::text, jsonb_build_object(
    'name', target.name,
    'classId', target.class_id::text,
    'academicSessionId', target.academic_session_id::text
  ));
  RETURN NULL;
END;
$$;

CREATE FUNCTION clear_school_setup(school bigint, actor bigint)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  relation text;
  affected bigint;
  deleted jsonb := '{}'::jsonb;
BEGIN
  -- Hold the school lock against new setup rows for the duration of the reset.
  PERFORM id FROM schools WHERE id = school FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Remove dependants first. Preset items and session history cascade.
  FOREACH relation IN ARRAY ARRAY[
    'teacher_assignments', 'class_subjects', 'sections', 'subject_presets',
    'classes', 'subjects', 'rooms', 'staff_identities', 'academic_sessions'
  ] LOOP
    EXECUTE format('DELETE FROM %I WHERE school_id = $1', relation) USING school;
    GET DIAGNOSTICS affected = ROW_COUNT;
    deleted := deleted || jsonb_build_object(relation, affected);
  END LOOP;

  IF EXISTS (SELECT 1 FROM jsonb_each_text(deleted) AS item WHERE item.value::bigint > 0) THEN
    INSERT INTO audit_events (school_id, actor_user_id, action, target_type, target_id, metadata)
    VALUES (school, actor, 'school_setup.cleared', 'school', school::text, jsonb_build_object('deleted', deleted));
  END IF;
  RETURN true;
END;
$$;
