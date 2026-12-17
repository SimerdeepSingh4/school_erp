import { lazy, Suspense, useRef, useState } from "react";
import { ChevronRight, LayoutGrid, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { WorkspaceTable } from "@/components/ui/workspace.jsx";
import { SetupDialog } from "./SetupDialog.jsx";

const ClassSetup = lazy(() => import("./ClassSetup.jsx"));

const fieldStyle =
  "w-full rounded-lg border border-input bg-card px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive";
const panelStyle = "min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(25,39,34,0.05)]";

function FormActions({ onClose, busy, children }) {
  return (
    <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
      <Button type="button" variant="outline" size="lg" onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" size="lg" disabled={busy}>
        {children}
      </Button>
    </div>
  );
}

function nextSectionName(names) {
  const used = new Set(names.map((name) => name.trim().toUpperCase()));
  return (
    Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ").find((name) => !used.has(name)) ||
    ""
  );
}

function AddSectionsDialog({
  schoolClass,
  sections,
  sessionName,
  defaultSectionCapacity,
  onSave,
  onClose,
  busy,
  writeError,
}) {
  const [rows, setRows] = useState(() => [
    { id: 0, name: nextSectionName(sections.map(({ name }) => name)) },
  ]);
  const nextId = useRef(1);
  const [error, setError] = useState(null);

  function addRow(form) {
    const values = new FormData(form);
    const names = sections.map(({ name }) => name);
    const name = nextSectionName([
      ...names,
      ...rows.map(({ id }) => values.get(`name-${id}`)),
    ]);
    const id = nextId.current++;
    setRows([...rows, { id, name }]);
    requestAnimationFrame(() => form.elements.namedItem(`name-${id}`)?.focus());
  }

  function handleSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const taken = new Set(
      sections.map(({ name }) => name.trim().toLowerCase()),
    );
    const batch = [];
    for (const { id } of rows) {
      const field = `name-${id}`;
      const name = values.get(field).trim();
      const key = name.toLowerCase();
      if (!name || taken.has(key)) {
        setError({
          field,
          message: name
            ? `Section “${name}” already exists or appears more than once.`
            : "Enter a section name.",
        });
        form.elements.namedItem(field).focus();
        return;
      }
      taken.add(key);
      batch.push({ name, capacity: Number(values.get(`capacity-${id}`)) });
    }
    onSave(batch);
  }

  return (
    <SetupDialog
      title={`Add sections to ${schoolClass.name}`}
      description={`Academic session ${sessionName}. Set a student capacity for each section.`}
      onClose={onClose}
      error={writeError}
    >
      <form onSubmit={handleSubmit}>
        <div className="space-y-3">
          {rows.map(({ id, name }, index) => (
            <fieldset
              key={id}
              className="rounded-lg border border-border px-3 pb-3"
            >
              <legend className="px-1 text-sm font-semibold">
                Section {index + 1}
              </legend>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                <label className="grid gap-1.5 text-sm font-semibold">
                  Name
                  <input
                    name={`name-${id}`}
                    defaultValue={name}
                    required
                    data-initial-focus={index === 0 ? "" : undefined}
                    className={fieldStyle}
                    aria-invalid={error?.field === `name-${id}`}
                    aria-describedby={
                      error?.field === `name-${id}`
                        ? "section-name-error"
                        : undefined
                    }
                    onChange={() => setError(null)}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">
                  Capacity
                  <input
                    name={`capacity-${id}`}
                    type="number"
                    min="1"
                    max={2147483647}
                    step="1"
                    required
                    defaultValue={defaultSectionCapacity}
                    className={fieldStyle}
                  />
                </label>
                {rows.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    className="mb-0.5"
                    aria-label={`Remove section row ${index + 1}`}
                    onClick={() => {
                      setError(null);
                      setRows(rows.filter((row) => row.id !== id));
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                )}
              </div>
            </fieldset>
          ))}
        </div>
        {error && (
          <p
            id="section-name-error"
            role="alert"
            className="mt-2 text-sm text-destructive"
          >
            {error.message}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="mt-4"
          onClick={(event) => addRow(event.currentTarget.form)}
        >
          <Plus aria-hidden="true" /> Add another section
        </Button>
        <FormActions onClose={onClose} busy={busy}>
          Save sections
        </FormActions>
      </form>
    </SetupDialog>
  );
}

export function ClassesAndSections({
  classes,
  sections,
  classId,
  sessionName,
  defaultSectionCapacity,
  onSelectClass,
  onAddClasses,
  onCreateClass,
  onRenameClass,
  openClassSetup,
  onClassSetupDismissed,
  onAddSections,
  onDeleteClass,
  onDeleteSection,
  onEditCapacity,
  busy,
  closed,
}) {
  const [editor, setEditor] = useState(openClassSetup && !closed ? "classes" : null);
  const [classQuery, setClassQuery] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [sectionToEdit, setSectionToEdit] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [writeError, setWriteError] = useState("");
  const selectedClass = classes.find(({ id }) => id === classId);
  const classSections = sections.filter(
    (section) => section.classId === classId,
  );
  const sectionCountByClass = new Map();
  for (const section of sections) {
    sectionCountByClass.set(
      section.classId,
      (sectionCountByClass.get(section.classId) ?? 0) + 1,
    );
  }
  const classesNeedingSections = classes.filter(
    (item) => (sectionCountByClass.get(item.id) ?? 0) === 0,
  ).length;
  const totalPlannedSeats = sections.reduce(
    (sum, item) => sum + (item.capacity ?? 0),
    0,
  );
  const filteredClasses = classes.filter((item) => {
    const count = sectionCountByClass.get(item.id) ?? 0;
    if (classFilter === "needs_sections" && count > 0) return false;
    if (classFilter === "configured" && count === 0) return false;
    return item.name.toLowerCase().includes(classQuery.trim().toLowerCase());
  });
  const selectedSeats = classSections.reduce(
    (sum, item) => sum + (item.capacity ?? 0),
    0,
  );

  const openClassDelete = () => setDeleteTarget({
    type: "class",
    id: selectedClass.id,
    name: selectedClass.name,
  });

  const openSectionDelete = (section) => setDeleteTarget({
    type: "section",
    id: section.id,
    name: `${selectedClass.name}, section ${section.name} (${sessionName})`,
  });

  const closeEditor = () => {
    if (busy) return;
    if (editor === "classes" && openClassSetup) onClassSetupDismissed();
    setWriteError("");
    setEditor(null);
    setSectionToEdit(null);
    setDeleteTarget(null);
  };

  const saveAndClose = async (request) => {
    const error = await request();
    if (error) setWriteError(error);
    else closeEditor();
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Classes</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{classes.length}</p>
          <p className="text-xs text-muted-foreground">
            {classesNeedingSections > 0
              ? `${classesNeedingSections} needing sections`
              : "All classes have sections"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sections ({sessionName})</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{sections.length}</p>
          <p className="text-xs text-muted-foreground">Active in selected session</p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Planned seats</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{totalPlannedSeats.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground">Across all session sections</p>
        </div>
      </div>

    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section className={panelStyle}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/55 px-4 py-3">
          <div>
            <h2 className="text-base font-bold">Classes</h2>
            <p className="text-xs text-muted-foreground">
              {classes.length} {classes.length === 1 ? "class" : "classes"} · {sections.length} {sections.length === 1 ? "section" : "sections"}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {onCreateClass && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || closed}
                onClick={() => setEditor("single-class")}
              >
                <Plus aria-hidden="true" /> New class
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || closed}
              onClick={() => setEditor("classes")}
            >
              <LayoutGrid aria-hidden="true" /> Preset batch
            </Button>
          </div>
        </div>
        <div className="space-y-2 border-b border-border p-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-input bg-card px-2.5 focus-within:outline-2 focus-within:outline-ring">
            <Search size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />
            <input
              type="search"
              aria-label="Filter classes"
              placeholder="Search classes…"
              value={classQuery}
              onChange={(event) => setClassQuery(event.target.value)}
              className="h-9 min-w-0 w-full text-sm outline-none"
            />
            {classQuery && (
              <button
                type="button"
                aria-label="Clear class search"
                onClick={() => setClassQuery("")}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter classes by section status">
            {[
              { id: "all", label: `All (${classes.length})` },
              { id: "configured", label: `Configured (${classes.length - classesNeedingSections})` },
              { id: "needs_sections", label: `Needs sections (${classesNeedingSections})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setClassFilter(pill.id)}
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${
                  classFilter === pill.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
        {filteredClasses.length ? (
          <ul className="max-h-[28rem] space-y-1 overflow-y-auto p-2">
            {filteredClasses.map((schoolClass) => {
              const selected = schoolClass.id === classId;
              const matched = sections.filter(
                (section) => section.classId === schoolClass.id,
              );
              const seats = matched.reduce((sum, item) => sum + (item.capacity ?? 0), 0);
              return (
                <li key={schoolClass.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelectClass(schoolClass.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring ${selected ? "border-primary/30 bg-accent text-accent-foreground shadow-xs" : "border-transparent hover:bg-muted"}`}
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold wrap-break-word">
                        {schoolClass.name}
                      </span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {matched.length} {matched.length === 1 ? "section" : "sections"}
                        {matched.length > 0 ? ` · ${seats.toLocaleString()} seats` : ""}
                      </span>
                    </span>
                    <ChevronRight
                      size={16}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">
            {classes.length ? "No classes match that filter." : "No classes created yet."}
          </p>
        )}
      </section>

      <section
        className={panelStyle}
        aria-label="Sections for the selected class"
      >
        {selectedClass ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border bg-muted/55 px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold wrap-break-word">
                  {selectedClass.name} sections
                </h2>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {sessionName} · {classSections.length} {classSections.length === 1 ? "section" : "sections"}
                  {classSections.length > 0 ? ` · ${selectedSeats.toLocaleString()} total seats` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onRenameClass && !closed && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setEditor("rename-class")}
                  >
                    <Pencil size={14} aria-hidden="true" /> Rename
                  </Button>
                )}
                {!closed && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    className="text-destructive hover:text-destructive"
                    onClick={openClassDelete}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Delete class
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || closed}
                  onClick={() => setEditor("sections")}
                >
                  <Plus aria-hidden="true" /> Add sections
                </Button>
              </div>
            </div>
            {classSections.length ? (
              <WorkspaceTable
                caption={`Sections for ${selectedClass.name}`}
                columns={[
                  { label: "Section" },
                  { label: "Capacity", numeric: true },
                  { label: "Actions", numeric: true },
                ]}
              >
                {classSections.map((section) => (
                  <tr key={section.id} className="hover:bg-muted/60">
                    <td className="font-semibold wrap-break-word">
                      {section.name}
                    </td>
                    <td className="text-right tabular-nums">
                      {section.capacity?.toLocaleString() ?? "—"}
                      <small className="block">{section.enrolledCount} enrolled{section.capacity != null && ` · ${section.capacity - section.enrolledCount} available`}</small>
                      {section.plannedStudentCount != null && (
                        <span className="block text-xs text-muted-foreground">
                          {section.plannedStudentCount.toLocaleString()} planned
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy || closed}
                          onClick={() => setSectionToEdit(section)}
                        >
                          <Pencil size={14} aria-hidden="true" /> Edit
                        </Button>
                        {!closed && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            aria-label={`Delete section ${section.name}`}
                            disabled={busy}
                            onClick={() => openSectionDelete(section)}
                          >
                            <Trash2 size={14} aria-hidden="true" /> Delete
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground">
                <div className="flex items-center gap-3">
                  <LayoutGrid size={20} className="shrink-0" aria-hidden="true" />
                  No sections for {selectedClass.name} in {sessionName}.
                </div>
                {!closed && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setEditor("sections")}>
                    <Plus aria-hidden="true" /> Add sections
                  </Button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-muted-foreground">
            <p>Add a class to start creating sections for {sessionName}.</p>
            {!closed && (
              <Button type="button" size="sm" onClick={() => setEditor("classes")}>
                <Plus aria-hidden="true" /> Add classes
              </Button>
            )}
          </div>
        )}
      </section>

      {editor === "single-class" && onCreateClass && (
        <SetupDialog
          title="Create class"
          description="Add a single class to your school catalog."
          onClose={closeEditor}
          error={writeError}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const name = String(fields.get("name") ?? "").trim();
              if (!name) return;
              saveAndClose(() => onCreateClass(name));
            }}
          >
            <label className="grid gap-1.5 text-sm font-semibold">
              Class name
              <input
                name="name"
                className={fieldStyle}
                placeholder="e.g. Pre-KG or Class 1"
                data-initial-focus
                maxLength={80}
                required
              />
            </label>
            <FormActions onClose={closeEditor} busy={busy}>
              Create class
            </FormActions>
          </form>
        </SetupDialog>
      )}

      {editor === "rename-class" && selectedClass && onRenameClass && (
        <SetupDialog
          title={`Rename ${selectedClass.name}`}
          description="Update this class name across sessions."
          onClose={closeEditor}
          error={writeError}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const name = String(fields.get("name") ?? "").trim();
              if (!name) return;
              saveAndClose(() => onRenameClass(selectedClass.id, name));
            }}
          >
            <label className="grid gap-1.5 text-sm font-semibold">
              Class name
              <input
                name="name"
                defaultValue={selectedClass.name}
                className={fieldStyle}
                data-initial-focus
                maxLength={80}
                required
              />
            </label>
            <FormActions onClose={closeEditor} busy={busy}>
              Save name
            </FormActions>
          </form>
        </SetupDialog>
      )}

      {editor === "classes" && (
        <Suspense fallback={<p role="status">Loading class setup…</p>}>
          <ClassSetup
            classes={classes}
            sections={sections}
            sessionName={sessionName}
            defaultSectionCapacity={defaultSectionCapacity}
            fieldStyle={fieldStyle}
            onClose={closeEditor}
            busy={busy}
            writeError={writeError}
            onSave={(additions, capacity, format) =>
              saveAndClose(() => onAddClasses(additions, capacity, format))
            }
          />
        </Suspense>
      )}
      {sectionToEdit && (
        <SetupDialog
          title="Edit student capacity"
          description={`${selectedClass.name} · Section ${sectionToEdit.name} · ${sessionName}`}
          onClose={closeEditor}
          error={writeError}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const capacity = Number(fields.get("capacity"));
              const plannedStudentCount = fields.has("plannedStudentCount") ? Number(fields.get("plannedStudentCount")) : undefined;
              saveAndClose(() => onEditCapacity(sectionToEdit.id, { capacity, plannedStudentCount }));
            }}
          >
            <label className="grid gap-1.5 text-sm font-semibold">
              Student capacity
              <input
                name="capacity"
                type="number"
                min={1}
                max={2147483647}
                step={1}
                defaultValue={sectionToEdit.capacity}
                className={fieldStyle}
                data-initial-focus
                required
              />
            </label>
            {sectionToEdit.plannedStudentCount != null && (
              <label className="mt-3 grid gap-1.5 text-sm font-semibold">
                Planned students
                <input
                  name="plannedStudentCount" type="number" min={0} max={2147483647} step={1}
                  defaultValue={sectionToEdit.plannedStudentCount} className={fieldStyle} required
                />
              </label>
            )}
            <FormActions onClose={closeEditor} busy={busy}>
              Save capacity
            </FormActions>
          </form>
        </SetupDialog>
      )}
      {deleteTarget && (
        <SetupDialog
          title={`Delete ${deleteTarget.type}?`}
          description={`Permanently delete ${deleteTarget.name}?`}
          onClose={closeEditor}
          error={writeError}
        >
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" size="lg" data-initial-focus disabled={busy} onClick={closeEditor}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={busy}
              onClick={() => saveAndClose(() =>
                deleteTarget.type === "class"
                  ? onDeleteClass(deleteTarget.id)
                  : onDeleteSection(deleteTarget.id),
              )}
            >
              {busy ? "Deleting…" : `Delete ${deleteTarget.type}`}
            </Button>
          </div>
        </SetupDialog>
      )}
      {editor === "sections" && selectedClass && (
        <AddSectionsDialog
          schoolClass={selectedClass}
          sections={classSections}
          sessionName={sessionName}
          defaultSectionCapacity={defaultSectionCapacity}
          onClose={closeEditor}
          writeError={writeError}
          busy={busy}
          onSave={(batch) => saveAndClose(() => onAddSections(classId, batch))}
        />
      )}
    </div>
    </div>
  );
}
