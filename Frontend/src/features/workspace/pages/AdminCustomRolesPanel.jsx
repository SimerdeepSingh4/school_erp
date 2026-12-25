import { useEffect, useState } from "react";
import { assignCustomRole, createCustomRole, fetchCustomRoles, fetchRoleAssignments, revokeCustomRole, updateCustomRole } from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

export function AdminCustomRolesPanel({ token }) {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ name: "", key: "", description: "", permissions: [] });
  const [editingRoleId, setEditingRoleId] = useState("");
  const [assignment, setAssignment] = useState({ roleDefinitionId: "", appUserId: "", scopeType: "school", scopeId: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const normalizedScopeType = String(assignment.scopeType ?? "").trim().toLowerCase();
  const scopeNeedsRecordId = [
    "academic_session",
    "session",
    "class",
    "section",
    "subject",
    "department",
    "employee",
    "payroll_period",
  ].includes(normalizedScopeType);

  async function load(signal) {
    const [roleResult, assignmentResult] = await Promise.all([fetchCustomRoles(token, signal), fetchRoleAssignments(token, signal)]);
    setRoles(roleResult.roles ?? []);
    setPermissions(roleResult.permissions ?? []);
    setAssignments(assignmentResult.assignments ?? []);
    const staffUsers = (assignmentResult.users ?? []).filter((user) => !user.roles?.some((role) => ["student", "parent"].includes(role)));
    setUsers(staffUsers);
    setAssignment((current) => ({ ...current, roleDefinitionId: current.roleDefinitionId || roleResult.roles?.find((role) => role.kind === "custom")?.id || "", appUserId: current.appUserId || staffUsers[0]?.id || "" }));
  }

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchCustomRoles(token, controller.signal), fetchRoleAssignments(token, controller.signal)])
      .then(([roleResult, assignmentResult]) => {
        if (controller.signal.aborted) return;
        setRoles(roleResult.roles ?? []);
        setPermissions(roleResult.permissions ?? []);
        setAssignments(assignmentResult.assignments ?? []);
        const staffUsers = (assignmentResult.users ?? []).filter((user) => !user.roles?.some((role) => ["student", "parent"].includes(role)));
        setUsers(staffUsers);
        setAssignment((current) => ({ roleDefinitionId: current.roleDefinitionId || roleResult.roles?.find((role) => role.kind === "custom")?.id || "", appUserId: current.appUserId || staffUsers[0]?.id || "" }));
      })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message || "Could not load custom roles."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);

  function togglePermission(key) {
    setForm((current) => ({ ...current, permissions: current.permissions.includes(key) ? current.permissions.filter((item) => item !== key) : [...current.permissions, key] }));
  }

  async function submitRole(event) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      if (editingRoleId) await updateCustomRole(token, editingRoleId, form);
      else await createCustomRole(token, form);
      setForm({ name: "", key: "", description: "", permissions: [] }); setEditingRoleId(""); await load(); setNotice(editingRoleId ? "Custom role updated." : "Custom role created.");
    } catch (err) { setError(err.message || "Could not create custom role."); } finally { setSaving(false); }
  }

  async function submitAssignment(event) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try { await assignCustomRole(token, { roleDefinitionId: assignment.roleDefinitionId, appUserId: assignment.appUserId, scopes: [{ scopeType: assignment.scopeType, ...(scopeNeedsRecordId && assignment.scopeId.trim() ? { scopeId: assignment.scopeId.trim() } : {}) }] }); await load(); setNotice("Role assigned."); }
    catch (err) { setError(err.message || "Could not assign role."); } finally { setSaving(false); }
  }

  async function revoke(assignmentId) {
    setSaving(true); setError("");
    try { await revokeCustomRole(token, assignmentId); await load(); setNotice("Role assignment revoked."); }
    catch (err) { setError(err.message || "Could not revoke role assignment."); } finally { setSaving(false); }
  }

  return <div className="space-y-4">
    <PageHeader title="Custom roles" context="Create role templates and assign scoped school work" />
    {error && <DataState kind="error">{error}</DataState>}
    {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}
    {loading ? <Panel><DataState kind="loading">Loading custom roles…</DataState></Panel> : <>
      <Panel title={editingRoleId ? "Edit role template" : "Create custom role"} description="Built-in role keys stay fixed. Permissions, names, and descriptions can be adjusted for this school.">
        <form onSubmit={submitRole} className="grid gap-3 p-4 sm:grid-cols-2">
          <input className="h-10 rounded-md border bg-card px-3" placeholder="Role name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          <input className="h-10 rounded-md border bg-card px-3" placeholder="Role key (optional)" value={form.key} onChange={(event) => setForm({ ...form, key: event.target.value })} disabled={Boolean(editingRoleId)} />
          <input className="h-10 rounded-md border bg-card px-3 sm:col-span-2" placeholder="Description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
            {permissions.map((permission) => <label key={permission.key} className="flex gap-2 text-sm"><input type="checkbox" checked={form.permissions.includes(permission.key)} onChange={() => togglePermission(permission.key)} />{permission.label}</label>)}
          </div>
          <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : editingRoleId ? "Save role" : "Create role"}</Button>{editingRoleId && <Button type="button" variant="outline" disabled={saving} onClick={() => { setEditingRoleId(""); setForm({ name: "", key: "", description: "", permissions: [] }); }}>Cancel</Button>}</div>
        </form>
      </Panel>
      <Panel title="Role templates" description="Edit permissions for built-in and custom roles without changing existing user assignments.">
        <WorkspaceTable caption="Role templates" columns={[{ label: "Role" }, { label: "Type" }, { label: "Permissions" }, { label: "Action" }]} empty="No role templates.">
          {roles.map((role) => <tr key={role.id}><td>{role.name}<span className="block text-xs text-muted-foreground">{role.key}</span></td><td>{role.kind === "custom" ? "Custom" : "Built-in"}</td><td>{role.permissions?.length ?? 0}</td><td><Button size="sm" variant="outline" onClick={() => { setEditingRoleId(role.id); setForm({ name: role.name, key: role.key, description: role.description ?? "", permissions: role.permissions ?? [] }); }}>Edit</Button></td></tr>)}
        </WorkspaceTable>
      </Panel>
      <Panel title="Assign custom role" description="Limit the assignment to the selected school, session, class, section, subject, or department scope.">
        <form onSubmit={submitAssignment} className="grid gap-3 p-4 sm:grid-cols-3">
          <select className="h-10 rounded-md border bg-card px-3" value={assignment.roleDefinitionId} onChange={(event) => setAssignment({ ...assignment, roleDefinitionId: event.target.value })} required><option value="">Select role</option>{roles.filter((role) => role.kind === "custom").map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select>
          <select className="h-10 rounded-md border bg-card px-3" value={assignment.appUserId} onChange={(event) => setAssignment({ ...assignment, appUserId: event.target.value })} required><option value="">Select staff account</option>{users.filter((user) => user.isActive).map((user) => <option key={user.id} value={user.id}>{user.fullName} · {user.email}</option>)}</select>
          <select className="h-10 rounded-md border bg-card px-3" value={assignment.scopeType} onChange={(event) => setAssignment({ ...assignment, scopeType: event.target.value, scopeId: "" })}><option value="school">Whole school</option><option value="academic_session">Academic session</option><option value="session">Session</option><option value="class">Class</option><option value="section">Section</option><option value="subject">Subject</option><option value="department">Department</option><option value="employee">Employee</option><option value="payroll_period">Payroll period</option><option value="own">Own records</option><option value="linked_children">Linked children</option></select>
          <input key={assignment.scopeType} className={scopeNeedsRecordId ? "h-10 rounded-md border bg-card px-3" : "hidden"} aria-hidden={!scopeNeedsRecordId} tabIndex={scopeNeedsRecordId ? 0 : -1} disabled={!scopeNeedsRecordId} placeholder="Scope record ID" value={scopeNeedsRecordId ? assignment.scopeId : ""} onChange={(event) => setAssignment({ ...assignment, scopeId: event.target.value })} required={scopeNeedsRecordId} />
          <Button type="submit" disabled={saving}>Assign role</Button>
        </form>
      </Panel>
      <Panel title="Current custom assignments">
        <WorkspaceTable caption="Custom role assignments" columns={[{ label: "User" }, { label: "Role" }, { label: "Scope" }, { label: "Status" }, { label: "Action" }]} empty="No custom role assignments.">
          {assignments.map((item) => <tr key={item.id}><td>{item.user?.fullName ?? item.appUserId}</td><td>{item.role?.name ?? item.roleDefinitionId}</td><td>{item.scopes?.map((scope) => scope.scopeType).join(", ") || "school"}</td><td>{item.revokedAt ? "Revoked" : "Active"}</td><td>{!item.revokedAt && <Button size="sm" variant="outline" disabled={saving} onClick={() => revoke(item.id)}>Revoke</Button>}</td></tr>)}
        </WorkspaceTable>
      </Panel>
    </>}
  </div>;
}
