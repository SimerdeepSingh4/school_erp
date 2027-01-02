import { useEffect, useState } from "react";
import {
  fetchAttendanceAccountLinks,
  fetchAuthProvisioningRecovery,
  grantSchoolUserRole,
  retryAuthProvisioningRecovery,
  revokeSchoolUserRole,
  saveAttendanceAccountLink,
  saveStudentAttendanceAccountLink,
  unlinkStudentAttendanceAccount,
} from "@/api/admin.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const formFieldCls =
  "h-10 w-full min-w-0 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-medium text-[#15264B] transition-colors focus:border-[#1769E8] focus:ring-2 focus:ring-[#1769E8]/15 focus:outline-none";
const formLabelCls = "grid min-w-0 gap-1.5 text-xs font-bold tracking-wide text-[#1769E8] uppercase";

export function AttendanceAccountLinksPage({ token, canManageRecovery = false }) {
  const [data, setData] = useState({ accounts: [], students: [], links: [], studentAccounts: [], schoolAccounts: [] });
  const [recoveryAttempts, setRecoveryAttempts] = useState([]);
  const [accountId, setAccountId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [relationship, setRelationship] = useState("Parent");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [rolesPage, setRolesPage] = useState(1);
  const rolesPageSize = 10;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchAttendanceAccountLinks(token, controller.signal),
      canManageRecovery
        ? fetchAuthProvisioningRecovery(token, controller.signal).catch(() => ({ attempts: [] }))
        : Promise.resolve({ attempts: [] }),
    ])
      .then(([linksResult, recoveryResult]) => {
        if (controller.signal.aborted) return;
        setData(linksResult);
        setRecoveryAttempts(recoveryResult.attempts);
        setError("");
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [token, attempt, canManageRecovery]);

  async function perform(action, successMessage, id = "") {
    setBusy(true); setBusyId(id); setError(""); setMessage("");
    try {
      await action();
      setMessage(successMessage);
      setAttempt((value) => value + 1);
    } catch (failure) {
      setError(failure.message || "The request could not be completed.");
    } finally {
      setBusy(false); setBusyId("");
    }
  }

  function saveParentLink(event) {
    event.preventDefault();
    return perform(
      () => saveAttendanceAccountLink(token, { accountId, studentId, relationship, verified: true }),
      "Parent link verified.",
    );
  }

  function saveStudentLink(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return perform(
      () => saveStudentAttendanceAccountLink(token, {
        accountId: form.get("studentAccount"), studentId: form.get("linkedStudent"),
      }),
      "Student account linked and verified.",
    );
  }

  function changeRole(account, role) {
    return perform(
      () => account.roles.includes(role)
        ? revokeSchoolUserRole(token, account.id, role)
        : grantSchoolUserRole(token, account.id, role),
      `${role === "parent" ? "Parent" : "Student"} role updated.`, account.id,
    );
  }

  const parentLinks = data.links.map((link) => (
    <tr key={link.id}>
      <td>
        <span className="font-bold text-[#1769E8]">{link.accountName}</span>
        <span className="block text-xs text-muted-foreground">{link.accountEmail}</span>
      </td>
      <td className="font-semibold text-[#15264B]">{link.studentName}</td>
      <td>
        <span className="inline-flex rounded-full bg-[#EAF2FF] px-2.5 py-0.5 text-xs font-bold text-[#1769E8]">
          {link.relationship}
        </span>
      </td>
      <td>
        <StatusPill tone={link.isVerified ? "success" : "warning"}>
          {link.isVerified ? "Verified" : "Pending"}
        </StatusPill>
      </td>
      <td>
        {link.isVerified && (
          <Button
            size="sm"
            className="rounded-full border-0 bg-[#E5484D] px-3 font-bold text-white hover:bg-[#E5484D]"
            disabled={busy}
            onClick={() => perform(
              () => saveAttendanceAccountLink(token, { accountId: link.accountId, studentId: link.studentId, relationship: link.relationship, verified: false }),
              "Parent link revoked.", link.id,
            )}
          >
            Revoke
          </Button>
        )}
      </td>
    </tr>
  ));

  const studentLinks = data.studentAccounts.filter((account) => account.studentId).map((account) => (
    <tr key={account.id}>
      <td>
        <span className="font-bold text-[#1769E8]">{account.name}</span>
        <span className="block text-xs text-muted-foreground">{account.email}</span>
      </td>
      <td className="font-semibold text-[#15264B]">{account.studentName}</td>
      <td>
        <Button
          type="button"
          size="sm"
          className="rounded-full border-0 bg-[#E5484D] px-3 font-bold text-white hover:bg-[#E5484D]"
          disabled={busy}
          onClick={() => perform(
            () => unlinkStudentAttendanceAccount(token, account.id, account.studentId),
            "Student account unlinked.", account.id,
          )}
        >
          Unlink
        </Button>
      </td>
    </tr>
  ));

  return <div className="space-y-4">
    <PageHeader
      variant="banner"
      title="Parent attendance access"
      context="Verified account links"
      description="Link parent and student portal accounts to verified student records and manage family roles."
    />
    {error && <DataState kind="error" onRetry={() => setAttempt((value) => value + 1)}>{error}</DataState>}
    {message && (
      <p role="status" className="rounded-xl border border-[#08A66C]/30 bg-[#e6f5ef] px-4 py-2.5 text-sm font-semibold text-[#14533C]">
        {message}
      </p>
    )}
    <Panel title="Link a parent account to a student" description="Only verified links grant attendance access.">
      <form onSubmit={saveParentLink} className="grid gap-3.5 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto]">
        <label className={formLabelCls}>Parent account
          <select required value={accountId} onChange={(event) => setAccountId(event.target.value)} className={formFieldCls}>
            <option value="">Select account</option>{data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.email}</option>)}
          </select>
        </label>
        <label className={formLabelCls}>Student
          <select required value={studentId} onChange={(event) => setStudentId(event.target.value)} className={formFieldCls}>
            <option value="">Select student</option>{data.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.admissionNumber}</option>)}
          </select>
        </label>
        <label className={formLabelCls}>Relationship
          <input required maxLength={80} value={relationship} onChange={(event) => setRelationship(event.target.value)} className={formFieldCls} />
        </label>
        <div className="flex items-end">
          <Button
            type="submit"
            disabled={busy || !accountId || !studentId}
            className="h-10 w-full rounded-lg border-0 bg-[#1769E8] px-5 font-bold whitespace-nowrap text-white shadow-xs hover:bg-[#F08A16] disabled:opacity-50 lg:w-auto"
          >
            {busy ? "Saving…" : "Verify link"}
          </Button>
        </div>
      </form>
    </Panel>
    <Panel title="Link student portal accounts" description="Unlink an existing record before assigning a different student.">
      <form onSubmit={saveStudentLink} className="grid gap-3.5 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <label className={formLabelCls}>Student account
          <select name="studentAccount" required className={formFieldCls}><option value="">Select account</option>{data.studentAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.email}{account.studentId ? ` (linked: ${account.studentName})` : ""}</option>)}</select>
        </label>
        <label className={formLabelCls}>Student record
          <select name="linkedStudent" required className={formFieldCls}><option value="">Select student</option>{data.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.admissionNumber}</option>)}</select>
        </label>
        <div className="flex items-end">
          <Button
            type="submit"
            disabled={busy}
            className="h-10 w-full rounded-lg border-0 bg-[#1769E8] px-5 font-bold whitespace-nowrap text-white shadow-xs hover:bg-[#F08A16] disabled:opacity-50 lg:w-auto"
          >
            {busy ? "Saving…" : "Verify student link"}
          </Button>
        </div>
      </form>
    </Panel>
    <Panel title="Manage Parent and Student roles" description="Grant roles to existing school accounts before linking them.">
      {(() => {
        const totalRoles = data.schoolAccounts.length;
        const totalRolePages = Math.max(1, Math.ceil(totalRoles / rolesPageSize));
        const currentRolePage = Math.min(rolesPage, totalRolePages);
        const startIdx = (currentRolePage - 1) * rolesPageSize;
        const visibleAccounts = data.schoolAccounts.slice(startIdx, startIdx + rolesPageSize);
        return (
          <>
            <ul className="divide-y divide-[#F3F5FF] px-4">
              {visibleAccounts.map((account) => (
                <li key={account.id} className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-bold text-[#1769E8]">{account.name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{account.email}</span>
                      {account.roles.length ? (
                        account.roles.map((r) => (
                          <span key={r} className="rounded-full bg-[#EAF2FF] px-2 py-0.5 text-[11px] font-bold capitalize text-[#1769E8]">
                            {r}
                          </span>
                        ))
                      ) : (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">No roles</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {["parent", "student"].map((role) => {
                      const hasRole = account.roles.includes(role);
                      return (
                        <Button
                          key={role}
                          type="button"
                          size="sm"
                          disabled={busy || busyId === account.id}
                          onClick={() => changeRole(account, role)}
                          className={
                            hasRole
                              ? "rounded-full border-0 bg-[#E5484D] px-3.5 font-bold text-white shadow-xs hover:bg-[#91324B]"
                              : role === "parent"
                                ? "rounded-full border-0 bg-[#1769E8] px-3.5 font-bold text-white shadow-xs hover:bg-[#0B1F49]"
                                : "rounded-full border-0 bg-[#F08A16] px-3.5 font-bold text-white shadow-xs hover:bg-[#9B7006]"
                          }
                        >
                          {hasRole ? `Remove ${role}` : `Grant ${role}`}
                        </Button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
            {totalRoles > rolesPageSize && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-[#F8FAFC] px-4 py-2.5 text-xs">
                <span className="text-muted-foreground tabular-nums">
                  Showing <strong className="text-foreground">{startIdx + 1}–{Math.min(startIdx + rolesPageSize, totalRoles)}</strong> of <strong className="text-foreground">{totalRoles}</strong>
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={currentRolePage <= 1}
                    onClick={() => setRolesPage((p) => Math.max(1, p - 1))}
                    className="rounded-full border-[#E2E8F0] bg-white px-2.5 font-semibold text-[#15264B] hover:bg-[#EAF2FF] disabled:opacity-45"
                  >
                    Prev
                  </Button>
                  <span className="rounded-full bg-[#1769E8] px-3 py-1 text-xs font-bold text-white tabular-nums">
                    {currentRolePage} / {totalRolePages}
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={currentRolePage >= totalRolePages}
                    onClick={() => setRolesPage((p) => Math.min(totalRolePages, p + 1))}
                    className="rounded-full border-[#E2E8F0] bg-white px-2.5 font-semibold text-[#15264B] hover:bg-[#EAF2FF] disabled:opacity-45"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        );
      })()}
    </Panel>
    <Panel accent="blue" title="Existing Parent links"><div className="overflow-x-auto"><WorkspaceTable pageSize={10} columns={[{ label: "Parent" }, { label: "Student" }, { label: "Relationship" }, { label: "Status" }, { label: "Action" }]}>{parentLinks}</WorkspaceTable></div></Panel>
    <Panel accent="purple" title="Student account links"><div className="overflow-x-auto"><WorkspaceTable pageSize={10} columns={[{ label: "Student account" }, { label: "Student record" }, { label: "Action" }]}>{studentLinks}</WorkspaceTable></div></Panel>
    {!!recoveryAttempts.length && <Panel accent="orange" title="Account provisioning recovery" description="Passwords are never stored; retry links a known school account identity to its school account.">
      <ul className="divide-y divide-border px-4">{recoveryAttempts.map((record) => <li key={record.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div><p className="font-semibold">{record.fullName} · {record.email}</p><p className="text-xs text-muted-foreground">{record.role} · {record.status} · {record.createdAt}</p></div>
        {record.authUserId ? <Button type="button" size="sm" variant="outline" disabled={busy || busyId === record.id} onClick={() => perform(() => retryAuthProvisioningRecovery(token, record.id), "School account recovered.", record.id)}>Retry linking</Button> : <span className="text-xs text-muted-foreground">Manual school account reconciliation required</span>}
      </li>)}</ul>
    </Panel>}
  </div>;
}
