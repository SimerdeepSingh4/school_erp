# Person B requirements · Teaching, assessment and learning

**15 December 2026 · Current assignment** · Two people are delivering the core and academic scope. The original operations workstream is on hold. The active milestones in [Phases.md](Phases.md) take precedence over the earlier delivery sequence.

## Product outcome

An assigned teacher can open the correct roster, save a register, publish work and submit marks. An authorised reviewer releases results. A student can see their own released record and complete eligible work. The first mobile release gives teachers the same records on Android.

| Area | Deliver end to end | Evidence of completion |
| --- | --- | --- |
| Teacher home and attendance | Assigned sections, date and unit selection, roster, progress, save, correction history, attendance history and Principal exception reports. | Reload preserves a present mark and an untouched entry. A stale correction conflicts. The author and previous value remain visible. |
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

Seven target role templates share a policy model. One account may hold several grants. Resolve the action, school, session, effective dates, relationship and visibility on the server. The current database recognises only `admin`, `teacher`, `admissions` and `accounts`. Preserve existing accounts during any transition.

| Template | Access boundary |
| --- | --- |
| Super Admin | Future product administration in a separate boundary. No default access to school records or impersonation. |
| School Admin | School configuration, staff permissions, assignments, admissions and explicitly authorised promotion. Sensitive financial and HR operations require separate authority. |
| Principal | Academic oversight, admission decisions, result review and publication, and authorised individual or bulk promotion. Respect any separate approval requirement. |
| Teacher | Assigned classes or subjects on eligible dates. Class and subject teacher are assignments on an account. |
| Staff | Combine only needed department actions, such as admissions officer, registrar or librarian. A department grant cannot imply unrestricted school access. |
| Parent or guardian | Verified, current child links and permitted fields only. No direct edits to marks or attendance. Portal work is paused. |
| Student | Own eligible enrolments, assigned learning, published results and own library records. Exclude unrelated students and guardian financial data. |

Five interface families use shared contracts. Management web serves School Admin, Principal and Staff. Teachers use web then Android. Students use web first. Guardian web and Android and the later ERP owner panel stay deferred.

## Dependencies

Use the shared identity and roster services, effective assignments, school calendar, subject catalogue, enrolment history and authorised loan summary. Request contract changes from their owner. Keep all academic decisions and negative access tests in this workstream. [Architecture](Architect.md) defines the handoffs.

## Work on hold

The original Person B portfolio remains in product scope. It has **no active delivery assignments** in this split.

- Migration runner overhaul, new CI infrastructure, durable jobs and outbox, private upload and scanning services, bulk import/export infrastructure, monitoring and backup automation.
- Applicant billing, fee plans, invoices, collections, refunds, expenses, settlements, gateway and reconciliation.
- Parent web and Android, payment views, inbox, delivery channels, notifications and CMS.
- HR, payroll, transport, GPS, inventory, hostel, visitors, provisioning and the Super Admin control plane.

Keep existing checks and access protections in place. A workflow that requires a held capability remains gated. Never simulate a paid fee, a scanned document, a delivered message or an approved release.
