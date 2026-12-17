import { useRef, useState } from "react";
import { ChevronRight, Copy, History, Layers, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { SetupDialog } from "./SetupDialog.jsx";
import {
  SubjectChecklist,
  SubjectPresetDialog,
  SubjectSourceDialog,
} from "./SubjectPickers.jsx";
import { cleanName, nameKey } from "./schoolSetupNames.js";

const labelStyle = "grid gap-1.5 text-sm font-semibold";
const panelStyle = "min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5";

function ApplyToClassesDialog({
  classes,
  currentClassId,
  savedCounts,
  selectedSubjectCount,
  busy,
  onApply,
  onClose,
}) {
  const [targetIds, setTargetIds] = useState([currentClassId]);
  const [error, setError] = useState("");
  const needingIds = classes
    .filter((item) => (savedCounts.get(item.id) ?? 0) === 0 || item.id === currentClassId)
    .map((item) => item.id);

  const toggle = (id) =>
    setTargetIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );

  async function handleConfirm() {
    if (!targetIds.length) {
      setError("Select at least one class.");
      return;
    }
    const err = await onApply(targetIds);
    if (err) setError(err);
    else onClose();
  }

  return (
    <SetupDialog
      title="Apply subjects to multiple classes"
      description={`Save the ${selectedSubjectCount} selected ${selectedSubjectCount === 1 ? "subject" : "subjects"} to all checked classes for this session.`}
      onClose={onClose}
      error={error}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setTargetIds(classes.map((item) => item.id))}
          >
            Select all ({classes.length})
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setTargetIds(needingIds)}
          >
            Classes needing subjects ({needingIds.length})
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => setTargetIds([currentClassId])}
          >
            Reset
          </Button>
        </div>
        <div className="grid max-h-64 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
          {classes.map((item) => {
            const count = savedCounts.get(item.id) ?? 0;
            const checked = targetIds.includes(item.id);
            return (
              <label
                key={item.id}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium has-checked:border-primary/40 has-checked:bg-accent"
              >
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(item.id)}
                    className="size-4 accent-primary"
                  />
                  <span>{item.name}</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {count ? `${count} saved` : "Empty"}
                </span>
              </label>
            );
          })}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={handleConfirm} disabled={busy || !targetIds.length}>
            {busy ? "Saving…" : `Save to ${targetIds.length} ${targetIds.length === 1 ? "class" : "classes"}`}
          </Button>
        </div>
      </div>
    </SetupDialog>
  );
}

function ClassSubjectEditor({
  schoolClass,
  classes,
  savedCounts,
  session,
  sectionNames,
  previousLists,
  presets,
  subjects,
  selectedIds,
  savedIds,
  onChange,
  onSave,
  onApplyToClasses,
  onSavePreset,
  onAddSubject,
  onAddCommonPreset,
  busy,
  closed,
  inputStyle,
}) {
  const [dialog, setDialog] = useState(null);
  const [nameError, setNameError] = useState("");
  const [saveError, setSaveError] = useState("");
  const searchRef = useRef(null);
  const selected = subjects.filter(({ id }) => selectedIds.includes(id));
  const added = selected.filter(({ id }) => !savedIds.includes(id));
  const removed = subjects.filter(
    ({ id }) => savedIds.includes(id) && !selectedIds.includes(id),
  );
  const hasChanges = added.length > 0 || removed.length > 0;
  const closeDialog = () => setDialog(null);

  function changeSelection(nextIds) {
    setSaveError("");
    onChange(nextIds);
  }

  function applySource(ids) {
    changeSelection([...new Set([...selectedIds, ...ids])]);
    closeDialog();
  }

  async function createSubject(event) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("name");
    const name = cleanName(input.value);
    const existing = subjects.find(
      (subject) => nameKey(subject.name) === nameKey(name),
    );
    if (!name || existing) {
      setNameError(
        existing
          ? "This subject is already in the catalog. Select it above."
          : "Enter a subject name.",
      );
      input.focus();
      return;
    }
    const issue = await onAddSubject(name);
    if (issue) {
      setNameError(issue);
      return;
    }
    input.value = "";
    setNameError("");
    setSaveError("");
  }

  return (
    <section className={panelStyle}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold wrap-break-word">
            {schoolClass.name} subjects
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {session.name} ·{" "}
            {sectionNames.length
              ? "Sections " + sectionNames.join(", ")
              : "No sections in this session yet"}
          </p>
        </div>
        {hasChanges && (
          <span className="rounded bg-warning-surface px-2 py-0.5 text-xs font-semibold text-warning">
            Unsaved changes
          </span>
        )}
      </div>
      {closed && (
        <p className="mt-3 text-sm text-muted-foreground">
          This session’s subject list is read-only.
        </p>
      )}
      {!closed && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setDialog({ kind: "preset" })}
          >
            <Layers aria-hidden="true" /> Use preset
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setDialog({ kind: "copy" })}
          >
            <History aria-hidden="true" /> Copy from previous session
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => searchRef.current?.focus()}
          >
            <Search aria-hidden="true" /> Select subjects
          </Button>
        </div>
      )}

      <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{selected.length} selected</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !selected.length}
            onClick={() => setDialog({ kind: "edit" })}
          >
            Save as preset
          </Button>
        </div>
        {selected.length ? (
          <ul
            aria-label="Selected subjects"
            className="mt-2 flex flex-wrap gap-2"
          >
            {selected.map(({ id, name }) => (
              <li
                key={id}
                className="inline-flex min-w-0 items-center gap-1 rounded-md border border-border bg-card pl-2 text-sm"
              >
                <span className="wrap-break-word">{name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={"Remove " + name}
                  onClick={() =>
                    changeSelection(selectedIds.filter((item) => item !== id))
                  }
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            Use a preset or select subjects from the catalog.
          </p>
        )}
      </div>

      {!closed && (
        <div className="mt-5 space-y-4">
          <form className="rounded-lg border border-border bg-muted/30 p-3 space-y-2" onSubmit={createSubject}>
            <div className="flex flex-wrap items-end gap-2">
              <label className={"min-w-0 flex-1 " + labelStyle}>
                Create &amp; add new subject
                <input
                  name="name"
                  className={inputStyle}
                  placeholder="e.g. Computer Science"
                  aria-invalid={Boolean(nameError)}
                  aria-describedby={
                    nameError ? "subject-name-error" : undefined
                  }
                  onChange={() => setNameError("")}
                  required
                />
              </label>
              <Button
                type="submit"
                disabled={busy}
                variant="outline"
                size="lg"
                className="h-11"
              >
                <Plus aria-hidden="true" /> Add subject
              </Button>
            </div>
            {nameError && (
              <p
                id="subject-name-error"
                role="alert"
                className="text-sm text-destructive"
              >
                {nameError}
              </p>
            )}
          </form>

          <SubjectChecklist
            subjects={subjects}
            selectedIds={selectedIds}
            onChange={changeSelection}
            inputStyle={inputStyle}
            searchRef={searchRef}
          />
        </div>
      )}

      <div className="mt-5 border-t border-border pt-4">
        {hasChanges && (
          <div className="mb-3 space-y-1 text-sm">
            <p className="font-semibold">Unsaved changes for {schoolClass.name}</p>
            {added.length > 0 && (
              <p className="text-success">
                Add {added.map(({ name }) => name).join(", ")}
              </p>
            )}
            {removed.length > 0 && (
              <p className="text-warning">
                Remove {removed.map(({ name }) => name).join(", ")}
              </p>
            )}
          </div>
        )}
        {saveError && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {saveError}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="lg"
            disabled={closed || busy || !hasChanges}
            onClick={async () => setSaveError((await onSave()) || "")}
          >
            Save for {schoolClass.name}
          </Button>
          {onApplyToClasses && classes.length > 1 && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={closed || busy || !selectedIds.length}
              onClick={() => setDialog({ kind: "apply-many" })}
            >
              <Copy size={15} aria-hidden="true" /> Apply to multiple classes…
            </Button>
          )}
          {hasChanges && (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={() => changeSelection(savedIds)}
            >
              Discard changes
            </Button>
          )}
        </div>
      </div>

      {dialog?.kind === "apply-many" && (
        <ApplyToClassesDialog
          classes={classes}
          currentClassId={schoolClass.id}
          savedCounts={savedCounts}
          selectedSubjectCount={selectedIds.length}
          busy={busy}
          onApply={onApplyToClasses}
          onClose={closeDialog}
        />
      )}

      {(dialog?.kind === "preset" || dialog?.kind === "copy") && (
        <SubjectSourceDialog
          copy={dialog.kind === "copy"}
          className={schoolClass.name}
          sources={dialog.kind === "copy" ? previousLists : presets}
          initialSourceId={dialog.presetId}
          subjects={subjects}
          selectedIds={selectedIds}
          inputStyle={inputStyle}
          onApply={applySource}
          onEdit={(preset) => setDialog({ kind: "edit", preset })}
          onAddCommonPreset={onAddCommonPreset}
          busy={busy}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === "edit" && (
        <SubjectPresetDialog
          preset={dialog.preset}
          initialIds={selectedIds}
          presets={presets}
          subjects={subjects}
          inputStyle={inputStyle}
          busy={busy}
          onSave={async (preset) => {
            const issue = await onSavePreset(preset);
            if (issue) return issue;
            if (preset.id) setDialog({ kind: "preset", presetId: preset.id });
            else closeDialog();
          }}
          onClose={closeDialog}
        />
      )}
    </section>
  );
}

export function SubjectsSetup({
  classes,
  classId,
  onSelectClass,
  session,
  sessions,
  sections,
  classSubjects,
  ...editorProps
}) {
  const [classQuery, setClassQuery] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const schoolClass = classes.find(({ id }) => id === classId);
  const savedCounts = new Map(
    classSubjects
      .filter(({ sessionId }) => sessionId === session.id)
      .map(({ classId, subjectIds }) => [classId, subjectIds.length]),
  );
  const configuredCount = classes.filter((item) => (savedCounts.get(item.id) ?? 0) > 0).length;
  const needsSubjectsCount = classes.length - configuredCount;
  const filteredClasses = classes.filter((item) => {
    const count = savedCounts.get(item.id) ?? 0;
    if (classFilter === "needs" && count > 0) return false;
    if (classFilter === "configured" && count === 0) return false;
    return item.name.toLowerCase().includes(classQuery.trim().toLowerCase());
  });
  const previousSubjects = new Map(
    classSubjects
      .filter((entry) => entry.classId === classId && entry.subjectIds.length)
      .map(({ sessionId, subjectIds }) => [sessionId, subjectIds]),
  );
  const previousLists = sessions
    .filter(
      ({ id, startDate }) =>
        startDate < session.startDate && previousSubjects.has(id),
    )
    .sort((left, right) => right.startDate.localeCompare(left.startDate))
    .map(({ id, name }) => ({
      id,
      name,
      subjectIds: previousSubjects.get(id),
    }));
  const sectionNames = sections
    .filter((section) => section.classId === classId)
    .map(({ name }) => name);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Classes configured</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{configuredCount} / {classes.length}</p>
          <p className="text-xs text-muted-foreground">
            {needsSubjectsCount > 0 ? `${needsSubjectsCount} still need subjects` : "All classes have subjects"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Catalog subjects</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{editorProps.subjects?.length ?? 0}</p>
          <p className="text-xs text-muted-foreground">Available across the school</p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Saved presets</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{editorProps.presets?.length ?? 0}</p>
          <p className="text-xs text-muted-foreground">Reusable subject groups</p>
        </div>
      </div>

      <div className="grid items-start gap-4 sm:grid-cols-[15rem_minmax(0,1fr)]">
        <nav
          aria-label="Classes for subject setup"
          className="min-w-0 rounded-xl border border-border bg-card p-2.5"
        >
          <div className="space-y-2 border-b border-border pb-2.5">
            <h2 className="px-1 text-sm font-bold">Classes ({classes.length})</h2>
            <div className="flex items-center gap-2 rounded-lg border border-input bg-card px-2.5 focus-within:outline-2 focus-within:outline-ring">
              <Search size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />
              <input
                type="search"
                aria-label="Filter classes for subjects"
                placeholder="Find class…"
                value={classQuery}
                onChange={(event) => setClassQuery(event.target.value)}
                className="h-8 min-w-0 w-full text-xs outline-none"
              />
              {classQuery && (
                <button
                  type="button"
                  aria-label="Clear class filter"
                  onClick={() => setClassQuery("")}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {[
                { id: "all", label: "All" },
                { id: "needs", label: `Needs (${needsSubjectsCount})` },
                { id: "configured", label: "Done" },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setClassFilter(pill.id)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${classFilter === pill.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted"
                    }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
          <ul className="mt-2 flex gap-1 overflow-x-auto p-0.5 sm:max-h-96 sm:flex-col sm:overflow-y-auto">
            {filteredClasses.length ? filteredClasses.map(({ id, name }) => {
              const count = savedCounts.get(id) ?? 0;
              return (
                <li key={id} className="min-w-0 shrink-0">
                  <button
                    type="button"
                    aria-pressed={id === classId}
                    onClick={() => onSelectClass(id)}
                    className={
                      "flex w-full items-center justify-between gap-1 rounded-lg px-2 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-ring " +
                      (id === classId
                        ? "bg-accent text-accent-foreground"
                        : "hover:bg-muted")
                    }
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold wrap-break-word">
                        {name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {count
                          ? count + (count === 1 ? " subject" : " subjects")
                          : "Needs subjects"}
                      </span>
                    </span>
                    <ChevronRight
                      size={14}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                  </button>
              </li>
          );
          }) : (
          <li className="px-2 py-3 text-xs text-muted-foreground">No matching classes.</li>
          )}
        </ul>
      </nav>
      {schoolClass ? (
        <ClassSubjectEditor
          key={session.id + ":" + classId}
          schoolClass={schoolClass}
          classes={classes}
          savedCounts={savedCounts}
          session={session}
          sectionNames={sectionNames}
          previousLists={previousLists}
          {...editorProps}
        />
      ) : (
        <p className={panelStyle}>
          Add a class in Classes &amp; sections to set up its subjects.
        </p>
      )}
      </div>
    </div>
  );
}
