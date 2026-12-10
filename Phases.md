# School ERP implementation phases

**Status** · The React and Express scaffolds are in place. Phase 1 verification and later phases are pending.

**First web milestone · Phases 1–7.** An administrator sets up a class, admissions enrols a child, the teacher marks attendance and publishes homework, accounts records a partial fee payment, and a linked guardian sees the correct records.

**First Android milestone · Phase 8.** Reuse those verified web workflows through Capacitor for parents and teachers. Admin work stays on the web.

## How to use this plan

Work on one numbered phase at a time. For a phase with several workflows, start with one workflow and its acceptance check. Start a data-backed workflow with its record ownership and API contract, then implement the migration, API and checks before connecting its UI. Use synthetic records and report the actual commands, outcomes and outstanding checks before marking the phase complete. [PRD.md](PRD.md) · [Architect.md](Architect.md) · [Rules.md](Rules.md) · [Design.md](Design.md)

The numbers give a suggested sequence. The dependency line identifies what actually has to exist. For example, online payments can start after the fee ledger without waiting for online exams. Confirm school-specific policies and providers when their phase begins.

### Phase 1 · Project foundation

**Depends on** — Start here.

**Build**

1. Register the existing `Backend/` and `Frontend/` scaffolds as npm workspaces. Add the root lockfile and ignore rules, document a supported Node.js and npm version, and make the API independently runnable from the web client.
2. Add startup validation for `PORT` and, once connected, `DATABASE_URL`. Use a safe environment template and add `GET /health` for the HTTP smoke test. Connect a Neon development database, then add `GET /ready` for database readiness.
3. Confirm whether the product serves one school, one school with branches or independent schools. Confirm the API host and choose the migration workflow before committing the first schema. Follow the saved Neon setup instructions and add the first versioned migration for shared school identifiers.
4. Add root lint, test and build commands. Replace the API's placeholder test with a check that exercises the running app. Document startup, migration and verification in the README. Configure those checks in CI once repository hosting is in place.

**Done when** — A clean install passes lint, tests and build. The migration command sets up an empty development database. The API starts on its own and reports readiness against Neon. An integration test writes a synthetic school record through the running HTTP app and reads it back by ID using the migrated database. If this check needs a fixture route before login is implemented, register it only in the test app.

### Phase 2 · Login and permissions

**Depends on** — 1.

**Build** — Authentication and account recovery are handled by **Neon Auth** on Lakebase Postgres. Integrate Neon Auth with the Express API, then implement login, logout, session expiry, role grants and an admin-only route. Apply record-level checks as each domain arrives.

**Done when** — An admin opens settings. A teacher receives an API denial for the same operation. A signed-out or expired session cannot reopen private data.

### Phase 3 · School setup

**Depends on** — 2.

**Build** — Add academic sessions, classes, sections, subjects, rooms, staff identities and teacher assignments. Preserve session history.

**Done when** — An admin assigns a teacher to Class 8A for the current session. The teacher sees 8A and cannot administer another class.

### Phase 4 · Admissions and student records

**Depends on** — 3.

**Build** — Accept an online application, track its status, approve it, create the session enrolment and link guardians. Add student search by name and admission number.

**Done when** — Submitting approval twice creates one enrolment. Two students with the same name remain distinguishable on the roster.

### Phase 5 · Teacher register

**Depends on** — 4.

**Build** — Confirm daily or period attendance, then implement the assigned-class register, unmarked state, save, correction history and a teacher home screen.

**Done when** — A teacher marks one child present and leaves another unmarked. Reload preserves both states. A correction records the author and previous mark.

### Phase 6 · Homework, notices and parent access

**Depends on** — 5.

**Build** — Publish homework and school notices to a defined audience. Provide a child switcher, attendance history and homework review in the parent web panel.

**Done when** — A parent switches between two linked children and sees each child's own attendance and homework. A direct request for an unrelated child is denied.

### Phase 7 · Invoices and manual collections

**Depends on** — 4, 6.

**Build** — Define charges, issue invoices, allocate a manual payment, print a receipt and show dues to the linked parent.

**Done when** — A ₹2,000 collection against ₹5,000 leaves ₹3,000 due. Retrying the same collection creates one receipt. Complete the first school-day walkthrough.

### Phase 8 · First Android release

**Depends on** — 5–7.

**Build** — Package the mobile web views with Capacitor. Parents view attendance, homework, dues, receipts and notices. Teachers mark attendance, assign homework and read notices.

**Done when** — On Android, a teacher publishes homework and a parent sees it after refresh. Check the same record on web, child switching, keyboard behaviour and Android Back.

### Phase 9 · Timetable and lessons

**Depends on** — 3.

**Build** — Allocate rooms, subjects and teachers to periods. Plan lessons by class, curriculum objective and teaching date.

**Done when** — An overlapping teacher, room or class booking is rejected. The assigned teacher opens the lesson associated with the intended class.

### Phase 10 · Private learning resources

**Depends on** — 4.

**Build** — Choose private object storage. Add permission-checked document upload/download, organise videos by subject and assemble the class study centre.

**Done when** — A student opens a published resource for their class. A different class cannot download it using its identifier. An unpublished video stays private.

### Phase 11 · Assignments and live lessons

**Depends on** — 9, 10.

**Build** — Implement assigned work, submission, evaluation and feedback. Choose the live-class provider and connect scheduled classroom access.

**Done when** — A student submits work and receives the teacher's evaluation. An assigned student can join a test lesson and interact with the teacher.

### Phase 12 · Exams, schedules and results

**Depends on** — 4, 6, 9.

**Build** — Publish the timetable for papers, enter and review marks, release results and notify affected users of schedule changes in the app.

**Done when** — A parent sees a result only after publication. An absent student is distinguishable from a zero score. Previous-session results remain available after promotion.

### Phase 13 · Online exam attempts

**Depends on** — 12.

**Build** — Add question sets, exam windows, attempt limits, submission and grading according to school policy.

**Done when** — A student resumes an eligible attempt. A repeated submit produces one graded submission. The server enforces the deadline.

### Phase 14 · Online payments

**Depends on** — 7.

**Build** — Choose the gateway. Support tuition, donations and other payments. Verify callbacks, reconcile amounts and issue confirmed receipts.

**Done when** — In provider test mode, a duplicate confirmation produces one receipt. A pending or failed payment leaves the outstanding invoice unchanged.

### Phase 15 · WhatsApp, SMS and reminders

**Depends on** — 6, 7; 12 for exam alerts.

**Build** — Select providers, implement queued delivery, deduplication, delivery history and retry handling. Connect fee reminders and exam schedule changes.

**Done when** — With test recipients, a settled invoice produces no overdue reminder. Rescheduling an exam targets the affected audience. Failed deliveries remain visible.

### Phase 16 · HR and school expenses

**Depends on** — 2, 3.

**Build** — Extend staff identities with HR profiles, employee attendance, restricted performance records and payroll. Add expense categories, budgets and period totals.

**Done when** — Run sample payroll twice for one period without duplicate payouts or postings. Reconcile an expense to its budget. A teacher cannot read another employee's payroll.

### Phase 17 · Library and stock

**Depends on** — 3, 4.

**Build** — Catalogue copies, track loans and returns, and record stock receipts, issues and available quantities.

**Done when** — Two concurrent requests for the last copy yield one loan. Returning it restores availability. Receive ten uniforms and issue three to leave seven.

### Phase 18 · Campus operations

**Depends on** — 3, 4; 16 for hostel expenses.

**Build** — Implement bus routes, stops, schedules and student allocations. Add hostel rooms, attendance and expenses, and visitor entry and exit passes.

**Done when** — Find a student's assigned stop, reject a room allocation over capacity, reconcile one hostel expense and close a visitor pass at checkout.

### Phase 19 · Certificates, publishing and feedback

**Depends on** — 4, 6, 10.

**Build** — Generate student and staff certificates from authorised records. Publish school website content and manage private parent suggestions.

**Done when** — Print a certificate with the correct identity. Publish an achievement while keeping its draft revision private. A guardian can see the response to their suggestion.

### Phase 20 · Pilot and release

**Depends on** — The phases included in the release.

**Build** — Run access, recovery and load checks for the actual release scope. For an early core pilot, apply this gate after phase 7 or 8. Repeat it for later releases.

**Done when** — Restore a backup in isolation and reconcile enrolments, attendance and receipts. Record test results, unresolved defects and which modules are enabled.

### Phase 21 · Live transport tracking

**Depends on** — 18 and a confirmed GPS source.

**Build** — Agree on the device or provider, access rules and update frequency. Connect positions to the correct route and display the timestamp of the last fix.

**Done when** — In a route trial, an authorised viewer sees location updates. Loss of signal shows a stale timestamp. Access to an unrelated route is denied.

## PRD coverage

| PRD module | First owning phase |
|---|---|
| Students | 4 |
| Employees | 16 |
| Fees | 7 |
| Transportation | 18 |
| Library | 17 |
| Examination | 12 |
| Admission Management | 4 |
| Online Classes | 11 |
| Parents Panel | 6 |
| Teacher Panel | 5 |
| WhatsApp Sender | 15 |
| SMS Sender | 15 |
| Payment Gateway Integration | 14 |
| Android Applications | 8 |
| Assignments | 11 |
| Daily Homework | 6 |
| Study Videos | 10 |
| Online Exam | 13 |
| Exam Schedule | 12 |
| Time Table | 9 |
| Lesson Planner | 9 |
| Study Center | 10 |
| Session Management | 3 |
| Hostel Management | 18 |
| Documents | 10 |
| Masters | 3 |
| Visitor Pass | 18 |
| Certificate Wizard | 19 |
| Website CMS | 19 |
| Stock Section | 17 |
| Manage Expenses | 16 |
| Parents Suggestions | 19 |
| Centralized System | 1 |
| Admin Section | 2 |

Fees expands in phases 14–15. Transportation adds live tracking in phase 21. Access controls and shared identifiers apply throughout.
