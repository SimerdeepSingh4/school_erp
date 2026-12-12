# School ERP

Full-stack School ERP built with a React + Vite frontend (`Frontend/`), an Express API (`Backend/`), Neon Lakebase Postgres, and Neon Object Storage.

## Requirements

- **Node.js**: `>= 22.17.1` (`>= 22.20.0` required only if running `neon skills` directly)
- **npm**: `>= 11.1.0` (workspaces enabled with a single root `package-lock.json`)
- **Neon project**: Provisioned and linked via `neon.ts` and `.neon`

## Workspace structure

- `Backend/` — Node.js + Express API, `pg` pool/transactions, SQL migrations (`Backend/migrations/`), Neon Object Storage integration (`files-sdk/neon`), and integration tests (`Backend/test/`).
- `Frontend/` — React 19 + Vite + Tailwind CSS + shadcn/ui JavaScript client styled with tokens from `Design.md`.
- `neon.ts` — Neon infrastructure-as-code configuration (Lakebase Postgres + private `uploads` Object Storage bucket).

## Setup

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

   For clean CI/reproducible installs:

   ```bash
   npm ci
   ```

2. Configure environment variables:
   - `Backend/.env` holds local server settings such as `PORT=3000`.
   - Root `.env.local` can be populated by Neon (`neon env pull`) with the database, storage and Neon Auth settings for the linked branch.
   - The frontend needs the Neon Auth base URL. Set `VITE_NEON_AUTH_URL` in `Frontend/.env.local` or the root `.env.local`, or set `NEON_AUTH_BASE_URL` in the root or `Backend/.env`. Use the Auth base URL for the same Neon branch as the backend, including its `/neondb/auth` path. This URL is public client configuration; do not put database credentials or storage keys in frontend environment files.
   - Restart the frontend dev server after changing environment files. Rebuild the frontend after changing the URL for a production build.
   - See `Backend/.env.example` for the full list of expected variable names. Never commit `.env` or `.env.local`.

3. Apply database migrations (uses `DATABASE_URL_UNPOOLED` via `Backend/src/db/migrate.js`):

   ```bash
   npm run migrate
   ```

   Migration files run in filename order. `004_teacher.sql` owns staff identities
   and teacher assignments. `005_school.sql` adds session-aware sections,
   section capacity and per-session class subject lists. `006_academic_lifecycle.sql`
   adds session lifecycle status/history. `007_setup_workflows.sql` adds
   scheduled activation, section naming formats, and reusable subject presets.
   `008_setup_delete_operations.sql` installs the audited deletion functions.
   `009_section_planning.sql` adds the school section capacity default and per-section planning counts.

## Running the app

- Start both the API and frontend dev servers together:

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
  - `GET /ready` — Probes Neon Lakebase Postgres (`SELECT 1`) and Neon Object Storage (`uploads` bucket); returns `200` when both succeed or `503` when unavailable.

## Academic setup API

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

Section capacity summaries expose `enrollmentStatus` and return `null` enrollment
counts until the student-enrollment module provides authoritative counts. The API
does not invent seat availability from a missing student table.

## Verification

Run the standard root checks:

```bash
npm run lint
npm test
npm run build
```

- `npm run lint` — Runs ESLint across both `Backend/` and `Frontend/`.
- `npm test` — Runs `Backend/test/neon.integration.test.js` (`node --test`), applying migrations and verifying `/health`, `/ready`, Postgres writes/reads, and Neon Object Storage upload/presigned URL/download/delete end-to-end.
- `npm run build` — Builds the production Vite bundle in `Frontend/dist/`.

CI is configured in `.github/workflows/ci.yml` (runs `npm ci`, `npm run lint`, `npm run build`, and `npm test` when Neon repository secrets are configured).

## Reference docs

- [PRD.md](PRD.md) — Product scope and technology decisions
- [Phases.md](Phases.md) — Phased implementation plan
- [Architect.md](Architect.md) — Application architecture and module boundaries
- [Design.md](Design.md) — UI visual tokens and interaction rules
- [Rules.md](Rules.md) — Engineering and verification standards
