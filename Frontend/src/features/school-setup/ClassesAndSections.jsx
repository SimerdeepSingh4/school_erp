import { useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, LayoutGrid, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { QuickClassSetup } from "./QuickClassSetup.jsx";
import { nameKey, splitNames } from "./schoolSetupNames.js";

const fieldStyle =
  "w-full rounded-lg border border-input bg-card px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive";
const panelStyle = "min-w-0 rounded-xl border border-border bg-card";

function SetupDialog({ title, description, onClose, children }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector("[data-initial-focus]")?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl backdrop:bg-foreground/35 sm:p-6"
    >
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="text-xl font-bold wrap-break-word">
            {title}
          </h2>
          <p id={descriptionId} className="mt-1 text-sm text-muted-foreground">
            {description}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label="Close"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      {children}
    </dialog>
  );
}

function FormActions({ onClose, children }) {
  return (
    <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
      <Button type="button" variant="outline" size="lg" onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" size="lg">
        {children}
      </Button>
    </div>
  );
}

function AddClassesDialog({ classes, onSave, onClose }) {
  const [error, setError] = useState("");
  const namesRef = useRef(null);

  function handleSubmit(event) {
    event.preventDefault();
    const names = splitNames(namesRef.current.value);
    const taken = new Set(classes.map(({ name }) => nameKey(name)));
    let validationError = names.length ? "" : "Enter at least one class name.";
    for (const name of names) {
      const key = nameKey(name);
      if (taken.has(key)) {
        validationError = `“${name}” already exists or appears more than once.`;
        break;
      }
      taken.add(key);
    }
    if (validationError) {
      setError(validationError);
      namesRef.current.focus();
      return;
    }
    onSave(names);
  }

  return (
    <SetupDialog
      title="Add classes"
      description="Enter one class name per line, or separate names with commas."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit}>
        <label
          htmlFor="new-classes"
          className="mb-1.5 block text-sm font-semibold"
        >
          Class names
        </label>
        <textarea
          id="new-classes"
          ref={namesRef}
          rows={5}
          data-initial-focus
          className={fieldStyle}
          placeholder={"Class 10\nClass 11\nClass 12"}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "class-names-error" : undefined}
          onChange={() => setError("")}
        />
        {error && (
          <p
            id="class-names-error"
            role="alert"
            className="mt-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <FormActions onClose={onClose}>Add classes</FormActions>
      </form>
    </SetupDialog>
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
  onSave,
  onClose,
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
                    max={Number.MAX_SAFE_INTEGER}
                    step="1"
                    required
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
        <FormActions onClose={onClose}>Save sections</FormActions>
      </form>
    </SetupDialog>
  );
}

export function ClassesAndSections({
  classes,
  sections,
  classId,
  sessionName,
  onSelectClass,
  onAddClasses,
  onAddSections,
  onQuickSetup,
  onEditCapacity,
}) {
  const [editor, setEditor] = useState(null);
  const [sectionToEdit, setSectionToEdit] = useState(null);
  const selectedClass = classes.find(({ id }) => id === classId);
  const classSections = sections.filter(
    (section) => section.classId === classId,
  );
  const closeEditor = () => {
    setEditor(null);
    setSectionToEdit(null);
  };

  return (
    <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex justify-end sm:col-span-2">
        <Button type="button" size="lg" onClick={() => setEditor("quick")}>
          <Plus aria-hidden="true" /> Quick setup
        </Button>
      </div>
      <section className={panelStyle}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-lg font-bold">Classes</h2>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setEditor("classes")}
          >
            <Plus aria-hidden="true" /> Add classes
          </Button>
        </div>
        <ul className="max-h-96 space-y-1 overflow-y-auto p-2">
          {classes.map((schoolClass) => {
            const selected = schoolClass.id === classId;
            const count = sections.filter(
              (section) => section.classId === schoolClass.id,
            ).length;
            return (
              <li key={schoolClass.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectClass(schoolClass.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring ${selected ? "border-primary/25 bg-accent text-accent-foreground" : "border-transparent hover:bg-muted"}`}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold wrap-break-word">
                      {schoolClass.name}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {count} {count === 1 ? "section" : "sections"}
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
      </section>

      <section
        className={panelStyle}
        aria-label="Sections for the selected class"
      >
        {selectedClass ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold wrap-break-word">
                  {selectedClass.name} sections
                </h2>
                <p className="text-sm text-muted-foreground">{sessionName}</p>
              </div>
              <Button
                type="button"
                size="lg"
                onClick={() => setEditor("sections")}
              >
                <Plus aria-hidden="true" /> Add sections
              </Button>
            </div>
            {classSections.length ? (
              <table className="w-full table-fixed text-left text-sm">
                <thead className="bg-muted/60 text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Section
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right font-semibold"
                    >
                      Student capacity
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {classSections.map((section) => (
                    <tr key={section.id}>
                      <td className="px-4 py-3 font-semibold wrap-break-word">
                        {section.name}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        <div className="flex items-center justify-end gap-2">
                          {section.capacity.toLocaleString()}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit capacity for section ${section.name}`}
                            onClick={() => setSectionToEdit(section)}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex items-center gap-3 px-4 py-6 text-sm text-muted-foreground">
                <LayoutGrid size={20} className="shrink-0" aria-hidden="true" />
                No sections for this class in {sessionName}.
              </div>
            )}
          </>
        ) : (
          <p className="p-5 text-sm text-muted-foreground">
            Add a class to start creating sections.
          </p>
        )}
      </section>

      {editor === "quick" && (
        <SetupDialog
          title="Quick class setup"
          description={`Add numbered classes and sections for ${sessionName}.`}
          onClose={closeEditor}
        >
          <QuickClassSetup
            classes={classes}
            sections={sections}
            fieldStyle={fieldStyle}
            onClose={closeEditor}
            onSave={(additions, capacity, format) => {
              onQuickSetup(additions, capacity, format);
              closeEditor();
            }}
          />
        </SetupDialog>
      )}
      {sectionToEdit && (
        <SetupDialog
          title="Edit student capacity"
          description={`${selectedClass.name} · Section ${sectionToEdit.name} · ${sessionName}`}
          onClose={closeEditor}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const capacity = Number(
                new FormData(event.currentTarget).get("capacity"),
              );
              onEditCapacity(sectionToEdit.id, capacity);
              closeEditor();
            }}
          >
            <label className="grid gap-1.5 text-sm font-semibold">
              Student capacity
              <input
                name="capacity"
                type="number"
                min={1}
                max={Number.MAX_SAFE_INTEGER}
                step={1}
                defaultValue={sectionToEdit.capacity}
                className={fieldStyle}
                data-initial-focus
                required
              />
            </label>
            <FormActions onClose={closeEditor}>Save capacity</FormActions>
          </form>
        </SetupDialog>
      )}
      {editor === "classes" && (
        <AddClassesDialog
          classes={classes}
          onClose={closeEditor}
          onSave={(names) => {
            onAddClasses(names);
            closeEditor();
          }}
        />
      )}
      {editor === "sections" && selectedClass && (
        <AddSectionsDialog
          schoolClass={selectedClass}
          sections={classSections}
          sessionName={sessionName}
          onClose={closeEditor}
          onSave={(batch) => {
            onAddSections(classId, batch);
            closeEditor();
          }}
        />
      )}
    </div>
  );
}
