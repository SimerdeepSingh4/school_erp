import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Clock,
  Download,
  LayoutGrid,
  Minus,
  Plus,
  Search,
  Shield,
  UserCheck,
  X,
} from "lucide-react";
import {
  assignCustomRole,
  createCustomRole,
  deleteCustomRole,
  fetchCustomRoles,
  fetchEffectiveAccessPreview,
  fetchRoleAssignments,
  fetchRoleChangeAudits,
  fetchRoleScopeOptions,
  revokeCustomRole,
  updateCustomRole,
} from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { DataState } from "@/components/ui/workspace.jsx";
import { cn } from "@/lib/utils.js";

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
const PAGE_SIZE = 8;

const AVATAR_COLORS = ["#0F766E", "#1769E8", "#7C3AED", "#C97A00", "#0369A1", "#047857", "#4338CA", "#B45309"];

function avatarColor(seed = "") {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function getInitials(name = "") {
  return String(name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "U";
}

function slugify(value = "") {
  return String(value).toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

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

function groupName(key = "") {
  return String(key).split(".")[0] || "general";
}

function humanGroupName(group = "") {
  return group.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function StaffAccountSelect({ users, value, onChange, required = false }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const selected = users.find((u) => u.id === value) ?? null;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => `${u.fullName} ${u.email ?? ""}`.toLowerCase().includes(q));
  }, [users, search]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    function onOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function onKey(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative min-w-0">
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="pointer-events-none absolute inset-0 opacity-0"
        />
      )}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((prev) => !prev);
          setSearch("");
        }}
        className="flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-left text-[13px] font-normal text-[#0F172A] transition-colors hover:border-[#CBD5E1] focus-visible:border-[#1D63ED] focus-visible:ring-3 focus-visible:ring-[#1D63ED]/12 focus-visible:outline-none"
      >
        <span className={cn("truncate", !selected && "text-[#64748B]")}>
          {selected ? selected.fullName : "Select staff account"}
        </span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={cn("shrink-0 text-[#64748B] transition-transform duration-150", open && "rotate-180")}
        />
      </button>

      {selected?.email && (
        <span className="mt-1 block truncate text-[11px] font-normal text-[#64748B]">
          {selected.email}
        </span>
      )}

      {open && (
        <div className="absolute top-[calc(100%+4px)] left-0 right-0 z-50 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)]">
          <div className="relative border-b border-[#EDF2F7] p-2">
            <Search size={13} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              ref={inputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email..."
              className="h-8 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pr-2.5 pl-7 text-[12.5px] font-normal outline-none focus:border-[#1D63ED] focus:bg-white"
            />
          </div>
          <ul role="listbox" className="max-h-52 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-[12px] text-[#64748B]">No matching staff found.</li>
            ) : (
              filtered.map((user) => {
                const isSelected = user.id === value;
                return (
                  <li key={user.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(user.id);
                        setOpen(false);
                        setSearch("");
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors",
                        isSelected ? "bg-[#EFF6FF] text-[#1D4ED8]" : "text-[#0F172A] hover:bg-[#F8FAFC]",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-semibold">{user.fullName}</span>
                        {user.email && (
                          <span className="block truncate text-[11px] font-normal text-[#64748B]">{user.email}</span>
                        )}
                      </span>
                      {isSelected && <Check size={14} className="shrink-0 text-[#1D63ED]" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function AdminCustomRolesPanel({ token }) {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [users, setUsers] = useState([]);
  const [scopeOptions, setScopeOptions] = useState({});
  const [roleAudits, setRoleAudits] = useState([]);
  const [auditsLoaded, setAuditsLoaded] = useState(false);
  const [auditsLoading, setAuditsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Active workspace tab
  const [activeTab, setActiveTab] = useState("roles");

  // Roles directory filters & pagination
  const [roleSearch, setRoleSearch] = useState("");
  const [roleTypeFilter, setRoleTypeFilter] = useState("ALL");
  const [roleStatusFilter, setRoleStatusFilter] = useState("ALL");
  const [rolePage, setRolePage] = useState(1);

  // Assignments filters
  const [assignSearch, setAssignSearch] = useState("");
  const [assignRoleFilter, setAssignRoleFilter] = useState("ALL");
  const [assignScopeFilter, setAssignScopeFilter] = useState("ALL");
  const [showRevoked, setShowRevoked] = useState(false);

  // Access preview state
  const [previewUserId, setPreviewUserId] = useState("");
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewFilter, setPreviewFilter] = useState("all");
  const [previewSearch, setPreviewSearch] = useState("");

  // Audit filters
  const [auditSearch, setAuditSearch] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("ALL");

  // Slide-over Role Studio drawer state
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioMode, setStudioMode] = useState("create"); // create | edit | clone
  const [editingRole, setEditingRole] = useState(null);
  const [form, setForm] = useState({ name: "", key: "", description: "", permissions: [] });
  const [copyRoleId, setCopyRoleId] = useState("");
  const [studioKeyTouched, setStudioKeyTouched] = useState(false);
  const [permissionSearch, setPermissionSearch] = useState("");
  const [studioFilter, setStudioFilter] = useState("all"); // all | selected | unselected
  const [studioView, setStudioView] = useState("module"); // module | compact
  const [activeModule, setActiveModule] = useState("");

  // Assign Role modal state
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignment, setAssignment] = useState({
    roleDefinitionId: "",
    appUserId: "",
    appUserIds: [],
    scopeType: "school",
    scopeId: "",
    startsAt: "",
    endsAt: "",
  });

  // Escape closes Role Studio drawer
  useEffect(() => {
    if (!studioOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setStudioOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [studioOpen]);

  function applyLoadedState(roleResult, assignmentResult) {
    const loadedRoles = roleResult.roles ?? [];
    const loadedUsers = (assignmentResult.users ?? []).filter(
      (user) => !user.roles?.some((role) => ["student", "parent"].includes(role)),
    );
    const firstCustomRoleId = loadedRoles.find((role) => role.kind === "custom" && role.isActive !== false)?.id || "";
    const firstActiveUserId = loadedUsers.find((user) => user.isActive)?.id || "";
    setRoles(loadedRoles);
    setPermissions(roleResult.permissions ?? []);
    setAssignments(assignmentResult.assignments ?? []);
    setUsers(loadedUsers);
    setAssignment((current) => ({
      ...current,
      roleDefinitionId:
        current.roleDefinitionId && loadedRoles.some((role) => role.kind === "custom" && role.id === current.roleDefinitionId)
          ? current.roleDefinitionId
          : firstCustomRoleId,
      appUserId:
        current.appUserId && loadedUsers.some((user) => user.isActive && user.id === current.appUserId)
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
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load custom roles.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  async function loadRoleAudits() {
    setAuditsLoading(true);
    setError("");
    try {
      const res = await fetchRoleChangeAudits(token);
      setRoleAudits(res?.audits ?? []);
      setAuditsLoaded(true);
    } catch (err) {
      setError(err.message || "Could not load role change audit history.");
    } finally {
      setAuditsLoading(false);
    }
  }

  async function loadAccessPreview(userId) {
    if (!userId) {
      setPreviewData(null);
      return;
    }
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

  function handleTabChange(nextTab) {
    setActiveTab(nextTab);
    if (nextTab === "audit" && !auditsLoaded && !auditsLoading) {
      loadRoleAudits();
    }
    if (nextTab === "preview" && !previewUserId && users.length) {
      const firstId = users.find((u) => u.isActive)?.id ?? users[0]?.id ?? "";
      if (firstId) {
        setPreviewUserId(firstId);
        loadAccessPreview(firstId);
      }
    }
  }

  // Derived permission catalog (excluding automatic staff permissions)
  const assignablePermissions = useMemo(
    () => permissions.filter((permission) => !AUTOMATIC_STAFF_PERMISSIONS.has(permission.key)),
    [permissions],
  );

  const allModules = useMemo(() => {
    const map = new Map();
    for (const perm of assignablePermissions) {
      const grp = groupName(perm.key);
      if (!map.has(grp)) map.set(grp, []);
      map.get(grp).push(perm);
    }
    return Array.from(map.entries()).map(([id, perms]) => ({
      id,
      name: humanGroupName(id),
      perms,
    }));
  }, [assignablePermissions]);

  const totalAssignableCount = assignablePermissions.length;
  const editingRoleId = studioMode === "edit" ? editingRole?.id ?? "" : "";
  const isEditingBuiltInAdmin = studioMode === "edit" && editingRole?.kind === "built_in" && editingRole?.key === "admin";
  const customRolesActive = roles.filter((role) => role.kind === "custom" && role.isActive !== false);
  const customRolesCount = roles.filter((role) => role.kind === "custom").length;
  const builtInCount = roles.length - customRolesCount;
  const activeAssignments = assignments.filter((item) => !item.revokedAt);
  const uniqueAssignedStaff = new Set(activeAssignments.map((item) => item.appUserId)).size;
  const activeStaffUsers = users.filter((user) => user.isActive);

  // Filtered roles
  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return roles.filter((role) => {
      if (roleTypeFilter === "Custom" && role.kind !== "custom") return false;
      if (roleTypeFilter === "Built-in" && role.kind === "custom") return false;
      if (roleStatusFilter === "Active" && role.isActive === false) return false;
      if (roleStatusFilter === "Inactive" && role.isActive !== false) return false;
      if (q && !`${role.name} ${role.key} ${role.description ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [roles, roleSearch, roleTypeFilter, roleStatusFilter]);

  const totalRolePages = Math.max(1, Math.ceil(filteredRoles.length / PAGE_SIZE));
  const currentRolePage = Math.min(rolePage, totalRolePages);
  const roleStart = (currentRolePage - 1) * PAGE_SIZE;
  const pagedRoles = filteredRoles.slice(roleStart, roleStart + PAGE_SIZE);

  // Filtered assignments
  const filteredAssignments = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return assignments.filter((item) => {
      if (!showRevoked && item.revokedAt) return false;
      if (assignRoleFilter !== "ALL" && item.roleDefinitionId !== assignRoleFilter) return false;
      const scopeType = String(item.scopes?.[0]?.scopeType ?? "school");
      if (assignScopeFilter !== "ALL" && scopeType !== assignScopeFilter) return false;
      if (q) {
        const hay = `${item.user?.fullName ?? ""} ${item.user?.email ?? ""} ${item.role?.name ?? ""} ${item.role?.key ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assignments, showRevoked, assignRoleFilter, assignScopeFilter, assignSearch]);

  // Filtered audit logs
  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return roleAudits.filter((entry) => {
      if (auditActionFilter !== "ALL" && !String(entry.action ?? "").toLowerCase().includes(auditActionFilter.toLowerCase())) {
        return false;
      }
      if (q) {
        const hay = `${entry.action ?? ""} ${entry.roleName ?? ""} ${entry.targetUserName ?? ""} ${entry.actorName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roleAudits, auditSearch, auditActionFilter]);

  // Studio helpers
  function openRoleStudio(mode, role = null) {
    setStudioMode(mode);
    setEditingRole(role);
    setCopyRoleId("");
    setPermissionSearch("");
    setStudioFilter("all");
    setStudioKeyTouched(mode === "edit");
    setError("");
    setNotice("");
    setActiveModule(allModules[0]?.id ?? "");

    if (mode === "create") {
      setForm({ name: "", key: "", description: "", permissions: [] });
    } else if (role) {
      if (mode === "clone") {
        setForm({
          name: `${role.name} (Copy)`,
          key: slugify(`${role.key || role.name}_copy`),
          description: role.description ?? "",
          permissions: (role.permissions ?? []).filter((k) => !AUTOMATIC_STAFF_PERMISSIONS.has(k)),
        });
      } else {
        setForm({
          name: role.name,
          key: role.key,
          description: role.description ?? "",
          permissions: [...(role.permissions ?? [])],
        });
      }
    }
    setStudioOpen(true);
  }

  function closeRoleStudio() {
    setStudioOpen(false);
    setEditingRole(null);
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

  function toggleModulePermissions(modulePerms, selectAll) {
    const keys = modulePerms.map((p) => p.key);
    setForm((current) => {
      if (!selectAll) {
        return {
          ...current,
          permissions: current.permissions.filter(
            (key) => !keys.includes(key) || (isEditingBuiltInAdmin && ADMIN_REQUIRED_PERMISSIONS.has(key)),
          ),
        };
      }
      return {
        ...current,
        permissions: [...new Set([...current.permissions, ...keys])],
      };
    });
  }

  function selectAllStudio(on) {
    if (on) {
      setForm((current) => ({
        ...current,
        permissions: [...new Set([...current.permissions, ...assignablePermissions.map((p) => p.key)])],
      }));
    } else {
      setForm((current) => ({
        ...current,
        permissions: isEditingBuiltInAdmin ? [...ADMIN_REQUIRED_PERMISSIONS] : [],
      }));
    }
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

  async function submitRole(event) {
    event?.preventDefault();
    if (!form.name.trim()) return;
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
      closeRoleStudio();
      await load();
      setNotice(editingRoleId ? "Role updated. Changes apply on each user’s next request." : "Custom role created.");
    } catch (err) {
      setError(err.message || "Could not save role.");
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
      if (editingRoleId === role.id) closeRoleStudio();
      await load();
      setNotice("Custom role deleted.");
    } catch (err) {
      setError(err.message || "Could not delete custom role.");
    } finally {
      setSaving(false);
    }
  }

  // Assign Role modal handlers
  const normalizedScopeType = String(assignment.scopeType ?? "school").trim().toLowerCase();
  const scopeNeedsRecordId = SCOPED_TYPES.includes(normalizedScopeType);
  const currentScopeChoices = scopeOptions[normalizedScopeType] ?? [];
  const selectedTargetCount = assignment.appUserIds?.length || (assignment.appUserId ? 1 : 0);
  const canAssign =
    !saving &&
    Boolean(assignment.roleDefinitionId) &&
    selectedTargetCount > 0 &&
    (!scopeNeedsRecordId || Boolean(assignment.scopeId.trim()));

  function toggleBulkUser(userId) {
    setAssignment((current) => {
      const next = current.appUserIds.includes(userId)
        ? current.appUserIds.filter((id) => id !== userId)
        : [...current.appUserIds, userId];
      return { ...current, appUserIds: next };
    });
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
      scopes: [
        {
          scopeType,
          ...(scopeNeedsRecordId && assignment.scopeId.trim() ? { scopeId: assignment.scopeId.trim() } : {}),
        },
      ],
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
      setAssignModalOpen(false);
      await load();
      if (assignedCount > 0) {
        setNotice(
          `Role assigned to ${assignedCount} staff account${assignedCount === 1 ? "" : "s"}.${failures.length ? ` Skipped ${failures.length}.` : ""}`,
        );
      }
      if (failures.length) setError(failures.join(" · "));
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

  function exportAuditCsv() {
    if (!filteredAudits.length) return;
    const header = ["Action", "Role", "Target user", "Changed by", "Date"];
    const rows = filteredAudits.map((entry) =>
      [
        entry.action,
        entry.roleName,
        entry.targetUserName,
        entry.actorName,
        entry.createdAt ? new Date(entry.createdAt).toLocaleString() : "",
      ]
        .map((val) => `"${String(val ?? "").replaceAll('"', '""')}"`)
        .join(","),
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "school_erp_role_audit.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  // Permission matcher inside Role Studio
  const studioPermQuery = permissionSearch.trim().toLowerCase();
  const permMatchesStudio = (perm) => {
    const has = form.permissions.includes(perm.key);
    if (studioFilter === "selected" && !has) return false;
    if (studioFilter === "unselected" && has) return false;
    if (studioPermQuery && !`${perm.label} ${perm.key} ${groupName(perm.key)}`.toLowerCase().includes(studioPermQuery)) {
      return false;
    }
    return true;
  };

  const selectedStudioCount = form.permissions.filter((key) => !AUTOMATIC_STAFF_PERMISSIONS.has(key)).length;
  const selectedModuleCount = new Set(
    form.permissions.filter((key) => !AUTOMATIC_STAFF_PERMISSIONS.has(key)).map((key) => groupName(key)),
  ).size;
  const activeModObj = allModules.find((m) => m.id === activeModule) ?? allModules[0];

  // Access preview derived data
  const previewUser = users.find((u) => u.id === previewUserId) ?? null;
  const grantedSet = useMemo(() => new Set((previewData?.permissions ?? []).map((p) => p.key)), [previewData]);
  const previewQuery = previewSearch.trim().toLowerCase();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Roles & permissions"
        context="Define custom roles, configure module-level permissions, and manage staff role assignments."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleTabChange("preview")}
              className="border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E] hover:bg-[#CCFBF1]"
            >
              Preview access
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setAssignModalOpen(true)}
            >
              Assign role
            </Button>
            <Button
              type="button"
              onClick={() => openRoleStudio("create")}
            >
              <Plus size={15} aria-hidden="true" />
              Create custom role
            </Button>
          </>
        }
      />

      {error && <DataState kind="error">{error}</DataState>}
      {notice && (
        <p role="status" className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-2.5 text-sm font-medium text-[#15803D]">
          {notice}
        </p>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8">
          <DataState kind="loading">Loading roles &amp; permissions…</DataState>
        </div>
      ) : (
        <>
          {/* Compact 4-Card KPI Strip */}
          <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4" aria-label="Summary metrics">
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white px-[18px] py-[15px] shadow-2xs">
              <div>
                <p className="text-[12px] font-semibold text-[#64748B]">Total roles</p>
                <p className="mt-0.5 text-[22px] leading-tight font-extrabold tracking-tight tabular-nums text-[#0F172A]">
                  {roles.length}
                </p>
                <p className="mt-0.5 text-[11.5px] tabular-nums text-[#64748B]">
                  {customRolesCount} custom · {builtInCount} built-in
                </p>
              </div>
              <span className="grid size-[38px] shrink-0 place-items-center rounded-[10px] bg-[#EFF6FF] text-[#1D4ED8]">
                <Shield size={18} aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white px-[18px] py-[15px] shadow-2xs">
              <div>
                <p className="text-[12px] font-semibold text-[#64748B]">Active assignments</p>
                <p className="mt-0.5 text-[22px] leading-tight font-extrabold tracking-tight tabular-nums text-[#0F172A]">
                  {activeAssignments.length}
                </p>
                <p className="mt-0.5 text-[11.5px] tabular-nums text-[#64748B]">
                  across {uniqueAssignedStaff} staff member{uniqueAssignedStaff === 1 ? "" : "s"}
                </p>
              </div>
              <span className="grid size-[38px] shrink-0 place-items-center rounded-[10px] bg-[#ECFDF5] text-[#15803D]">
                <UserCheck size={18} aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white px-[18px] py-[15px] shadow-2xs">
              <div>
                <p className="text-[12px] font-semibold text-[#64748B]">Permission modules</p>
                <p className="mt-0.5 text-[22px] leading-tight font-extrabold tracking-tight tabular-nums text-[#0F172A]">
                  {allModules.length}
                </p>
                <p className="mt-0.5 text-[11.5px] tabular-nums text-[#64748B]">
                  {totalAssignableCount} granular permissions
                </p>
              </div>
              <span className="grid size-[38px] shrink-0 place-items-center rounded-[10px] bg-[#F0FDFA] text-[#0F766E]">
                <LayoutGrid size={18} aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white px-[18px] py-[15px] shadow-2xs">
              <div>
                <p className="text-[12px] font-semibold text-[#64748B]">Audit entries</p>
                <p className="mt-0.5 text-[22px] leading-tight font-extrabold tracking-tight tabular-nums text-[#0F172A]">
                  {auditsLoaded ? roleAudits.length : "—"}
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#64748B]">
                  {auditsLoaded ? "loaded from server" : "click Audit log tab"}
                </p>
              </div>
              <span className="grid size-[38px] shrink-0 place-items-center rounded-[10px] bg-[#FFFBEB] text-[#B45309]">
                <Clock size={18} aria-hidden="true" />
              </span>
            </div>
          </section>

          {/* 4-Tab Underline Navigation */}
          <nav className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E2E8F0]" role="tablist" aria-label="Roles workspace tabs">
            {[
              { id: "roles", label: "Roles directory", count: roles.length },
              { id: "assignments", label: "Assignments", count: activeAssignments.length },
              { id: "preview", label: "Access preview" },
              { id: "audit", label: "Audit log", count: auditsLoaded ? roleAudits.length : undefined },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleTabChange(tab.id)}
                  className={cn(
                    "relative inline-flex items-center gap-1.5 px-3.5 pt-2.5 pb-3 text-[13.5px] font-semibold whitespace-nowrap transition-colors",
                    active ? "text-[#0F766E]" : "text-[#64748B] hover:text-[#0F172A]",
                  )}
                >
                  {tab.label}
                  {typeof tab.count === "number" && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                        active ? "border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]" : "bg-[#E2E8F0] text-[#334155]",
                      )}
                    >
                      {tab.count}
                    </span>
                  )}
                  {active && (
                    <span aria-hidden="true" className="absolute right-2 bottom-[-1px] left-2 h-[2.5px] rounded-t bg-[#0F766E]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* TAB 1: ROLES DIRECTORY */}
          {activeTab === "roles" && (
            <section className="overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white shadow-2xs" role="tabpanel">
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EDF2F7] px-4 py-3.5">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <label className="relative min-w-[220px] max-w-[340px] flex-1">
                    <Search size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]" />
                    <input
                      type="search"
                      value={roleSearch}
                      onChange={(e) => {
                        setRoleSearch(e.target.value);
                        setRolePage(1);
                      }}
                      placeholder="Search role name, key, or description..."
                      className="h-9 w-full rounded-[9px] border border-[#E2E8F0] bg-white pr-3 pl-8 text-[13px] outline-none focus:border-[#1D63ED] focus:ring-3 focus:ring-[#1D63ED]/12"
                    />
                  </label>
                  <select
                    aria-label="Filter by type"
                    value={roleTypeFilter}
                    onChange={(e) => {
                      setRoleTypeFilter(e.target.value);
                      setRolePage(1);
                    }}
                    className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] outline-none focus:border-[#1D63ED]"
                  >
                    <option value="ALL">All types</option>
                    <option value="Custom">Custom</option>
                    <option value="Built-in">Built-in</option>
                  </select>
                  <select
                    aria-label="Filter by status"
                    value={roleStatusFilter}
                    onChange={(e) => {
                      setRoleStatusFilter(e.target.value);
                      setRolePage(1);
                    }}
                    className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] outline-none focus:border-[#1D63ED]"
                  >
                    <option value="ALL">All statuses</option>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <span className="text-[12px] font-medium tabular-nums text-[#64748B]">
                  {filteredRoles.length} role{filteredRoles.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F1F5FB] text-[11px] font-bold tracking-wider uppercase text-[#64748B]">
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Permissions</th>
                      <th className="px-4 py-2.5">Users</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2F7] text-[13px]">
                    {pagedRoles.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-12 text-center text-sm text-[#64748B]">
                          No roles match your search or filters.
                        </td>
                      </tr>
                    ) : (
                      pagedRoles.map((role) => {
                        const permCount = role.permissions?.length ?? 0;
                        const pct = totalAssignableCount > 0 ? Math.min(100, Math.round((permCount / totalAssignableCount) * 100)) : 0;
                        const userCount = activeAssignments.filter((a) => a.roleDefinitionId === role.id).length;
                        const isCustom = role.kind === "custom";
                        const isActive = role.isActive !== false;
                        return (
                          <tr
                            key={role.id}
                            onClick={() => openRoleStudio("edit", role)}
                            className="cursor-pointer transition-colors hover:bg-[#F8FAFD]"
                          >
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[#0F172A]">{role.name}</span>
                                <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[11px] text-[#64748B]">
                                  {role.key}
                                </span>
                              </div>
                              <p className="mt-0.5 max-w-[360px] truncate text-[12px] text-[#64748B]">
                                {role.description || "No description provided."}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  "inline-flex rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                                  isCustom
                                    ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                                    : "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
                                )}
                              >
                                {isCustom ? "Custom" : "Built-in"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                                  isActive
                                    ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
                                    : "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]",
                                )}
                              >
                                <span className={cn("size-1.5 rounded-full", isActive ? "bg-[#16A34A]" : "bg-[#94A3B8]")} />
                                {isActive ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex min-w-[96px] flex-col gap-1 tabular-nums">
                                <span className="text-[12px] font-semibold text-[#0F172A]">
                                  {permCount} / {permissions.length}
                                </span>
                                <div className="h-[5px] w-[88px] overflow-hidden rounded-full bg-[#E2E8F0]">
                                  <div className="h-full rounded-full bg-[#0F766E]" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                title="View assigned staff"
                                onClick={() => {
                                  setAssignRoleFilter(role.id);
                                  handleTabChange("assignments");
                                }}
                                className="inline-flex h-6 min-w-7 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 text-[12px] font-semibold tabular-nums text-[#334155] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                              >
                                {userCount}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => openRoleStudio("edit", role)}
                                  className="h-7 rounded-md px-2 text-[12px] font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => openRoleStudio("clone", role)}
                                  className="h-7 rounded-md px-2 text-[12px] font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                                >
                                  Clone
                                </button>
                                {!(role.kind === "built_in" && role.key === "admin") && (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => toggleRoleActive(role)}
                                    className="h-7 rounded-md px-2 text-[12px] font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                                  >
                                    {isActive ? "Disable" : "Enable"}
                                  </button>
                                )}
                                {isCustom && (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => removeRole(role)}
                                    className="h-7 rounded-md px-2 text-[12px] font-medium text-[#334155] hover:bg-[#FFF1F2] hover:text-[#BE123C]"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF2F7] bg-[#F8FAFC] px-4 py-3 text-[12.5px] tabular-nums text-[#64748B]">
                <span>
                  {filteredRoles.length
                    ? `Showing ${roleStart + 1}–${Math.min(roleStart + PAGE_SIZE, filteredRoles.length)} of ${filteredRoles.length}`
                    : "Showing 0 of 0"}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentRolePage <= 1}
                    onClick={() => setRolePage((p) => Math.max(1, p - 1))}
                    className="h-[30px] rounded-md border border-[#E2E8F0] bg-white px-2.5 text-[12.5px] font-semibold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-45"
                  >
                    Prev
                  </button>
                  <span className="inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-md bg-[#1D63ED] px-2.5 text-[12.5px] font-semibold text-white">
                    {currentRolePage}
                  </span>
                  <button
                    type="button"
                    disabled={currentRolePage >= totalRolePages}
                    onClick={() => setRolePage((p) => Math.min(totalRolePages, p + 1))}
                    className="h-[30px] rounded-md border border-[#E2E8F0] bg-white px-2.5 text-[12.5px] font-semibold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-45"
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* TAB 2: ASSIGNMENTS */}
          {activeTab === "assignments" && (
            <section className="overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white shadow-2xs" role="tabpanel">
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EDF2F7] px-4 py-3.5">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <label className="relative min-w-[220px] max-w-[320px] flex-1">
                    <Search size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]" />
                    <input
                      type="search"
                      value={assignSearch}
                      onChange={(e) => setAssignSearch(e.target.value)}
                      placeholder="Search staff name, email, or role..."
                      className="h-9 w-full rounded-[9px] border border-[#E2E8F0] bg-white pr-3 pl-8 text-[13px] outline-none focus:border-[#1D63ED] focus:ring-3 focus:ring-[#1D63ED]/12"
                    />
                  </label>
                  <select
                    aria-label="Filter by role"
                    value={assignRoleFilter}
                    onChange={(e) => setAssignRoleFilter(e.target.value)}
                    className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] outline-none focus:border-[#1D63ED]"
                  >
                    <option value="ALL">All roles</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by scope"
                    value={assignScopeFilter}
                    onChange={(e) => setAssignScopeFilter(e.target.value)}
                    className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] outline-none focus:border-[#1D63ED]"
                  >
                    <option value="ALL">All scopes</option>
                    <option value="school">Whole school</option>
                    <option value="class">Class</option>
                    <option value="section">Section</option>
                    <option value="department">Department</option>
                    <option value="subject">Subject</option>
                    <option value="academic_session">Academic session</option>
                  </select>
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowRevoked((v) => !v)}>
                    {showRevoked ? "Hide revoked" : "Show revoked"}
                  </Button>
                </div>
                <Button type="button" onClick={() => setAssignModalOpen(true)}>
                  <Plus size={14} aria-hidden="true" />
                  Assign custom role
                </Button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F1F5FB] text-[11px] font-bold tracking-wider uppercase text-[#64748B]">
                      <th className="px-4 py-2.5">User</th>
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5">Scope</th>
                      <th className="px-4 py-2.5">Dates</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2F7] text-[13px]">
                    {filteredAssignments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-12 text-center text-sm text-[#64748B]">
                          {showRevoked ? "No custom role assignments found." : "No active custom role assignments."}
                        </td>
                      </tr>
                    ) : (
                      filteredAssignments.map((item) => {
                        const start = formatDate(item.startsAt);
                        const end = formatDate(item.endsAt);
                        const fullName = item.user?.fullName ?? item.appUserId;
                        const matchedRole = roles.find((r) => r.id === item.roleDefinitionId);
                        return (
                          <tr key={item.id} className="hover:bg-[#F8FAFD]">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="grid size-8 shrink-0 place-items-center rounded-full text-[11.5px] font-bold text-white"
                                  style={{ backgroundColor: avatarColor(fullName) }}
                                >
                                  {getInitials(fullName)}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[#0F172A]">{fullName}</p>
                                  {item.user?.email && <p className="truncate text-[11.5px] text-[#64748B]">{item.user.email}</p>}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => matchedRole && openRoleStudio("edit", matchedRole)}
                                className="inline-flex rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
                              >
                                {item.role?.name ?? item.roleDefinitionId}
                              </button>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1 capitalize">
                                {(item.scopes ?? []).length ? (
                                  item.scopes.map((sc, i) => (
                                    <span key={i} className="rounded-md border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#334155]">
                                      {formatScopeLabel(sc, scopeOptions)}
                                    </span>
                                  ))
                                ) : (
                                  <span className="rounded-md border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#334155]">
                                    Whole school
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[12px] tabular-nums text-[#64748B]">
                              {start || end ? `${start || "Immediate"} → ${end || "No expiry"}` : "Permanent"}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                                  item.revokedAt
                                    ? "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                                    : "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]",
                                )}
                              >
                                <span className={cn("size-1.5 rounded-full", item.revokedAt ? "bg-[#BE123C]" : "bg-[#16A34A]")} />
                                {item.revokedAt ? "Revoked" : "Active"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {!item.revokedAt && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => revoke(item)}
                                  className="h-7 rounded-md px-2 text-[12px] font-medium text-[#334155] hover:bg-[#FFF1F2] hover:text-[#BE123C]"
                                >
                                  Revoke
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB 3: ACCESS PREVIEW */}
          {activeTab === "preview" && (
            <section className="overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white shadow-2xs" role="tabpanel">
              <div className="flex flex-wrap items-center gap-2.5 border-b border-[#EDF2F7] px-4 py-3.5">
                <select
                  aria-label="Inspect staff member"
                  value={previewUserId}
                  onChange={(e) => {
                    setPreviewUserId(e.target.value);
                    loadAccessPreview(e.target.value);
                  }}
                  className="h-9 min-w-[240px] rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-medium outline-none focus:border-[#1D63ED]"
                >
                  <option value="">Choose a staff member to preview</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName} · {user.email}
                    </option>
                  ))}
                </select>
                <div className="inline-flex rounded-[9px] border border-[#EDF2F7] bg-[#F1F5F9] p-0.5">
                  {[
                    { id: "all", label: "All permissions" },
                    { id: "granted", label: "Granted only" },
                    { id: "denied", label: "Denied only" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPreviewFilter(opt.id)}
                      className={cn(
                        "h-7 rounded-[6px] px-3 text-[12px] font-semibold transition-all",
                        previewFilter === opt.id ? "bg-white text-[#0F172A] shadow-2xs" : "text-[#64748B] hover:text-[#0F172A]",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <label className="relative min-w-[190px] max-w-[260px] flex-1">
                  <Search size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    type="search"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder="Filter permissions..."
                    className="h-9 w-full rounded-[9px] border border-[#E2E8F0] bg-white pr-3 pl-8 text-[13px] outline-none focus:border-[#1D63ED]"
                  />
                </label>
              </div>

              {previewLoading ? (
                <div className="p-8">
                  <DataState kind="loading">Calculating effective permissions…</DataState>
                </div>
              ) : !previewData || !previewUser ? (
                <div className="p-10 text-center text-sm text-[#64748B]">
                  Choose a staff account above to inspect their combined roles, scopes, and effective permissions.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#99F6E4] bg-[#F0FDFA] px-5 py-4">
                    <div className="flex items-center gap-3">
                      <span
                        className="grid size-10 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white"
                        style={{ backgroundColor: avatarColor(previewUser.fullName) }}
                      >
                        {getInitials(previewUser.fullName)}
                      </span>
                      <div>
                        <p className="text-[14.5px] font-bold text-[#0F172A]">
                          {previewUser.fullName}{" "}
                          <span className="text-[12.5px] font-normal text-[#64748B]">· {previewUser.email}</span>
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {(previewData.allRoles ?? []).length ? (
                            previewData.allRoles.map((roleKey) => (
                              <span
                                key={roleKey}
                                className="rounded-full border border-[#99F6E4] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]"
                              >
                                {roleKey}
                              </span>
                            ))
                          ) : (
                            <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-semibold text-[#64748B]">
                              No roles assigned
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-[18px] leading-tight font-extrabold text-[#0F766E]">
                        {previewData.permissions?.length ?? 0} / {permissions.length}
                      </p>
                      <p className="text-[11.5px] text-[#64748B]">permissions granted</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 p-4 lg:grid-cols-2">
                    {allModules.map((mod) => {
                      const rows = mod.perms.filter((perm) => {
                        const granted = grantedSet.has(perm.key);
                        if (previewFilter === "granted" && !granted) return false;
                        if (previewFilter === "denied" && granted) return false;
                        if (previewQuery && !`${perm.label} ${perm.key} ${mod.name}`.toLowerCase().includes(previewQuery)) {
                          return false;
                        }
                        return true;
                      });
                      if (!rows.length) return null;
                      return (
                        <div key={mod.id} className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                          <div className="flex items-center justify-between border-b border-[#EDF2F7] bg-[#F8FAFC] px-3.5 py-2.5 text-[13px] font-bold text-[#0F172A]">
                            <span>{mod.name}</span>
                            <span className="text-[11.5px] font-semibold tabular-nums text-[#64748B]">{rows.length}</span>
                          </div>
                          <ul className="divide-y divide-[#EDF2F7]">
                            {rows.map((perm) => {
                              const granted = grantedSet.has(perm.key);
                              return (
                                <li key={perm.key} className="flex items-center justify-between gap-2 px-3.5 py-2 text-[12.5px]">
                                  <span className="flex min-w-0 items-center gap-2">
                                    {granted ? (
                                      <Check size={14} className="shrink-0 text-[#16A34A]" aria-hidden="true" />
                                    ) : (
                                      <Minus size={14} className="shrink-0 text-[#CBD5E1]" aria-hidden="true" />
                                    )}
                                    <span className={cn("truncate", granted ? "text-[#0F172A]" : "text-[#64748B]")}>
                                      {perm.label}
                                    </span>
                                  </span>
                                  <span
                                    className={cn(
                                      "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
                                      granted
                                        ? "border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]"
                                        : "text-[#94A3B8]",
                                    )}
                                  >
                                    {granted ? "Granted" : "Denied"}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}

          {/* TAB 4: AUDIT LOG */}
          {activeTab === "audit" && (
            <section className="overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white shadow-2xs" role="tabpanel">
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EDF2F7] px-4 py-3.5">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <label className="relative min-w-[220px] max-w-[320px] flex-1">
                    <Search size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]" />
                    <input
                      type="search"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Search actor, role, or target user..."
                      className="h-9 w-full rounded-[9px] border border-[#E2E8F0] bg-white pr-3 pl-8 text-[13px] outline-none focus:border-[#1D63ED]"
                    />
                  </label>
                  <select
                    aria-label="Filter by action"
                    value={auditActionFilter}
                    onChange={(e) => setAuditActionFilter(e.target.value)}
                    className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] outline-none focus:border-[#1D63ED]"
                  >
                    <option value="ALL">All actions</option>
                    <option value="created">Created</option>
                    <option value="updated">Updated</option>
                    <option value="assigned">Assigned</option>
                    <option value="revoked">Revoked</option>
                    <option value="deleted">Deleted</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={auditsLoading} onClick={loadRoleAudits}>
                    {auditsLoading ? "Loading…" : "Refresh"}
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={!filteredAudits.length} onClick={exportAuditCsv}>
                    <Download size={14} aria-hidden="true" />
                    Export CSV
                  </Button>
                </div>
              </div>

              {auditsLoading ? (
                <div className="p-8">
                  <DataState kind="loading">Loading role change audit history…</DataState>
                </div>
              ) : filteredAudits.length === 0 ? (
                <div className="p-12 text-center text-sm text-[#64748B]">
                  {auditsLoaded ? "No matching audit entries." : "Click Refresh to load recent role changes."}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F1F5FB] text-[11px] font-bold tracking-wider uppercase text-[#64748B]">
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">Action</th>
                        <th className="px-4 py-2.5">Role</th>
                        <th className="px-4 py-2.5">Target user</th>
                        <th className="px-4 py-2.5">Changed by</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F7] text-[13px]">
                      {filteredAudits.map((entry) => {
                        const act = String(entry.action ?? "");
                        const isDestructive = act.includes("deleted") || act.includes("revoked");
                        return (
                          <tr key={entry.id} className="hover:bg-[#F8FAFD]">
                            <td className="px-4 py-3 text-[12px] whitespace-nowrap tabular-nums text-[#64748B]">
                              {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : "—"}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  "inline-flex rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold capitalize",
                                  isDestructive
                                    ? "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                                    : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]",
                                )}
                              >
                                {act.replaceAll(".", " · ")}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-medium text-[#0F172A]">{entry.roleName}</td>
                            <td className="px-4 py-3 text-[#334155]">{entry.targetUserName || "—"}</td>
                            <td className="px-4 py-3 font-medium text-[#0F172A]">{entry.actorName}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* ==================== SLIDE-OVER ROLE STUDIO DRAWER ==================== */}
      <div
        className={cn(
          "fixed inset-0 z-50 transition-opacity duration-200",
          studioOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
        aria-hidden={!studioOpen}
      >
        <div
          className="fixed inset-0 bg-[#0B1F3A]/42 backdrop-blur-[2px]"
          onClick={closeRoleStudio}
          aria-hidden="true"
        />
        <section
          role="dialog"
          aria-modal={studioOpen ? "true" : undefined}
          aria-label="Role Studio"
          className={cn(
            "fixed top-0 right-0 bottom-0 z-10 flex w-[min(980px,94vw)] flex-col bg-white shadow-[-12px_0_36px_rgba(11,31,58,0.18)] transition-transform duration-[260ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]",
            studioOpen ? "translate-x-0" : "translate-x-full",
          )}
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
            <div>
              <h2 className="text-[17px] font-extrabold text-[#0F172A]">
                {studioMode === "edit"
                  ? `Edit role: ${editingRole?.name ?? ""}`
                  : studioMode === "clone"
                    ? `Clone role: ${editingRole?.name ?? ""}`
                    : "Create custom role"}
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[#64748B]">
                {studioMode === "edit"
                  ? "Changes apply on each user's next request. Built-in role keys stay fixed."
                  : "Define role details and select granular module permissions."}
              </p>
            </div>
            <button
              type="button"
              onClick={closeRoleStudio}
              aria-label="Close Role Studio"
              className="grid size-8 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            >
              <X size={18} />
            </button>
          </header>

          <form onSubmit={submitRole} className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 space-y-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label className="grid gap-1 text-[12px] font-semibold text-[#334155]">
                  <span>Role name <span className="text-[#BE123C]">*</span></span>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setForm((cur) => ({
                        ...cur,
                        name: nextName,
                        key: studioMode === "create" && !studioKeyTouched ? slugify(nextName) : cur.key,
                      }));
                    }}
                    placeholder="e.g. Fee Desk Assistant"
                    className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal outline-none focus:border-[#1D63ED]"
                  />
                </label>
                <label className="grid gap-1 text-[12px] font-semibold text-[#334155]">
                  <span>Role key {studioMode === "edit" ? "(fixed)" : "(optional)"}</span>
                  <input
                    value={form.key}
                    disabled={studioMode === "edit"}
                    onChange={(e) => {
                      setStudioKeyTouched(true);
                      setForm((cur) => ({ ...cur, key: e.target.value }));
                    }}
                    placeholder="fee_desk_assistant"
                    className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 font-mono text-[12px] font-normal outline-none focus:border-[#1D63ED] disabled:opacity-60"
                  />
                </label>
                <label className="grid gap-1 text-[12px] font-semibold text-[#334155]">
                  Clone preset from
                  <select
                    value={copyRoleId}
                    onChange={(e) => copyRolePermissions(e.target.value)}
                    className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal outline-none focus:border-[#1D63ED]"
                  >
                    <option value="">Start from blank role</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.kind === "custom" ? "Custom" : "Built-in"})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="grid gap-1 text-[12px] font-semibold text-[#334155]">
                Description
                <input
                  value={form.description}
                  onChange={(e) => setForm((cur) => ({ ...cur, description: e.target.value }))}
                  placeholder="Brief summary of responsibilities for this role..."
                  className="h-9 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal outline-none focus:border-[#1D63ED]"
                />
              </label>
              {isEditingBuiltInAdmin && (
                <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[12px] text-[#92400E]">
                  School Administrator must keep <strong>Manage school administration</strong> and{" "}
                  <strong>Manage school roles and permissions</strong> to prevent locking out all admins.
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#E2E8F0] px-5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative w-[220px]">
                  <Search size={13} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    type="search"
                    value={permissionSearch}
                    onChange={(e) => setPermissionSearch(e.target.value)}
                    placeholder="Search permissions..."
                    className="h-8 w-full rounded-[8px] border border-[#E2E8F0] bg-white pr-2.5 pl-7 text-[12.5px] outline-none focus:border-[#1D63ED]"
                  />
                </label>
                <div className="inline-flex rounded-[8px] border border-[#EDF2F7] bg-[#F1F5F9] p-0.5">
                  {["all", "selected", "unselected"].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStudioFilter(f)}
                      className={cn(
                        "h-6.5 rounded-[5px] px-2.5 text-[11.5px] font-semibold capitalize",
                        studioFilter === f ? "bg-white text-[#0F172A] shadow-2xs" : "text-[#64748B]",
                      )}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <div className="inline-flex rounded-[8px] border border-[#EDF2F7] bg-[#F1F5F9] p-0.5">
                  {[
                    { id: "module", label: "By module" },
                    { id: "compact", label: "Compact" },
                  ].map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setStudioView(v.id)}
                      className={cn(
                        "h-6.5 rounded-[5px] px-2.5 text-[11.5px] font-semibold",
                        studioView === v.id ? "bg-white text-[#0F172A] shadow-2xs" : "text-[#64748B]",
                      )}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => selectAllStudio(true)}
                  className="rounded px-2 py-1 text-[12px] font-semibold text-[#1D63ED] hover:bg-[#EFF6FF]"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={() => selectAllStudio(false)}
                  className="rounded px-2 py-1 text-[12px] font-semibold text-[#64748B] hover:bg-[#F1F5F9]"
                >
                  Clear all
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 overflow-hidden">
              {studioView === "module" && !studioPermQuery ? (
                <>
                  <div className="w-[230px] shrink-0 overflow-y-auto border-r border-[#E2E8F0] bg-[#FAFBFD] p-2">
                    {allModules.map((mod) => {
                      const count = mod.perms.filter((p) => form.permissions.includes(p.key)).length;
                      const full = count === mod.perms.length && count > 0;
                      const some = count > 0 && !full;
                      const isActive = mod.id === activeModObj?.id;
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => setActiveModule(mod.id)}
                          className={cn(
                            "mb-0.5 flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-2 text-left text-[12.5px] transition-colors",
                            isActive
                              ? "border border-[#E2E8F0] bg-white font-semibold text-[#0F172A] shadow-2xs"
                              : "font-medium text-[#334155] hover:bg-[#EEF2F7]",
                          )}
                        >
                          <span className="truncate">{mod.name}</span>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
                              full
                                ? "border border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
                                : some
                                  ? "border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]"
                                  : "bg-[#E2E8F0] text-[#64748B]",
                            )}
                          >
                            {count}/{mod.perms.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex-1 overflow-y-auto px-5 py-4">
                    {activeModObj && (() => {
                      const modPerms = activeModObj.perms.filter(permMatchesStudio);
                      const modCount = activeModObj.perms.filter((p) => form.permissions.includes(p.key)).length;
                      const allModSelected = modCount === activeModObj.perms.length;
                      return (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-3 border-b border-[#EDF2F7] pb-2.5">
                            <h3 className="text-[15px] font-bold text-[#0F172A]">{activeModObj.name}</h3>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => toggleModulePermissions(activeModObj.perms, !allModSelected)}
                            >
                              {allModSelected ? "Clear module" : "Select module"}
                            </Button>
                          </div>
                          {modPerms.length === 0 ? (
                            <p className="py-8 text-center text-sm text-[#64748B]">No permissions in this filter.</p>
                          ) : (
                            <div className="space-y-2">
                              {modPerms.map((perm) => {
                                const checked = form.permissions.includes(perm.key);
                                const locked = isEditingBuiltInAdmin && ADMIN_REQUIRED_PERMISSIONS.has(perm.key);
                                return (
                                  <label
                                    key={perm.key}
                                    className={cn(
                                      "flex cursor-pointer items-center justify-between gap-3 rounded-[10px] border px-3 py-2.5 transition-colors",
                                      checked
                                        ? "border-[#99F6E4] bg-[#F4FBF9]"
                                        : "border-[#EDF2F7] bg-white hover:border-[#CBD5E1] hover:bg-[#F8FAFD]",
                                      locked && "opacity-75",
                                    )}
                                  >
                                    <span className="flex min-w-0 items-center gap-2.5">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={locked}
                                        onChange={() => togglePermission(perm.key)}
                                        className="size-4 shrink-0 accent-[#0F766E]"
                                      />
                                      <span className="min-w-0">
                                        <span className="block text-[13px] font-medium text-[#0F172A]">{perm.label}</span>
                                        <span className="block font-mono text-[11px] text-[#64748B]">{perm.key}</span>
                                      </span>
                                    </span>
                                    {locked && (
                                      <span className="rounded bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#B45309]">
                                        Required
                                      </span>
                                    )}
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </>
              ) : (
                <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                  {allModules.map((mod) => {
                    const list = mod.perms.filter(permMatchesStudio);
                    if (!list.length) return null;
                    const count = mod.perms.filter((p) => form.permissions.includes(p.key)).length;
                    const allSelected = count === mod.perms.length;
                    return (
                      <div key={mod.id} className="overflow-hidden rounded-[10px] border border-[#E2E8F0]">
                        <div className="flex items-center justify-between bg-[#F8FAFC] px-3.5 py-2 text-[13px] font-semibold">
                          <span>{mod.name}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleModulePermissions(mod.perms, !allSelected)}
                              className="text-[12px] font-semibold text-[#1D63ED] hover:underline"
                            >
                              {allSelected ? "Clear" : "Select module"}
                            </button>
                            <span className="rounded-full bg-[#E2E8F0] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#334155]">
                              {count}/{mod.perms.length}
                            </span>
                          </div>
                        </div>
                        <div className="grid gap-1.5 border-t border-[#EDF2F7] p-2.5 sm:grid-cols-2">
                          {list.map((perm) => {
                            const checked = form.permissions.includes(perm.key);
                            const locked = isEditingBuiltInAdmin && ADMIN_REQUIRED_PERMISSIONS.has(perm.key);
                            return (
                              <label
                                key={perm.key}
                                className={cn(
                                  "flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-[12.5px]",
                                  checked ? "border-[#99F6E4] bg-[#F4FBF9]" : "border-[#EDF2F7] bg-white",
                                )}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={locked}
                                  onChange={() => togglePermission(perm.key)}
                                  className="size-3.5 shrink-0 accent-[#0F766E]"
                                />
                                <span className="min-w-0 truncate">{perm.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
              <p className="text-[12.5px] font-semibold tabular-nums text-[#334155]">
                {selectedStudioCount} permission{selectedStudioCount === 1 ? "" : "s"} selected across{" "}
                {selectedModuleCount} module{selectedModuleCount === 1 ? "" : "s"}
              </p>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" disabled={saving} onClick={closeRoleStudio}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving || !form.name.trim()}>
                  {saving ? "Saving…" : editingRoleId ? "Save changes" : "Create role"}
                </Button>
              </div>
            </footer>
          </form>
        </section>
      </div>

      {/* ==================== ASSIGN CUSTOM ROLE MODAL ==================== */}
      {assignModalOpen && (
        <ModalDialog title="Assign custom role" onClose={() => !saving && setAssignModalOpen(false)}>
          {!customRolesActive.length ? (
            <p className="text-sm text-[#64748B]">
              Create an active custom role first before assigning one to a staff member.
            </p>
          ) : (
            <form onSubmit={submitAssignment} className="space-y-4 overflow-x-hidden">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1 text-[12px] font-semibold text-[#334155]">
                  <span>Custom role <span className="text-[#BE123C]">*</span></span>
                  <select
                    required
                    value={assignment.roleDefinitionId}
                    onChange={(e) => setAssignment((cur) => ({ ...cur, roleDefinitionId: e.target.value }))}
                    className="h-9 w-full min-w-0 truncate rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal outline-none focus:border-[#1D63ED]"
                  >
                    <option value="">Select role</option>
                    {customRolesActive.map((role) => (
                      <option key={role.id} value={role.id}>{role.name}</option>
                    ))}
                  </select>
                </label>

                <div className="grid min-w-0 gap-1 text-[12px] font-semibold text-[#334155]">
                  <span>Staff account <span className="text-[#BE123C]">*</span></span>
                  <StaffAccountSelect
                    users={activeStaffUsers}
                    value={assignment.appUserId}
                    required={!assignment.appUserIds.length}
                    onChange={(userId) => setAssignment((cur) => ({ ...cur, appUserId: userId }))}
                  />
                </div>

                <label className="grid min-w-0 gap-1 text-[12px] font-semibold text-[#334155]">
                  Access scope
                  <select
                    value={assignment.scopeType}
                    onChange={(e) => setAssignment((cur) => ({ ...cur, scopeType: e.target.value, scopeId: "" }))}
                    className="h-9 w-full min-w-0 truncate rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal outline-none focus:border-[#1D63ED]"
                  >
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
                  <label className="grid min-w-0 gap-1 text-[12px] font-semibold text-[#334155]">
                    Select {normalizedScopeType.replaceAll("_", " ")}
                    {currentScopeChoices.length > 0 ? (
                      <select
                        required
                        value={assignment.scopeId}
                        onChange={(e) => setAssignment((cur) => ({ ...cur, scopeId: e.target.value }))}
                        className="h-9 w-full min-w-0 truncate rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal outline-none focus:border-[#1D63ED]"
                      >
                        <option value="">Choose {normalizedScopeType.replaceAll("_", " ")}</option>
                        {currentScopeChoices.map((opt) => (
                          <option key={opt.id} value={opt.id}>{opt.label}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        required
                        value={assignment.scopeId}
                        onChange={(e) => setAssignment((cur) => ({ ...cur, scopeId: e.target.value }))}
                        placeholder={`Enter ${normalizedScopeType.replaceAll("_", " ")} ID`}
                        className="h-9 w-full min-w-0 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal outline-none focus:border-[#1D63ED]"
                      />
                    )}
                  </label>
                )}

                <label className="grid min-w-0 gap-1 text-[12px] font-semibold text-[#334155]">
                  Starts on (optional)
                  <input
                    type="date"
                    value={assignment.startsAt}
                    onChange={(e) => setAssignment((cur) => ({ ...cur, startsAt: e.target.value }))}
                    className="h-9 w-full min-w-0 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal tabular-nums outline-none focus:border-[#1D63ED]"
                  />
                </label>

                <label className="grid min-w-0 gap-1 text-[12px] font-semibold text-[#334155]">
                  Ends on (optional)
                  <input
                    type="date"
                    value={assignment.endsAt}
                    onChange={(e) => setAssignment((cur) => ({ ...cur, endsAt: e.target.value }))}
                    className="h-9 w-full min-w-0 rounded-[9px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-normal tabular-nums outline-none focus:border-[#1D63ED]"
                  />
                </label>
              </div>

              {activeStaffUsers.length > 1 && (
                <div className="space-y-2 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#334155]">
                      Bulk select staff ({assignment.appUserIds.length} selected)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setAssignment((cur) => ({ ...cur, appUserIds: activeStaffUsers.map((u) => u.id) }))}
                        className="text-[12px] font-semibold text-[#1D63ED] hover:underline"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssignment((cur) => ({ ...cur, appUserIds: [] }))}
                        className="text-[12px] font-semibold text-[#64748B] hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="grid max-h-36 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {activeStaffUsers.map((user) => (
                      <label key={user.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[12px]">
                        <input
                          type="checkbox"
                          checked={assignment.appUserIds.includes(user.id)}
                          onChange={() => toggleBulkUser(user.id)}
                          className="accent-[#0F766E]"
                        />
                        <span className="truncate">{user.fullName}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#EDF2F7] pt-3">
                <Button type="button" variant="outline" onClick={() => setAssignModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!canAssign}>
                  {saving ? "Assigning…" : selectedTargetCount > 1 ? `Assign to ${selectedTargetCount} staff` : "Assign role"}
                </Button>
              </div>
            </form>
          )}
        </ModalDialog>
      )}
    </div>
  );
}
