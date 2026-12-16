# School ERP · Person B · Teaching and learning

Full-stack School ERP built with a React + Vite frontend (`Frontend/`), an Express API (`Backend/`), MongoDB with Mongoose, and MongoDB GridFS.

[Requirements](PRD.md) · [Milestones](Phases.md) · [Architecture](Architect.md) · [System design](SystemDesign.md) · [Interface](Design.md) · [Engineering rules](Rules.md)

**Current assignment.** Deliver the teacher and student workflows end to end. The original finance, parent and business operations portfolio is on hold. Start with [milestone 0](Phases.md#milestone-0--verify-the-baseline) and the [verification findings](SystemDesign.md#verification-findings).

1. Run the checks below and inspect [My classes](Frontend/src/features/school-setup/TeacherClassesPage.jsx) and the [teacher routes](Backend/src/modules/teacher/teacher.routes.js).
2. Agree on the assignment and roster response with the core maintainer. Use synthetic fixtures for planning while enrolment is being completed.
3. Deliver one assigned-section register from SQL to UI, including a denied class, an unmarked student, a correction and an interrupted save. Continue to homework, results and student learning after the corresponding gates pass.

## Requirements and setup

Use Node.js 22.17.1 or later, npm workspaces and a MongoDB replica set. Run `npm ci` at the repository root. Set `PORT`, `MONGODB_URI` and a random server-only `JWT_SECRET` in `Backend/.env`. Optionally set `MONGODB_DB_NAME` and `CORS_ORIGIN`. Express uses bcrypt and JWTs for identity and GridFS for private files.

## Running the app

- Start both the API and frontend dev servers together from the repository root. Running the same command inside `Frontend/` starts only Vite.

  ```bash
  npm run dev
  ```

- Start the API server (`Backend/server.js`):

  ```bash
  npm start
  ```

- Start the API in watch mode:

  ```bash
  npm run dev:backend
  ```

- Start the frontend dev server:

  ```bash
  npm run dev:frontend
  ```

- Health and readiness endpoints:
  - `GET /health` — HTTP liveness (`200 { "status": "ok" }`)
  - `GET /ready` — Checks MongoDB connectivity and GridFS readiness.

## Legacy academic setup API

These contracts are the baseline for the MongoDB port. The MongoDB setup router currently implements a subset.

The Phase 3 setup routes are mounted at `/api/v1/setup` and require an authenticated
`admin` role. They create and update:

- Academic sessions (`/sessions`, including `/sessions/current` and
  `/sessions/:sessionId/current`)
- Classes and sections (`/classes`, `/classes/:classId/sections`, `/sections`)
- Subjects and rooms (`/subjects`, `/rooms`)
- Staff identities (`/staff-identities`)
- Teacher assignments (`/teacher-assignments`)

The signed-in **School setup** screen reads these records from `GET /workspace`.

- `POST /sessions` accepts `activateOnStart: true` for date-managed sessions.
  The API resolves the current session from the school calendar in
  `Asia/Kolkata`, including both boundary dates. If scheduled sessions overlap,
  the latest start date takes precedence.
- `POST /class-setup` takes a `classes` array. Provide a class `name` and `code`
  for a new class or `classId` for an existing one. An optional `sections`
  array needs the top-level `academicSessionId`. Every section takes `name`,
  `code` and optional `capacity`, `namingFormat`, and `plannedStudentCount`.
  Planned students must fit within the section capacity. An optional
  `defaultSectionCapacity` sets the school default, which starts at 60.
  The batch commits together.
- `DELETE /classes/:classId` and `DELETE /sections/:sectionId` return `204`
  for an unused record. Linked records and sections in closed sessions are
  protected and return `409`.
- When the backend runs through `npm run dev` or `npm run dev:backend` in
  development mode, **Clear setup data** uses `DELETE /development/workspace`.
  It clears academic sessions, classes, sections, subjects, presets, rooms,
  staff records, and teacher assignments for the signed-in admin's school in
  one transaction, then returns `204`. It preserves the school, its accounts,
  roles, and audit trail.
- `POST /rooms/bulk` saves a `rooms` array in one operation. Each room has a
  `name`, `code`, and optional `capacity` and `location`.
- `POST /subject-presets` and `PATCH /subject-presets/:presetId` take a `name`
  and `subjectIds`. `POST /subject-presets/starter` creates the Common subjects
  preset and any missing catalog entries. The class subject endpoint saves a
  class's list independently for its academic session.
- Staff creation links an existing school account by `appUserId`, requires an
  `employeeCode`, and can grant additional `roles` in the same transaction.

Setup records are always scoped to the signed-in user's school. In standard
operation, use `PATCH /teacher-assignments/:assignmentId` to deactivate an
assignment and retain its history.

The teacher routes at `/api/v1/teacher` require the `teacher` role:

- `GET /workspace` provides the sessions and assignments shown in **My classes**.
- `GET /assignments` lists assignments for the current or requested session.
- `GET /assignments/check` checks class, section and optional subject access.
- `GET /classes/:classId/sections/:sectionId/access` checks assignment access.

The server resolves the teacher's staff identity and school scope. A teacher cannot
use a valid identifier from another school or an unassigned class.

Additional admin setup APIs:

- `PATCH /api/v1/setup/sessions/:sessionId/activate`
- `PATCH /api/v1/setup/sessions/:sessionId/close`
- `GET /api/v1/setup/sessions/:sessionId/history`
- `GET /api/v1/setup/sections/capacity-summary`
- `GET /api/v1/setup/sections/available-seats`
- `GET /api/v1/setup/sections/:sectionId/capacity`
- `PATCH /api/v1/setup/sections/:sectionId/capacity`
- `POST /api/v1/setup/teacher-assignments/bulk`
- `GET /api/v1/setup/teacher-assignments/history`
- `GET /api/v1/setup/teacher-assignments/:assignmentId/history`
- `GET /api/v1/setup/teacher-assignments/workload`
- `GET /api/v1/setup/audit-events`
- `GET /api/v1/setup/audit-events/:auditId`
- `GET /api/v1/setup/audit-events/records/:targetType/:targetId`

Section capacity summaries count open student placements, including future session reservations.
The available seat count is null when no capacity is set. See the [management feature guide](docs/admin-panel-gaps.md) for the admissions, directory, roster, library and progression workflows.

## Student dashboard

Students open `/student` after activating a registrar-issued student invitation at `/activate`. The staff and student workspaces use separate profile endpoints. The dashboard resolves the signed-in subject to an activated student and a current placement on each read.

`GET /api/v1/student/dashboard` supplies the student's ten latest saved register days, the next seven days of section periods and the ten latest student-visible school notices for the current session. Apply migration 023 before using student notices. In Operations, choose **School notice for students and staff** to publish on the selected school date.

The assessment integration supplies the `results` field. Until the teacher assessment module is merged it is `null`. Once connected, return an array of student-visible releases with string fields `id`, `title` and `summary`, or an empty array when there are no releases. Resolve eligibility and publication on the server.

Legacy PostgreSQL integration suites expect an isolated database already initialized with the schema from revision `bc3e299`. MongoDB applies its six existing migrations under their original filenames, preserving the applied-migration history.

## Verification

Run the standard root checks:

```bash
npm run lint
npm test
npm run build
```

- `npm run lint` — Runs ESLint across both `Backend/` and `Frontend/`.
- `npm test` — Runs both workspace suites. Use an isolated test database and bucket. Backend tests apply migrations and exercise Neon, authentication, administration and academic setup. Use `npm test --workspace=frontend` for the frontend tests alone.
- `npm run build` — Builds the production Vite bundle in `Frontend/dist/`.

CI is configured in `.github/workflows/ci.yml` (runs `npm ci`, `npm run lint`, `npm run build`, and `npm test` when Neon repository secrets are configured).

## Reference docs

- [SystemDesign.md](SystemDesign.md) — Implementation status, diagrams, workflow contracts, release risks and verification
- [PRD.md](PRD.md) — Product scope and technology decisions
- [Phases.md](Phases.md) — Phased implementation plan
- [Architect.md](Architect.md) — Application architecture and module boundaries
- [Design.md](Design.md) — UI visual tokens and interaction rules
- [Rules.md](Rules.md) — Engineering and verification standards
