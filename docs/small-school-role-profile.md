# Small-school role profile

This profile supports a school without a separate HR or payroll department.

The `accountant_payroll_officer` role template is seeded by migration `021_small_school_role_template.js`, but it is not assigned automatically to existing accounts.

## Recommended assignments

### School Admin

- Manage users and roles
- Manage school setup
- Assign staff permissions
- View audit history

### Principal

- Academic oversight
- Result publication
- Payroll approval
- Leave approval
- Finance approval

### Accountant + Payroll Officer

- Collect fees and issue receipts
- View payroll totals
- Prepare payroll
- Disburse approved salaries
- Post approved financial transactions
- Cannot approve their own payroll
- Cannot view private HR records

### Teacher

- Assigned classes
- Attendance
- Homework and academic work
- Marks entry
- Own leave
- Own salary slips

## Activation rules

1. An Admin assigns `accountant_payroll_officer` to the selected staff account.
2. The school explicitly enables `payroll.accountantCanProcess` in Authorization Policy.
3. `payroll.principalApprovalRequired` remains enabled.
4. Payroll approval and disbursement must be performed by different users.
5. HR-sensitive employee fields remain protected by separate permissions and are not included in this template.

The template grants capabilities only. Payroll records still require school scope, payroll-period scope, approval state and separation-of-duties checks.
