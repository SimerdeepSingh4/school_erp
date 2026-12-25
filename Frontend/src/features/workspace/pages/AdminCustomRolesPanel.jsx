import { useEffect, useRef, useState } from "react";
import { assignCustomRole, createCustomRole, fetchCustomRoles, fetchRoleAssignments, revokeCustomRole, updateCustomRole } from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const SCOPED_TYPES = [
  "academic_session",
  "session",
  "class",
  "section",
  "subject",
  "department",
  "employee",
  "payroll_period",
];

const ADMIN_REQUIRED_PERMISSIONS = new Set(["school.admin.manage", "roles.manage"]);

function formatScopeLabel(scope) {
  const label = String(scope?.scopeType ?? "school").replaceAll("_", " ");
  return scope?.scopeId ? `${label}: ${scope.scopeId}` : label;
}

function formatDate(value) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= 0) return "";
  return parsed.toISOString().slice(0, 10);
}

export function AdminCustomRolesPanel({ token }) {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ name: "", key: "", description: "", permissions: [] });
  const [editingRole, setEditingRole] = useState(null);
  const [copyRoleId, setCopyRoleId] = useState("");
  const [permissionSearch, setPermissionSearch] = useState("");
  const [assignment, setAssignment] = useState({
    roleDefinitionId: "",
    appUserId: "",
    scopeType: "school",
    scopeId: "",
    startsAt: "",
    endsAt: "",
  });
  const [showRevoked, setShowRevoked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const editorRef = useRef(null);

  const editingRoleId = editingRole?.id ?? "";
  const isEditingBuiltInAdmin = editingRole?.kind === "built_in" && editingRole?.key === "admin";
  const normalizedScopeType = String(assignment.scopeType ?? "school").trim().toLowerCase();
  const scopeNeedsRecordId = SCOPED_TYPES.includes(normalizedScopeType);
  const customRoles = roles.filter((role) => role.kind === "custom");
  const activeStaffUsers = users.filter((user) => user.isActive);
  const visibleAssignments = showRevoked ? assignments : assignments.filter((item) => !item.revokedAt);

  const permissionQuery = permissionSearch.trim().toLowerCase();
  const visiblePermissions = permissions.filter((permission) => !permissionQuery || `${permission.key} ${permission.label}`.toLowerCase().includes(permissionQuery));
  const permissionGroups = visiblePermissions.reduce((groups, permission) => {
    const group = permission.key.split(".")[0];
    if (!groups[group]) groups[group] = [];
    groups[group].push(permission);
    return groups;
  }, {});

  function applyLoadedState(roleResult, assignmentResult) {
    const loadedRoles = roleResult.roles ?? [];
    const loadedUsers = (assignmentResult.users ?? []).filter((user) => !user.roles?.some((role) => ["student", "parent"].includes(role)));
    const firstCustomRoleId = loadedRoles.find((role) => role.kind === "custom")?.id || "";
    const firstActiveUserId = loadedUsers.find((user) => user.isActive)?.id || "";
    setRoles(loadedRoles);
    setPermissions(roleResult.permissions ?? []);
    setAssignments(assignmentResult.assignments ?? []);
    setUsers(loadedUsers);
    setAssignment((current) => ({
      ...current,
      roleDefinitionId: current.roleDefinitionId && loadedRoles.some((role) => role.kind === "custom" && role.id === current.roleDefinitionId)
        ? current.roleDefinitionId
        : firstCustomRoleId,
      appUserId: current.appUserId && loadedUsers.some((user) => user.isActive && user.id === current.appUserId)
        ? current.appUserId
        : firstActiveUserId,
      scopeType: current.scopeType || "school",
    }));
  }

  async function load(signal) {
    const [roleResult, assignmentResult] = await Promise.all([
      fetchCustomRoles(token, signal),
      fetchRoleAssignments(token, signal),
    ]);
    applyLoadedState(roleResult, assignmentResult);
  }

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchCustomRoles(token, controller.signal), fetchRoleAssignments(token, controller.signal)])
      .then(([roleResult, assignmentResult]) => {
        if (controller.signal.aborted) return;
        applyLoadedState(roleResult, assignmentResult);
      })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message || "Could not load custom roles."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);

  function resetForm() {
    setForm({ name: "", key: "", description: "", permissions: [] });
    setEditingRole(null);
    setCopyRoleId("");
    setPermissionSearch("");
  }

  function startEditing(role) {
    setEditingRole(role);
    setCopyRoleId("");
    setPermissionSearch("");
    setError("");
    setNotice("");
    setForm({
      name: role.name,
      key: role.key,
      description: role.description ?? "",
      permissions: role.permissions ?? [],
    });
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function togglePermission(key) {
    if (isEditingBuiltInAdmin && ADMIN_REQUIRED_PERMISSIONS.has(key)) return;
    setForm((current) => ({
      ...current,
      permissions: current.permissions.includes(key)
        ? current.permissions.filter((item) => item !== key)
        : [...current.permissions, key],
    }));
  }

  function copyRolePermissions(roleId) {
    setCopyRoleId(roleId);
    if (!roleId) {
      setForm((current) => ({
        ...current,
        permissions: isEditingBuiltInAdmin ? [...ADMIN_REQUIRED_PERMISSIONS] : [],
      }));
      return;
    }
    const source = roles.find((role) => role.id === roleId);
    const copied = source?.permissions ?? [];
    setForm((current) => ({
      ...current,
      permissions: isEditingBuiltInAdmin
        ? [...new Set([...copied, ...ADMIN_REQUIRED_PERMISSIONS])]
        : copied,
    }));
  }

  function togglePermissionGroup(groupPermissions) {
    const keys = groupPermissions.map((permission) => permission.key);
    const allSelected = keys.every((key) => form.permissions.includes(key));
    setForm((current) => {
      if (allSelected) {
        const next = current.permissions.filter((permission) => !keys.includes(permission) || (isEditingBuiltInAdmin && ADMIN_REQUIRED_PERMISSIONS.has(permission)));
        return { ...current, permissions: next };
      }
      return { ...current, permissions: [...new Set([...current.permissions, ...keys])] };
    });
  }

  async function submitRole(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        name: form.name.trim(),
        key: form.key.trim(),
        description: form.description.trim(),
        permissions: isEditingBuiltInAdmin
          ? [...new Set([...form.permissions, ...ADMIN_REQUIRED_PERMISSIONS])]
          : form.permissions,
      };
      if (editingRoleId) await updateCustomRole(token, editingRoleId, payload);
      else await createCustomRole(token, payload);
      resetForm();
      await load();
      setNotice(editingRoleId ? "Role updated. Changes apply on each user’s next request." : "Custom role created.");
    } catch (err) {
      setError(err.message || "Could not save role.");
    } finally {
      setSaving(false);
    }
  }

  async function submitAssignment(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const scopeType = assignment.scopeType || "school";
      const payload = {
        roleDefinitionId: assignment.roleDefinitionId,
        appUserId: assignment.appUserId,
        ...(assignment.startsAt ? { startsAt: assignment.startsAt } : {}),
        ...(assignment.endsAt ? { endsAt: assignment.endsAt } : {}),
        scopes: [{
          scopeType,
          ...(scopeNeedsRecordId && assignment.scopeId.trim() ? { scopeId: assignment.scopeId.trim() } : {}),
        }],
      };
      await assignCustomRole(token, payload);
      setAssignment((current) => ({ ...current, scopeId: "", startsAt: "", endsAt: "" }));
      await load();
      setNotice("Role assigned. The user will see the updated access on their next request or refresh.");
    } catch (err) {
      setError(err.message || "Could not assign role.");
    } finally {
      setSaving(false);
    }
  }

  async function revoke(item) {
    const label = `${item.role?.name ?? item.roleDefinitionId} from ${item.user?.fullName ?? item.appUserId}`;
    if (!window.confirm(`Revoke ${label}?`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await revokeCustomRole(token, item.id);
      await load();
      setNotice("Role assignment revoked.");
    } catch (err) {
      setError(err.message || "Could not revoke role assignment.");
    } finally {
      setSaving(false);
    }
  }

  const canAssign = !saving && Boolean(assignment.roleDefinitionId) && Boolean(assignment.appUserId) && (!scopeNeedsRecordId || Boolean(assignment.scopeId.trim()));

  return <div className="space-y-4">
    <PageHeader title="Roles & permissions" context="Edit built-in templates, create custom roles, and assign scoped school work" />
    {error && <DataState kind="error">{error}</DataState>}
    {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}
    {loading ? <Panel><DataState kind="loading">Loading custom roles…</DataState></Panel> : <>
      <div ref={editorRef}>
        <Panel title={editingRoleId ? `Edit role template: ${editingRole.name}` : "Create custom role"} description="Built-in role keys stay fixed. Permissions, names, and descriptions can be adjusted for this school.">
          <form onSubmit={submitRole} className="grid gap-3 p-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">
              Role name
              <input className="h-10 rounded-md border bg-card px-3 font-normal" placeholder="e.g. Transport Coordinator" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Role key {editingRoleId ? "(fixed)" : "(optional)"}
              <input className="h-10 rounded-md border bg-card px-3 font-normal disabled:opacity-60" placeholder="e.g. transport_coordinator" value={form.key} onChange={(event) => setForm({ ...form, key: event.target.value })} disabled={Boolean(editingRoleId)} />
            </label>
            <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
              Description
              <input className="h-10 rounded-md border bg-card px-3 font-normal" placeholder="Explain what this role is allowed to do" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </label>
            {isEditingBuiltInAdmin && (
              <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
                School Administrator must keep <strong>Manage school administration</strong> and <strong>Manage school roles and permissions</strong> to prevent locking out all admins.
              </p>
            )}
            <div className="grid gap-3 rounded-md border bg-muted/30 p-3 sm:col-span-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold">
                  Start from an existing role
                  <select className="h-10 rounded-md border bg-card px-3 font-normal" value={copyRoleId} onChange={(event) => copyRolePermissions(event.target.value)}>
                    <option value="">Start from blank role</option>
                    {roles.map((role) => <option key={role.id} value={role.id}>{role.name} ({role.kind === "custom" ? "Custom" : "Built-in"})</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Find permissions
                  <input className="h-10 rounded-md border bg-card px-3 font-normal" placeholder="Search by work or module (e.g. transport)" value={permissionSearch} onChange={(event) => setPermissionSearch(event.target.value)} />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">Selected: <strong>{form.permissions.length}</strong> permission{form.permissions.length === 1 ? "" : "s"}. Copy a role’s starting permissions, then adjust only the work this staff member should receive.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(permissionGroups).map(([group, groupPermissions]) => {
                  const allSelected = groupPermissions.every((permission) => form.permissions.includes(permission.key));
                  return <section key={group} className="rounded-md border bg-card">
                    <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                      <h3 className="text-sm font-semibold capitalize">{group.replaceAll("_", " ")}</h3>
                      <Button type="button" size="sm" variant="ghost" onClick={() => togglePermissionGroup(groupPermissions)}>{allSelected ? "Clear group" : "Select group"}</Button>
                    </div>
                    <div className="grid gap-2 p-3">
                      {groupPermissions.map((permission) => {
                        const locked = isEditingBuiltInAdmin && ADMIN_REQUIRED_PERMISSIONS.has(permission.key);
                        return <label key={permission.key} className="flex items-start gap-2 text-sm">
                          <input type="checkbox" className="mt-0.5" checked={form.permissions.includes(permission.key)} disabled={locked} onChange={() => togglePermission(permission.key)} />
                          <span>
                            {permission.label}
                            <span className="block text-xs text-muted-foreground">{permission.key}</span>
                          </span>
                        </label>;
                      })}
                    </div>
                  </section>;
                })}
              </div>
              {!visiblePermissions.length && <p className="text-sm text-muted-foreground">No permissions match your search.</p>}
            </div>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={saving || !form.name.trim()}>{saving ? "Saving…" : editingRoleId ? "Save role" : "Create role"}</Button>
              {editingRoleId && <Button type="button" variant="outline" disabled={saving} onClick={resetForm}>Cancel</Button>}
            </div>
          </form>
        </Panel>
      </div>

      <Panel title="Role templates" description="Edit built-in role permissions or use a template as the starting point for a custom staff role. Built-in role assignments are granted in Users & access.">
        <WorkspaceTable caption="Role templates" columns={[{ label: "Role" }, { label: "Type" }, { label: "Permissions" }, { label: "Action" }]} empty="No role templates.">
          {roles.map((role) => <tr key={role.id}>
            <td>{role.name}<span className="block text-xs text-muted-foreground">{role.key}</span></td>
            <td><StatusPill tone={role.kind === "custom" ? "info" : "muted"}>{role.kind === "custom" ? "Custom" : "Built-in"}</StatusPill></td>
            <td>{role.permissions?.length ?? 0}</td>
            <td><Button size="sm" variant="outline" onClick={() => startEditing(role)}>Edit</Button></td>
          </tr>)}
        </WorkspaceTable>
      </Panel>

      <Panel title="Assign custom role" description="Assign a custom role to a staff account. Limit it to the whole school or a specific session, class, section, subject, or department.">
        {!customRoles.length ? (
          <div className="p-4 text-sm text-muted-foreground">Create a custom role above before assigning one to a staff member.</div>
        ) : (
          <form onSubmit={submitAssignment} className="grid gap-3 p-4 sm:grid-cols-3">
            <label className="grid gap-1 text-sm font-semibold">
              Custom role
              <select className="h-10 rounded-md border bg-card px-3 font-normal" value={assignment.roleDefinitionId} onChange={(event) => setAssignment({ ...assignment, roleDefinitionId: event.target.value })} required>
                <option value="">Select role</option>
                {customRoles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Staff account
              <select className="h-10 rounded-md border bg-card px-3 font-normal" value={assignment.appUserId} onChange={(event) => setAssignment({ ...assignment, appUserId: event.target.value })} required>
                <option value="">Select staff account</option>
                {activeStaffUsers.map((user) => <option key={user.id} value={user.id}>{user.fullName} · {user.email}{user.roles?.length ? ` (${user.roles.join(", ")})` : ""}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Scope
              <select className="h-10 rounded-md border bg-card px-3 font-normal" value={assignment.scopeType} onChange={(event) => setAssignment({ ...assignment, scopeType: event.target.value, scopeId: "" })}>
                <option value="school">Whole school</option>
                <option value="academic_session">Academic session</option>
                <option value="session">Session</option>
                <option value="class">Class</option>
                <option value="section">Section</option>
                <option value="subject">Subject</option>
                <option value="department">Department</option>
                <option value="employee">Employee</option>
                <option value="payroll_period">Payroll period</option>
                <option value="own">Own records</option>
                <option value="linked_children">Linked children</option>
              </select>
            </label>
            {scopeNeedsRecordId && (
              <label className="grid gap-1 text-sm font-semibold">
                Scope record ID
                <input key={assignment.scopeType} className="h-10 rounded-md border bg-card px-3 font-normal" placeholder={`Enter ${normalizedScopeType.replaceAll("_", " ")} ID`} value={assignment.scopeId} onChange={(event) => setAssignment({ ...assignment, scopeId: event.target.value })} required />
              </label>
            )}
            <label className="grid gap-1 text-sm font-semibold">
              Starts on (optional)
              <input type="date" className="h-10 rounded-md border bg-card px-3 font-normal" value={assignment.startsAt} onChange={(event) => setAssignment({ ...assignment, startsAt: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Ends on (optional)
              <input type="date" className="h-10 rounded-md border bg-card px-3 font-normal" value={assignment.endsAt} onChange={(event) => setAssignment({ ...assignment, endsAt: event.target.value })} />
            </label>
            <div className="flex items-end">
              <Button type="submit" disabled={!canAssign}>{saving ? "Assigning…" : "Assign role"}</Button>
            </div>
          </form>
        )}
      </Panel>

      <Panel
        title="Current custom assignments"
        description="Built-in role assignments are managed under Users & access. Revoked custom roles can be reassigned above."
        action={
          <Button type="button" size="sm" variant="outline" onClick={() => setShowRevoked((value) => !value)}>
            {showRevoked ? "Hide revoked" : "Show revoked"}
          </Button>
        }
      >
        <WorkspaceTable caption="Custom role assignments" columns={[{ label: "User" }, { label: "Role" }, { label: "Scope" }, { label: "Dates" }, { label: "Status" }, { label: "Action" }]} empty={showRevoked ? "No custom role assignments." : "No active custom role assignments."}>
          {visibleAssignments.map((item) => {
            const start = formatDate(item.startsAt);
            const end = formatDate(item.endsAt);
            return <tr key={item.id}>
              <td>
                {item.user?.fullName ?? item.appUserId}
                {item.user?.email && <span className="block text-xs text-muted-foreground">{item.user.email}</span>}
              </td>
              <td>
                {item.role?.name ?? item.roleDefinitionId}
                {item.role?.key && <span className="block text-xs text-muted-foreground">{item.role.key}</span>}
              </td>
              <td className="capitalize">{item.scopes?.map(formatScopeLabel).join(", ") || "school"}</td>
              <td className="text-xs text-muted-foreground">{start || end ? `${start || "Immediate"} → ${end || "No expiry"}` : "No expiry"}</td>
              <td><StatusPill tone={item.revokedAt ? "error" : "success"}>{item.revokedAt ? "Revoked" : "Active"}</StatusPill></td>
              <td>{!item.revokedAt && <Button size="sm" variant="outline" disabled={saving} onClick={() => revoke(item)}>Revoke</Button>}</td>
            </tr>;
          })}
        </WorkspaceTable>
      </Panel>
    </>}
  </div>;
}
