import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  GraduationCap,
  Pencil,
  Search,
  UserCheck,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { writeSchoolSetup } from "@/api/setup.api.js";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { cn } from "@/lib/utils.js";
import { AddStaffForm } from "../components/AddStaffDialog.jsx";

const peopleTabs = [
  { id: "staff", label: "Staff directory", icon: UsersRound },
  { id: "admin-admissions", label: "Admissions", icon: UserCheck },
];

const columns = [
  { label: "Staff member" },
  { label: "Title / Dept" },
  { label: "Roles" },
  { label: "Sec", numeric: true },
  { label: "Status" },
];

const roleNames = {
  admin: "Administrator",
  principal: "Principal",
  teacher: "Teacher",
  class_teacher: "Class Teacher",
  subject_teacher: "Subject Teacher",
  examination_controller: "Exam Controller",
  academic_coordinator: "Coordinator",
  admissions: "Admissions",
  registrar: "Registrar",
  accounts: "Accountant",
  hr: "HR Manager",
  librarian: "Librarian",
  transport_manager: "Transport Mgr",
  driver: "Driver",
  conductor: "Conductor",
  student: "Student",
  parent: "Parent",
};

function formatRoleName(role) {
  if (roleNames[role]) return roleNames[role];
  return String(role || "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const isActive = (person) => person.isActive && person.isAccountActive;

function initialsFor(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "ST";
  return parts
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

const KPI_ACCENTS = {
  blue: {
    card: "bg-[#1769E8] text-white border-transparent shadow-[0_8px_20px_rgba(23,105,232,0.25)]",
    iconBg: "bg-white/20 text-white",
    pill: "bg-white text-[#1769E8]",
    barFill: "bg-white",
    barTrack: "bg-white/25",
  },
  purple: {
    card: "bg-[#873BE8] text-white border-transparent shadow-[0_8px_20px_rgba(135,59,232,0.25)]",
    iconBg: "bg-white/20 text-white",
    pill: "bg-white text-[#873BE8]",
    barFill: "bg-white",
    barTrack: "bg-white/25",
  },
  emerald: {
    card: "bg-[#08A66C] text-white border-transparent shadow-[0_8px_20px_rgba(8,166,108,0.25)]",
    iconBg: "bg-white/20 text-white",
    pill: "bg-white text-[#08A66C]",
    barFill: "bg-white",
    barTrack: "bg-white/25",
  },
  cyan: {
    card: "bg-[#0891B2] text-white border-transparent shadow-[0_8px_20px_rgba(8,145,178,0.25)]",
    iconBg: "bg-white/20 text-white",
    pill: "bg-white text-[#0891B2]",
    barFill: "bg-white",
    barTrack: "bg-white/25",
  },
};

function KpiCard({ title, value, status, footer, progress, icon: Icon, accent = "blue" }) {
  const s = KPI_ACCENTS[accent] ?? KPI_ACCENTS.blue;
  return (
    <section
      className={cn(
        "group relative flex min-h-34 min-w-0 flex-col overflow-hidden rounded-2xl border p-4.5 transition-all duration-150 hover:-translate-y-0.5 hover:brightness-[1.04]",
        s.card,
      )}
    >
      {Icon && (
        <div className="pointer-events-none absolute -right-3 -bottom-3 opacity-16 transition-transform duration-200 group-hover:scale-105">
          <Icon size={84} aria-hidden="true" />
        </div>
      )}
      <div className="relative z-10 flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", s.iconBg)}>
              <Icon size={21} aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-xs font-bold tracking-wide text-white/90 uppercase">
              {title}
            </h2>
            <p className="mt-1 text-3xl/8 font-extrabold tracking-tight text-white tabular-nums">
              {value}
            </p>
          </div>
        </div>
        {status && (
          <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap shadow-2xs", s.pill)}>
            {status}
          </span>
        )}
      </div>
      {progress && (
        <div className="relative z-10 mt-3 space-y-1">
          <div className={cn("h-1.5 w-full overflow-hidden rounded-full", s.barTrack)}>
            <div
              className={cn("h-full rounded-full transition-all", s.barFill)}
              style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
            />
          </div>
          <p className="text-[11px] font-medium text-white/85 tabular-nums">
            {progress.label}
          </p>
        </div>
      )}
      {footer && (
        <p className="relative z-10 mt-auto pt-2.5 text-xs font-medium text-white/90">
          {footer}
        </p>
      )}
    </section>
  );
}

function StaffEditForm({ token, person, onSaved, onCancel }) {
  const [employeeCode, setEmployeeCode] = useState(person.employeeCode || "");
  const [jobTitle, setJobTitle] = useState(person.jobTitle || "");
  const [department, setDepartment] = useState(person.department || "");
  const [active, setActive] = useState(Boolean(person.isActive));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const inputStyle =
    "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm font-normal focus-visible:outline-2 focus-visible:outline-ring";

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await writeSchoolSetup(
        token,
        `/staff-identities/${person.id}`,
        {
          employeeCode: employeeCode.trim(),
          jobTitle: jobTitle.trim() || null,
          department: department.trim() || null,
          isActive: active,
        },
        "PATCH",
      );
      onSaved();
    } catch (failure) {
      setError(failure.fields?.[0]?.message || failure.message || "Could not update staff profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
          Edit staff profile
        </h3>
      </div>

      <label className="grid gap-1 text-xs font-semibold">
        Employee code
        <input
          value={employeeCode}
          onChange={(event) => setEmployeeCode(event.target.value)}
          maxLength={40}
          required
          className={inputStyle}
        />
      </label>

      <label className="grid gap-1 text-xs font-semibold">
        Job title
        <input
          value={jobTitle}
          onChange={(event) => setJobTitle(event.target.value)}
          maxLength={120}
          placeholder="e.g. Mathematics Teacher"
          className={inputStyle}
        />
      </label>

      <label className="grid gap-1 text-xs font-semibold">
        Department
        <input
          value={department}
          onChange={(event) => setDepartment(event.target.value)}
          maxLength={120}
          placeholder="e.g. Academics"
          className={inputStyle}
        />
      </label>

      <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 text-xs font-semibold">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
          className="size-4 accent-primary"
        />
        Staff profile active
      </label>

      {error && (
        <p role="alert" className="rounded bg-error-surface px-2.5 py-1.5 text-xs font-medium text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}

function StaffPreview({ token, person, assignments, onNavigate, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [lastPersonId, setLastPersonId] = useState(person?.id);

  if (lastPersonId !== person?.id) {
    setLastPersonId(person?.id);
    setEditing(false);
    setSavedNotice("");
  }

  if (!person) {
    return <DataState>Select a staff member to view their profile, roles, and assignments.</DataState>;
  }

  const staffAssignments = assignments.filter((item) => item.staffId === person.id);
  const active = isActive(person);

  return (
    <div className="space-y-3.5">
      <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_16px_rgba(11,31,73,0.06)]">
        <div className="flex items-center justify-between bg-[#1769E8] px-4 py-3 text-white">
          <span className="text-xs font-bold tracking-wide uppercase">Staff Profile</span>
          <span className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-2xs",
            active ? "bg-[#08A66C] text-white" : "bg-[#E5484D] text-white",
          )}>
            <span className="size-1.5 rounded-full bg-white" />
            {active ? "Active" : "Inactive"}
          </span>
        </div>
        <div className="flex flex-col items-center px-4 pt-5 pb-4 text-center">
          <span className="grid size-16 shrink-0 place-items-center rounded-full border-4 border-[#EAF2FF] bg-[#0B1F49] text-lg font-extrabold text-white shadow-sm">
            {initialsFor(person.name)}
          </span>
          <h2 className="mt-3 max-w-full truncate text-base leading-tight font-extrabold text-[#0B1F49]" title={person.name}>
            {person.name}
          </h2>
          <p className="mt-0.5 max-w-full truncate text-xs font-medium text-[#64748B]" title={person.email}>
            {person.email}
          </p>
          {(person.jobTitle || person.department) && (
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-[#EAF2FF] px-3 py-0.5 text-[11px] font-bold text-[#1769E8]">
              {[person.jobTitle, person.department].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
      </div>

      {savedNotice && (
        <p role="status" className="rounded-xl border border-[#1769E8] bg-[#1769E8]/12 px-3 py-2 text-xs font-bold text-[#1769E8]">
          {savedNotice}
        </p>
      )}

      {editing ? (
        <StaffEditForm
          token={token}
          person={person}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setSavedNotice("Staff profile updated.");
            onUpdated?.();
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-xs">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold tracking-wide uppercase text-[#0B1F49]">
              Profile details
            </span>
            {token && (
              <Button
                type="button"
                size="xs"
                className="rounded-full border-0 bg-[#F08A16] px-3 font-bold text-white shadow-2xs hover:bg-[#D96D00]"
                onClick={() => setEditing(true)}
              >
                <Pencil size={12} aria-hidden="true" /> Edit profile
              </Button>
            )}
          </div>
          <dl className="divide-y divide-[#F3F5FF] text-sm">
            <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2 py-2">
              <dt className="text-xs font-semibold text-[#4D666A]">Employee code</dt>
              <dd className="font-bold tabular-nums text-[#102A2E]">{person.employeeCode}</dd>
            </div>
            <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2 py-2">
              <dt className="text-xs font-semibold text-[#4D666A]">Job title</dt>
              <dd className="font-bold text-[#102A2E] wrap-break-word">{person.jobTitle || "—"}</dd>
            </div>
            <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2 py-2">
              <dt className="text-xs font-semibold text-[#4D666A]">Department</dt>
              <dd className="font-bold text-[#102A2E] wrap-break-word">{person.department || "—"}</dd>
            </div>
            <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2 py-2">
              <dt className="text-xs font-semibold text-[#4D666A]">Staff record</dt>
              <dd>
                <StatusPill tone={person.isActive ? "success" : "muted"}>
                  {person.isActive ? "Active" : "Inactive"}
                </StatusPill>
              </dd>
            </div>
            <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2 py-2">
              <dt className="text-xs font-semibold text-[#4D666A]">School account</dt>
              <dd>
                <StatusPill tone={person.isAccountActive ? "success" : "error"}>
                  {person.isAccountActive ? "Active" : "Suspended"}
                </StatusPill>
              </dd>
            </div>
            <div className="grid grid-cols-[110px_minmax(0,1fr)] items-start gap-2 pt-2.5 pb-1">
              <dt className="text-xs font-semibold text-[#4D666A] pt-0.5">Roles</dt>
              <dd className="flex flex-wrap gap-1.5">
                {person.roles.length ? (
                  person.roles.map((role) => (
                    <span
                      key={role}
                      className="rounded-full bg-[#F3EBFE] px-2.5 py-0.5 text-[11px] font-bold text-[#873BE8]"
                    >
                      {formatRoleName(role)}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[#6B8387]">Unassigned</span>
                )}
              </dd>
            </div>
          </dl>
        </div>
      )}

      <section aria-labelledby="staff-assignments-heading" className="space-y-2 rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 id="staff-assignments-heading" className="text-xs font-extrabold tracking-wide uppercase text-[#0B1F49]">
            Active section assignments ({staffAssignments.length})
          </h3>
        </div>
        {staffAssignments.length ? (
          <ul className="space-y-1.5">
            {staffAssignments.slice(0, 6).map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#f4f7f7] px-3 py-2 text-xs"
              >
                <span className="font-bold text-[#15264B]">
                  {item.className} · {item.sectionName}
                  {item.subjectName ? ` (${item.subjectName})` : ""}
                </span>
                <span className="font-semibold text-[#F08A16]">{item.sessionName}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-[#6B8387]">No active section assignments.</p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <Button
          type="button"
          size="sm"
          className="h-9 w-full justify-center rounded-full border-0 bg-[#08A66C] px-2.5 text-[11.5px] font-bold whitespace-nowrap text-white shadow-xs hover:bg-[#068A59]"
          onClick={() => onNavigate({ page: "setup", tab: "assignments" })}
        >
          Manage assignments
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-9 w-full justify-center rounded-full border-0 bg-[#873BE8] px-2.5 text-[11.5px] font-bold whitespace-nowrap text-white shadow-xs hover:bg-[#6E27CA]"
          onClick={() => onNavigate({ page: "users" })}
        >
          Manage user access
        </Button>
      </div>
    </div>
  );
}

export function StaffDirectory({
  token,
  staff,
  assignments = [],
  unlinkedCount = 0,
  canLinkStaff,
  filters,
  onFilter,
  selectedId,
  onSelect,
  onNavigate,
  onStaffCreated,
  onStaffUpdated,
  openCreate = false,
  canCreateStaff = true,
  showAdmissionsTab = false,
}) {
  const [addOpen, setAddOpen] = useState(openCreate);
  const search = filters.query.trim().toLowerCase();
  const roleFilter = filters.role ?? "all";

  const activeStaffCount = staff.filter(isActive).length;
  const activePct = staff.length ? Math.round((activeStaffCount / staff.length) * 100) : 0;
  const teachers = staff.filter((person) => person.roles.includes("teacher"));
  const assignedTeacherIds = new Set(assignments.map((item) => item.staffId));
  const assignedTeacherCount = teachers.filter((person) => assignedTeacherIds.has(person.id)).length;
  const departments = new Set(
    staff.map((person) => (person.department || "").trim()).filter(Boolean),
  );

  const assignmentCounts = new Map();
  for (const item of assignments) {
    assignmentCounts.set(item.staffId, (assignmentCounts.get(item.staffId) ?? 0) + 1);
  }

  const roleCounts = {
    all: staff.length,
    teacher: teachers.length,
    admissions: staff.filter((person) => person.roles.includes("admissions")).length,
    admin: staff.filter((person) => person.roles.includes("admin")).length,
    accounts: staff.filter((person) => person.roles.includes("accounts")).length,
    unassigned: staff.filter((person) => person.roles.length === 0).length,
  };

  const visible = staff.filter((person) => {
    const matchesQuery =
      !search ||
      `${person.name} ${person.email} ${person.employeeCode} ${person.jobTitle ?? ""} ${person.department ?? ""}`
        .toLowerCase()
        .includes(search);
    const matchesStatus = filters.status === "all" || isActive(person) === (filters.status === "active");
    const matchesRole =
      roleFilter === "all" ||
      (roleFilter === "unassigned" ? person.roles.length === 0 : person.roles.includes(roleFilter));
    return matchesQuery && matchesStatus && matchesRole;
  });
  const selected = staff.find(({ id }) => id === selectedId) ?? visible[0];

  const rolePills = [
    { id: "all", label: "All" },
    { id: "teacher", label: "Teachers" },
    { id: "admissions", label: "Admissions" },
    { id: "admin", label: "Admins" },
    { id: "accounts", label: "Accountant" },
    { id: "hr", label: "HR Manager" },
    ...(roleCounts.unassigned > 0 ? [{ id: "unassigned", label: "Unassigned" }] : []),
  ];

  if (addOpen) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Add staff member"
          context="Create a sign-in account, complete staff profile, and assign initial role grants."
          actions={
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              <ArrowLeft size={16} aria-hidden="true" /> Back to staff directory
            </Button>
          }
        />
        <Panel>
          <AddStaffForm
            token={token}
            fullPage
            onCancel={() => setAddOpen(false)}
            onCreated={(user) => {
              setAddOpen(false);
              onStaffCreated?.(user);
            }}
          />
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Staff directory"
        context={`${staff.length} ${staff.length === 1 ? "staff record" : "staff records"} · ${activeStaffCount} active`}
        actions={
          canCreateStaff || canLinkStaff ? (
            <>
              {canCreateStaff && (
                <Button onClick={() => setAddOpen(true)}>
                  <UserPlus size={16} aria-hidden="true" /> Add staff member
                </Button>
              )}
              {canLinkStaff && (
                <Button variant="outline" onClick={() => onNavigate({ page: "setup", tab: "staff", create: true })}>
                  Link existing account
                </Button>
              )}
            </>
          ) : null
        }
      />

      {showAdmissionsTab && (
        <ModuleNavigation
          label="People directory sections"
          items={peopleTabs}
          current="staff"
          onSelect={(page) => onNavigate({ page })}
        />
      )}

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          accent="blue"
          title="Total staff"
          value={staff.length}
          status={`${activeStaffCount} active`}
          icon={UsersRound}
          progress={
            staff.length
              ? {
                  percent: activePct,
                  label: `${activePct}% active across school records & accounts`,
                }
              : null
          }
          footer={unlinkedCount > 0 ? `${unlinkedCount} unlinked user accounts` : "All active accounts linked"}
        />
        <KpiCard
          accent="purple"
          title="Teaching faculty"
          value={teachers.length}
          status={`${assignedTeacherCount} assigned`}
          icon={GraduationCap}
          footer={
            teachers.length - assignedTeacherCount > 0
              ? `${teachers.length - assignedTeacherCount} waiting for class assignments`
              : "All teachers have section assignments"
          }
        />
        <KpiCard
          accent="emerald"
          title="Departments"
          value={departments.size}
          icon={Building2}
          footer={
            departments.size
              ? Array.from(departments).slice(0, 3).join(", ")
              : "Add job titles & departments in profile"
          }
        />
        <section className="flex min-h-32 flex-col rounded-2xl border border-[#E2E8F0] border-t-4 border-t-[#F08A16] bg-white p-4.5 shadow-[0_3px_14px_rgba(11,31,73,0.05)]">
          <h2 className="text-xs font-bold tracking-wide text-[#0B1F49] uppercase">Quick actions</h2>
          <ul className="mt-2.5 space-y-1.5 text-sm">
            <li>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left font-semibold text-[#15264B] transition-colors hover:bg-[#EAF2FF] hover:text-[#1769E8] focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span>Add new staff account</span>
                <ArrowRight size={14} className="shrink-0 text-[#1769E8]" aria-hidden="true" />
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate({ page: "setup", tab: "assignments" })}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left font-semibold text-[#15264B] transition-colors hover:bg-[#E6F7F0] hover:text-[#08A66C] focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span>Assign teachers to sections</span>
                <ArrowRight size={14} className="shrink-0 text-[#08A66C]" aria-hidden="true" />
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate({ page: "users" })}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left font-semibold text-[#15264B] transition-colors hover:bg-[#F3EBFE] hover:text-[#873BE8] focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span>Manage user roles & access</span>
                <ArrowRight size={14} className="shrink-0 text-[#873BE8]" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>
      </div>

      <WorkspaceColumns
        label="Staff record"
        detail={
          <StaffPreview
            token={token}
            person={selected}
            assignments={assignments}
            onNavigate={onNavigate}
            onUpdated={onStaffUpdated ?? onStaffCreated}
          />
        }
      >
        <Panel
          title="Staff roster"
          description={`Showing ${visible.length} of ${staff.length} staff members`}
        >
          <div className="space-y-2.5 border-b border-border p-3">
            <div className="flex flex-wrap gap-2">
              <label className="flex min-w-44 flex-1 items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
                <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  aria-label="Search staff"
                  placeholder="Name, email, code, title, or department"
                  value={filters.query}
                  onChange={(event) => onFilter({ ...filters, query: event.target.value })}
                  className="h-11 min-w-0 w-full outline-none md:h-9"
                />
              </label>
              <SelectField
                size="compact"
                aria-label="Staff status"
                value={filters.status}
                onChange={(event) => onFilter({ ...filters, status: event.target.value })}
                wrapperClassName="w-full sm:w-36"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </SelectField>
            </div>

            <div role="group" aria-label="Filter by staff role" className="flex flex-wrap gap-1.5">
              {rolePills.map((pill, idx) => {
                const pressed = roleFilter === pill.id;
                const inactiveStyles = [
                  "border-[#C9DFFE] bg-[#EAF2FF] text-[#1769E8] hover:bg-[#1769E8] hover:text-white",
                  "border-[#DFC9FA] bg-[#F3EBFE] text-[#873BE8] hover:bg-[#873BE8] hover:text-white",
                  "border-[#BCEAD6] bg-[#E6F7F0] text-[#08A66C] hover:bg-[#08A66C] hover:text-white",
                  "border-[#F8DF9C] bg-[#FFF6E0] text-[#B45309] hover:bg-[#F08A16] hover:text-white",
                  "border-[#CBD5E1] bg-[#F8FAFC] text-[#0B1F49] hover:bg-[#0B1F49] hover:text-white",
                ];
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => onFilter({ ...filters, role: pill.id })}
                    className={cn(
                      "inline-flex h-7 cursor-pointer items-center rounded-full border px-3 text-xs font-bold transition-all",
                      pressed
                        ? "border-[#1769E8] bg-[#1769E8] text-white shadow-2xs"
                        : inactiveStyles[idx % inactiveStyles.length],
                    )}
                  >
                    {pill.label} ({roleCounts[pill.id] ?? 0})
                  </button>
                );
              })}
            </div>
          </div>

          <WorkspaceTable
            caption="School staff"
            columns={columns}
            empty={staff.length ? "No staff match these filters." : "No staff records yet."}
            emptyAction={
              staff.length > 0 && (filters.query || filters.status !== "all" || roleFilter !== "all") ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onFilter({ query: "", status: "all", role: "all" })}
                >
                  Clear filters
                </Button>
              ) : null
            }
          >
            {visible.length
              ? visible.map((person) => {
                  const isSelected = selected?.id === person.id;
                  const count = assignmentCounts.get(person.id) ?? 0;
                  return (
                    <tr key={person.id} className={isSelected ? "bg-[#EAF2FF]/85" : "hover:bg-[#f4f9f9]"}>
                      <td className="max-w-[190px]">
                        <button
                          type="button"
                          data-row-select
                          aria-pressed={isSelected}
                          onClick={() => onSelect(person.id)}
                          className="flex min-h-10 w-full min-w-0 items-center gap-2 rounded text-left focus-visible:outline-2 focus-visible:outline-ring md:min-h-7"
                        >
                          <span
                            className={cn(
                              "grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-bold",
                              isSelected
                                ? "bg-[#1769E8] text-white"
                                : "bg-[#EAF2FF] text-[#1769E8]",
                            )}
                            aria-hidden="true"
                          >
                            {initialsFor(person.name)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-bold text-[#15264B]" title={person.name}>
                              {person.name}
                            </span>
                            <span className="block truncate text-[11px] text-muted-foreground tabular-nums" title={`${person.employeeCode} · ${person.email}`}>
                              {person.employeeCode} · {person.email}
                            </span>
                          </span>
                        </button>
                      </td>
                      <td className="max-w-[120px] text-xs">
                        {person.department || person.jobTitle ? (
                          <>
                            <span className="block truncate font-semibold text-[#15264B]" title={person.jobTitle || ""}>{person.jobTitle || "—"}</span>
                            <span className="block truncate text-[11px] text-muted-foreground" title={person.department || ""}>{person.department || ""}</span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="max-w-[140px]">
                        {person.roles.length ? (
                          <div className="flex flex-wrap gap-1">
                            {person.roles.map((role) => (
                              <span
                                key={role}
                                className="rounded-full bg-[#F3EBFE] px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap text-[#873BE8]"
                              >
                                {formatRoleName(role)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">Unassigned</span>
                        )}
                      </td>
                      <td className="text-right text-xs font-semibold tabular-nums">
                        {count > 0 ? count : <span className="text-muted-foreground">0</span>}
                      </td>
                      <td className="whitespace-nowrap">
                        <StatusPill tone={isActive(person) ? "success" : "muted"}>
                          {isActive(person) ? "Active" : "Inactive"}
                        </StatusPill>
                      </td>
                    </tr>
                  );
                })
              : null}
          </WorkspaceTable>
        </Panel>
      </WorkspaceColumns>
    </div>
  );
}
