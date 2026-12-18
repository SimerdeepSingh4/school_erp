import { useState } from "react";
import { AlertCircle, Plus, Search, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";

const columns = [
  { label: "Class & section" },
  { label: "Teacher" },
  { label: "Scope" },
  { label: "Action", numeric: true },
];

export function AssignmentsSetup({
  session,
  sections,
  classes,
  subjects,
  staff,
  assignments,
  classSubjects,
  busy,
  onAssign,
  onRemove,
  onOpenStaffTab,
}) {
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [alsoMakeClassTeacher, setAlsoMakeClassTeacher] = useState(false);
  const [query, setQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [formError, setFormError] = useState("");

  const closed = session.status === "closed";
  const teachers = staff.filter(
    (person) => person.isActive && person.isAccountActive && person.roles.includes("teacher"),
  );
  const classNameMap = new Map(classes.map((item) => [item.id, item.name]));
  const classOrderMap = new Map(classes.map((item, index) => [item.id, index]));
  const subjectNameMap = new Map(subjects.map((item) => [item.id, item.name]));
  const staffNameMap = new Map(staff.map((item) => [item.id, item.name]));
  const orderedSections = [...sections].sort((a, b) => {
    const orderA = classOrderMap.get(a.classId) ?? Number.MAX_SAFE_INTEGER;
    const orderB = classOrderMap.get(b.classId) ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    const secOrderA = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const secOrderB = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
    if (secOrderA !== secOrderB) return secOrderA - secOrderB;
    return String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { numeric: true, sensitivity: "base" });
  });
  const sectionMap = new Map(orderedSections.map((item) => [item.id, item]));

  const sectionLabel = (section) =>
    section ? `${classNameMap.get(section.classId) || "Class"} · ${section.name}` : "Section";

  const sessionAssignments = assignments.filter((item) => sectionMap.has(item.sectionId));
  const assignedSectionTeacherIds = new Set(
    sessionAssignments.filter((item) => !item.subjectId).map((item) => item.sectionId),
  );
  const unassignedSections = sections.filter((item) => !assignedSectionTeacherIds.has(item.id));

  const effectiveSectionId = sectionMap.has(selectedSectionId) ? selectedSectionId : "";
  const activeSection = sectionMap.get(effectiveSectionId);
  const allottedSubjectIds =
    classSubjects.find(
      (entry) =>
        (entry.sessionId ?? entry.academicSessionId) === session.id &&
        entry.classId === activeSection?.classId,
    )?.subjectIds ?? [];
  const sectionSubjectIds =
    allottedSubjectIds.length > 0 ? allottedSubjectIds : subjects.map((item) => item.id);

  const search = query.trim().toLowerCase();
  const visibleAssignments = sessionAssignments
    .filter((item) => {
      const section = sectionMap.get(item.sectionId);
      const sLabel = sectionLabel(section).toLowerCase();
      const tName = (staffNameMap.get(item.staffId) ?? "").toLowerCase();
      const subName = (subjectNameMap.get(item.subjectId) ?? "section teacher").toLowerCase();
      const matchesQuery =
        !search || sLabel.includes(search) || tName.includes(search) || subName.includes(search);
      const matchesScope =
        scopeFilter === "all" ||
        (scopeFilter === "section" ? !item.subjectId : Boolean(item.subjectId));
      return matchesQuery && matchesScope;
    })
    .sort((a, b) => {
      const secA = sectionMap.get(a.sectionId);
      const secB = sectionMap.get(b.sectionId);
      const classCmp = (classOrderMap.get(secA?.classId) ?? Number.MAX_SAFE_INTEGER) - (classOrderMap.get(secB?.classId) ?? Number.MAX_SAFE_INTEGER);
      if (classCmp !== 0) return classCmp;
      const secCmp = String(secA?.name ?? "").localeCompare(String(secB?.name ?? ""), undefined, { numeric: true, sensitivity: "base" });
      if (secCmp !== 0) return secCmp;
      if (!a.subjectId && b.subjectId) return -1;
      if (a.subjectId && !b.subjectId) return 1;
      const subCmp = String(subjectNameMap.get(a.subjectId) ?? "").localeCompare(String(subjectNameMap.get(b.subjectId) ?? ""));
      if (subCmp !== 0) return subCmp;
      return String(staffNameMap.get(a.staffId) ?? "").localeCompare(String(staffNameMap.get(b.staffId) ?? ""));
    });

  async function handleAssign(event) {
    event.preventDefault();
    setFormError("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const sectionId = String(formData.get("sectionId") ?? "");
    const staffId = String(formData.get("staffId") ?? "");
    const subjectId = String(formData.get("subjectId") ?? "");
    const section = sectionMap.get(sectionId);
    if (!section) {
      setFormError("Select a section.");
      return;
    }
    if (!teachers.some((person) => person.id === staffId)) {
      setFormError("Select a staff member with the Teacher role.");
      return;
    }
    if (
      sessionAssignments.some(
        (item) =>
          item.sectionId === sectionId &&
          item.staffId === staffId &&
          (item.subjectId || "") === subjectId,
      )
    ) {
      setFormError("This teacher assignment already exists.");
      return;
    }
    const err = await onAssign({
      academicSessionId: session.id,
      sectionId,
      classId: section.classId,
      staffIdentityId: staffId,
      subjectId: subjectId || null,
      alsoMakeClassTeacher: Boolean(subjectId && alsoMakeClassTeacher),
      startsOn:formData.get("startsOn"),endsOn:formData.get("endsOn"),
    });
    if (err) {
      setFormError(err);
      return;
    }
    form.reset();
    setSelectedSectionId("");
    setSelectedSubjectId("");
    setAlsoMakeClassTeacher(false);
  }

  return (
    <WorkspaceColumns
      label="Assign a teacher"
      detail={
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-bold">Assign a teacher</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {session.name} · Assign a section teacher or a subject specialist.
            </p>
          </div>

          {teachers.length === 0 ? (
            <div className="space-y-3 rounded-lg border border-border bg-card p-3 text-sm">
              <p className="text-muted-foreground">
                No active staff members have the <strong>Teacher</strong> role yet.
              </p>
              <Button type="button" size="sm" variant="outline" onClick={onOpenStaffTab}>
                <Users size={14} aria-hidden="true" /> Open Staff setup
              </Button>
            </div>
          ) : (
            <form className="grid gap-3" onSubmit={handleAssign}>
              <label className="grid gap-1 text-sm font-semibold">
                Section
                <SelectField
                  name="sectionId"
                  value={effectiveSectionId}
                  onChange={(event) => {
                    setSelectedSectionId(event.target.value);
                    setFormError("");
                  }}
                  required
                >
                  <option value="">Select a section</option>
                  {orderedSections.map((section) => (
                    <option key={section.id} value={section.id}>
                      {sectionLabel(section)}
                      {!assignedSectionTeacherIds.has(section.id) ? " (Needs teacher)" : ""}
                    </option>
                  ))}
                </SelectField>
              </label>

              <label className="grid gap-1 text-sm font-semibold">
                Teacher
                <SelectField name="staffId" required onChange={() => setFormError("")}>
                  <option value="">Select a teacher</option>
                  {teachers.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name} ({person.employeeCode})
                    </option>
                  ))}
                </SelectField>
              </label>

              <label className="grid gap-1 text-sm font-semibold">
                Subject (optional)
                <SelectField
                  name="subjectId"
                  key={effectiveSectionId}
                  value={selectedSubjectId}
                  onChange={(event) => {
                    const nextSubject = event.target.value;
                    setSelectedSubjectId(nextSubject);
                    if (!nextSubject) setAlsoMakeClassTeacher(false);
                    setFormError("");
                  }}
                >
                  <option value="">Class Teacher only (all subjects)</option>
                  {sectionSubjectIds.map((id) => (
                    <option key={id} value={id}>
                      {subjectNameMap.get(id)}
                    </option>
                  ))}
                </SelectField>
              </label>

              {selectedSubjectId && (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-muted/35 p-2.5 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={alsoMakeClassTeacher}
                    onChange={(event) => setAlsoMakeClassTeacher(event.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                  />
                  <span>
                    Also make this teacher the <strong>Class Teacher</strong> for this section
                    {effectiveSectionId && assignedSectionTeacherIds.has(effectiveSectionId) && (
                      <span className="block text-[11px] text-muted-foreground">
                        Note: this section already has a Class Teacher assigned.
                      </span>
                    )}
                  </span>
                </label>
              )}

              <label>Assignment or substitute start <input type="date" name="startsOn" min={session.startDate} max={session.endDate}/></label>
              <label>Assignment or substitute end <input type="date" name="endsOn" min={session.startDate} max={session.endDate}/></label>
              {formError && (
                <p role="alert" className="rounded-md bg-error-surface px-3 py-2 text-xs font-medium text-destructive">
                  {formError}
                </p>
              )}

              <Button
                type="submit"
                disabled={busy || closed || !sections.length}
              >
                <Plus size={16} aria-hidden="true" /> Assign teacher
              </Button>
            </form>
          )}
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Section coverage</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {sections.length - unassignedSections.length} / {sections.length}
          </p>
          <p className="text-xs text-muted-foreground">
            {unassignedSections.length > 0 ? `${unassignedSections.length} need a section teacher` : "All sections covered"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total assignments</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{sessionAssignments.length}</p>
          <p className="text-xs text-muted-foreground">Section &amp; subject roles</p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Available teachers</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{teachers.length}</p>
          <p className="text-xs text-muted-foreground">Active teaching staff</p>
        </div>
      </div>

      {unassignedSections.length > 0 && !closed && (
        <section className="rounded-xl border border-warning/30 bg-warning-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-warning">
              <AlertCircle size={16} aria-hidden="true" />
              {unassignedSections.length}{" "}
              {unassignedSections.length === 1 ? "section needs" : "sections need"} a section teacher
            </p>
            <span className="text-xs text-warning">Click to pre-fill form</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {unassignedSections.slice(0, 12).map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => setSelectedSectionId(section.id)}
                className="rounded-md border border-warning/30 bg-card px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                {sectionLabel(section)}
              </button>
            ))}
          </div>
        </section>
      )}

      <Panel
        title="Teacher assignments"
        description={`${sessionAssignments.length} active ${sessionAssignments.length === 1 ? "assignment" : "assignments"} in ${session.name}`}
      >
        <div className="flex flex-wrap gap-2 border-b border-border p-3">
          <label className="flex min-w-44 flex-1 items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
            <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
            <input
              type="search"
              aria-label="Filter assignments"
              placeholder="Section, teacher, or subject"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-11 min-w-0 w-full outline-none md:h-9"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear assignment search"
                onClick={() => setQuery("")}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </label>
          <SelectField
            size="compact"
            aria-label="Filter by assignment scope"
            value={scopeFilter}
            onChange={(event) => setScopeFilter(event.target.value)}
            wrapperClassName="w-full sm:w-44"
          >
            <option value="all">All scopes</option>
            <option value="section">Section teachers</option>
            <option value="subject">Subject teachers</option>
          </SelectField>
        </div>

        <WorkspaceTable
          caption={`Teacher assignments for ${session.name}`}
          columns={columns}
          empty={
            sessionAssignments.length
              ? "No assignments match these filters."
              : "No assignments for this session yet."
          }
        >
          {visibleAssignments.length
            ? visibleAssignments.map((assignment) => {
                const section = sectionMap.get(assignment.sectionId);
                return (
                  <tr key={assignment.id} className="hover:bg-muted/60">
                    <td className="font-semibold whitespace-nowrap">{sectionLabel(section)}</td>
                    <td>{staffNameMap.get(assignment.staffId) ?? "Staff"}</td>
                    <td>
                      <span
                        className={
                          assignment.subjectId
                            ? "rounded bg-info-surface px-2 py-0.5 text-xs font-semibold text-info"
                            : "rounded bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground"
                        }
                      >
                        {subjectNameMap.get(assignment.subjectId) || "Section teacher"}
                      </span>
                    </td>
                    <td className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        disabled={busy || closed}
                        onClick={() => onRemove(assignment.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" /> Remove
                      </Button>
                    </td>
                  </tr>
                );
              })
            : null}
        </WorkspaceTable>
      </Panel>
    </WorkspaceColumns>
  );
}
