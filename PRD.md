# School ERP — Project Requirements Document

**Status** · Planning draft for a from-scratch build  
**Date** · 5 December 2026

## Product goal

Give school staff one place to manage student, academic, financial and campus records. An admission clerk should enter a student's details once. Teachers should then see that student on the correct class roster, accounts staff should be able to issue an invoice, and a linked parent should see the child's attendance and fee balance.

All 34 modules below belong to the agreed product scope. The first Android release has a narrower scope than the web platform. Suggested milestones and acceptance criteria describe intended behaviour and do not imply that features have shipped.

## Target users and access

| User | Primary responsibilities |
|---|---|
| School administrator | Configure sessions, classes, staff access and school-wide operations on the web. |
| Admissions and office staff | Review applications, enrol students and maintain authorised records. |
| Teacher | Work with assigned classes, record attendance, publish homework, assess work and enter marks. |
| Accounts and HR staff | Manage fees, payments, expenses, payroll and staff records according to assigned permissions. |
| Campus staff | Use the transport, library, hostel, visitor or stock functions assigned to them. |
| Parent or guardian | View information for linked children, receive school notices and submit suggestions. |
| Student | Access published learning materials, assignments, classes and exams through the web as enabled by the school. |

### First Android release

| Role | Included actions |
|---|---|
| Parent | Select a linked child and view attendance, daily homework, fee dues, receipts and notices. |
| Teacher | Select an assigned class, mark attendance, assign daily homework and read notices. |

Administration stays on the web. Student Android access and live GPS tracking are deferred. Fee payment through the gateway remains in the overall product scope. The first parent app covers viewing dues and receipts.

## Functional scope

| # | Module | Required outcome |
|---|---|---|
| 1 | Students | Maintain a student profile, guardian links and session-specific enrolment. View attendance and academic history across sessions. |
| 2 | Employees | Maintain staff profiles, attendance, payroll and performance records with HR access controls. |
| 3 | Fees | Define charges, issue invoices, record collections, generate receipts, show outstanding balances and schedule reminders. |
| 4 | Transportation | Manage routes, stops, schedules and student allocations. Add live tracking in a later phase once the location source is agreed. |
| 5 | Library | Catalogue titles and individual copies, issue available copies, record returns and reconcile inventory. |
| 6 | Examination | Define exams and subjects, enter marks, review results and publish them to authorised users. |
| 7 | Admission Management | Accept online applications, track progress, automate agreed status transitions and convert an approved application into an enrolment. |
| 8 | Online Classes | Schedule live virtual classrooms and allow assigned students and teachers to join and interact. |
| 9 | Parents Panel | Show each linked child's progress, attendance and published school announcements. |
| 10 | Teacher Panel | Give teachers class administration, grading and performance views scoped to their assignments. |
| 11 | WhatsApp Sender | Deliver school updates to selected recipients and record provider delivery status where available. |
| 12 | SMS Sender | Send SMS notices to selected parents, students and staff and track delivery outcomes. |
| 13 | Payment Gateway Integration | Accept tuition, donations and other payments online. Reconcile confirmed payments to the appropriate account and receipt. |
| 14 | Android Applications | Deliver the parent and teacher workflows defined above through Capacitor. |
| 15 | Assignments | Create assessed work, distribute it to a class, collect submissions and return evaluations. |
| 16 | Daily Homework | Publish dated class or subject homework, track review and make it visible to parents. |
| 17 | Study Videos | Upload, organise and publish instructional videos for eligible students. |
| 18 | Online Exam | Set up questions and exam windows, control student attempts, capture submissions and grade answers. |
| 19 | Exam Schedule | Publish papers, dates and times and alert affected users when the schedule changes. |
| 20 | Time Table | Assign periods, subjects, teachers and rooms. Detect class, teacher and room overlaps before publication. |
| 21 | Lesson Planner | Plan lessons against curriculum objectives, classes and teaching dates. |
| 22 | Study Center | Give students one class- and subject-based view of published materials, assignments and resources. |
| 23 | Session Management | Define academic sessions and organise class schedules, exams and activities by session. Preserve past records during rollover. |
| 24 | Hostel Management | Allocate rooms within capacity and maintain hostel attendance and expenses. |
| 25 | Documents | Store, classify and retrieve school, student and staff documents with access checks. |
| 26 | Masters | Maintain shared definitions for classes, sections, subjects and other school reference data. |
| 27 | Visitor Pass | Issue visitor passes, record the person being visited and track entry and exit. |
| 28 | Certificate Wizard | Generate student and staff certificates from approved templates and recorded profile data. |
| 29 | Website CMS | Let authorised staff publish school news, notices and achievements to the public website. |
| 30 | Stock Section | Record receipts, issues and available quantities for uniforms, supplies and other inventory. |
| 31 | Manage Expenses | Record expenses by category and compare spending with budgets. |
| 32 | Parents Suggestions | Let parents submit feedback and authorised staff review and respond. |
| 33 | Centralized System | Share student, employee, session and class identifiers across modules so updates reach the correct downstream records. |
| 34 | Admin Section | Manage accounts, roles, permissions and school settings. Record changes to sensitive records and access grants. |

## Proposed first build milestone

Deliver one complete workflow on the web before adapting the same screens for Android.

1. An administrator creates an academic session, class and section and assigns a teacher.
2. Admissions staff approve an application, enrol the student in that section and link a guardian.
3. The teacher opens the class roster, marks attendance for a date and assigns homework.
4. Accounts staff issue a fee invoice, record a collection and generate a receipt.
5. The parent signs in and sees the correct child's attendance, homework, dues and receipt. A published school notice appears for its intended audience.

### Acceptance checks

| Scenario | Pass condition |
|---|---|
| Enrolment retry | Processing the same approved application twice creates one student and one enrolment for that session. |
| Attendance correction | Correcting an entry updates the student's attendance for that date and class and records who changed it. |
| Parent with two children | Switching children shows the selected child's attendance, homework and fees. A request for an unrelated student's record is denied by the API. |
| Assigned teacher | A teacher can update their assigned class. The API rejects a write for an unassigned class even if the request includes a valid student ID. |
| Partial collection | A ₹2,000 collection against a ₹5,000 invoice produces a ₹2,000 receipt and leaves ₹3,000 outstanding. |
| Session rollover | Moving a student into next year's class preserves the previous year's attendance and results under the original enrolment. |
| Android parity | A teacher's attendance or homework update appears for the linked parent after refresh, whether it was entered on web or Android. |

## Pilot evaluation

School staff can evaluate the first release with a test class, two guardians and one accounts user. Record whether staff can complete the admission-to-receipt workflow, how many times they re-enter the same student details, and whether the parent sees the correct child after switching accounts or children. A duplicate enrolment, duplicate receipt or disclosure of another child's records fails the pilot check.

| School task | Evidence to review |
|---|---|
| Morning registration | Compare the teacher's submitted count with the class roster. An untouched entry stays unmarked. |
| Fee counter | Match invoice amount, collection, receipt and remaining balance. Retrying a confirmed transaction produces one receipt. |
| Parent update | Publish homework to one section. A linked guardian sees the item for the intended child after refresh. |
| Year-end review | Retrieve last year's attendance and published marks after promoting a student. Each record retains its original class and session. |

## Technology decisions

| Layer | Decision |
|---|---|
| Web | React with Vite. Write components in JavaScript JSX and application logic in JavaScript. |
| UI | Tailwind CSS and shadcn/ui configured for JavaScript components. |
| API | Node.js with Express, written in JavaScript. The web and Android clients use the same API. Validate incoming data on the server. |
| Database | PostgreSQL on Neon. Versioned SQL migrations (`Backend/migrations/`) with `node-postgres` (`pg`) are wired for the Express API. |
| Authentication | Handled by Neon Auth on Neon Lakebase Postgres, paired with server-side role grants and record-level access checks in the Express API. |
| Files | Private Neon Object Storage (`uploads` bucket, S3-compatible). Store ownership, permissions and file references in PostgreSQL. |
| Android | Capacitor wrapping the mobile-friendly React interface. Share screens where tasks match and request device permissions only for the features in use. |

Use JavaScript for handwritten application code and tests throughout the project. SQL migrations use their own format. Database credentials belong on the server.

## Dependencies and decisions still open

- **School model (decided).** Single-school deployment per instance, with configurable school name and profile details stored in `schools` so the same codebase can be deployed for different schools.
- **School policies.** Confirm attendance frequency, promotion rules, grading scales, fee instalments, payroll rules and who can approve corrections with the intended school.
- **Hosting and authentication.** Authentication is handled by Neon Auth; confirm the API host before production release.
- **External services.** Select providers for WhatsApp, SMS, payments and live classes. Live transport tracking also needs a confirmed GPS source.
- **Production readiness.** Agree on backup and recovery targets, record retention and expected peak usage. Test restore procedures and permissions before entering live student or financial data.
