# Permission inventory

**Status:** Phase 1 inventory, based on the current backend route guards and controller workflows.

**Purpose:** Establish the current authorization surface before replacing hard-coded role checks with dynamic permissions. This is an inventory of existing behaviour, not a new authorization policy. Where a route has both a role guard and deeper record checks, both are recorded.

## Reading the tables

- **Current roles** are the roles accepted by the route today. They are compatibility facts, not the proposed future role model.
- **Scope** is the record boundary that must be enforced by the service. A role check alone is not sufficient.
- **Sensitive** identifies data or actions that need separate permissions and audit events.
- **Approval** identifies a second decision or workflow state required before completion.
- **Audit** is the expected audit requirement for the final dynamic implementation. Existing audit coverage must be verified during migration.

## Cross-cutting rules

Every protected operation must establish the following before reading or writing data:

1. The authenticated account is active and belongs to the requested school.
2. The user has an effective role grant and permission for the action.
3. The requested session, class, section, subject, employee, student or guardian relationship is in scope.
4. Effective dates and status allow the operation.
5. Approval and separation-of-duties rules are satisfied.

The browser may hide unavailable navigation, but the API remains authoritative. `requireRole()` currently checks only role names; it does not replace these checks.

## Current route and workflow inventory

| Domain / route family | Observable work | Current roles | Scope that must be enforced | Sensitive | Approval | Audit |
|---|---|---|---|---|---|---|
| `auth` and `/auth/me` | Login, activation, recovery, session refresh and current identity | Authenticated identity; public actions are explicitly public | Own account and school account binding | Credentials, sessions, recovery tokens | Activation and recovery rules | Yes for activation, recovery and session revocation |
| `admin /users` | Create users, activate/deactivate users, grant/revoke roles | `admin`; some role changes also `principal` | Same school; target account must belong to the school | Identity, account status and access grants | Protect last admin and privileged grants | Yes |
| `admin /settings` | School profile and system configuration | `admin` | Own school | Configuration and provider settings | Policy-dependent | Yes |
| `admin /exports` | Export student, staff, attendance, fee and audit datasets | `admin` | Own school; filters must be applied before export | High, especially student and finance data | Optional export approval by school policy | Yes, including dataset and filters |
| `admin /communications` | Communication provider configuration and templates | `admin` | Own school | Provider credentials and recipient settings | Provider activation may require approval | Yes; never log secrets |
| `admin /security` | Password policy, session policy and forced logout | `admin` | Own school and its sessions | Security settings and session identifiers | No self-lockout / last-admin protections | Yes |
| `admin /role-permissions` | Configure the current fixed role permission matrix | `admin` | Own school; only configurable roles | Authorization policy | Must not grant authority beyond the editor's authority | Yes |
| `setup /sessions` | Create, activate and close academic sessions | `admin`, `principal`, `academic_coordinator` | Own school; session lifecycle | Academic history | Closing a session is an irreversible business milestone | Yes |
| `setup /classes`, `/sections`, `/subjects`, `/rooms` | Create and update academic structure | `admin`, `principal`, `academic_coordinator` (varies by resource) | Own school and session | Academic configuration | Deletion must protect linked history | Yes |
| `setup /staff-identities` | Create and update staff identities | `admin`, `principal`, `hr` | Own school; employee identity | Employee contact and HR data | Sensitive fields should require HR permission | Yes |
| `setup /teacher-assignments` | Assign teachers to classes, sections and subjects; view workload/history | Admin, Principal, Academic Coordinator; read access is broader | Own school, session, assignment dates | Staff workload and student access boundary | Assignment changes affect downstream access | Yes |
| `teacher /workspace`, `/roster` | Load teacher workspace and eligible student roster | `teacher`, `admin`, `principal` | Teacher assignment, section, subject, session and date | Student identity data | No | Yes for exceptional access and changes |
| `attendance /register` and `/drafts` | Read, draft and submit student attendance | `teacher` | Assigned section/subject and effective date; eligible enrolments only | Student attendance | Past-date correction may require explicit grant | Yes for submit and correction |
| `attendance /admin` | View, submit or correct management attendance; reports | `admin`, `principal` | Own school, session and date | Student and staff attendance | Correction and bulk actions may require approval | Yes |
| `attendance /teacher-self` | Submit own staff attendance | `teacher` | Own staff identity and school date | Employee attendance | Principal approval; self-approval forbidden | Yes |
| `attendance /principal` | Review, approve or reject teacher attendance | `principal` | Own school staff submissions | Employee attendance | Decision workflow | Yes |
| `attendance /permissions` | Grant temporary teacher attendance access | `admin`, `principal` | Own school, target teacher and selected assignment/date | Access grant | Time-limited grant required | Yes |
| `students /directory` | View student summaries and school records | `admin`, `principal`, `teacher`, `accounts`, `admissions`, `registrar`, `librarian` | Role-specific: school, assigned roster, or department | Student personal data | Sensitive fields should be separately permissioned | Yes for sensitive access and exports |
| `students /placement` | Move a student between placements | `principal` | Same school, valid enrolment and session | Student history | Principal decision; preserve historical placement | Yes |
| `students /withdraw`, `/transfer`, `/certificates` | Withdraw, transfer and issue records/certificates | Principal, Admissions or Registrar depending on operation | Student's school and valid enrolment history | Student record and official documents | Workflow-specific approval | Yes |
| `admissions /public` | Public intake, application and status lookup | Public with rate limits and scoped status access | Public application token; no staff data disclosure | Applicant and document data | No staff approval for submission | Yes for state transitions |
| `admissions /intakes`, `/inquiries` | Configure intake, review enquiries and applications | Principal, Admissions, Registrar (varies) | Own school and assigned intake | Applicant contacts and documents | Admission decision must be separate from intake | Yes |
| `admissions /documents` | View, update and download application documents | Principal, Admissions, Registrar | Application's school and permitted case | Protected documents | Document verification may be required | Yes, including download |
| `admissions /status` and enrolment actions | Recommend, approve, reject, waitlist and confirm enrolment | Principal, Admissions, Registrar (varies) | Application, school, session and section capacity | Applicant and student identity | Approval and payment prerequisites where configured | Yes |
| `assessment /teacher` | Create exam results, save marks drafts and submit marks | `teacher` | Assigned subject, class, section, exam and session | Student marks | Submit/review/release are distinct | Yes for mark changes and submission |
| `assessment /admin` | Configure exams, schemes, seating, result windows and releases | Principal, Examination Controller, Academic Coordinator (varies) | Own school and academic session | Exam data and marks | Review and publication must be separate | Yes |
| `assessment /student` | Read released results and exam information | Student identity | Own current or historical enrolment and released versions only | Student results | Release state is mandatory | Yes for release/read exceptions |
| `progression` | Recommend and execute promotion/retention | Teacher recommendation; Admin/Principal list and execute | Own school, source session, destination session and enrolment | Student academic history | Principal/Admin policy and capacity checks | Yes, including batch provenance |
| `timetable /admin` | Build, publish and change periods, lessons and substitutions | Principal, Academic Coordinator | Own school, session, rooms, staff and sections | Staff schedule | Conflict and substitution approval rules | Yes |
| `timetable /teacher` | Read and manage teacher-owned timetable, syllabus and lesson plans | `teacher` | Own assignments and effective dates | Teaching content | Publication may require review depending on policy | Yes for publication and changes |
| `publications /teacher` | Create academic content and review history | `teacher` | Assigned audience, class, subject and session | Student-facing content and attachments | Draft/publish separation | Yes |
| `publications /student` | Read, submit work and download permitted files | Student identity | Own enrolment and eligible audience | Student submissions | Deadline and attempt rules | Yes for submission and finalization |
| `fees /workspace`, `/students`, `/reports` | View fee workspaces, ledgers, dues, reports and receipts | Accounts, Principal, Admin | Own school and session; student fields depend on permission | Financial and student data | Reports may require audit/export permission | Yes for adjustments and exports |
| `fees /heads`, `/structures` | Configure fee heads and structures | Finance capability `configure`; role defaults currently Admin | Own school and session | Financial policy | Principal approval is currently represented by request workflow | Yes |
| `fees /assignments` | Assign class, student or structure fees | Finance capability `assign` | Own school, session and valid enrolment | Financial obligations | Policy-dependent | Yes |
| `fees /payments` | Collect fees and issue receipts | Finance capability `collect` | Selected student/enrolment and open financial session | Payments and receipts | No for collection; reconciliation required | Yes |
| `fees /clear-cheque` and bounce | Clear or bounce cheque payments | Finance capability `clear` | Own school and payment record | Payment status | Reconciliation and immutable history | Yes |
| `fees /requests` | Request, approve, reject and process concessions/refunds/cancellations | Accounts, Principal, Admin plus finance capabilities | Same school, session and target payment/obligation | High financial sensitivity | Requester cannot approve own request; refund approval and processing are separate | Yes |
| `fees /lock` and finance permissions | Lock financial session and delegate finance capabilities | Principal for lock; current finance permission editor varies | Own school and session | Financial closure and authorization | Lock is a controlled close operation | Yes |
| `expenses` | Create, submit, approve, reject, cancel and pay expenses | Accounts, Principal, Admin | Own school and expense record | Financial records and attachments | Submitter cannot approve own expense | Yes |
| `payroll /my-slips` | View own salary slips | Teacher-compatible roles | Own employee identity | Salary information | No | Yes for exceptional access |
| `payroll /slips` | View staff salary slips | Principal, Admin, HR | Own school and employee records | Highly sensitive salary and HR data | Future payroll preparation/approval/disbursement must be separate | Yes |
| `leave /teacher` | Create and manage own leave requests | Teacher | Own employee record | Employee leave | Principal/HR decision | Yes |
| `leave /management` | Review, approve, reject and update staff leave | Principal, HR | Own school and staff records | Employee data | Decision workflow; requester cannot approve own leave | Yes |
| `leave /student` | Create and cancel own student leave | Student identity | Own student/enrolment | Student absence information | Staff review where configured | Yes |
| `library /policy` and library routes | Configure library policy, catalogue, issue and return loans | Admin, Librarian, Registrar, Principal (varies) | Own school, copy inventory and borrower relationship | Student loan history | Last-copy and return constraints | Yes |
| `inventory` | Manage categories, items, suppliers, purchases, stock movements, assets and audits | Admin, Principal, Accounts, Teacher, Librarian (operation varies) | Own school and inventory records; requester's department where applicable | Asset and financial data | Issue/approval operations should be separated | Yes |
| `services /calendar` | Read and manage holidays, events and calendar | Many staff roles for read; Admin/Principal for writes | Own school and session | Low-to-medium sensitivity | Publishing policy may apply | Yes for changes |
| `services /announcements` | Create, publish and delete school notices | Admin, Principal; academic publication has teacher paths | School, staff, student, parent or class audience | Audience and communication data | Draft/publish and audience validation | Yes |
| `classTeacher` | Student quick view, remarks, parent messages and PTMs | Any role currently accepted as `teacher`; parent has separate read routes | Teacher's assigned class and linked parent/student records | Student behavioural data and parent communication | Publication/deletion policy | Yes |
| `storage` | Create metadata, presign and delete protected objects | Admin, Admissions, Registrar, Teacher | Object owner, workflow and school | Protected documents and submissions | Upload/scan prerequisites where enabled | Yes for access and deletion |
| `workspaceNotifications` | Read and mark staff notifications | Staff operational roles | Own school and own notification recipient | Potentially sensitive workflow summaries | No | Yes for security-sensitive notification types |
| `studentDashboard` | Own profile, dashboard, fees, receipts, results, materials, services, leaves and calendar | Student identity binding | Own student, enrolment and released records | Student, fee and learning data | Payment verification and leave workflow rules | Yes for payments and submissions |
| `parent` and parent portal | Linked-child messages, PTMs, attendance and fee views | Parent identity binding | Verified active child links only | Child data and financial information | Parent responses only; no direct mark edits | Yes for relationship/access changes |

## Current authorization inconsistencies to resolve

1. `requireRole()` is used as the primary policy in most routes, so a role name often grants an entire route family even when only one operation is needed.
2. `class_teacher` and `subject_teacher` are treated like roles in route and frontend checks, although their meaningful difference is an assignment.
3. The general role matrix in `adminControls.controller.js` contains broad permissions such as `manage_fees`, while finance uses a separate capability system (`collect`, `clear`, `refund`, `configure`, etc.). These systems can disagree.
4. The frontend navigation in `WorkspacePage.jsx` is role-driven and cannot accurately represent a custom combination such as Accountant + Payroll Operator.
5. Student directory and exam routes include broad role lists. Their controllers must continue to enforce field-level visibility, session scope, assignment scope and released-state checks after migration.
6. Admin and Principal permissions overlap in setup, admissions, attendance and finance. The inventory must be converted into distinct actions instead of preserving the overlap as implicit hierarchy.
7. HR currently has broad access to salary slips, while the requested small-school model needs separate payroll preparation, approval, disbursement and sensitive employee-record permissions.
8. Department restrictions in `departmentAccess.js` are deny-style limits attached to existing roles. They should become explicit grants/scopes with clear effective dates and audit history.

## First permission catalog to validate

This is the proposed starting catalog for the next design review. It must be checked against controller behaviour before implementation:

```text
identity.account.view
identity.account.manage
roles.create
roles.update
roles.assign
roles.revoke
roles.audit

school.settings.view
school.settings.manage
school.sessions.view
school.sessions.manage
school.structure.view
school.structure.manage

staff.view_basic
staff.view_sensitive
staff.manage
staff.assignments.manage

students.view_basic
students.view_sensitive
students.create
students.update
students.transfer
students.withdraw
students.certificates.issue

admissions.intake
admissions.review
admissions.documents.view
admissions.documents.manage
admissions.decide
admissions.enrol

attendance.view
attendance.mark
attendance.correct
attendance.review
attendance.approve
attendance.report

teaching.content.create
teaching.content.review
teaching.content.publish
teaching.content.evaluate

exams.configure
exams.marks.enter
exams.marks.review
exams.marks.reopen
exams.results.publish

progression.recommend
progression.approve
progression.execute

timetable.view
timetable.manage
timetable.publish
timetable.substitute

fees.view
fees.configure
fees.assign
fees.collect
fees.clear
fees.concession.request
fees.concession.approve
fees.refund.request
fees.refund.approve
fees.refund.process
fees.session.lock

expenses.create
expenses.submit
expenses.approve
expenses.pay

payroll.view_basic
payroll.view_sensitive
payroll.prepare
payroll.review
payroll.approve
payroll.disburse
payroll.view_own

leave.request_own
leave.review
leave.approve

library.catalogue
library.issue
library.return
inventory.view
inventory.manage
inventory.issue
inventory.approve

communications.create
communications.publish
communications.configure
reports.view
reports.export
audit.view
```

## Phase 1 completion criteria

- Every protected route family is represented above.
- Each write action has an actor, resource, action, scope, sensitivity, approval and audit decision.
- Broad role checks are marked as compatibility guards to be replaced, not copied into the dynamic model.
- Current clients can continue using legacy roles while the central policy resolver is introduced.
- The next phase can define migrations and API contracts without guessing which existing route behaviour must be preserved.

## Source files reviewed

- `Backend/src/middleware/requireRole.js`
- `Backend/src/middleware/departmentAccess.js`
- `Backend/src/controllers/adminControls.controller.js`
- `Backend/src/controllers/feePolicy.js`
- `Backend/src/models/RoleGrant.js`
- `Backend/src/routes/*.routes.js`
- `Frontend/src/features/workspace/pages/WorkspacePage.jsx`
- `SchoolERP-Roles-Flows-Team-Plan.md`
- `PRD.md`, `Architect.md`, `Design.md`, `Rules.md` and `Phases.md`
