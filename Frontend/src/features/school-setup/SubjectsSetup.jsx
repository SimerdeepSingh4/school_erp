import { useRef, useState } from "react";
import { ChevronRight, History, Layers, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import {
  SubjectChecklist,
  SubjectPresetDialog,
  SubjectSourceDialog,
} from "./SubjectPickers.jsx";
import { cleanName, nameKey } from "./schoolSetupNames.js";

const labelStyle = "grid gap-1.5 text-sm font-semibold";
const panelStyle = "min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5";

function ClassSubjectEditor({
  schoolClass,
  session,
  sectionNames,
  previousLists,
  presets,
  subjects,
  selectedIds,
  savedIds,
  onChange,
  onSave,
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
        <div className="mt-5">
          <SubjectChecklist
            subjects={subjects}
            selectedIds={selectedIds}
            onChange={changeSelection}
            inputStyle={inputStyle}
            searchRef={searchRef}
          />
          <form className="mt-3 space-y-2" onSubmit={createSubject}>
            <div className="flex flex-wrap items-end gap-2">
              <label className={"min-w-0 flex-1 " + labelStyle}>
                New subject name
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
        </div>
      )}

      <div className="mt-5 border-t border-border pt-4">
        {hasChanges && (
          <div className="mb-3 space-y-1 text-sm">
            <p className="font-semibold">Changes on save</p>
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
            Save subjects
          </Button>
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
  const schoolClass = classes.find(({ id }) => id === classId);
  const savedCounts = new Map(
    classSubjects
      .filter(({ sessionId }) => sessionId === session.id)
      .map(({ classId, subjectIds }) => [classId, subjectIds.length]),
  );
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
    <div className="grid items-start gap-4 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
      <nav
        aria-label="Classes for subject setup"
        className="min-w-0 rounded-xl border border-border bg-card p-2"
      >
        <h2 className="px-2 py-1 text-sm font-bold">Classes</h2>
        <ul className="flex gap-1 overflow-x-auto p-1 sm:max-h-96 sm:flex-col sm:overflow-y-auto">
          {classes.map(({ id, name }) => {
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
          })}
        </ul>
      </nav>
      {schoolClass ? (
        <ClassSubjectEditor
          key={session.id + ":" + classId}
          schoolClass={schoolClass}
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
  );
}
