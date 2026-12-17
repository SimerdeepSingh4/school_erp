# Person B system design · Academic services

**Migration status.** Express defaults to MongoDB through Mongoose. First-party bcrypt/JWT login is implemented. PostgreSQL routes, the snapshot importer and legacy auth integrations still have callers. Verify the remaining setup, admissions and publication workflows before retiring their implementations. PostgreSQL instructions below apply to the legacy backend.


**15 December 2026 · One school per deployment** · This design distinguishes the reviewed code from proposed interfaces. Use [Phases.md](Phases.md) for current milestones. The original operations portfolio remains paused.

The first deliverable is an assigned teacher register backed by the real roster. The [owner boundaries](Architect.md) and [delivery gates](Phases.md) govern implementation. [Register](#register-transaction) · [Publication](#publication-and-results) · [Android](#teacher-android) · [Verification](#verification-findings)

## Current implementation

[My classes](Frontend/src/features/school-setup/TeacherClassesPage.jsx) reads [teacher workspace data](Frontend/src/api/setup.api.js). The [teacher router](Backend/src/modules/teacher/teacher.routes.js) exposes workspace, assignment list and access checks. [Setup](Backend/src/modules/setup/setup.service.js) resolves staff identity and current sessions. Existing [integration tests](Backend/test/phase3.integration.test.js) include assigned and unassigned access.

Attendance is implemented in `Backend/src/modules/attendance` and the teacher workspace. Homework and academic notices use migration 016 and `Backend/src/modules/academics`; teacher publication writes are checked against active assignments, and student reads resolve the linked account and historical placement on the publication date. The student web list is read-only. PostgreSQL-backed migration and audience integration checks remain required before relying on runtime behaviour. The roster remains the source of student eligibility; a section's planned count cannot supply actual students. Exams, Capacitor packaging and other learning workflows remain proposed.

## Request and data boundaries

1. The web or Android client sends its bearer token through the [shared API client](Frontend/src/api/client.js). The server verifies the active account, action, school and assignment or student relationship. Recheck access when the user switches session, resumes or saves.
2. Resolve section, school-local date, unit and subject from setup, the timetable and any approved substitution. Establish the eligible cohort through the [roster contract](Architect.md#contract-between-the-two-active-workstreams). Reject unrelated IDs even if a previous request was allowed.
3. Keep student identity and placement references in the academic record. Never copy private contact details into a register, report or operational log. Use UTC timestamps for events and school-local dates for academic days.
4. Keep the historical placement reference when a learner changes sections. Promotion creates a new enrolment. Older marks and releases remain attached to the original enrolment.

```mermaid
erDiagram
    SECTIONS ||--o{ REGISTERS : schedules
    REGISTERS ||--o{ MARKS : groups
    ENROLMENTS ||--o{ MARKS : identifies
    PLACEMENTS ||--o{ MARKS : locates
    MARKS ||--o{ MARK_CHANGES : records
    SECTIONS ||--o{ PUBLICATIONS : targets
    ASSIGNMENTS ||--o{ SUBMISSIONS : receives
    ENROLMENTS ||--o{ SUBMISSIONS : submits
    EXAMS ||--o{ RESULTS : grades
    ENROLMENTS ||--o{ RESULTS : earns
    RESULTS ||--o{ RELEASES : versions
```

The diagram is conceptual. Here `ASSIGNMENTS` means assessed work. Staff teaching assignments come from setup. Every academic reference must preserve school scope. Use a composite key where independently valid IDs could otherwise select different sessions or schools.

## Register transaction

Decide daily or per-period policy before writing the migration. Use a non-null unit for each register, such as the day or the scheduled period. Enforce a unique register per school, session, section, local date and unit, a unique mark per register and enrolment, and a revision on the register. Absence requires an explicit mark. A missing mark is unmarked.

| Proposed operation under `/api/v1` | Request | Outcome |
| --- | --- | --- |
| `POST /attendance/registers` | Session, section, date and unit | Create or retrieve the register once. Return its ID and revision. |
| `GET /attendance/registers/:id` | Authenticated teacher with effective eligibility | Join the eligible roster to saved marks. Include marked and eligible counts. Keep empty separate from unavailable. |
| `PUT /attendance/registers/:id` | Revision, operation ID and changed enrolments with mark and correction reason as applicable | Commit the validated set together. Return persisted values, revision and count. |
| `GET /attendance/registers/:id/history` | Authorised reviewer with assignment or school oversight | Return scoped correction history with actor, time, old and new value and reason. |

```mermaid
sequenceDiagram
    actor T as Teacher
    participant API as Attendance API
    participant Core as Policy and roster
    participant DB as PostgreSQL
    T->>API: Save changed rows with revision and operation ID
    API->>DB: Begin and lock register
    API->>Core: Verify current actor and assignment in transaction
    alt Denied
        API->>DB: Roll back
        API-->>T: Access denied
    else Authorised
        API->>DB: Look up scoped operation and request fingerprint
        alt Identical replay
            API->>DB: End transaction
            API-->>T: Previously committed outcome
        else First save
            API->>Core: Validate every placement for the register date
            API->>DB: Check revision and write marks, history and operation result
            API->>DB: Commit
            API-->>T: New revision and saved count
        end
    end
```

Use one database client through shared service calls. Reject and roll back the full change set on a mismatched operation fingerprint, stale revision, duplicate row or ineligible enrolment. A 409 keeps the draft for comparison. A lost response remains pending until the client reloads the persisted outcome or replays the identical operation. A request ID tracks diagnostics separately from an operation ID.

## Publication and results

| Feature | Authoritative rule | Failure to test |
| --- | --- | --- |
| Homework and academic notices | Save a versioned draft for an assigned class, section or subject. Recheck assignment and audience on publish. Resolve student visibility on list and detail using linked identity and placement on the publication date. | A guessed ID from another section yields no content. A failed publication remains a draft. Verify with PostgreSQL integration tests before release. |
| Timetable and substitutions | Check overlapping teacher, room and section intervals at commit. Retain the original assignment and authorised substitution period. | Two simultaneous bookings for one room yield one valid schedule. Substitute access ends on time. |
| Exams and report cards | Keep exam, paper, schedule version, grading version and enrolment. Store absence separately from numeric score. Review before releasing an immutable version. | Revoked publishers cannot release. Students cannot retrieve drafts. Corrections create a new reviewed version. |
| Progression handoff | Serve authorised released evidence by enrolment and session. Include release version and timestamp. | A new session cannot overwrite the source result. The academic module never executes a promotion. |
| Assignments and resources | Check membership and publication before reading work. Bind submissions to the authenticated student's enrolment. Verify audience at live join time. | An unrelated student cannot read feedback or download a private file. Keep unavailable uploads and live providers disabled. |
| Online exams | Persist eligibility, server deadline, attempt limit, answer revision and terminal outcome. Lock the attempt for final submission. | A duplicate submit grades once. A late request cannot reopen a closed attempt. |

## Teacher Android

Package only verified teacher views through Capacitor. Use the same HTTPS API origin and authorised scope as web. Restore session and recheck the assignment on resume. After a timeout, confirm the saved result before retry. Do not assume offline writes are supported.

On a physical device, verify sign-in, keyboard, safe areas, Back, interruption, expiry, sign-out and an unauthorised section. Save attendance or publish homework on Android and read the same version on web. Repeat in reverse. Verify notice audience filtering. Keep student workflows web-first.

## Integration checks

Test the running Express app with isolated PostgreSQL and synthetic identities. Include two sessions, duplicate student names, a transfer, a revoked assignment and an attempted mixed-section save. Record observed HTTP results and persisted changes. Check the React entry point at phone, tablet and desktop widths. Measure representative concurrent saves and exam submissions before any scale claim.

## Verification findings

Historical evidence from the 15 December 2026 review of `8c58c99`. Reproduce on the current branch before implementing a fix. These results do not certify later changes.

| Check | Observed result |
| --- | --- |
| `npm run lint` and `npm test --workspace=frontend` | Lint passed in both workspaces. All eight frontend tests passed, covering session dates, token acquisition and section planning. |
| `npm run build` | Failed. [SelectField.jsx](Frontend/src/components/ui/SelectField.jsx) is empty. Five consumers import its missing named export, including the signed-in shell. |
| Running Vite proxy | `/admission` and `/health` returned 200. Signed-out requests to `/api/v1/auth/me` and `/api/v1/admissions/applications` returned 401. An HTML response alone does not establish a working form. |
| Readiness | The sandboxed API returned 503 for both dependencies. A separate read-only run of the same Express app outside the sandbox returned 200 with both services healthy. |
| Isolated SQL replay | In-memory PGlite 0.3.16 with PostgreSQL 17.5 ran each SQL file in its own transaction. Files 001–009 passed. [010](https://github.com/SimerdeepSingh4/school_erp/blob/bc3e299a4ba96ef514038d98a9b0235087b60f8f/Backend/migrations/010_admissions_and_students.sql) failed with `42830`. The enrolment foreign key references `admission_applications(school_id, id)`, which lacks a matching unique key. |
| Diagnostic replay | Adding only that missing unique key in memory allowed 010 to pass. [011](https://github.com/SimerdeepSingh4/school_erp/blob/bc3e299a4ba96ef514038d98a9b0235087b60f8f/Backend/migrations/011_admissions_workflow.sql) then failed with `42703` on `previous_class`. It also reads legacy `students.email` and `students.phone` absent from 010. Migration 012 was never reached. |
| Approval review | 011 makes `students.application_id` mandatory. The [student insert](Backend/src/modules/admissions/admissions.service.js) omits it. The [Phase 4 test file](Backend/test/phase4.integration.test.js) is empty. The signed-in conversion path remains unverified. |

The backend integration suites run migrations and write records or objects. They require an isolated database and storage target. This review did not run them against the configured Neon environment, perform a clean install, exercise a signed-in browser or test Android.

## Results and report cards permission decision

The offline assessment module uses migration `019_assessment_results.sql` for school-scoped result configurations, subject teacher assignments, placement-bound marks, and immutable mark-change history. Teachers can save drafts and submit one subject task. A submitted task is locked. Zero marks, absence, and missing marks have separate stored states. A result remains private; there is no student result read route.

The School Admin role is responsible for results review and publication, but those actions require independent `results.review` and `results.publish` permissions. Neither permission implies the other. The authority that grants and revokes either permission remains undecided. No permission grants are created or inferred from the existing `admin` role. Review, approval, correction return, and publication endpoints and actions remain inactive until that authority is approved. The migration constrains review and publication status to `disabled` while this decision is pending.

Grading configuration is also not present in the existing system. The module stores subject maximum and passing marks, but does not invent letter grades or apply an unapproved grading scale. PostgreSQL integration and live workflow verification require an isolated database and are not established by unit/static tests.

## Admin weekly timetable builder

The weekly timetable builder follows the active Express/Mongoose implementation after the product owner selected MongoDB for this feature. `timetable_periods` stores the school's session-specific bell times, and `timetable_drafts` stores one private full-week draft per section. The existing `timetable_entries` collection remains the published schedule read by teachers and students. Saving a draft does not change published entries. Publishing revalidates the complete schedule in a MongoDB transaction, deactivates the prior section schedule, writes the new entries and records an audit event. A period's bell times cannot be removed or changed while a saved draft or published timetable uses it; renaming and reordering periods remain available.

The API checks the active school session, section and configured class subjects, teacher account and role, effective teacher assignment, room scope, and teacher, room and section overlaps. The web builder supports Monday through Saturday, native drag-and-drop with button and dialog alternatives, moves, removals, day and week copies, a full-week preview, draft saving and publishing. No default bell times are invented; an admin must configure the school's actual periods first. MongoDB HTTP integration coverage was added for draft privacy, publish visibility, assignment rejection and cross-section conflicts. Run it against an isolated MongoDB replica set; that integration run remains outstanding.

## Teacher syllabus records

Syllabus records use the existing private GridFS storage adapter; file contents stay outside MongoDB documents and only private object keys are stored server-side. Migration `008_teacher_syllabi` adds a school-scoped syllabus record per teacher assignment and immutable metadata for each uploaded version. Teacher uploads accept validated PDFs up to 10 MB, recheck the teacher's active assignment before commit, and retain previous versions. Admin listing and enable/disable actions are school scoped and audited. Student list and download requests resolve the authenticated student's active placement and session; private storage keys and permanent URLs are never returned to clients. The legacy shared storage-download URL is not used for syllabus reads.
