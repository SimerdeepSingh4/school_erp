# School ERP contributor rules

## 1. Work from the agreed scope

Use the product requirements for scope, the architecture for file ownership, the phase plan for build order and the design guide for interface decisions. Treat planning requests as documentation work. The saved Neon setup instructions take effect when the user requests setup. [PRD.md](PRD.md) · [Architect.md](Architect.md) · [Phases.md](Phases.md) · [Design.md](Design.md)

Before editing code, identify the actor, the school record they can access and the observable outcome. Read the existing implementation and its callers. Make the smallest complete change that supports the workflow. Preserve existing data and keep unrelated refactors, dependency upgrades and formatting changes out of the patch.

All 34 modules belong to the product scope. The first Android release serves parents and teachers. Parents can view a linked child's attendance, homework, dues, receipts and notices. Teachers can mark attendance, assign homework and read notices for their classes. Keep administrative workflows on the web.

## 2. Library and stack decisions

| Area | Use | Boundary |
|---|---|---|
| Language and tooling | JavaScript for handwritten logic and tests, JSX for React, npm workspaces and one root lockfile after Phase 1 | Do not introduce TypeScript or a second package manager. SQL migrations and tool-generated native files retain their required formats. |
| Web | React with Vite, Tailwind CSS and JavaScript shadcn/ui components | Reuse shared fields, tables and dialogs. Avoid a second UI kit, CSS framework or state library for a single screen. |
| Backend | Node.js and Express with domain modules | Put access checks, fee calculations and enrolment rules on the API. Both clients call the same operations. |
| Database | PostgreSQL on Neon | Prisma is proposed. Confirm the hosting runtime and driver before adding it. Avoid creating a parallel Firestore, MongoDB or browser-local source of school records. |
| Mobile | Capacitor wrapping the responsive React app | Request device permissions only for a shipped feature. Live GPS and student Android access are deferred. |
| Integrations | Server-side adapters for the chosen payment, messaging and storage providers | Private S3-compatible storage is proposed. Keep provider SDKs and secret credentials outside the client bundle. |

Before adding a dependency, check the existing packages and platform APIs. If a package is needed, state which requirement it meets, check runtime compatibility, install it in the owning workspace and include the lockfile change. Leave authentication, provider and hosting choices open until the project selects them.

Use ES modules and names that describe the school workflow. Keep formatting consistent with the surrounding code and use the project's lint configuration. Use comments for school rules and implementation decisions that the code alone cannot explain.

## 3. Handle errors at the boundary

Validate inputs on the server. Translate expected domain errors into stable error codes in shared Express error handling. The client uses the code to choose a recovery action. Use the envelope below and include an `error.fields` array of field names and messages for validation errors.

```json
{
  "error": {
    "code": "ATTENDANCE_CONFLICT",
    "message": "This register was updated after you opened it. Reload to review the latest marks.",
    "requestId": "req_example"
  }
}
```

| Failure | API behaviour | User experience |
|---|---|---|
| Invalid input | Return 400 with the affected fields and actionable messages. | Keep entered values and focus the first invalid field. |
| Expired session | Return 401. | Prompt for sign-in. Restore the intended screen and recheck access before resuming. |
| Insufficient access | Return 403 where the record's existence may be disclosed. Use a consistent 404 for records hidden from the caller. | Show an access or unavailable state and clear previously displayed private data. |
| Conflicting edit | Return 409 for a stale write that needs user review. | Show the latest record and retain the draft for comparison. Never silently overwrite another user's correction. |
| Timeout or unexpected failure | Record a request ID and sanitised diagnostics. Reconcile the outcome of any write before retrying it. | Distinguish “Couldn't save” from “Confirmation pending.” Offer a safe retry or status check. |

Do not swallow exceptions, return success for failed writes or display raw SQL, stack traces, tokens or provider payloads. A failed list request needs its own error state. Rendering an empty roster would incorrectly tell a teacher there are no students.

## 4. Protect access and record integrity

- **Record access.** Resolve the authenticated user's scope on the server for detail pages, lists, exports and file downloads. A guardian needs a stored link to the child. A teacher needs the relevant assignment. Reject client-supplied role claims. Decide the school ownership model before finalising tenant keys.
- **Admissions and sessions.** Commit conversion of an application and creation of its enrolment together. A retry returns the previous outcome. Keep historical attendance and marks attached to their original enrolment when promoting a student.
- **Attendance and audit.** Unmarked students stay unmarked. Confirm daily versus per-period attendance before defining the unique key. Record who corrected a mark, when, and the old and new values.
- **Fees and gateways.** Use integer minor units or exact decimals. Commit the payment, allocations and receipt together. A confirmed ₹2,000 collection on a ₹5,000 invoice leaves ₹3,000 due. Verify gateway callbacks and deduplicate payment references. Replaying a confirmation must produce one receipt.
- **Limited resources.** Enforce capacity at commit time. Two concurrent requests for the last book copy can produce only one active loan.
- **Private data.** Use synthetic students in demos and tests. Keep database URLs, provider secrets and private files out of source control, screenshots and logs. Scope audit access to authorised staff.
- **Authentication and browser access.** Deny access unless the server establishes the required permission. Limit cross-origin requests to configured client origins where CORS is needed. If sessions use cookies, set appropriate cookie attributes and protect state-changing requests against CSRF. Apply rate limits to exposed sign-in and recovery endpoints. [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- **Operational logs.** Record structured diagnostics with request ID, route template, status and duration. Keep credentials, tokens, raw request bodies and private student or financial data out of general logs. Record sensitive changes in the permission-scoped audit trail with the actor, record and timestamp. [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)

## 5. Actions the AI may take

Implement the requested workflow, update the relevant documentation, run existing checks and add focused regression tests for the change. Use a sandbox provider or fixtures when developing integrations and identify simulated results clearly.

Ask before irreversible data changes or a material change of scope. Never reset production data, deploy from a planning request, initiate real payments or send real WhatsApp/SMS messages as a test. Do not invent school policy, weaken access checks to pass a test, or claim a provider integration works from a mocked response.

Keep actions specific to the task, expose unsaved edits and make errors readable on mobile. Avoid decorative AI badges, fake statistics, generic dashboard filler and controls that imply an unfinished feature works. [Design.md](Design.md)

## 6. Evidence before completion

1. Run the relevant lint and test commands and the project build for implementation changes. Use the commands that actually exist in the repository.
2. Exercise the changed workflow through its normal entry point. For Neon setup, start the app and verify a database write and read through the running API.
3. Check the failure that would matter to a school. For example, deny access to an unrelated child, retry an admission or payment, interrupt an attendance save, or look up last year's marks after promotion.
4. For mobile changes, verify the affected parent or teacher workflow on Android and check that the web view reads the same saved record.
5. Report what changed, which checks ran, their observed outcome and anything still unverified. Distinguish a successful build from a verified school workflow.

## 7. Development and review workflow

- Check the existing work before editing. Keep each change focused on one workflow and preserve changes already in progress. When using Git, review the staged diff for accidental files, secrets and unrelated edits before committing.
- Document the supported Node.js and npm versions, install and start commands, sample environment variables, migration command and test setup in the root README as Phase 1 takes shape. List variable names and safe example values in `.env.example`. Ignore local environment files, generated output and dependencies.
- Once Phase 1 defines the root scripts, use `npm ci` for clean verification and run `npm run lint`, `npm test` and `npm run build`. Use the same scripts in CI when repository hosting is configured. Tests that need a database or provider use an isolated test database or sandbox. [npm clean installs](https://docs.npmjs.com/cli/v11/commands/npm-ci/)
- Use focused unit tests for business rules and HTTP integration tests for persistence, validation and access checks. Cover the failure most likely to harm the workflow, such as a duplicate receipt or a teacher reading a class they do not teach. Verify PostgreSQL-specific constraints and transactions against PostgreSQL.
- In the handoff or pull request, describe the behaviour change and how to verify it. Include migrations, environment changes and web or Android compatibility when affected. Before releasing schema or configuration changes, confirm recovery steps and smoke-test the deployed workflow with an approved test account and synthetic records.
