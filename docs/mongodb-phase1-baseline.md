# Phase 1 · PostgreSQL Baseline & MongoDB Destination Mapping

**Captured:** 16 December 2026 against Neon `dev` branch (`NODE_ENV=development`), following [docs/mongodb-migration-plan.md](mongodb-migration-plan.md).

---

## 1. Migration & Schema Inventory

- **SQL files at the baseline revision (`bc3e299`):** `33` files (`001_foundation.sql` through `025_sync_student_section_placements.sql`).
- **Applied in `schema_migrations` (`dev`):** `34` rows (`0` missing on DB; `1` extra historical entry `003_remove_parent_role.sql` not present on disk).
- **Database objects (`public` schema):** `63` base tables, `1` view (`section_occupancy`), `51` sequences, `4` triggers, `4` PL/pgSQL functions.

### Triggers & PL/pgSQL Functions (Must Be Enforced in Express Service Layer)
| Object | Type | PostgreSQL Role | MongoDB Enforcement Disposition |
| --- | --- | --- | --- |
| `guardian_student_links_role_guard` / `enforce_attendance_portal_link_roles` | Trigger + Function | Verifies `guardian` role on `guardian_student_links` | Enforce inside `attendance` / `admin` link service transaction before write |
| `student_account_links_role_guard` / `enforce_student_portal_link_role` | Trigger + Function | Verifies `student` role on `student_account_links` | Enforce inside `attendance` / `admin` link service transaction before write |
| `clear_school_setup` | Function | Dev-only setup reset for a school | Port to `setup.service.js` dev-only multi-collection delete inside transaction |
| `delete_school_setup_section` | Function | Audited section deletion with dependency checks | Port to `setup.service.js` with explicit dependency checks + audit write |
| `section_occupancy` | View | Counts active placements (`ends_before IS NULL`) per section | Aggregate query on `student_placements` inside section-locked transaction |

---

## 2. Source Table → MongoDB Collection Mapping (63 Tables)

IDs preserve existing PostgreSQL `bigint` string values (`id::text` / lossless numeric counter) seeded above each source sequence `last_value` in a `counters` collection.

### Slice 1 · Identity, Access, Audit & Storage (`10` tables)
| PostgreSQL Table | Approx Rows (dev) | Sequence High-Water | MongoDB Collection | Key Indexes / Notes |
| --- | ---: | ---: | --- | --- |
| `schools` | 21 | `297` | `schools` | Unique `code` (case-insensitive) |
| `app_users` | 65 | `496` | `app_users` | Unique `neon_auth_user_id`, unique `(school_id, lower(email))` |
| `role_grants` | 74 | `590` | `role_grants` | Unique `(school_id, app_user_id, role)` |
| `department_action_limits` | 2 | — | `department_action_limits` | Unique `(school_id, user_id, action)` |
| `session_action_grants` | 3 | — | `session_action_grants` | Unique `(school_id, session_id, user_id, action)` |
| `staff_invitations` | 0 | `null` | `staff_invitations` | Unique `token_hash` |
| `admin_auth_provisioning_attempts` | 0 | — (UUID) | `admin_auth_provisioning_attempts` | Recovery tracking by `(school_id, status)` |
| `audit_events` | 176 | `1181` | `audit_events` | Indexed `(school_id, created_at DESC)`, `(school_id, target_type, target_id)` |
| `stored_objects` | 0 | `42` | `stored_objects` | Object Storage metadata (`object_key`, `school_id`) |
| `schema_migrations` | 33 | — | `schema_migrations` | MongoDB validator/index migration tracker |

### Slice 2 · Academic Setup, Admissions & Student Lifecycle (`19` tables)
| PostgreSQL Table | Approx Rows (dev) | Sequence High-Water | MongoDB Collection | Key Indexes / Notes |
| --- | ---: | ---: | --- | --- |
| `academic_sessions` | 34 | `245` | `academic_sessions` | Partial unique `(school_id)` where `is_current=true` |
| `academic_session_history` | 36 | `196` | `academic_session_history` | Indexed `(school_id, session_id, created_at)` |
| `classes` | 40 | `332` | `classes` | Unique `(school_id, code)` |
| `sections` | 38 | `420` | `sections` | Composite 4-part key `(school_id, academic_session_id, class_id, id)` |
| `subjects` | 23 | `145` | `subjects` | Unique `(school_id, code)` |
| `class_subjects` | 26 | `193` | `class_subjects` | Unique `(school_id, academic_session_id, class_id, subject_id)` |
| `subject_presets` | 9 | `49` | `subject_presets` | Unique `(school_id, name)` |
| `subject_preset_items` | 28 | — | `subject_preset_items` | Embedded or linked by `(school_id, preset_id, subject_id)` |
| `rooms` | 17 | `118` | `rooms` | Unique `(school_id, code)` |
| `staff_identities` | 17 | `161` | `staff_identities` | Unique `(school_id, app_user_id)`, `(school_id, employee_code)` |
| `teacher_assignments` | 24 | `190` | `teacher_assignments` | Indexed `(school_id, staff_identity_id, academic_session_id, section_id)` |
| `admission_intakes` | 2 | — | `admission_intakes` | Unique `(school_id, session_id, class_id)` |
| `admission_applications` | 22 | `2150` | `admission_applications` | Unique `(school_id, application_reference)`, partial unique `(school_id, channel, submission_key)` |
| `students` | 16 | `2119` | `students` | Unique `(school_id, admission_number)`, `(school_id, application_id)` |
| `student_enrolments` | 19 | `2250` | `student_enrolments` | Unique `(school_id, student_id, academic_session_id)` |
| `student_placements` | 21 | `2236` | `student_placements` | Partial unique `(school_id, enrolment_id)` where `ends_before=null` |
| `student_section_placements` | 19 | `56` | `student_section_placements` | Kept synced or unified with `student_placements` (see Migration 025) |
| `student_access` | 3 | — | `student_access` | Unique `(school_id, student_id)`, `auth_subject`, `invitation_hash` |
| `guardian_links` | 1 | `7` | `guardian_links` | Unique `(school_id, student_id, email)` |

### Slice 3 · Attendance & Portal Links (`12` tables)
| PostgreSQL Table | Approx Rows (dev) | Sequence High-Water | MongoDB Collection | Key Indexes / Notes |
| --- | ---: | ---: | --- | --- |
| `class_registers` | 3 | `23` | `class_registers` | Unique `(school_id, session_id, section_id, school_date)` |
| `attendance_marks` | 3 | — | `attendance_marks` | Unique `(register_id, placement_id)` |
| `register_operations` | 3 | — | `register_operations` | Unique `(register_id, operation_id)` |
| `attendance_registers` | 1 | `4` | `attendance_registers` | Unique `(school_id, academic_session_id, section_id, attendance_date)` |
| `attendance_records` | 1 | `4` | `attendance_records` | Unique `(register_id, enrolment_id)` |
| `attendance_drafts` | 0 | `4` | `attendance_drafts` | Unique `(school_id, academic_session_id, section_id, attendance_date)` |
| `attendance_correction_history` | 0 | — | `attendance_correction_history` | Indexed `(school_id, register_id, created_at)` |
| `attendance_teacher_permissions` | 0 | `null` | `attendance_teacher_permissions` | Unique `(school_id, section_id, staff_identity_id)` |
| `student_account_links` | 0 | — | `student_account_links` | Unique `(school_id, student_id)` |
| `guardians` | 0 | `2` | `guardians` | Unique `(school_id, email)` |
| `student_guardians` | 0 | — | `student_guardians` | Unique `(school_id, student_id, guardian_id)` |
| `guardian_student_links` | 0 | `null` | `guardian_student_links` | Unique `(school_id, guardian_user_id, student_id)` |

### Slice 4 · Timetable, Lessons, Publications & Assessment (`13` tables)
| PostgreSQL Table | Approx Rows (dev) | Sequence High-Water | MongoDB Collection | Key Indexes / Notes |
| --- | ---: | ---: | --- | --- |
| `timetable_entries` | 1 | `4` | `timetable_entries` | Indexed `(school_id, academic_session_id, day_of_week, section_id/staff_identity_id/room_id)` |
| `teacher_substitutions` | 0 | `3` | `teacher_substitutions` | Unique `(school_id, timetable_entry_id, substitution_date)` |
| `teacher_lesson_plans` | 0 | `null` | `teacher_lesson_plans` | Indexed `(school_id, owner_app_user_id, lesson_date DESC)` |
| `teacher_lesson_plan_history` | 0 | `null` | `teacher_lesson_plan_history` | Unique `(school_id, lesson_plan_id, version)` |
| `teacher_syllabi` | 0 | `null` | `teacher_syllabi` | Unique `(school_id, teacher_assignment_id)` |
| `teacher_syllabus_versions` | 0 | `null` | `teacher_syllabus_versions` | Unique `(school_id, syllabus_id, version)` |
| `teacher_lesson_materials` | 0 | `null` | `teacher_lesson_materials` | Indexed `(school_id, lesson_plan_id)` |
| `academic_publications` | 0 | `null` | `academic_publications` | Indexed `(school_id, academic_session_id, section_id, status)` |
| `academic_publication_history` | 0 | `null` | `academic_publication_history` | Indexed `(school_id, publication_id, version)` |
| `assessment_results` | 0 | `null` | `assessment_results` | Indexed `(school_id, academic_session_id, class_id, section_id)` |
| `assessment_result_subjects` | 0 | `null` | `assessment_result_subjects` | Unique `(school_id, result_id, subject_id)` |
| `assessment_marks` | 0 | `null` | `assessment_marks` | Unique `(school_id, result_subject_id, enrolment_id)` |
| `assessment_mark_history` | 0 | `null` | `assessment_mark_history` | Indexed `(school_id, mark_id, created_at)` |

### Slice 5 · Progression, Library, Certificates & Calendar (`9` tables)
| PostgreSQL Table | Approx Rows (dev) | Sequence High-Water | MongoDB Collection | Key Indexes / Notes |
| --- | ---: | ---: | --- | --- |
| `assessment_recommendations` | 3 | `21` | `assessment_recommendations` | Indexed `(school_id, enrolment_id)` |
| `released_progression_outcomes` | 3 | `2021` | `released_progression_outcomes` | Unique `(school_id, enrolment_id, version)` |
| `progression_decisions` | 3 | `132` | `progression_decisions` | Unique `(school_id, source_id, session_id)` |
| `school_service_policies` | 1 | — | `school_service_policies` | Unique `school_id` |
| `library_titles` | 3 | `15` | `library_titles` | Unique `(school_id, title, author)` |
| `library_copies` | 3 | `15` | `library_copies` | Unique `(school_id, accession)` |
| `library_loans` | 2 | `15` | `library_loans` | Partial unique `(copy_id)` where `returned_at=null` |
| `academic_certificates` | 4 | `34` | `academic_certificates` | Unique `(school_id, issue_key)` |
| `school_calendar_events` | 6 | `24` | `school_calendar_events` | Indexed `(school_id, session_id, event_date)` |

---

## 3. Backend SQL Entry Points (`22` files in `Backend/src/`)

- **Infrastructure:** `app.js`, `db/client.js`, `db/migrate.js`, `db/seedDevUsers.js`, `middleware/auth.js`
- **Slice 1:** `modules/admin/admin.service.js`, `modules/admin/invitations.routes.js`
- **Slice 2:** `modules/setup/setup.service.js`, `modules/admissions/admissions.service.js`, `modules/admissions/admissions.routes.js`, `modules/admissions/admissions.review.js`, `modules/students/students.routes.js`, `modules/students/placementSync.js`
- **Slice 3:** `modules/students/academic.routes.js`, `modules/attendance/attendance.service.js`, `modules/students/student-dashboard.routes.js`
- **Slice 4:** `modules/timetable/timetable.service.js`, `modules/timetable/materials.service.js`, `modules/academics/academics.service.js`, `modules/assessment/assessment.service.js`
- **Slice 5:** `modules/students/progression.routes.js`, `modules/students/student-services.routes.js`

---

## 4. Prerequisites to Start Phase 2 (MongoDB Foundation)

1. **MongoDB Replica Set Target:** No local `mongod`, `mongosh`, `docker`, or `MONGODB_URI` is currently configured. Provision a transaction-capable MongoDB replica set (local or Atlas/managed) and supply `MONGODB_URI` and `MONGODB_DB_NAME` in `Backend/.env`.
2. **Driver Package:** Install the official `mongodb` Node.js driver in `Backend/` (`mongoose` is currently listed in `Backend/package.json`).
3. **Cutover Parameters:** Confirm the acceptable write-pause window and whether post-cutover reverse replay to PostgreSQL is required for the recovery objective.
