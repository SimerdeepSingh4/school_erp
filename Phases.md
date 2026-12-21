# Person B milestones · Teaching and learning

Use milestones 0–7 for the active split. The former phase numbers below are traceability references. Each ticket includes its migration, scoped service, HTTP contract, interface, negative tests and documentation. These milestones describe gates, with no promised dates.

**Baseline at `8c58c99`.** Identity, setup and teacher assignments have implementations. Admissions is partial. The previous review found a missing shared select export, SQL failures in 010–011, an inconsistent application link and an empty admissions suite. Reproduce on the working revision before changing code. [Verification findings](SystemDesign.md#verification-findings)

The existing online and walk-in admissions implementation is documented in the [Admissions workflow plan](docs/admissions-workflow-plan.md), including shared dashboard records, review states, conversion rules and verification gates.

## Milestone 0 · Verify the baseline

Run workspace lint, frontend tests and build. Inspect [My classes](Frontend/src/features/school-setup/TeacherClassesPage.jsx) and [teacher access routes](Backend/src/modules/teacher/teacher.routes.js). Record defects in shared controls or enrolment contracts for the owner. Keep production code changes in the assigned modules.

**Exit** — Identify what the signed-in teacher can load. Record whether the shared build and real roster dependency are ready. Fixture work can continue while integration is blocked.

## Milestone 1 · Agree the register contract

Settle the attendance unit with the school before defining its key. Agree actor, assignment, effective dates, roster and denial responses. Define the academic module's register, change history, version and operation ID. Agree schema numbers before opening a migration.

**Exit** — Contract fixtures cover duplicate names, a transfer, expired assignments and an empty section. Confirm that a failed read and an empty roster have distinct UI states.

## Milestone 2 · Save the first register

Build a vertical feature from SQL through the teacher home and register. Integrate the live roster as soon as available. Test same-operation replay, stale concurrent edits, correction history and a mixed list containing an unrelated enrolment.

**Exit** — Reload on a second browser shows one present mark and one unmarked student. A forbidden entry rejects the entire save. The correction retains its author and previous value.

## Milestone 3 · Run the school day

Add dated homework, academic notices, review history, attendance summaries and Principal exceptions. Exercise audience checks at publication and read time. Confirm a transferred student's history against the shared roster.

**Exit** — An assigned teacher publishes once. A different section cannot retrieve it. No external message is required.

## Milestone 4 · Review the academic pilot

Demonstrate the integrated journey using synthetic accounts. Capture teacher feedback, permission failures, retries and load evidence. Bring Android forward only if required by the pilot school.

## Milestone 5 · Release teacher workflows and results

Package teacher Android and verify a physical device. Build timetable, substitution, lesson plans, exam schedules, versioned grades, review, publication and report cards. Return the released outcome contract for rollover. Test timetable conflicts, expiry, absent versus zero and retrieval of a previous result.

## Milestone 6 · Extend student learning

Complete student web, library summary, study centre, videos, assignments, submissions, feedback, live lessons and online exams. Keep file and provider dependent features disabled until their prerequisites are available. Test deadline and retry behaviour using server time.

## Milestone 7 · Validate growth

Measure peak registers, publication reads and exam submission bursts. Consider student mobile only after demonstrated demand and explicit scope approval.

## Earlier phase map

Consume existing assignment access from 3 and enrolments from 4. Own 5–6, 8–13 and the teaching checks of 20. Content ownership includes publication and audience rules. File infrastructure, channel delivery and the original operations portfolio remain paused.

## Shared review cadence

In the first ten working days, reproduce the baseline, agree the contracts and integrate fixtures. In the next sprint, connect real synthetic enrolments to the register on staging. Review a complete journey each week and adjust workload by moving a whole module with one accountable owner.

**Release gate.** A limited academic demonstration can proceed with synthetic records. Production intake requires protected documents when collected, verified access, recovery and reconciliation drills, realistic load tests, privacy review, monitoring and school acceptance. A demo cannot count as a production pilot while required capabilities are paused.
