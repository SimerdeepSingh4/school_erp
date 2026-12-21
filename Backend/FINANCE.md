# Fee permissions and review

Open **Finance → Requests & audit** to review decisions, inspect activity or manage locks. All three finance roles can see the school's balances, ledgers, fee structures and collection reports. Select a confirmed receipt in Reports to print it.

| Role | Default actions |
| --- | --- |
| Admin | Propose fee heads and schedules, assign active fees, request concessions, inspect all financial activity |
| Principal | Approve or reject proposals and adjustments, lock or unlock open sessions, inspect all financial activity, manage additional permissions |
| Accounts | Assign fees, collect full installments, clear cheques, request concessions, refunds and cancellations, record approved payouts, inspect own activity |

The principal can add operational permissions to a role across the school. Clearing those grants restores defaults. People with multiple roles receive the combined permissions. A different principal must review a request if its author also holds principal access. Approval, lock management, permission management and access to the full audit cannot be delegated through these settings.

## Daily use

1. An admin submits a fee head or structure. A principal checks the proposal and approves or rejects it. Existing active structures remain usable while a change waits for approval. Fee heads apply school-wide.
2. Admin or accounts staff assign active structures from Fee structures or an individual student ledger. A concession request specifies the reduction and reason. Approval reduces the installment balance. A full concession marks it waived.
3. Accounts staff collect fees and clear cheques. A confirmed payment can be submitted for cancellation or full refund with a reason. Cancellation takes effect on approval. A refund waits for accounts staff to issue the payment externally and record its reference. The person who approved it cannot record the payout.
4. Both completed reversals retain the payment record and reopen the installment. If the student no longer owes the fee, use the concession workflow. The ERP does not transfer funds or issue a gateway refund.
5. A principal records a reason to lock or unlock a session. A closed academic session cannot be unlocked here. Active online checkouts must finish or expire before locking. Viewing reports and printing confirmed receipts remain available.

## API and rollout

Under `/api/v1/fees`, head and structure writes return HTTP 202 with `requestId` and `status`. Clients must wait for approval before using a new record. The same response applies to POST requests for `concession`, `refund` and `cancel`. Use `GET /controls?sessionId=…&page=1` for review and paginated audit history. POST to `/requests/:id` with an action of `approve`, `reject` (include `note`) or `process` (include payout `reference`). Amounts use whole paise.

Deploy the UI and API together. Backend startup runs `013_fee_controls.js` on the configured MongoDB replica set. Back up the database first. The migration adds review and lock indexes and creates a unique index for live payments before removing the previous unconditional unique index. A rollback after recollection requires reconciliation because multiple historical payments may refer to the same installment. Preserve reversals and audit records.

Run `node --test Backend/test/feeControls.test.js Backend/test/fees.rules.test.js` for policy checks. Set `RUN_FEE_INTEGRATION=1` and run `node --test Backend/test/feeWorkflow.test.js` to exercise the Express routes with synthetic actors and records. The integration test creates and removes a randomly named database on the configured MongoDB server.
