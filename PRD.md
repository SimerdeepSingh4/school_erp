# Person B requirements · Teaching, assessment and learning

**15 December 2026 · Current assignment** · Two people are delivering the core and academic scope. The original operations workstream is on hold. The active milestones in [Phases.md](Phases.md) take precedence over the earlier delivery sequence.

## Product outcome

An assigned teacher can open the correct roster, save a register, publish work and submit marks. An authorised reviewer releases results. A student can see their own released record and complete eligible work. The first mobile release gives teachers the same records on Android.

| Area | Deliver end to end | Evidence of completion |
| --- | --- | --- |
| Teacher home and attendance | Assigned sections, student register and history; teachers also submit their own daily staff attendance for Principal approval. Principal reviews and audits staff submissions; Admin reads school-level reports. | Student register behavior remains unchanged. A teacher's staff record is unique per school date, is private to that teacher, supports rejection and resubmission, and cannot be self-approved. |
| Homework and academic notices | Dated class or subject drafts, publication, eligible audience, review and student history. | A second section cannot read the publication. Teachers see relevant notices. Outbound delivery stays paused. |
| Timetable and lessons | Room, staff and section scheduling, substitutions, linked curriculum objectives and lesson dates. | Reject overlapping allocations. A substitute gains access only in the approved interval. |
| Exams and reports | Papers, dates, grading versions, marks, remarks, review, publication, report cards and authorised summaries for promotion. | Absence differs from zero. A draft stays private. An authorised viewer retrieves the released prior session after promotion. |
| Student web | Own timetable, attendance, published homework, results, study centre, videos, assignments, submissions, evaluation, feedback and permitted library information. | A student cannot select another identity, a private draft or a resource for an unrelated class. |
| Online assessment and lessons | Eligible live sessions, question sets, attempt limits, resume, server deadlines and final grading. | A repeated final submission yields one graded attempt. An ineligible viewer cannot join. |
| Teacher Android | Own the shared Capacitor packaging and teacher screens for assigned attendance, homework and notices. | A physical device and browser show the same committed change. Verify sign-out, expiry, keyboard, Back and interrupted saves. |

## First integrated demonstration

1. Use a real synthetic enrolment from the shared roster. Check the section, date and session.
2. Mark one student present and leave another untouched. Save, reload, correct a mark and review history.
3. Publish homework and an academic notice. Verify visibility for the intended recipient and denial for another class.
4. Enter an absent mark and a zero. Confirm a draft cannot be read by a student, then release a reviewed version.
5. Read the released version after rollover. Supply an authorised outcome to the lifecycle service while keeping promotion writes in that service.

## School decisions to obtain

Confirm daily or period attendance, who may correct marks and when, subject-teacher register authority, substitutions, transfer visibility, grading, publication authority, exam accommodations and online attempt rules. Confirm the live-class provider and file requirements before enabling those paths. Keep blocked actions unavailable.

## Access model

Use separate school-scoped Admin, Principal and Teacher panels. Admin is the school administrator panel and is limited to its account's school; it has no cross-school or platform Super Admin access. Principal retains the academic panel and attendance oversight. Teacher access is limited to the teacher's own account and assigned teaching records. Keep the existing student and parent portal roles and routes unchanged. Resolve the action, school, session, effective dates, relationship and visibility on the server. Preserve existing accounts and route contracts during any transition.

| Template | Access boundary |
| --- | --- |
| Admin | School configuration, staff permissions, assignments and school-level administration for the actor's school only. No cross-school access or impersonation. |
| Principal | Academic oversight, admission decisions, result review and publication, and authorised individual or bulk promotion. Respect any separate approval requirement. |
| Teacher | Assigned classes or subjects on eligible dates. Class and subject teacher are assignments on an account. |
| Parent or guardian | Verified, current child links and permitted fields only. No direct edits to marks or attendance. Portal work is paused. |
| Student | Own eligible enrolments, assigned learning, published results and own library records. Exclude unrelated students and guardian financial data. |

Admin, Principal, Teacher and student views remain separate. The Admin and Principal panels are school-scoped and enforce their distinct permissions on the API. Teachers use web then Android. Students use web first. Guardian web and Android and the later cross-school ERP owner panel stay deferred.

## Dependencies

Use the shared identity and roster services, effective assignments, school calendar, subject catalogue, enrolment history and authorised loan summary. Request contract changes from their owner. Keep all academic decisions and negative access tests in this workstream. [Architecture](Architect.md) defines the handoffs.

## Work on hold

The original Person B portfolio remains in product scope. It has **no active delivery assignments** in this split.

- Migration runner overhaul, new CI infrastructure, durable jobs and outbox, private upload and scanning services, bulk import/export infrastructure, monitoring and backup automation.
- Applicant billing, fee plans, invoices, collections, refunds, expenses, settlements, gateway and reconciliation.
- Parent web and Android, payment views, inbox, delivery channels, notifications and CMS.
- HR, payroll, transport, GPS, inventory, hostel, visitors, provisioning and the Super Admin control plane.

Keep existing checks and access protections in place. A workflow that requires a held capability remains gated. Never simulate a paid fee, a scanned document, a delivered message or an approved release.
