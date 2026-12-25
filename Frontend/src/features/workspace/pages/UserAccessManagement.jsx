import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, Search, UserPlus } from "lucide-react";
import {
  fetchAdminUsers,
  grantAdminUserRole,
  revokeAdminUserRole,
  updateAdminUserStatus,
} from "@/api/admin.api.js";
import { Button } from "@/components/ui/button.jsx";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { cn } from "@/lib/utils.js";
import { AddStaffDialog } from "../components/AddStaffDialog.jsx";

const ROLE_CATALOG = [
  {id:"principal",label:"Principal",description:"Review admissions, academic records and progression."},
  {id:"registrar",label:"Registrar",description:"Manage admissions, student placements, guardians and certificates."},
  {id:"librarian",label:"Librarian",description:"Manage the school catalogue, book issues and returns."},
  {id:"transport_manager",label:"Transport Manager",description:"Manage vehicles, routes, stops, allocations, maintenance and transport operations."},
  {id:"driver",label:"Driver",description:"View assigned vehicle, route, stops, safety checklists and report issues."},
  {id:"conductor",label:"Conductor",description:"View assigned route students and record pickup/drop attendance."},
  {
    id: "admin",
    label: "Administrator",
    description: "School settings, setup, user roles, and audit history.",
  },
  {
    id: "admissions",
    label: "Admissions",
    description: "Review applications, update statuses, and enrol applicants.",
  },
  {
    id: "teacher",
    label: "Teacher",
    description: "Access assigned classes, sections, and teaching workspace.",
  },
  {
    id: "class_teacher",
    label: "Class Teacher",
    description: "Owns a class section, attendance, communication, and class-level academic work.",
  },
  {
    id: "subject_teacher",
    label: "Subject Teacher",
    description: "Teaches assigned subjects and manages subject attendance, content, and marks.",
  },
  {
    id: "examination_controller",
    label: "Examination Controller",
    description: "Creates exams, manages date sheets, seating, invigilation, marks windows, and results.",
  },
  {
    id: "academic_coordinator",
    label: "Academic Coordinator",
    description: "Manages curriculum, classes, subjects, teacher assignments, timetables, examinations, and results.",
  },
  {
    id: "accounts",
    label: "Accountant",
    description: "Manage fees, payments, expenses, and financial reports.",
  },
  {
    id: "hr",
    label: "HR Manager",
    description: "Manage employees, recruitment, staff records, leave, and payroll.",
  },
];

const roleLabelMap = Object.fromEntries(ROLE_CATALOG.map((item) => [item.id, item.label]));
const tableColumns = [
  { label: "Account" },
  { label: "Roles" },
  { label: "Staff link" },
  { label: "Status" },
];

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value));
}

function StatusBadge({ active }) {
  return (
    <StatusPill tone={active ? "success" : "error"}>
      {active ? "Active" : "Suspended"}
    </StatusPill>
  );
}

function UserAccessDetail({
  account,
  currentUserId,
  busyKey,
  feedback,
  onToggleRole,
  onRequestStatusChange,
  onNavigate,
}) {
  if (!account) {
    return <DataState>Select a staff account to review roles and access.</DataState>;
  }

  const isSelf = String(account.id) === String(currentUserId);
  const roles = Array.isArray(account.roles) ? account.roles : [];
  const active = Boolean(account.is_active);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold wrap-break-word">{account.full_name}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground break-all">{account.email}</p>
        </div>
        <StatusBadge active={active} />
      </div>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-lg border border-border bg-card p-3 text-sm">
        <dt className="text-muted-foreground">User ID</dt>
        <dd className="font-semibold tabular-nums">{account.id}</dd>
        <dt className="text-muted-foreground">Created</dt>
        <dd className="font-semibold">{formatDate(account.created_at)}</dd>
        <dt className="text-muted-foreground">Staff profile</dt>
        <dd className="font-semibold">
          {account.employee_code ? (
            <span>
              {account.employee_code}
              {account.staff_job_title ? ` · ${account.staff_job_title}` : ""}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate({ page: "setup", tab: "staff" })}
              className="text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              Link in staff setup
            </button>
          )}
        </dd>
      </dl>

      {feedback?.message && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "rounded-lg px-3 py-2 text-sm font-medium",
            feedback.kind === "error"
              ? "bg-error-surface text-destructive"
              : "bg-success-surface text-success",
          )}
        >
          {feedback.message}
        </p>
      )}

      <section aria-labelledby="role-grants-heading" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 id="role-grants-heading" className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
            Role grants
          </h3>
          <span className="text-xs text-muted-foreground">Applies on next request</span>
        </div>
        <ul className="space-y-2">
          {ROLE_CATALOG.map((roleItem) => {
            const granted = roles.includes(roleItem.id);
            const isSelfAdmin = isSelf && roleItem.id === "admin" && granted;
            const isSelfGrant = isSelf && !granted;
            const roleBusy = busyKey === `role:${account.id}:${roleItem.id}`;

            return (
              <li
                key={roleItem.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{roleItem.label}</p>
                  <p className="text-xs text-muted-foreground">{roleItem.description}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={granted ? "outline" : "default"}
                  disabled={Boolean(busyKey) || isSelfAdmin || isSelfGrant}
                  title={
                    isSelfAdmin
                      ? "You cannot revoke your own admin role."
                      : isSelfGrant
                        ? "Another authorised administrator must grant roles to your account."
                        : undefined
                  }
                  onClick={() => { if(window.confirm(`${granted?"Revoke":"Grant"} ${roleItem.label} access for ${account.email} in this school? ${roleItem.description}`)) onToggleRole(account, roleItem.id, !granted); }}
                >
                  {roleBusy ? "Saving…" : granted ? "Revoke" : "Grant"}
                </Button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="account-access-heading" className="space-y-2 border-t border-border pt-3">
        <h3 id="account-access-heading" className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
          Account access
        </h3>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {active
              ? "Suspending immediately blocks sign-in and protected API requests."
              : "Reactivating restores sign-in for granted roles."}
          </p>
          <Button
            type="button"
            size="sm"
            variant={active ? "destructive" : "outline"}
            disabled={Boolean(busyKey) || (isSelf && active)}
            title={isSelf && active ? "You cannot suspend your own account." : undefined}
            onClick={() => onRequestStatusChange(account, !active)}
          >
            {active ? (
              <>
                <ShieldAlert size={14} aria-hidden="true" /> Suspend
              </>
            ) : (
              <>
                <ShieldCheck size={14} aria-hidden="true" /> Reactivate
              </>
            )}
          </Button>
        </div>
      </section>
    </div>
  );
}

export function UserAccessManagement({ token, currentUserId, onNavigate }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyKey, setBusyKey] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [pendingStatusChange, setPendingStatusChange] = useState(null);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchAdminUsers(token, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setUsers(result.users ?? []);
        setError("");
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setError(failure.message || "Could not load school users.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  const search = query.trim().toLowerCase();
  const visible = users.filter((account) => {
    const roles = Array.isArray(account.roles) ? account.roles : [];
    const matchesSearch =
      !search ||
      `${account.full_name} ${account.email} ${account.employee_code ?? ""}`
        .toLowerCase()
        .includes(search);
    const matchesRole =
      roleFilter === "all" ||
      (roleFilter === "unassigned" ? roles.length === 0 : roles.includes(roleFilter));
    const matchesStatus =
      statusFilter === "all" || Boolean(account.is_active) === (statusFilter === "active");
    return matchesSearch && matchesRole && matchesStatus;
  });

  const selected =
    users.find((item) => String(item.id) === String(selectedId)) ?? visible[0] ?? null;

  function mergeUpdatedUser(updated) {
    setUsers((current) =>
      current.map((item) => (String(item.id) === String(updated.id) ? updated : item)),
    );
    setSelectedId(String(updated.id));
  }

  async function handleToggleRole(account, role, shouldGrant) {
    setBusyKey(`role:${account.id}:${role}`);
    setFeedback(null);
    try {
      const result = shouldGrant
        ? await grantAdminUserRole(token, account.id, role)
        : await revokeAdminUserRole(token, account.id, role);
      mergeUpdatedUser(result.user);
      setFeedback({
        kind: "success",
        message: `${roleLabelMap[role] ?? role} ${shouldGrant ? "granted to" : "revoked from"} ${account.full_name}.`,
      });
    } catch (failure) {
      setFeedback({ kind: "error", message: failure.message || "Could not update role." });
    } finally {
      setBusyKey("");
    }
  }

  async function confirmStatusChange() {
    if (!pendingStatusChange) return;
    const { account, nextActive } = pendingStatusChange;
    setBusyKey(`status:${account.id}`);
    setFeedback(null);
    try {
      const result = await updateAdminUserStatus(token, account.id, nextActive);
      mergeUpdatedUser(result.user);
      setPendingStatusChange(null);
      setFeedback({
        kind: "success",
        message: `${account.full_name} is now ${nextActive ? "active" : "suspended"}.`,
      });
    } catch (failure) {
      setPendingStatusChange(null);
      setFeedback({ kind: "error", message: failure.message || "Could not update account status." });
    } finally {
      setBusyKey("");
    }
  }

  return (
    <WorkspaceColumns
      label="Account permissions"
      detail={
        <UserAccessDetail
          account={selected}
          currentUserId={currentUserId}
          busyKey={busyKey}
          feedback={feedback}
          onToggleRole={handleToggleRole}
          onRequestStatusChange={(account, nextActive) =>
            setPendingStatusChange({ account, nextActive })
          }
          onNavigate={onNavigate}
        />
      }
    >
      <Panel
        title="Staff accounts"
        description={`${users.length} staff ${users.length === 1 ? "account" : "accounts"} in this school`}
        action={
          <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
            <UserPlus size={14} aria-hidden="true" /> Add staff account
          </Button>
        }
      >
        <div className="flex flex-wrap gap-2 border-b border-border p-3">
          <label className="flex min-w-44 flex-1 items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
            <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search staff accounts"
              placeholder="Name, email, or employee code"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-11 min-w-0 w-full outline-none md:h-9"
            />
          </label>
          <SelectField
            size="compact"
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
            wrapperClassName="w-full sm:w-40"
          >
            <option value="all">All roles</option>
            {ROLE_CATALOG.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
            <option value="unassigned">No roles</option>
          </SelectField>
          <SelectField
            size="compact"
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            wrapperClassName="w-full sm:w-36"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Suspended</option>
          </SelectField>
        </div>

        {loading ? (
          <DataState kind="loading">Loading staff accounts…</DataState>
        ) : error ? (
          <DataState
            kind="error"
            onRetry={() => {
              setError("");
              setLoading(true);
              setAttempt((value) => value + 1);
            }}
          >
            {error}
          </DataState>
        ) : (
          <WorkspaceTable
            caption="Staff accounts and granted roles"
            columns={tableColumns}
            empty={users.length ? "No staff accounts match these filters." : "No staff accounts found."}
            emptyAction={
              users.length > 0 && (query || roleFilter !== "all" || statusFilter !== "all") ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setRoleFilter("all");
                    setStatusFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              ) : null
            }
          >
            {visible.length
              ? visible.map((account) => {
                  const isSelected = String(selected?.id) === String(account.id);
                  const roles = Array.isArray(account.roles) ? account.roles : [];
                  return (
                    <tr
                      key={account.id}
                      className={isSelected ? "bg-accent" : "hover:bg-muted"}
                    >
                      <td>
                        <button
                          type="button"
                          data-row-select
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedId(String(account.id));
                            setFeedback(null);
                          }}
                          className="min-h-11 rounded text-left focus-visible:outline-2 focus-visible:outline-ring md:min-h-7"
                        >
                          <span className="block font-semibold text-primary">
                            {account.full_name}
                          </span>
                          <span className="block text-xs text-muted-foreground break-all">
                            {account.email}
                          </span>
                        </button>
                      </td>
                      <td>
                        {roles.length ? (
                          <div className="flex flex-wrap gap-1">
                            {roles.map((role) => (
                              <span
                                key={role}
                                className="rounded bg-accent px-1.5 py-0.5 text-xs font-semibold text-accent-foreground"
                              >
                                {roleLabelMap[role] ?? role}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">No roles</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs">
                        {account.employee_code ? (
                          <span className="font-semibold tabular-nums">
                            {account.employee_code}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td>
                        <StatusBadge active={Boolean(account.is_active)} />
                      </td>
                    </tr>
                  );
                })
              : null}
          </WorkspaceTable>
        )}
      </Panel>

      {pendingStatusChange && (
        <ModalDialog
          title={
            pendingStatusChange.nextActive
              ? "Reactivate school account"
              : "Suspend school account"
          }
          description={`${pendingStatusChange.account.full_name} (${pendingStatusChange.account.email})`}
          onClose={() => !busyKey && setPendingStatusChange(null)}
        >
          <p className="text-sm text-muted-foreground">
            {pendingStatusChange.nextActive
              ? "Restores access to granted roles on the user's next sign-in or request."
              : "Immediately denies protected API requests and prevents workspace access until reactivated."}
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              data-initial-focus
              disabled={Boolean(busyKey)}
              onClick={() => setPendingStatusChange(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={pendingStatusChange.nextActive ? "default" : "destructive"}
              disabled={Boolean(busyKey)}
              onClick={confirmStatusChange}
            >
              {busyKey
                ? "Updating…"
                : pendingStatusChange.nextActive
                  ? "Reactivate account"
                  : "Suspend account"}
            </Button>
          </div>
        </ModalDialog>
      )}
      <AddStaffDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        token={token}
        requireStaffProfile={false}
        title="Add staff account"
        onCreated={(created) => {
          setUsers((current) => [...current, created]);
          setSelectedId(String(created.id));
          setFeedback({
            kind: "success",
            message: `${created.full_name} account created.`,
          });
        }}
      />
    </WorkspaceColumns>
  );
}
