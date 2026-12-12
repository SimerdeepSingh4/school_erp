import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { cleanName, nameKey } from "./schoolSetupNames.js";

const commonSubjects = ["english", "math", "science", "social-science"];
const labelStyle = "grid gap-1.5 text-sm font-semibold";
const panelStyle = "min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6";

export function SubjectsSetup({
  classes,
  classId,
  onSelectClass,
  subjects,
  selectedIds,
  savedIds,
  onChange,
  onSave,
  onAddSubject,
  inputStyle,
}) {
  const [nameError, setNameError] = useState("");
  const [saveError, setSaveError] = useState("");
  const removed = subjects.filter(
    ({ id }) => savedIds.includes(id) && !selectedIds.includes(id),
  );
  const hasChanges =
    removed.length > 0 || selectedIds.some((id) => !savedIds.includes(id));

  function changeSelection(nextIds) {
    setSaveError("");
    onChange(nextIds);
  }

  function createSubject(event) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("name");
    const name = cleanName(input.value);
    if (
      !name ||
      subjects.some((subject) => nameKey(subject.name) === nameKey(name))
    ) {
      setNameError(
        name
          ? "This subject already exists. Select it from the list."
          : "Enter a subject name.",
      );
      input.focus();
      return;
    }
    onAddSubject(name);
    input.value = "";
    setNameError("");
    setSaveError("");
  }

  return (
    <>
      <section className={panelStyle}>
        <h2 className="text-lg font-bold">Class subjects</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Every section of the class shares this subject list for the selected
          session.
        </p>
        <label className={`mt-4 max-w-xs ${labelStyle}`}>
          Class
          <select
            value={classId}
            onChange={(event) => onSelectClass(event.target.value)}
            className={inputStyle}
          >
            {classes.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() =>
              changeSelection([...new Set([...selectedIds, ...commonSubjects])])
            }
          >
            <Plus aria-hidden="true" /> Common subjects
          </Button>
          <p className="text-sm text-muted-foreground">
            English, Mathematics, Science and Social Science
          </p>
        </div>
        <fieldset className="mt-4">
          <legend className="text-sm font-semibold">
            Subjects for this class
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {subjects.map(({ id, name }) => (
              <label
                key={id}
                className="flex min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm font-semibold has-checked:border-primary/30 has-checked:bg-accent"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.includes(id)}
                  className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  onChange={(event) =>
                    changeSelection(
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
        </fieldset>
        {removed.length > 0 && (
          <p className="mt-3 rounded-md bg-warning-surface px-3 py-2 text-sm text-warning">
            Subjects to remove on save —{" "}
            {removed.map(({ name }) => name).join(", ")}
          </p>
        )}
        {saveError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {saveError}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="lg"
            disabled={!hasChanges}
            onClick={() => setSaveError(onSave() || "")}
          >
            Save subjects
          </Button>
          {hasChanges && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={() => changeSelection(savedIds)}
              >
                Discard changes
              </Button>
              <span className="text-sm text-muted-foreground">
                Unsaved changes
              </span>
            </>
          )}
        </div>
      </section>
      <section className={panelStyle}>
        <h2 className="text-lg font-bold">Add a subject</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add it to this selection and make it available to other classes.
        </p>
        <form className="mt-4 space-y-2" onSubmit={createSubject}>
          <div className="flex flex-wrap items-end gap-3">
            <label className={`min-w-0 flex-1 ${labelStyle}`}>
              Subject name
              <input
                name="name"
                className={inputStyle}
                placeholder="e.g. Computer Science"
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? "subject-name-error" : undefined}
                onChange={() => setNameError("")}
                required
              />
            </label>
            <Button type="submit" size="lg" variant="outline">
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
      </section>
    </>
  );
}
