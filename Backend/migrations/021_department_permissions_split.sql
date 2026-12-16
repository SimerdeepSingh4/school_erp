INSERT INTO department_action_limits (school_id, user_id, action)
SELECT school_id, user_id, 'students.transfer'
FROM department_action_limits
WHERE action = 'students.placement'
ON CONFLICT DO NOTHING;

INSERT INTO department_action_limits (school_id, user_id, action)
SELECT school_id, user_id, 'students.withdraw'
FROM department_action_limits
WHERE action = 'students.placement'
ON CONFLICT DO NOTHING;

DELETE FROM department_action_limits
WHERE action = 'students.placement';
