CREATE TABLE department_action_limits (
 school_id bigint NOT NULL,user_id bigint NOT NULL,action text NOT NULL,
 PRIMARY KEY(school_id,user_id,action),
 FOREIGN KEY(school_id,user_id) REFERENCES app_users(school_id,id) ON DELETE CASCADE
);
