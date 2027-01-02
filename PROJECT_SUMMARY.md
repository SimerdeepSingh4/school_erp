# School ERP — Project Summary & Architecture Guide

> Generated from the live codebase on `d:\school_erp`.  
> Note: Some historical documentation files reference PostgreSQL/Neon, while the **active runtime** uses **MongoDB + Mongoose** (`Backend/server.js` → `Backend/src/routes/mongoSlice1.js`).

---

## 1. High-Level Overview

**School ERP** is a full-stack, role-based school management platform structured as an **npm workspaces monorepo** (`Backend/` and `Frontend/`). It supports multi-role school operations — from admissions, attendance, timetables, exams, fees, payroll, and accounting to transport fleets, inventory, front office, infirmary, document/ID card design, and AI assistants.

### Monorepo Structure

```text
school_erp/
├── package.json              # Root npm workspaces runner (Backend, Frontend)
├── scripts/dev.mjs           # Starts backend, waits for /health, then starts Vite frontend
├── Backend/                  # Express 5 + MongoDB (Mongoose) API server
│   ├── server.js             # Entry point: migrations, listen, graceful shutdown
│   └── src/
│       ├── app.js            # Exports createMongoApp()
│       ├── config/           # env loading (config.js) & Mongo connection/tx/migrations (db.js)
│       ├── db/migrations/    # 27 versioned JS validator & index migrations (001–025)
│       ├── models/           # 66 Mongoose model files across all school domains
│       ├── policy/           # Central RBAC catalog (permissions.js, authorize.js)
│       ├── middleware/       # requestContext, requireRole, departmentAccess, rate limit
│       ├── routes/           # 33 mounted Express routers under /api/v1/*
│       ├── controllers/      # 42 domain controllers
│       ├── modules/exams/    # Exam rules, calendar sync, seating plan engine
│       ├── services/         # AI services (10 files), bulk import, communications
│       ├── integrations/     # Object storage adapter
│       └── utils/            # PDF generators, calendar utils, portal scoping
├── Frontend/                 # React 19 + Vite 8 + Tailwind CSS 4 web app
│   ├── vite.config.js        # Dev proxy (/api, /health, /ready -> backend) & @ alias
│   └── src/
│       ├── App.jsx           # Session gate, public routes, role-based portal routing
│       ├── api/              # 29 API client modules wrapping Backend endpoints
│       ├── auth/             # Frontend permission helpers
│       ├── components/       # AppShell, PageHeader, Calendar, ModalDialog, AIChatPanel, etc.
│       ├── features/         # 21 domain feature folders (pages, components, hooks)
│       ├── lib/              # utils.js (cn), pdfPrint.js
│       └── stores/           # Zustand workspaceStore.js
└── docs/                     # Design specs, migration notes, and permission inventory
```

---

## 2. How Development & Startup Work

Running `npm run dev` from the repository root executes `scripts/dev.mjs`:

1. Spawns `npm run dev:backend` (`nodemon server.js`).
2. `Backend/server.js`:
   - Loads environment files in priority order: `Backend/.env.local` → `Backend/.env` → `.env.local` → `.env`.
   - Connects to MongoDB via `connectMongo()` and executes pending migrations from `Backend/src/db/migrations/` (tracked in the `schema_migrations` collection).
   - Starts the Express 5 server on `PORT` (default `3000`).
3. `scripts/dev.mjs` polls `http://localhost:<PORT>/health` (up to 60s).
4. Once healthy, it spawns `npm run dev:frontend` (Vite dev server on `http://localhost:5173`).
5. Vite proxies `/api`, `/health`, and `/ready` to `http://127.0.0.1:<PORT>`. If the backend is offline, Vite returns a clean JSON `503 BACKEND_UNAVAILABLE` instead of flooding the console with proxy stack traces.
6. On `SIGINT` / `SIGTERM`, `Backend/server.js` gracefully closes the HTTP server and disconnects Mongoose with a 10-second safety timeout.

### Root Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start backend + wait for `/health` + start frontend |
| `npm run dev:backend` | Run backend with `nodemon` |
| `npm run dev:frontend` | Run Vite frontend dev server |
| `npm start` | Start production backend (`node server.js`) |
| `npm run build` | Build production frontend bundle (`Frontend/dist/`) |
| `npm run lint` | Run ESLint across both workspaces |
| `npm test` | Run workspace test suites (`node --test test/*.test.js`) |

---

## 3. Backend Architecture (`Backend/`)

### Core Stack

- **Runtime**: Node.js ESM (`"type": "module"`)
- **Framework**: Express `^5.3.0`
- **Database**: MongoDB via Mongoose `^9.13.6` + native MongoDB driver
- **Auth & Security**: JWT (`jose`, `jsonwebtoken`), `bcrypt`, `cookie-parser`, `cors`
- **AI**: LangChain (`@langchain/core`, `@langchain/openai`, `@langchain/google-genai`), OpenAI SDK (`openai`)
- **Payments**: Razorpay integration with raw-body webhook signature verification (`/api/v1/fees/webhooks/razorpay`)

### Database Layer (`Backend/src/config/db.js`)

- **Idempotent Connection**: `connectMongo()` reuses a single Mongoose connection pool (`maxPoolSize: 10`).
- **Readiness Probes**:
  - `GET /health` → lightweight liveness (`{ status: "ok" }`).
  - `GET /ready` → probes both MongoDB (`ping`) and object storage (`503` if either is unavailable).
- **Transactions**: `withMongoTransaction(fn)` wraps multi-document writes in a MongoDB replica-set transaction.
- **Monotonic String IDs**: `nextId()`, `nextIds()`, and `seedCounter()` maintain sequential string IDs in a `counters` collection.
- **Versioned Migrations**: `runMongoMigrations()` runs pending `.js` files in `Backend/src/db/migrations/` sorted by filename (`001` through `025`).

### Authentication & Dynamic RBAC

The authorization system lives in `Backend/src/policy/` and `Backend/src/middleware/`:

- **Token flow**: Access tokens (default `900s` TTL) + refresh tokens (default `14d` TTL). `createMongoRequireAuth()` supports both full actor context (`requireAuth`), identity-only routes (`identityAuth`), and school info enrichment (`includeSchool: true`).
- **17 Built-in Roles**:
  - Management & Oversight: `admin`, `principal`, `academic_coordinator`, `examination_controller`
  - Teaching: `teacher`, `class_teacher`, `subject_teacher`
  - Operations & Specialist: `admissions`, `registrar`, `accounts`, `hr`, `librarian`, `transport_manager`, `driver`, `conductor`
  - Portals: `student`, `parent`
- **Fine-Grained Permission Catalog (`POLICY_PERMISSION_CATALOG`)**: 60+ permission keys covering administration, structure, staff, students, admissions, attendance, leaves, teaching, discipline, exams, results, timetable, fees, finance, payroll, library, inventory, transport, front office, infirmary, AI, reports, and audit logs.
- **Dynamic Custom Roles**: Backed by `RoleDefinition`, `RolePermission`, `RoleScopeAssignment`, `SchoolAuthorizationPolicy`, `DepartmentActionLimit`, and `RoleChangeAudit`.
- **Legacy Compatibility**: `requireRole(...allowedRoles)` translates historical role lists into policy permission checks via `permissionsForRouteRoles()`, so custom roles with equivalent permissions seamlessly access the same routes.

### API Route Map (`Backend/src/routes/mongoSlice1.js`)

| Base Path | Router / Module | Domain |
| --- | --- | --- |
| `/api/v1/auth` | `auth.routes.js` | Sign-in, sign-out, token refresh, password recovery |
| `/api/v1/admin` | `admin.routes.js` | Settings, users, audit logs, exports, security, custom roles, principal overview |
| `/api/v1/invitations` | `invitations.routes.js` | Staff invitation & account activation |
| `/api/v1/storage` | `storage.routes.js` | Uploaded files & object storage |
| `/api/v1/setup` | `setup.routes.js` | Academic sessions, classes, sections, subjects, rooms, assignments |
| `/api/v1/admissions` | `admissions.routes.js` | Public & walk-in applications, intakes, review, documents, enrolment, CRM |
| `/api/v1/students` | `students.routes.js` | Student directory, records, certificates, conduct |
| `/api/v1/teacher` | `teacher.routes.js` | Teacher classes, dashboard, assignments |
| `/api/v1/class-teacher` | `classTeacher.routes.js` | My class students, parent communication |
| `/api/v1/parent` | `classTeacher.routes.js` & `parent.routes.js` | Parent portal, linked children, messages, PTM |
| `/api/v1/student` | `studentDashboard.routes.js` | Student portal overview, progress, calendar, notifications |
| `/api/v1/attendance` | `attendance.routes.js` | Student & staff attendance, corrections, reports, parent access links |
| `/api/v1/leaves` | `leave.routes.js` | Student & staff leave requests and approvals |
| `/api/v1/timetable` | `timetable.routes.js` | Bell periods, weekly builder, substitutions, syllabi, lesson plans |
| `/api/v1/assessment` | `assessment.routes.js` | Exams, date sheets, seating plans, marks entry, results & report cards |
| `/api/v1/progression` | `progression.routes.js` | Year-end promotion & released progression outcomes |
| `/api/v1/academics` | `publications.routes.js` & `services.routes.js` | Academic assignments, notices, submissions |
| `/api/v1/fees` | `fees.routes.js` | Fee heads, structures, ledgers, collection, receipts, cheques, Razorpay orders & webhooks |
| `/api/v1/expenses` | `expenses.routes.js` | School expenses & approvals |
| `/api/v1/scholarships` | `scholarships.routes.js` | Scholarship tiers & student awards |
| `/api/v1/accounting` | `accounting.routes.js` | Accounting & reconciliation |
| `/api/v1/payroll` | `payroll.routes.js` | Payroll batch runs & salary slip PDFs |
| `/api/v1/hr` | `hr.routes.js` | HR lifecycle & shifts |
| `/api/v1/inventory` | `inventory.routes.js` | Inventory & asset management |
| `/api/v1/transport` | `transport.routes.js` | Buses/vehicles, routes, stops, allocations, compliance docs, fuel, maintenance, incidents |
| `/api/v1/front-office` | `frontOffice.routes.js` | Visitors, gate passes, complaints/helpdesk |
| `/api/v1/infirmary` | `infirmary.routes.js` | Student health profiles, vaccinations, nurse visits |
| `/api/v1/document-templates` | `documentTemplates.routes.js` | Custom document & ID card templates |
| `/api/v1/operations` | `operations.routes.js` | Calendar events, announcements, PTMs, substitutions |
| `/api/v1/services` / `/student-services` / `/academic` | `services.routes.js` | Library & shared academic services |
| `/api/v1/ai` | `ai.routes.js` | AI chat, database-backed answers, usage tracking, permissions |
| `/api/v1/workspace-notifications` | `workspaceNotifications.routes.js` | In-app notifications & read state |

### AI Subsystem (`Backend/src/services/ai/`)

Supports **OpenAI** (`gpt-4o-mini` default) and **Google Gemini** (`gemini-3.5-flash-lite` default), controlled by `AI_PROVIDER`, `AI_ENABLED`, `AI_MONTHLY_LIMIT`, and per-minute rate limits (`AI_MAX_REQUESTS_PER_MINUTE`, `AI_AGGREGATOR_MAX_REQUESTS_PER_MINUTE`).

Modules include:
- `aiProvider.js` — provider selection & LangChain client factory
- `aiPermissionService.js` — ensures AI responses respect caller role & scope
- `aiContextService.js` & `aiDatabaseAnswerService.js` — builds grounded school data context from MongoDB
- `aiConversationService.js` — persists conversations
- `aiUsageService.js` — enforces monthly & per-minute quotas
- `aiPromptService.js` & `schoolContentTemplates.js` — structured prompts & templates

### Automated Tests (`Backend/test/`)

28 `node --test` suites cover foundation/migrations, slices 1–5, phase 5 cutover, phase 6 auth, dynamic RBAC/authorization, attendance + approved leaves, exams/seating/calendar sync, timetable substitutions, fee rules/controls/workflows, expenses, inventory, payroll, transport, parent portal scoping, and AI routes/database answers.

---

## 4. Frontend Architecture (`Frontend/`)

### Core Stack

- **Framework**: React `^19.3.1` with Vite `^8.4.0`
- **Routing**: React Router `^7.18.8`
- **Styling**: Tailwind CSS `^4.3.5`, `tw-animate-css`, `@base-ui/react`, `shadcn`, `lucide-react`, `@fontsource/source-sans-3`
- **State & Data**: TanStack React Query (`@tanstack/react-query`), Zustand (`workspaceStore.js`), Redux, Axios
- **Rich UI**: `react-day-picker` + `date-fns` (`Calendar`), `konva` + `react-konva` (Document & ID Designer canvas), `zod` (form validation)

### Entry & Role-Based Routing (`Frontend/src/App.jsx`)

Public routes:
- `/activate` — staff/account activation (`ActivationPage`)
- `/admission` — public online admission application (`PublicAdmissionPage`)
- `/forgot-password` & `/reset-password` — password recovery flow

Authenticated routing (via `useAuthSession()`):
- Single-role **`student`** → `StudentDashboard`
- Single-role **`parent`** → `ParentPortalPage`
- Single-role **`driver`** → `DriverPortal`
- Single-role **`conductor`** → `ConductorPortal`
- **All other / multi-role users** → `WorkspacePage` wrapped in `AppShell`

### Workspace Shell (`AppShell.jsx` & `WorkspacePage.jsx`)

- **`AppShell.jsx`**:
  - Collapsible desktop sidebar (`268px` ↔ `78px`) with floating edge toggle, smooth CSS Grid accordion submenus, icon tile hover effects, collapsed floating tooltips, and user footer card with live status dot.
  - Responsive mobile bottom bar + slide-over drawer with backdrop blur, body scroll lock, and `Escape` dismissal.
  - Top bar with breadcrumb, global `Ctrl+K` workspace search modal, session selector, `NotificationCenter`, `QuickCreate` menu, and `AccountMenu`.
  - Floating bottom-right `SchoolAssistant` chat drawer for admins and principals.
- **`PageHeader.jsx`**: Shared page header defaulting to the compact plain layout (`variant="plain"`), with `variant="banner"` available for dashboard overview pages.
- **`WorkspacePage.jsx`**: Central page registry (`pages`), permission mapping (`pagePermissions`), sidebar grouping (`sections`), and active-session state.

### Feature Modules (`Frontend/src/features/`)

| Folder | Key Capabilities |
| --- | --- |
| `auth/` | Login showcase, login form, session checking, activation, password recovery |
| `workspace/` | `AdminOverview`, `PrincipalOverview` (two-card hero, `<Calendar>` popover, live `Mark` undo preview, Fee Defaulters modal, AI drawer), `TeacherDashboard`, `StaffDirectory`, `SchoolSettings`, `AuditHistoryPage`, `AdminCustomRolesPanel`, `AdminAuthorizationPolicyPanel`, `AdminSecurityPanel`, `AdminExportsPanel`, `AdminCommunicationsPanel` |
| `school-setup/` | Sessions, classes, sections, subjects, rooms, teacher assignments, grade presets |
| `admissions/` | Master-detail admissions queue, walk-in modal, document checklist, inquiries CRM, seat availability & waitlist, public form |
| `students/` | Student directory, management, overview, progress, calendar, profile, notifications, library/services |
| `attendance/` | Student & teacher attendance marking, admin overrides, reports, parent access links |
| `leaves/` | Student, teacher, and HR leave submission & review |
| `timetable/` | Weekly timetable builder, bell periods, teacher substitutions |
| `academics/` | Assignments, academic notices, submissions |
| `assessment/` | Exams, date sheets, seating plans, marks entry, results & report cards |
| `class-teacher/` | Class student roster, quick-view drawer, parent communication |
| `parent/` | Family summary, parent fees, parent portal context |
| `fees/` | Fee structures, student ledgers, collection & receipts, amount-in-words, cheque/online verification, outstanding dues, settings |
| `finance/` | Expenses & details drawer, scholarships, accounting & reconciliation |
| `payroll/` | Payroll batch runs, salary slips & PDF preview |
| `hr/` | HR lifecycle & shifts |
| `transport/` | Fleet, routes, stops, fuel, maintenance, expenses, requests, safety/incidents, Driver & Conductor portals |
| `inventory/` | Inventory & asset tracking |
| `front-office/` | Visitors, gate passes, complaints/helpdesk |
| `infirmary/` | Health profiles & nurse visits |
| `documents/` | Konva-based Document & ID Card Designer with presets & live preview |
| `operations/` | School calendar, announcements marquee, substitutions, PTM management |
| `ai/` | AI Intelligence chat & insights page |

---

## 5. End-to-End Request Flow

```mermaid
flowchart LR
  UI["React Feature Page"] --> API["Frontend/src/api/*.api.js"]
  API --> Proxy["Vite Proxy (/api -> :3000)"]
  Proxy --> MW["requestContext + CORS + JSON"]
  MW --> Auth["requireAuth / identityAuth"]
  Auth --> RBAC["requireRole / requireAnyPermission"]
  RBAC --> Ctrl["Domain Controller"]
  Ctrl --> DB["MongoDB (Mongoose + Transactions)"]
  Ctrl --> Ext["Object Storage / Razorpay / OpenAI or Gemini"]
  DB --> Res["JSON / PDF / CSV Response"]
  Res --> UI
```

---

## 6. Key Environment Variables (Names Only)

Configured in `Backend/.env` (or `.env.local` / repo root):
- **Core**: `PORT`, `NODE_ENV`, `CORS_ORIGIN`
- **Database**: `MONGODB_URI` (or `MONGO_URI`), `MONGODB_DB_NAME`
- **Auth**: `JWT_SECRET`, `ERP_AUTH_ISSUER`, `ERP_AUTH_AUDIENCE`, `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_DAYS`, `BCRYPT_COST`
- **Payments**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **AI**: `AI_ENABLED`, `AI_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_MONTHLY_LIMIT`, `AI_MAX_REQUESTS_PER_MINUTE`, `AI_AGGREGATOR_MAX_REQUESTS_PER_MINUTE`, `AI_REQUEST_TIMEOUT_MS`
- **Frontend (optional)**: `VITE_BACKEND_PORT`, `VITE_API_PROXY_TARGET`
