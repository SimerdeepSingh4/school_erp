# Admissions workflow plan

This plan describes one admissions register for online applications and in-person applications entered by school staff. It covers the applicant journey through enrolment and the records shown to staff. It is a product and implementation plan; it does not enable fees, messaging, document scanning, or disconnected-device sync.

## Goals

- Give a family a clear route to apply online or at the school office.
- Keep both routes in one school-scoped application register and use the same review rules.
- Let authorised staff see what arrived, what needs action, who acted, and whether it became an enrolment.
- Keep an application separate from a student record until the school approves and enrols it.
- Preserve a traceable application history without treating an upload, payment, or message as verified when it is not.

## Actors and boundaries

| Actor | Work they can do |
| --- | --- |
| Applicant or guardian | View open intakes, submit an online application, and use a limited status lookup credential. No staff dashboard access. |
| Admissions officer | Record a walk-in application, review application details, request missing items, schedule or record a test, and update permitted workflow states. |
| Registrar | Review records and prepare placement details where granted. Cannot enrol unless separately granted enrolment authority. |
| Principal | Configure intake, make admission decisions, and enrol approved applicants when policy permits. |
| School Admin | Configure staff access and school settings. Admissions access requires the relevant role or permission; admin access alone must not silently imply a decision authority. |

Every API request derives the actor and school from verified authentication. The server validates the intake, session, class, current permissions, status transition, and any enrolment target. Dashboard hiding is not an access control.

## Application journey

```mermaid
flowchart TD
  A[Open intake configured] --> B{Application route}
  B -->|Online| C[Applicant submits public form]
  B -->|In person| D[Staff enters walk-in form]
  C --> E[One application record: submitted]
  D --> E
  E --> F[Staff reviews and records history]
  F -->|Information missing| G[Documents pending]
  G --> F
  F -->|Test required| H[Test scheduled / completed]
  H --> F
  F -->|Eligible, no place yet| I[Waitlisted]
  F -->|Decision| J{Principal decision}
  J -->|Decline| K[Rejected]
  J -->|Accept| L[Approved]
  L --> M[Confirm session, class and section]
  M --> N[Atomic enrolment conversion]
  N --> O[Enrolled; student and placement IDs linked]
```

### Online route

1. The public page asks the applicant to select a currently open class and academic session. The server resolves these to a configured intake; clients cannot choose a school by posting an arbitrary school ID.
2. The family enters the required applicant and guardian details and submits. Validate fields, date, contact format, intake open dates, and payload size on the server.
3. Create a pending application with a stable application reference, `channel=online`, received time, and initial history entry. Use an idempotency key so a retry after a dropped response does not create a duplicate. Do not use names alone to merge applications.
4. Return a receipt reference and a safe, limited status lookup mechanism. Do not expose the application through an enumerable ID or disclose private details in lookup responses.

### In-person route

1. Staff opens **Record walk-in application** from the admissions dashboard and confirms the intake/session/class.
2. Staff records the same required fields as the online form, plus `channel=walk_in`, `receivedBy` actor ID, and received time. The applicant/guardian confirms the information; staff records that confirmation where required by school policy.
3. Save through the same validation, reference generation, history, duplicate warning, and state rules as the online route. Show the new reference and open its record for review.
4. If paper documents are received, record only their checklist state and safe metadata until the approved private file and scanning capability is available. Do not put sensitive files in application notes or pretend they were scanned.

“Offline admission” in this plan means an in-person office process entered into the school system. It does not mean the app works without internet. If disconnected capture is later requested, it needs a separate design for encrypted local storage, device access, idempotent sync, conflicts, expiry, and deletion after confirmed sync.

## Status and transition rules

Use explicit actions and record every state change with actor, time, previous state, next state, and a short reason where appropriate.

| State | Meaning and permitted next step |
| --- | --- |
| `submitted` | Received and awaiting first review. Move to review, documents pending, test scheduled, waitlisted, approved, or rejected under role policy. |
| `under_review` | Staff is checking the application. Continue review or choose a justified next state. |
| `documents_pending` | Required information or evidence is missing. Store a checklist and follow-up due date; return to review when resolved. |
| `test_scheduled` | A required test has a date/time. Record completion and outcome before a decision when the intake requires it. |
| `waitlisted` | Suitable but no current offer. Keep the applicant in the selected intake queue; offer/decline is an audited decision. |
| `approved` | Admission decision accepted, but the student is not yet enrolled. Confirm placement and prerequisites before conversion. |
| `rejected` | Decision declined, with a reason and decision actor/time. No enrolment conversion. |
| `withdrawn` | Applicant or authorised staff ended the application, with source and reason recorded. No enrolment conversion. |
| `enrolled` | Conversion committed. Link to the created student and enrolment/placement records; do not create another student on a retry. |

Enforce an explicit transition matrix on the server. A role cannot skip an intake requirement by directly patching a status. Once enrolled, correct placement through the owning student lifecycle workflow, not by editing the application snapshot.

## School dashboard record

### Admissions overview

The dashboard should show real counts from the currently selected intake/session and authorised records:

- New applications awaiting review.
- Applications with missing items, with overdue follow-ups called out separately.
- Tests scheduled and tests awaiting completion.
- Waitlisted applicants.
- Approved applications awaiting enrolment.
- Enrolments completed in the selected period.

Each count opens the corresponding filtered list. Do not display a count if its source query failed; show an error and retry. State the selected intake/session in the header so staff understand the scope. Avoid invented conversion rates or totals without a defined denominator.

### Register columns and filters

Show application reference, applicant, requested class, academic session/intake, source (`Online` or `Walk-in`), current status, submitted/received date, last updated, and assigned reviewer if assignment is introduced. Provide search by reference/name/contact, plus filters for intake/session, class, source, status, received date range, and reviewer. Apply school and permission scope before filtering or counting.

The detail view groups information into:

1. Applicant and guardian details, with privacy appropriate to the viewer.
2. Intake and requested placement.
3. Requirements checklist and missing items.
4. Review actions allowed for the current actor.
5. Chronological activity history, including source, staff edits, state decisions, test completion, and enrolment conversion.
6. Linked student/enrolment destination after conversion.

Online and walk-in applications use the same list and detail screen. Source is a visible filter and label, not a separate workflow or separate record store.

## Data and service plan

The current application record already carries channel, intake/session/class references, status, applicant data, `receivedBy`, approval metadata, test fields, and converted student/enrolment references. Keep this record as the shared application identity. Add or formalise:

- A bounded status enum and server-side transition rules.
- `receivedAt` semantics (or consistently use `submittedAt` as the immutable received time) and `createdBy`/`updatedBy` actor IDs for staff-created and staff-edited records.
- A separate append-only application history collection with unique event ID, school ID, application ID, actor ID/role, event kind, previous/next state, timestamp, and sanitised reason. Do not keep a mutable single note as the only audit trail.
- Checklist items with stable keys and states (`required`, `received`, `verified`, `waived`), reviewer/time, and optional safe metadata. File bytes stay in the approved private storage service.
- Optional reviewer assignment and follow-up due date only if the school confirms these operating rules.
- A bounded, one-time status credential or authenticated applicant access flow. Store only a hash of bearer credentials and expire/revoke them.

Use school-scoped unique references. Enforce idempotency for online retries and enrolment conversion. Keep legacy fields readable during migration; backfill history conservatively and label records whose prior history is unavailable.

### Enrolment conversion invariant

Conversion from `approved` must run in one database transaction: recheck the actor and `admissions.enrol` authority, confirm required intake conditions, verify the target session/class/section, prevent duplicate conversion, create or link the student according to verified-match rules, create the enrolment/placement, and mark the application `enrolled` with the resulting IDs and actor/time. A replay returns the original result. A failure leaves the application approved and creates no partial student/enrolment.

#### Details to confirm at admission time

Before staff press **Enrol student**, show a final confirmation form. Prefill it from the application, but require staff to verify the values with the family and correct them before conversion. Application approval alone does not create a student record.

| Record | Required at conversion | Source and rule |
| --- | --- | --- |
| Student identity | Full legal/current name, date of birth, and gender value supported by school policy | Prefill from application; confirm with the family and correct typos. Keep an audit event for corrected values. |
| School identity | School ID from the verified server actor | Never accept a school ID from the browser as authority. |
| Admission identity | Unique admission number and admission/enrolment effective date | Generate the number on the server under the school’s numbering rule; reject collisions. Confirm the effective date policy with the school. |
| Academic placement | Academic session, class, and section | Resolve IDs from the selected open intake and current school setup. Require an available valid section; do not store only labels. |
| Guardian/contact | Guardian name, relationship, and at least one contact method required by school policy | Confirm before creating or linking a guardian record. Validate phone/email format. Do not grant portal access solely because a contact was entered. |
| Address | Current residential address, if required by school policy | Confirm with the family; limit access to roles that need it. |
| Prior-school details | Previous school and transfer/previous grade details, if required for this intake | Make intake-configurable; do not block every school if the school does not collect these details. |
| Health/support details | Emergency contact, medical alerts, accommodations, or other support details only where the school has an approved need and collection policy | Keep sensitive fields separately permissioned. Do not put them in general notes or collect them by default. |
| Requirements checklist | Each intake-required item is received and verified, or explicitly waived by an authorised reviewer with reason | A filename or upload is not proof of verification. Keep document handling gated on approved private storage and scanning controls. |
| Decision and prerequisites | Approved decision, required test outcome, required principal sign-off, and any real finance prerequisite | Evaluate configured intake rules on the server. Missing prerequisites prevent conversion with a clear field/action error. |
| Audit/linkage | Acting staff ID/time, application ID, created student ID, enrolment ID, and placement ID | Write links and audit details in the same transaction. A retry returns the same linked student and enrolment. |

Do not ask for a student password during admission. If student access is later activated, use the approved identity activation and recovery flow. Do not duplicate guardian credentials or copy them into admission notes.

Keep the must-have conversion form short: student identity, admission number/date, session/class/section, confirmed guardian/contact data, required checklist, and decision prerequisites. Show any school-configured optional prior-school or support fields only when needed. The final review should display the values that will be saved and identify which came from the application versus which staff changed.

#### Expanded student profile fields

The referenced Smart School create/admission workflow has more profile groups than the current application model. Treat these as candidates for this school's student profile and decide whether each is collected during application, confirmed at enrolment, or added later. Do not make every field mandatory just because the reference form displays it.

| Group | Candidate fields | Proposed handling |
| --- | --- | --- |
| Admission and placement | Admission number, class, section, admission date, session | Required at enrolment. Server-generated unique admission number; actual section and session IDs. |
| Student identity | First and last name (or school-approved full name), gender, date of birth, student mobile, student email, student photo | Name, gender, and date of birth are core. Student contact/photo are optional unless policy requires them. Keep photo in protected file storage. |
| Parent details | Father and mother name, phone, occupation, photo | Collect only when required and appropriate. Parent names/contacts can be optional if a different guardian is responsible. Photos are optional protected files. |
| Guardian details | Guardian type/relationship, name, phone, email, occupation, address, photo | Require a responsible guardian name and school-required contact method. Keep the guardian as a separate relationship where the model supports it; do not grant portal access from admission alone. |
| Address | Current address, permanent address, option to copy one to the other | Ask the family to confirm whether both addresses are the same. Preserve separate values when they differ. |
| School classification | Category, religion, caste/community, student house | Category and house should reference configured school lists. Religion and caste/community are sensitive; collect only for an explicit lawful school need, restrict access, and allow them to remain unset otherwise. |
| Health/profile measurements | Blood group, height, weight, measurement/as-of date | Optional unless the school confirms a real use. Restrict health information and measurements; capture measurement date with height/weight. |
| Previous education | Previous school details and relevant transfer information | Intake-configurable. Record transfer documents as checklist items; avoid free-text duplication of sensitive data. |
| Siblings | Link to an existing student by stable student ID; show class/section for confirmation | Optional relationship, not a name match. Selecting one sibling may let the server suggest other linked siblings, but staff must verify each relationship. |
| Transport and hostel | Route, pickup point, hostel/allotment details | Optional post-enrolment assignments in their owning services. Do not block student creation if the student does not use these services. |
| Miscellaneous and documents | School-defined extra fields and required documents | Configure by intake, label sensitive fields, validate server-side, and use approved private storage. Avoid bundling multiple documents into one opaque upload when separate checklist review is needed. |
| Exam roll number | Exam-specific roll number | Keep separate from admission number. Generate/assign in the exam workflow for the relevant exam; do not treat it as a global admission identifier. |

Suggested conversion screen sections are **Admission**, **Student**, **Parent and guardian**, **Address**, and **Requirements**. Place optional **Previous school**, **Sibling**, **Health/profile**, **Transport**, **Hostel**, and **Additional details** behind clearly labelled sections and show them only where the school enables them. Support editing the student profile after enrolment through the student records workflow, with the same validation and audit rules.

These groups are informed by the [Smart School online admission form](https://demo.smart-school.in/online_admission/) and its [offline admission instructions](https://smart-school.in/article/how-to-conduct-student-admissions-offline). The linked `/student/create` route itself could not be inspected by the web reader, so the fields above are a comparison checklist and still need confirmation against the school's own policy.

Payment remains a separate finance-owned prerequisite when configured. If a future intake requires payment, block conversion until finance returns a real verified satisfaction result. Never treat a staff checkbox or mocked provider response as payment.

## API and interface increments

1. **Contract and baseline:** verify current public intake, walk-in, list, detail, transition, and conversion paths; document error and permission behaviour. Confirm school rules for required evidence, tests, principal sign-off, duplicates, and fees.
2. **Unified register:** add channel/source visibility, correct intake/session filters, status queue summaries, safe detail access, and clear errors/empty states using existing React workspace components.
3. **Operational history:** persist and render append-only activity events and requirement checklist state. Audit staff edits as well as status changes.
4. **Conversion reliability:** verify transaction/retry behaviour and student/enrolment links using synthetic records in an isolated database.
5. **Public follow-up:** improve receipt and safe status lookup after privacy and recovery rules are agreed. External email/SMS delivery remains gated until a delivery service is approved.

Keep the existing online form and staff walk-in form as the entry points. Share validation and service logic rather than duplicating business rules in the browser.

## Verification and release gates

- Submit an online application and record a walk-in application for the same open intake; confirm source labels and shared status handling.
- Reject a closed intake, forged school/intake reference, invalid date, oversized payload, duplicate retry, and disallowed status transition.
- Confirm staff can see only permitted school records; applicants can retrieve only their own limited status; unauthorized roles cannot review, decide, or enrol.
- Confirm list counts match the visible filtered records and distinguish request failure from an empty queue.
- Exercise missing-item and test-required gates, approval, rejection, withdrawal, waitlist, and conversion with synthetic data.
- Retry conversion and simulate failure mid-transaction; confirm one student/enrolment and no partial records.
- Verify linked student and placement are visible after conversion and application history identifies the actors and timestamps.
- Run the existing workspace lint, tests, and build. Exercise the workflow through the normal web/API entry point before claiming integration completion.

Production use additionally requires approved private document handling, privacy review, access/recovery review, backup/reconciliation evidence, and school acceptance. Do not collect protected documents until those controls exist.

## Decisions to confirm with the school

- Which classes/sessions are open and who can open or close an intake?
- Which fields and documents are mandatory by class, age, or intake?
- Who can mark evidence verified, schedule tests, decide, and enrol? Is principal sign-off required for every intake?
- How are duplicate applicants identified and resolved without automatic name-based merging?
- How long may waitlist and status lookup records remain available?
- Does “offline” mean office staff entry only, paper-first entry, or true disconnected device capture?
- Are any fee prerequisites required? If yes, agree with the finance owner before enabling conversion gates.
