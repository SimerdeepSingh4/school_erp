import { useEffect, useRef, useState } from "react";
import { assignCustomRole, createCustomRole, deleteCustomRole, fetchCustomRoles, fetchEffectiveAccessPreview, fetchRoleAssignments, fetchRoleChangeAudits, fetchRoleScopeOptions, revokeCustomRole, updateCustomRole } from "@/api/adminControls.api.js";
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
const AUTOMATIC_STAFF_PERMISSIONS = new Set(["attendance.self", "leave.request_own", "payroll.view_own"]);

function formatScopeLabel(scope, scopeOptions = {}) {
  const type = String(scope?.scopeType ?? "school");
  const label = type.replaceAll("_", " ");
  if (!scope?.scopeId) return label;
  const match = (scopeOptions[type] ?? []).find((opt) => String(opt.id) === String(scope.scopeId));
  return `${label}: ${match?.label ?? scope.scopeId}`;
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
  const [scopeOptions, setScopeOptions] = useState({});
  const [previewUserId, setPreviewUserId] = useState("");
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [roleAudits, setRoleAudits] = useState([]);
  const [auditsLoading, setAuditsLoading] = useState(false);
  const [form, setForm] = useState({ name: "", key: "", description: "", permissions: [] });
  const [editingRole, setEditingRole] = useState(null);
  const [copyRoleId, setCopyRoleId] = useState("");
  const [permissionSearch, setPermissionSearch] = useState("");
  const [assignment, setAssignment] = useState({
    roleDefinitionId: "",
    appUserId: "",
    appUserIds: [],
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
  const currentScopeChoices = scopeOptions[normalizedScopeType] ?? [];
  const customRoles = roles.filter((role) => role.kind === "custom" && role.isActive !== false);
  const activeStaffUsers = users.filter((user) => user.isActive);
  const visibleAssignments = showRevoked ? assignments : assignments.filter((item) => !item.revokedAt);

  const permissionQuery = permissionSearch.trim().toLowerCase();
  const visiblePermissions = permissions
    .filter((permission) => !AUTOMATIC_STAFF_PERMISSIONS.has(permission.key))
    .filter((permission) => !permissionQuery || `${permission.key} ${permission.label}`.toLowerCase().includes(permissionQuery));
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
    Promise.all([
      fetchCustomRoles(token, controller.signal),
      fetchRoleAssignments(token, controller.signal),
      fetchRoleScopeOptions(token, controller.signal).catch(() => ({ options: {} })),
    ])
      .then(([roleResult, assignmentResult, scopeResult]) => {
        if (controller.signal.aborted) return;
        applyLoadedState(roleResult, assignmentResult);
        setScopeOptions(scopeResult?.options ?? {});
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
    const targetIds = assignment.appUserIds?.length
      ? assignment.appUserIds
      : assignment.appUserId
        ? [assignment.appUserId]
        : [];
    if (!targetIds.length) return;
    setSaving(true);
    setError("");
    setNotice("");
    const scopeType = assignment.scopeType || "school";
    const basePayload = {
      roleDefinitionId: assignment.roleDefinitionId,
      ...(assignment.startsAt ? { startsAt: assignment.startsAt } : {}),
      ...(assignment.endsAt ? { endsAt: assignment.endsAt } : {}),
      scopes: [{
        scopeType,
        ...(scopeNeedsRecordId && assignment.scopeId.trim() ? { scopeId: assignment.scopeId.trim() } : {}),
      }],
    };
    let assignedCount = 0;
    const failures = [];
    try {
      for (const appUserId of targetIds) {
        try {
          await assignCustomRole(token, { ...basePayload, appUserId });
          assignedCount += 1;
        } catch (err) {
          const user = activeStaffUsers.find((u) => u.id === appUserId);
          failures.push(`${user?.fullName ?? appUserId}: ${err.message || "failed"}`);
        }
      }
      setAssignment((current) => ({ ...current, scopeId: "", startsAt: "", endsAt: "", appUserIds: [] }));
      await load();
      if (assignedCount > 0) {
        setNotice(`Role assigned to ${assignedCount} staff account${assignedCount === 1 ? "" : "s"}.${failures.length ? ` Skipped ${failures.length}.` : ""}`);
      }
      if (failures.length) {
        setError(failures.join(" · "));
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggleRoleActive(role) {
    const nextActive = role.isActive === false;
    const label = role.kind === "custom" ? "custom role" : "built-in role";
    if (!window.confirm(`${nextActive ? "Enable" : "Disable"} ${label} "${role.name}"?`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await updateCustomRole(token, role.id, { isActive: nextActive });
      await load();
      setNotice(`Role ${nextActive ? "enabled" : "disabled"}.`);
    } catch (err) {
      setError(err.message || "Could not update role status.");
    } finally {
      setSaving(false);
    }
  }

  async function removeRole(role) {
    if (!window.confirm(`Delete custom role "${role.name}"? This cannot be undone.`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await deleteCustomRole(token, role.id);
      if (editingRoleId === role.id) resetForm();
      await load();
      setNotice("Custom role deleted.");
    } catch (err) {
      setError(err.message || "Could not delete custom role.");
    } finally {
      setSaving(false);
    }
  }

  async function loadRoleAudits() {
    setAuditsLoading(true);
    try {
      const res = await fetchRoleChangeAudits(token);
      setRoleAudits(res?.audits ?? []);
    } catch (err) {
      setError(err.message || "Could not load role change audit history.");
    } finally {
      setAuditsLoading(false);
    }
  }

  async function loadAccessPreview(userId) {
    if (!userId) { setPreviewData(null); return; }
    setPreviewLoading(true);
    setError("");
    try {
      const result = await fetchEffectiveAccessPreview(token, userId);
      setPreviewData(result);
    } catch (err) {
      setError(err.message || "Could not load effective permissions preview.");
      setPreviewData(null);
    } finally {
      setPreviewLoading(false);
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

  const selectedTargetCount = assignment.appUserIds?.length || (assignment.appUserId ? 1 : 0);
  const canAssign = !saving && Boolean(assignment.roleDefinitionId) && selectedTargetCount > 0 && (!scopeNeedsRecordId || Boolean(assignment.scopeId.trim()));

  function toggleBulkUser(userId) {
    setAssignment((current) => {
      const next = current.appUserIds.includes(userId)
        ? current.appUserIds.filter((id) => id !== userId)
        : [...current.appUserIds, userId];
      return { ...current, appUserIds: next };
    });
  }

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
              <p className="text-xs text-muted-foreground">
                Selected: <strong>{form.permissions.filter((key) => !AUTOMATIC_STAFF_PERMISSIONS.has(key)).length}</strong> additional permission{form.permissions.filter((key) => !AUTOMATIC_STAFF_PERMISSIONS.has(key)).length === 1 ? "" : "s"}.
              </p>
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
        <WorkspaceTable caption="Role templates" columns={[{ label: "Role" }, { label: "Type" }, { label: "Status" }, { label: "Permissions" }, { label: "Action" }]} empty="No role templates.">
          {roles.map((role) => <tr key={role.id}>
            <td>{role.name}<span className="block text-xs text-muted-foreground">{role.key}</span></td>
            <td><StatusPill tone={role.kind === "custom" ? "info" : "muted"}>{role.kind === "custom" ? "Custom" : "Built-in"}</StatusPill></td>
            <td><StatusPill tone={role.isActive === false ? "error" : "success"}>{role.isActive === false ? "Inactive" : "Active"}</StatusPill></td>
            <td>{role.permissions?.length ?? 0}</td>
            <td className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" disabled={saving} onClick={() => startEditing(role)}>Edit</Button>
              {!(role.kind === "built_in" && role.key === "admin") && (
                <Button size="sm" variant="outline" disabled={saving} onClick={() => toggleRoleActive(role)}>
                  {role.isActive === false ? "Enable" : "Disable"}
                </Button>
              )}
              {role.kind === "custom" && (
                <Button size="sm" variant="destructive" disabled={saving} onClick={() => removeRole(role)}>
                  Delete
                </Button>
              )}
            </td>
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
                Select {normalizedScopeType.replaceAll("_", " ")}
                {currentScopeChoices.length > 0 ? (
                  <select
                    key={assignment.scopeType}
                    className="h-10 rounded-md border bg-card px-3 font-normal"
                    value={assignment.scopeId}
                    onChange={(event) => setAssignment({ ...assignment, scopeId: event.target.value })}
                    required
                  >
                    <option value="">Choose {normalizedScopeType.replaceAll("_", " ")}</option>
                    {currentScopeChoices.map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    key={assignment.scopeType}
                    className="h-10 rounded-md border bg-card px-3 font-normal"
                    placeholder={`Enter ${normalizedScopeType.replaceAll("_", " ")} ID`}
                    value={assignment.scopeId}
                    onChange={(event) => setAssignment({ ...assignment, scopeId: event.target.value })}
                    required
                  />
                )}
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
              <Button type="submit" disabled={!canAssign}>
                {saving ? "Assigning…" : selectedTargetCount > 1 ? `Assign to ${selectedTargetCount} staff` : "Assign role"}
              </Button>
            </div>
            {activeStaffUsers.length > 1 && (
              <div className="grid gap-2 rounded-md border bg-muted/30 p-3 sm:col-span-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold">
                    Bulk select staff ({assignment.appUserIds.length} selected — leave empty to assign only the single account above)
                  </p>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setAssignment((current) => ({ ...current, appUserIds: activeStaffUsers.map((u) => u.id) }))}>Select all</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setAssignment((current) => ({ ...current, appUserIds: [] }))}>Clear</Button>
                  </div>
                </div>
                <div className="grid max-h-44 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                  {activeStaffUsers.map((user) => (
                    <label key={user.id} className="flex items-center gap-2 rounded border bg-card px-2.5 py-1.5 text-xs">
                      <input type="checkbox" checked={assignment.appUserIds.includes(user.id)} onChange={() => toggleBulkUser(user.id)} />
                      <span className="truncate">{user.fullName}{user.roles?.length ? ` (${user.roles.join(", ")})` : ""}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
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
              <td className="capitalize">{item.scopes?.map((scope) => formatScopeLabel(scope, scopeOptions)).join(", ") || "school"}</td>
              <td className="text-xs text-muted-foreground">{start || end ? `${start || "Immediate"} → ${end || "No expiry"}` : "No expiry"}</td>
              <td><StatusPill tone={item.revokedAt ? "error" : "success"}>{item.revokedAt ? "Revoked" : "Active"}</StatusPill></td>
              <td>{!item.revokedAt && <Button size="sm" variant="outline" disabled={saving} onClick={() => revoke(item)}>Revoke</Button>}</td>
            </tr>;
          })}
        </WorkspaceTable>
      </Panel>
      <Panel
        title="Preview staff access"
        description="Inspect a staff member's combined built-in and custom roles, effective permissions, and assigned scopes."
      >
        <div className="flex flex-wrap items-end gap-3 p-4">
          <label className="grid min-w-72 flex-1 gap-1 text-sm font-semibold">
            Select staff account
            <select
              className="h-10 rounded-md border bg-card px-3 font-normal"
              value={previewUserId}
              onChange={(event) => {
                setPreviewUserId(event.target.value);
                loadAccessPreview(event.target.value);
              }}
            >
              <option value="">Choose a staff member to preview</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName} · {user.email}{user.roles?.length ? ` (${user.roles.join(", ")})` : ""}
                </option>
              ))}
            </select>
          </label>
          <Button type="button" variant="outline" disabled={!previewUserId || previewLoading} onClick={() => loadAccessPreview(previewUserId)}>
            {previewLoading ? "Loading…" : "Refresh preview"}
          </Button>
        </div>
        {previewLoading && <DataState kind="loading">Calculating effective permissions…</DataState>}
        {!previewLoading && previewData && (
          <div className="space-y-3 border-t border-border p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Roles:</span>
              {previewData.allRoles?.length
                ? previewData.allRoles.map((roleKey) => (
                    <StatusPill key={roleKey} tone={previewData.customRoles?.includes(roleKey) ? "info" : "muted"}>
                      {roleKey}
                    </StatusPill>
                  ))
                : <span className="text-muted-foreground">None</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Scopes:</span>
              {Object.keys(previewData.scopes ?? {}).length
                ? Object.entries(previewData.scopes).map(([type, values]) => (
                    <span key={type} className="rounded-md border bg-muted/40 px-2 py-0.5 text-xs">
                      {type.replaceAll("_", " ")}: {values.join(", ")}
                    </span>
                  ))
                : <span className="text-muted-foreground">Default / own records</span>}
            </div>
            <div>
              <p className="mb-2 font-semibold">Effective permissions ({previewData.permissions?.length ?? 0})</p>
              <div className="flex flex-wrap gap-1.5">
                {(previewData.permissions ?? []).map((perm) => (
                  <span key={perm.key} title={perm.key} className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs">
                    {perm.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </Panel>
      <Panel
        title="Role change audit history"
        description="Track who created, edited, assigned, reassigned, revoked, or deleted roles."
        action={
          <Button type="button" size="sm" variant="outline" disabled={auditsLoading} onClick={loadRoleAudits}>
            {auditsLoading ? "Loading…" : roleAudits.length ? "Refresh audit" : "Load audit history"}
          </Button>
        }
      >
        <WorkspaceTable
          caption="Role change audit history"
          columns={[{ label: "Action" }, { label: "Role" }, { label: "Target user" }, { label: "Changed by" }, { label: "Date" }]}
          empty="Click 'Load audit history' to inspect recent role changes."
        >
          {roleAudits.map((entry) => (
            <tr key={entry.id}>
              <td><StatusPill tone={entry.action.includes("deleted") || entry.action.includes("revoked") ? "error" : "info"}>{entry.action.replaceAll(".", " · ")}</StatusPill></td>
              <td>{entry.roleName}</td>
              <td>{entry.targetUserName}</td>
              <td>{entry.actorName}</td>
              <td className="whitespace-nowrap text-xs text-muted-foreground">{entry.createdAt ? new Date(entry.createdAt).toLocaleString() : "—"}</td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    </>}
  </div>;
}
