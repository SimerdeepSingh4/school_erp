# Person B architecture · Teaching and learning

**Migration status.** Express defaults to MongoDB through Mongoose. First-party bcrypt/JWT login is implemented. PostgreSQL routes, the snapshot importer and legacy auth integrations still have callers. Verify the remaining setup, admissions and publication workflows before retiring their implementations. PostgreSQL instructions below apply to the legacy backend.


## Common platform

Use the existing npm workspaces and one lockfile. React 19, Vite, JavaScript/JSX, Tailwind, shadcn/ui and Lucide share a design system. Express owns validation and policy. PostgreSQL on Neon is the record store for one school per deployment. Use `pg`, versioned SQL, Neon Auth and the existing private storage adapter. Keep secrets on the server. Use the same API from web and Capacitor.

[server.js](Backend/server.js) owns the listener and shutdown. [app.js](Backend/src/app.js) mounts middleware and routers. [auth.js](Backend/src/middleware/auth.js) maps the verified Neon subject to an active school user. [client.js](Backend/src/db/client.js) provides a pool and a transaction callback. The [React client](Frontend/src/api/client.js) handles bearer tokens, expiry and timeouts.

Use one modular API and one database. Future durable jobs would use PostgreSQL and a separate worker from this repository. Worker infrastructure, additional databases and a central control plane are outside the current assignment.

## File ownership

Start from [My classes](Frontend/src/features/school-setup/TeacherClassesPage.jsx), [workspace registration](Frontend/src/features/workspace/pages/WorkspacePage.jsx) and the current [teacher router](Backend/src/modules/teacher/teacher.routes.js). Own teacher presentation and feature modules. Coordinate any shared shell, assignment service or router changes with their maintainer.

| Proposed domain | Owns | Consumes |
| --- | --- | --- |
| `attendance` | Student register, teacher self-attendance submissions, Principal approval, audit history, corrections and summaries | Scoped roster, assignments, staff identity, timetable and placement dates |
| `homework` and `notices` | Academic drafts, audience references, publication and review | Verified school, permissions, sections and effective audience |
| `timetable` and `lessons` | Periods, substitutions, overlaps, lesson objectives and dates | Rooms, calendar, staff and subjects from setup |
| `assessment` | Exam schedules, grading versions, review, release and report cards | Assigned teaching, enrolment history and publication authority |
| `learning` and `online-exams` | Resources, evaluation, sessions, attempts, eligible access and deadlines | Student account binding, released content and authorised file handles |
| Teacher and student views | Assigned teacher home, student web and first Capacitor package | Shared shell, API client and own-loan summary |

Create a domain only when a workflow starts. Use `Backend/src/modules/<domain>` for routes, validation and service queries, `Frontend/src/features/<domain>` for screens and `Frontend/src/api/<domain>.api.js` for requests. Write MongoDB migrations in `Backend/src/db/migrations` and tests in the relevant workspace. Own `Frontend/capacitor.config.json` and `Frontend/android/` when mobile work begins.

Keep account creation, policy, school setup, guardian links, roster, promotion, library loans and certificates in their owning services. Use a shared transaction client for dependent checks and writes. Jointly review changes to shared modules and the migration order before merging.

## Contract between the two active workstreams

Agree these shapes before working in parallel. **Proposed** names below describe service boundaries. Only routes marked current exist. Translate legacy fields at the boundary and keep published response fields compatible.

| Provider | Consumer | Operation and result |
| --- | --- | --- |
| Core identity | All academic modules | Current `GET /api/v1/auth/me` resolves user, school and roles. Proposed policy checks use the server actor and action. Map `appUserId` to the account identity. Never derive authority from request fields. |
| Setup | Teaching | Current `GET /api/v1/teacher/workspace` and `GET /api/v1/teacher/assignments/check` supply assignments and access. Extend policy for effective dates and substitutions. Check writes within the transaction. |
| Student records | Teaching | Proposed `GET /api/v1/teacher/sections/:sectionId/roster?academicSessionId=…&date=YYYY-MM-DD` returns session, section and eligible entries with `studentId`, `enrolmentId`, `placementId`, display name and admission number. Return no guardian contacts. |
| Teaching | Setup policy | Proposed substitution lookup by school, staff, section, subject and interval. Teaching owns the schedule. Core policy combines it with grants and assignments. |
| Assessment | Student lifecycle | Proposed `getReleasedOutcome(actor, enrolmentId, sessionId)` returns released version, authorised summary and publication time. The lifecycle service alone executes promotion. |
| Library | Student web | Proposed `listOwnLoans(actor)` derives the student from the verified subject and returns only their loans and due dates. |

- Use the current spelling `enrolmentId` in proposed web contracts. Map any `enrollmentId` integration field explicitly to that same ID. Treat IDs as opaque, including database bigint strings.
- An eligible roster with no students returns 200 with an empty list. Return 401 for expiry, 403 for denied operations, 404 for hidden records, 400 for invalid values and 409 for stale revisions or conflicting operations. Follow the [shared error rules](Rules.md#3-handle-errors-at-the-boundary).
- Never join on a name. Use school, academic session, class and section together. Apply visibility before counting, paging or exporting. Preserve the original enrolment and placement for history.
- Contract fixtures cover two identical names, two schools, same section label in two sessions, an expired assignment, a transfer and a withdrawn student. Exercise each denial through the API.

## Academic data flow

```mermaid
flowchart LR
  Policy["Verified actor and effective assignment"] --> Register["Register"]
  Roster["Eligible placements"] --> Register
  Roster --> Work["Homework and assignments"]
  Roster --> Marks["Exam marks"]
  Marks --> Review["Authorised review"]
  Review --> Release["Released version"]
  Register --> Student["Scoped student web"]
  Work --> Student
  Release --> Student
  Release --> Outcome["Outcome for lifecycle service"]
```

The teacher Android client calls the same services. The student view resolves identity on the server. Each feature must enforce access even if its navigation entry is hidden.

## Paused dependencies

Reserve lifecycle events `StudentEnrolled`, `PlacementChanged`, `StudentWithdrawn` and `EnrollmentPromoted` with unique ID, school, session, stable record IDs and occurrence time. Academic publications will carry a version and audience reference. Durable delivery and consumers remain paused. Do not emit uncommitted changes.

Future finance owns `isAdmissionPaymentSatisfied(applicationId, schoolId)` and all ledger entries. Private file infrastructure owns upload authorisation, completion, scan status and download authorisation. Missing required proof blocks the affected action. Use synthetic fixtures for contract development only.
