# School ERP application architecture

Design proposal · Companion to [PRD.md](PRD.md), [Phases.md](Phases.md) and [Rules.md](Rules.md)

## Application shape

Build one Express API with domain modules and one PostgreSQL database on Neon. The React web application and Capacitor Android application call the same API. This gives admissions, attendance and fees a common student identity and lets one database transaction cover related writes. Use JavaScript for application code and tests, and JSX for React components.

| Component | Responsibility |
|---|---|
| React + Vite web client | Role-based navigation, forms and reports. Use Tailwind CSS and shadcn/ui configured for JavaScript. |
| Capacitor Android client | Package the mobile React views. Parents view attendance, homework, dues, receipts and notices. Teachers mark attendance, assign homework and read notices. |
| Node.js + Express API | Authenticate requests, validate input, enforce school and record access, execute domain rules and return responses. Keep database and provider credentials here or in the worker environment. |
| Neon PostgreSQL | Store school records, permissions, financial transactions, audit events and delivery jobs. Prisma is the proposed ORM. Select its connection driver after confirming the hosting runtime. |
| Private object storage | Hold documents, certificates, videos and submissions. Keep owner, audience, object key and publication status in PostgreSQL. The API authorises private downloads. |
| Background worker | Process due reminders, provider deliveries and retries outside interactive requests. It can share the API codebase and run separately when integrations arrive. |

## Repository structure

Keep the existing `Backend/` and `Frontend/` directories. In Phase 1, register both in a private root npm workspace and consolidate the scaffold lockfiles into one root `package-lock.json`. The tree shows where files belong as features ship. Create each feature folder when it has an implementation. [npm workspaces](https://docs.npmjs.com/cli/v11/using-npm/workspaces/)

```text
school-erp/
  AGENTS.md                            # Entry point for coding agents
  README.md                            # Setup and working commands, added in Phase 1
  package.json                         # Workspaces and shared commands
  package-lock.json
  .gitignore                           # Local env files, dependencies and build output
  Backend/
    package.json
    .env.example                       # Variable names and safe example values
    server.js                          # Start the HTTP listener and shut it down
    src/
      app.js                           # Assemble Express middleware and routes
      config/config.js                 # Load and validate server configuration
      db/client.js                     # Shared database connection
      middleware/                      # Request IDs, session resolution and HTTP errors
      modules/                         # Modules own routes, validation and domain rules
        admissions/
        students/
        attendance/
        fees/
      integrations/                    # Provider adapters as integrations arrive
      jobs/                            # Background processing when needed
    test/                              # HTTP integration tests and synthetic fixtures
  Frontend/
    package.json
    index.html
    vite.config.js
    src/
      main.jsx                         # React entry point
      App.jsx                          # Top-level routes and layout
      index.css                        # Tailwind and shared design tokens
      api/client.js                    # HTTP requests and session expiry handling
      components/ui/                   # Shared JavaScript shadcn/ui primitives
      features/                        # Screens grouped by school workflow
    capacitor.config.json              # First Android phase
    android/                           # Native wrapper once Capacitor is added
```

### Backend module boundaries

- `server.js` loads configuration, wires dependencies and manages the process. `app.js` assembles and exports the Express app without starting a listener at import time. Tests can start it with test dependencies on an ephemeral port.
- Start a domain with a route file such as `modules/admissions/admissions.routes.js`. Keep route handlers focused on request and response handling. Extract validation or queries into files in the same module when their size or reuse warrants it.
- Put rules used by multiple entry points in a domain service. For example, manual payments and gateway confirmations can both call the fee service that posts a collection. Services accept validated data and caller scope. They return domain results or errors for the HTTP layer to translate.
- Keep queries in the owning module and provider details in `integrations/`. When one domain needs an operation owned by another, call that module's public service. Share middleware only for concerns used across routes, such as resolving sessions or formatting errors.

### HTTP contract

- Use `/api/v1` for product routes. Use plural resource paths such as `GET /api/v1/students/:studentId`. Validate route parameters, query values and request bodies. Return the fields the caller is authorised to see.
- Apply the response codes and shared error envelope in [Rules.md](Rules.md#3-handle-errors-at-the-boundary). Document a changed endpoint's inputs, permissions and response when you introduce it. Keep existing response fields compatible with shipped web and Android clients.
- Give growing lists a bounded page size and a deterministic sort. Apply record scope and filters before paging or counting. Use `YYYY-MM-DD` for school-local calendar dates and ISO 8601 in UTC for event timestamps.

## How users move through the app

| User | Entry and actions | Result |
|---|---|---|
| Administrator | Sign in, select the academic session, create a section and assign its teacher. | Admissions and teacher views use the same section and assignment. |
| Admissions clerk | Review an application, approve it, select the class and link the guardian. | One enrolment appears on the class roster. A retried approval resolves to that enrolment. |
| Teacher | Open an assigned class, mark attendance or publish homework. | The API checks the assignment. The linked parent can see the saved mark or published work after refresh. |
| Accounts clerk | Find the student, select an invoice, record a collection and open its receipt. | A ₹2,000 collection on a ₹5,000 invoice leaves ₹3,000 due in both accounts and parent views. |
| Parent | Sign in, select a linked child, then open attendance, homework, dues, receipts or notices. | Every child-specific query checks the guardian relationship. Changing children clears the previous child's data while the next view loads. |

The first Android release exposes the parent and teacher workflows through the same React views and API. Teachers mark attendance, assign homework and read notices. Administrative work stays on the web.

## Application boundaries

```mermaid
flowchart TD
    Web["React web app"] --> API["Express API"]
    Mobile["Capacitor Android app"] --> API
    API --> DB["Neon PostgreSQL"]
    API --> Files["Private file storage"]
    Gateway["Payment gateway"] -->|Verified callback| API
    Worker["Delivery worker"] -->|Claim pending jobs| DB
    Worker --> Channels["WhatsApp and SMS providers"]
```

A typical read starts when React requests a record. Express resolves the signed-in user, checks the requested school and record scope, and queries PostgreSQL. The client handles loading, empty, error and success states. For a write, the API also validates input and commits related changes together before confirming success. The database holds authoritative school records. Android and browser storage may hold temporary interface state.

## Domain ownership

| Domain | Owns |
|---|---|
| Administration and identity | Accounts, scoped role grants, academic sessions, classes, sections, subjects, staff assignments and audit history. |
| Admissions and students | Applications, transitions, student profiles, guardian relationships and session-specific enrolments. |
| Teaching and assessment | Attendance, timetable periods, lesson plans, homework, assessed submissions, study materials, live classes, exam schedules, attempts and published results. |
| Finance | Charges, invoices, collections, allocations, receipts, donations, expenses and gateway reconciliation. |
| Employees and campus | HR records, payroll, performance, transport allocations, library copies and loans, hostel rooms, visitors and stock movements. |
| Content and communications | Document metadata, certificates, public CMS content, internal notices, parent suggestions, delivery jobs and provider status. |

Parent and teacher panels are views over these domains. For example, the parent balance comes from the same invoice allocations the accounts clerk sees. Public CMS publication requires an explicit public audience.

## Core records and consistency

- A student profile persists across years. An enrolment links that student to an academic session and section. Attendance and results reference the applicable enrolment so promotion preserves history.
- A guardian can link to multiple students, and a student can link to multiple guardians. Teacher access derives from active class or subject assignments. An account role alone cannot establish access to a particular child.
- Approving an application creates the student or links an existing one according to the school's matching policy. Commit the transition and enrolment together. A unique application conversion reference makes retries safe.
- Define attendance uniqueness using enrolment, date and the school's attendance unit. Confirm daily versus per-period marking before the migration. Record the previous value and author when staff correct an entry.
- Store money using exact decimal values or integer minor units. A collection can cover multiple charges. Commit allocations and receipt issuance together. Enforce unique provider payment references and reject allocations exceeding the amount received.
- Assign ownership scope to each school record. Decide single school, multi-branch or independent schools before finalising keys, uniqueness constraints and permission checks. For a deployment serving independent schools, test that a user in one school cannot read or mutate another school's records even when given a valid identifier.

### Database changes

Choose one migration workflow in Phase 1. Use `Backend/prisma/schema.prisma` and `Backend/prisma/migrations/` if Prisma is selected, or `Backend/migrations/` for a versioned SQL migration workflow. Keep migrations under version control and apply them with an explicit command. Correct a migration already applied to a shared database with a new migration.

Use database constraints for invariants such as required relationships and unique receipts. Use parameterised queries when writing SQL. When a workflow spans several writes, use one transaction and run all its queries on the same database connection. Check business-critical concurrency cases against PostgreSQL.

Verify migrations on an empty test database and, for an upgrade, on a database with representative data from the previous schema. Plan schema changes so the running API can tolerate the rollout. For a data rewrite, document the recovery steps and verify them against an isolated copy before release.

## Example request paths

**Attendance.** A teacher selects a roster and date. The API checks the teacher's assignment, enrolment and session before recording the mark and audit entry. A parent requests the child's attendance through a separate guardian-authorised read. Refreshing on Android or web retrieves the same stored entry.

**Online payment.** The API creates a payment request for an invoice or donation. The gateway reports the outcome to a server endpoint. Verify the provider signature, amount, currency and reference, then record the confirmed payment once. The parent sees the receipt after the transaction commits. Duplicate callbacks return the recorded outcome.

**Notices and reminders.** Save publication and pending delivery jobs together. A worker resolves intended recipients, rechecks the outstanding balance for fee reminders, and records attempts and delivery outcomes. Deduplicate jobs by event, recipient and channel. Select retry limits and provider-specific handling when the provider is chosen.

## Deployment and verification

Serve the compiled Vite client over HTTPS and deploy the API to a Node-compatible host. Use separate database credentials and databases or branches for development, tests and production. Keep privileged values on the server. In Phase 1, follow the saved Neon setup instructions and prove the running API can write and read back a synthetic record.

Use `GET /health` for HTTP process liveness and `GET /ready` to check that the service can handle database-backed traffic. Give the database probe a timeout and return `503` with a generic response when readiness fails. On shutdown, stop accepting traffic, allow in-flight requests a bounded time to finish and close the database pool. [Express health checks and graceful shutdown](https://expressjs.com/en/advanced/healthcheck-graceful-shutdown/)

Before a pilot, test permission boundaries, admission retries, attendance corrections, partial payments, duplicate callbacks, session rollover and Android/web parity. Restore a backup in an isolated environment and verify representative enrolments and balances.

## Open decisions

Confirm the school ownership model, authentication and account recovery, API host, attendance unit, academic and finance policies, object storage, messaging, payment and live-class providers. Live bus tracking also needs a location source. Student and admin Android workflows fall outside the first mobile release.
