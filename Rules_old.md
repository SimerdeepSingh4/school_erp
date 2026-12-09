# School ERP contributor rules

Use this guide when implementing or reviewing a change. PRD.md defines product behaviour, Architecture.md describes the system design, and Phases.md sets the proposed delivery order.

## Scope and stack

- Keep all 34 modules in product scope. Implement a complete workflow from the current phase before adding screens for a later one.
- Write handwritten application code and tests in JavaScript. Use JSX for React components, React with Vite for the web client, Tailwind CSS and shadcn/ui for the interface, and Node.js with Express for the API.
- Web and Capacitor Android clients use the same API. Keep enrolment, attendance, permissions and fee calculations in the domain that owns them. Both clients display the authoritative result returned by the server.
- Keep the first Android release focused on two roles. Parents view linked children's attendance, daily homework, fee dues, receipts and notices. Teachers mark attendance, assign daily homework and read notices for their assigned classes. Administration stays on the web.

## Access and publication

For every protected read or write, identify the signed-in user, the action they can perform and the records that permission covers. Apply the same checks to list, search, export and file download endpoints.

| Actor or audience | Rule |
|---|---|
| Guardian | Resolve access through a stored guardian–student relationship. Recheck that relationship when the parent switches children. |
| Teacher | Verify the active class or subject assignment and the student's enrolment before accepting attendance or marks. |
| Office, accounts and HR staff | Grant capabilities by responsibility. Viewing a student profile does not grant access to payroll or permission to collect fees. |
| Public visitor | Serve only CMS content explicitly published to a public audience. Keep internal notices, private files and draft results within their intended audiences. |

If independent schools share a deployment, scope reads, writes and relationships to the authorised school. Decide the school ownership model before finalising database keys.

## Record integrity

| Workflow | Rule and review example |
|---|---|
| Admission | Commit approval and enrolment together. Retrying the same approved application must return the existing outcome without creating a second student or enrolment. |
| Promotion | Keep one student identity across years. Add a session-specific enrolment so last year's attendance and results still belong to the original class. |
| Attendance | Enforce one mark per enrolment, school date and agreed attendance unit. A correction records the previous value, new value, actor and time. Confirm daily or per-period marking before defining the unique key. |
| Fee collection | Use integer minor units or exact decimals. Commit payment, allocations and receipt together. A ₹2,000 collection against a ₹5,000 invoice must leave ₹3,000 due. |
| Gateway confirmation | Verify the provider signature and reconcile the amount, currency and payment reference on the server. Replaying a confirmed callback must produce one payment and one receipt. |
| Notices and reminders | Queue delivery with the event that triggered it. Track attempts per recipient and channel. Recheck the balance before sending an overdue reminder. |
| Limited resources | Enforce availability when committing a booking, loan or allocation. Two simultaneous requests for the last available book copy can produce only one active loan. |

## Implementation and data handling

- Validate incoming fields on the API and enforce critical relationships and uniqueness in PostgreSQL. Use a transaction when several writes represent one school action.
- Keep Neon credentials, private storage credentials and provider secrets in server or worker configuration. Use synthetic records in fixtures and examples. Keep secrets, student documents and payment payloads out of logs.
- Version schema changes with the code that uses them. Check how existing sessions, enrolments, receipts and grants behave after a migration.
- Keep proposed choices visible as proposals. Confirm the ORM and driver against the hosting runtime. Confirm school policies before encoding grading, instalments or payroll rules.
- When an integration fails, show its recorded state. A queued message, unconfirmed payment or unpublished result must remain distinguishable from a completed action.

## When a change is ready

1. Run the project build and exercise the changed workflow through its normal entry point. For database setup, start the app and demonstrate an API write followed by a read.
2. Check the failure case that matters for the change. For a roster endpoint, request an unassigned class. For a collection, replay the payment. For a promotion, retrieve the previous year's record.
3. When a change affects Android, verify the relevant parent or teacher workflow on a device and confirm web and Android see the same saved result.
4. Report the commands run, observed outcomes and any unverified behaviour. Update the relevant planning document when an agreed product or architecture decision changes.
