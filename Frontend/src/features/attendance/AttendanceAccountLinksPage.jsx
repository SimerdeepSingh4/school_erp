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
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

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
      <td>{link.accountName}<span className="block text-xs text-muted-foreground">{link.accountEmail}</span></td>
      <td>{link.studentName}</td><td>{link.relationship}</td>
      <td>{link.isVerified ? "Verified" : "Pending"}</td>
      <td>{link.isVerified && <Button size="sm" variant="outline" disabled={busy} onClick={() => perform(
        () => saveAttendanceAccountLink(token, { accountId: link.accountId, studentId: link.studentId, relationship: link.relationship, verified: false }),
        "Parent link revoked.", link.id,
      )}>Revoke</Button>}</td>
    </tr>
  ));

  const studentLinks = data.studentAccounts.filter((account) => account.studentId).map((account) => (
    <tr key={account.id}>
      <td>{account.name}<span className="block text-xs text-muted-foreground">{account.email}</span></td>
      <td>{account.studentName}</td>
      <td><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => perform(
        () => unlinkStudentAttendanceAccount(token, account.id, account.studentId),
        "Student account unlinked.", account.id,
      )}>Unlink</Button></td>
    </tr>
  ));

  return <div className="space-y-4">
    <PageHeader title="Parent attendance access" context="Verified account links" />
    {error && <DataState kind="error" onRetry={() => setAttempt((value) => value + 1)}>{error}</DataState>}
    {message && <DataState>{message}</DataState>}
    <Panel title="Link a parent account to a student" description="Only verified links grant attendance access.">
      <form onSubmit={saveParentLink} className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid min-w-0 gap-1 text-sm">Parent account
          <select required value={accountId} onChange={(event) => setAccountId(event.target.value)} className="h-11 w-full min-w-0 rounded-md border bg-background px-3">
            <option value="">Select account</option>{data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.email}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">Student
          <select required value={studentId} onChange={(event) => setStudentId(event.target.value)} className="h-11 w-full min-w-0 rounded-md border bg-background px-3">
            <option value="">Select student</option>{data.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.admissionNumber}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">Relationship
          <input required maxLength={80} value={relationship} onChange={(event) => setRelationship(event.target.value)} className="h-11 w-full min-w-0 rounded-md border bg-background px-3" />
        </label>
        <div className="flex items-end"><Button type="submit" disabled={busy || !accountId || !studentId}>{busy ? "Saving…" : "Verify link"}</Button></div>
      </form>
    </Panel>
    <Panel title="Link student portal accounts" description="Unlink an existing record before assigning a different student.">
      <form onSubmit={saveStudentLink} className="grid gap-3 p-4 sm:grid-cols-3">
        <label className="grid min-w-0 gap-1 text-sm">Student account
          <select name="studentAccount" required className="h-11 w-full min-w-0 rounded-md border bg-background px-3"><option value="">Select account</option>{data.studentAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.email}{account.studentId ? ` (linked: ${account.studentName})` : ""}</option>)}</select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">Student record
          <select name="linkedStudent" required className="h-11 w-full min-w-0 rounded-md border bg-background px-3"><option value="">Select student</option>{data.students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.admissionNumber}</option>)}</select>
        </label>
        <div className="flex items-end"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Verify student link"}</Button></div>
      </form>
    </Panel>
    <Panel title="Manage Parent and Student roles" description="Grant roles to existing school accounts before linking them.">
      <ul className="divide-y divide-[#eef3f3] px-4">
        {data.schoolAccounts.map((account) => (
          <li key={account.id} className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-bold text-[#057878]">{account.name}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>{account.email}</span>
                {account.roles.length ? (
                  account.roles.map((r) => (
                    <span key={r} className="rounded-full bg-[#e4f2f2] px-2 py-0.5 text-[11px] font-bold capitalize text-[#057878]">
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
                        ? "rounded-full border-0 bg-[#B0435F] px-3.5 font-bold text-white shadow-xs hover:bg-[#91324B]"
                        : role === "parent"
                          ? "rounded-full border-0 bg-[#057878] px-3.5 font-bold text-white shadow-xs hover:bg-[#046060]"
                          : "rounded-full border-0 bg-[#B8860B] px-3.5 font-bold text-white shadow-xs hover:bg-[#9B7006]"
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
    </Panel>
    <Panel title="Existing Parent links"><div className="overflow-x-auto"><WorkspaceTable columns={[{ label: "Parent" }, { label: "Student" }, { label: "Relationship" }, { label: "Status" }, { label: "Action" }]}>{parentLinks}</WorkspaceTable></div></Panel>
    <Panel title="Student account links"><div className="overflow-x-auto"><WorkspaceTable columns={[{ label: "Student account" }, { label: "Student record" }, { label: "Action" }]}>{studentLinks}</WorkspaceTable></div></Panel>
    {!!recoveryAttempts.length && <Panel title="Account provisioning recovery" description="Passwords are never stored; retry links a known school account identity to its school account.">
      <ul className="divide-y divide-border px-4">{recoveryAttempts.map((record) => <li key={record.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div><p className="font-semibold">{record.fullName} · {record.email}</p><p className="text-xs text-muted-foreground">{record.role} · {record.status} · {record.createdAt}</p></div>
        {record.authUserId ? <Button type="button" size="sm" variant="outline" disabled={busy || busyId === record.id} onClick={() => perform(() => retryAuthProvisioningRecovery(token, record.id), "School account recovered.", record.id)}>Retry linking</Button> : <span className="text-xs text-muted-foreground">Manual school account reconciliation required</span>}
      </li>)}</ul>
    </Panel>}
  </div>;
}
