import { useState } from "react";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { SetupDialog } from "./SetupDialog.jsx";
import { cleanName, nameKey } from "./schoolSetupNames.js";

export function SubjectChecklist({
  subjects,
  selectedIds,
  onChange,
  inputStyle,
  searchRef,
}) {
  const [query, setQuery] = useState("");
  const matches = subjects.filter(({ name }) =>
    nameKey(name).includes(nameKey(query)),
  );
  const matchIds = matches.map(({ id }) => id);
  const allMatchesSelected =
    matchIds.length > 0 && matchIds.every((id) => selectedIds.includes(id));

  return (
    <fieldset className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm font-semibold">Subject catalog ({subjects.length})</legend>
        {matchIds.length > 0 && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={allMatchesSelected}
              onClick={() => onChange([...new Set([...selectedIds, ...matchIds])])}
            >
              Select all{query.trim() ? " matching" : ""}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={!matchIds.some((id) => selectedIds.includes(id))}
              onClick={() => onChange(selectedIds.filter((id) => !matchIds.includes(id)))}
            >
              Clear{query.trim() ? " matching" : ""}
            </Button>
          </div>
        )}
      </div>
      <input
        ref={searchRef}
        type="search"
        aria-label="Search subjects"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className={inputStyle}
        placeholder="Search subjects"
      />
      {matches.length ? (
        <div className="mt-2 grid max-h-64 gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
          {matches.map(({ id, name }) => (
            <label
              key={id}
              className="flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm font-semibold has-checked:border-primary/30 has-checked:bg-accent"
            >
              <input
                type="checkbox"
                checked={selectedIds.includes(id)}
                className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selectedIds, id]
                      : selectedIds.filter((item) => item !== id),
                  )
                }
              />
              <span className="wrap-break-word">{name}</span>
            </label>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          No matching subjects.
        </p>
      )}
    </fieldset>
  );
}

export function SubjectSourceDialog({
  copy,
  className,
  sources,
  initialSourceId,
  subjects,
  selectedIds,
  onApply,
  onEdit,
  onAddCommonPreset,
  busy,
  onClose,
}) {
  const [sourceId, setSourceId] = useState(initialSourceId ?? sources[0]?.id);
  const [error, setError] = useState("");
  const source = sources.find(({ id }) => id === sourceId) ?? sources[0];
  const sourceSubjects = subjects.filter(({ id }) =>
    source?.subjectIds.includes(id),
  );
  const additions = sourceSubjects.filter(
    ({ id }) => !selectedIds.includes(id),
  );

  return (
    <SetupDialog
      title={copy ? "Copy from previous session" : "Use a subject preset"}
      description={`Review the subjects before adding them to the ${className} draft.`}
      onClose={onClose}
      error={error}
    >
      {source ? (
        <>
          <label className="grid gap-1.5 text-sm font-semibold">
            {copy ? "Source session" : "Preset"}
            <SelectField
              data-initial-focus
              value={source.id}
              onChange={(event) => setSourceId(event.target.value)}
            >
              {sources.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
          </label>
          <ul className="mt-4 max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {sourceSubjects.map(({ id, name }) => (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-2 text-sm"
              >
                <span className="font-semibold wrap-break-word">{name}</span>
                <span className="text-muted-foreground">
                  {selectedIds.includes(id)
                    ? "Already selected"
                    : "Will be added"}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            {!copy && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => onEdit(source)}
              >
                Edit preset
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              disabled={!additions.length}
              onClick={() => onApply(additions.map(({ id }) => id))}
            >
              {copy ? "Copy to draft" : "Apply to draft"}
            </Button>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {copy
            ? `No saved subjects for ${className} in earlier sessions.`
            : "Start with English, Mathematics, Science and Social Science."}
        </p>
      )}
      {!copy && !source && (
        <Button
          type="button"
          className="mt-3"
          disabled={busy}
          onClick={async () => setError((await onAddCommonPreset()) || "")}
        >
          Create Common subjects preset
        </Button>
      )}
    </SetupDialog>
  );
}

export function SubjectPresetDialog({
  preset,
  initialIds,
  presets,
  subjects,
  inputStyle,
  onSave,
  onClose,
  busy,
}) {
  const [subjectIds, setSubjectIds] = useState(
    preset?.subjectIds ?? initialIds,
  );
  const [error, setError] = useState("");

  async function savePreset(event) {
    event.preventDefault();
    const nameInput = event.currentTarget.elements.namedItem("presetName");
    const name = cleanName(nameInput.value);
    if (
      !name ||
      presets.some(
        (item) =>
          item.id !== preset?.id && nameKey(item.name) === nameKey(name),
      )
    ) {
      setError(
        name
          ? "A preset with this name already exists."
          : "Enter a preset name.",
      );
      nameInput.focus();
      return;
    }
    const issue = await onSave({ id: preset?.id, name, subjectIds });
    if (issue) setError(issue);
  }

  return (
    <SetupDialog
      title={preset ? "Edit subject preset" : "Save as preset"}
      description="Save a reusable list for future class setup."
      onClose={onClose}
    >
      <form className="space-y-4" onSubmit={savePreset}>
        <label className="grid gap-1.5 text-sm font-semibold">
          Preset name
          <input
            name="presetName"
            defaultValue={preset?.name}
            data-initial-focus
            className={inputStyle}
            placeholder="e.g. Classes 6–8"
            required
            onChange={() => setError("")}
            aria-invalid={Boolean(error)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <SubjectChecklist
          subjects={subjects}
          selectedIds={subjectIds}
          onChange={setSubjectIds}
          inputStyle={inputStyle}
        />
        <div className="flex flex-wrap justify-between gap-2">
          <p className="self-center text-sm text-muted-foreground">
            {subjectIds.length} selected
          </p>
          <Button type="submit" size="lg" disabled={busy || !subjectIds.length}>
            Save preset
          </Button>
        </div>
      </form>
    </SetupDialog>
  );
}
