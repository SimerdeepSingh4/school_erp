import { useState } from "react";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { CountStepper } from "./CountStepper.jsx";
import { SetupDialog } from "./SetupDialog.jsx";
import { gradesForPreset, schoolGradePresetGroups } from "./schoolGradePresets.js";
import { buildClassSetupReview, maxSections, sectionFormats } from "./sectionPlanning.js";

const maxCapacity = 2147483647;
const presets = schoolGradePresetGroups.flatMap((group) => group.presets);

export default function ClassSetup({ classes, sections, sessionName, defaultSectionCapacity, onSave, onClose, fieldStyle, busy, writeError }) {
  const [presetId, setPresetId] = useState("");
  const [includeNursery, setIncludeNursery] = useState(false);
  const [mode, setMode] = useState("students");
  const [sectionCount, setSectionCount] = useState("2");
  const [format, setFormat] = useState("letters");
  const [capacity, setCapacity] = useState(String(defaultSectionCapacity));
  const [studentCounts, setStudentCounts] = useState({});
  const preset = presets.find(({ id }) => id === presetId);
  const sectionsPerClass = Number(sectionCount);
  const sectionCapacity = Number(capacity);
  const validCapacity = Number.isInteger(sectionCapacity) && sectionCapacity >= 1 && sectionCapacity <= maxCapacity;
  let error = "";
  if (!validCapacity) {
    error = "Enter a positive whole number for the section capacity.";
  } else if (mode === "manual" && (!Number.isInteger(sectionsPerClass) || sectionsPerClass < 1 || sectionsPerClass > maxSections)) {
    error = `Enter a section count from 1 to ${maxSections}.`;
  }

  const review = !preset || error ? [] : buildClassSetupReview({
    grades: gradesForPreset(preset, includeNursery), capacity: sectionCapacity, sectionCount: sectionsPerClass,
    studentCounts: mode === "students" ? studentCounts : null, namingFormat: format, classes, sections,
  });
  const additions = review.filter((row) => row.sections && (!row.classId || row.sections.length));
  const newClasses = additions.filter((row) => !row.classId).length;
  const newSections = additions.reduce((total, row) => total + row.sections.length, 0);
  const canSave = !busy && additions.length > 0 && !review.some((row) => row.error);
  const submitLabel = newClasses && newSections ? "Create classes and sections" : newSections ? "Add sections" : "Create classes";

  return (
    <SetupDialog
      title="Add classes"
      description={`Choose a school preset for ${sessionName}.`}
      onClose={onClose}
      error={writeError}
    >
      <form onSubmit={(event) => {
        event.preventDefault();
        if (canSave) onSave(additions, sectionCapacity, format);
      }}>
        <label className="grid gap-1.5 text-sm font-semibold">
          School preset
          <SelectField value={presetId} onChange={(event) => setPresetId(event.target.value)} data-initial-focus required>
            <option value="" disabled>Choose a grade range</option>
            {schoolGradePresetGroups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.presets.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </optgroup>
            ))}
          </SelectField>
        </label>
        {preset?.first === "lkg" && (
          <label className="mt-3 flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={includeNursery} onChange={(event) => setIncludeNursery(event.target.checked)} className="size-4 accent-primary" />
            Include Nursery
          </label>
        )}
        {preset && (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="grid content-start gap-1.5 text-sm font-semibold">
                Section planning
                <SelectField value={mode} onChange={(event) => setMode(event.target.value)}>
                  <option value="students">By student count</option>
                  <option value="manual">Set section count manually</option>
                </SelectField>
              </label>
              <label className="grid content-start gap-1.5 text-sm font-semibold">
                Maximum students per section
                <input
                  type="number"
                  min={1}
                  max={maxCapacity}
                  step={1}
                  value={capacity}
                  onChange={(event) => setCapacity(event.target.value)}
                  className={fieldStyle}
                  required
                />
                <span className="font-normal text-muted-foreground">Saved as your school’s default when you create the batch.</span>
              </label>
              <label className="grid content-start gap-1.5 text-sm font-semibold">
                Section naming
                <SelectField value={format} onChange={(event) => setFormat(event.target.value)}>
                  {Object.entries(sectionFormats).map(([value, { label }]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </SelectField>
              </label>
              {mode === "manual" && (
                <div className="space-y-2">
                  <CountStepper label="Sections per class" value={sectionCount} onChange={setSectionCount} max={maxSections} />
                  <div role="group" aria-label="Section count presets" className="flex flex-wrap gap-2">
                    {[1, 2, 4, 6].map((amount) => (
                      <Button key={amount} type="button" variant={sectionsPerClass === amount ? "default" : "outline"}
                        size="icon-lg" aria-pressed={sectionsPerClass === amount} onClick={() => setSectionCount(String(amount))}>
                        {amount}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="mt-5 rounded-lg border border-border">
              <div className="border-b border-border bg-muted/60 px-3 py-2">
                <h3 className="font-semibold">Review additions</h3>
                <p role="status" className="text-sm text-muted-foreground">
                  {error || `${newClasses} new ${newClasses === 1 ? "class" : "classes"}, ${newSections} new ${newSections === 1 ? "section" : "sections"}`}
                </p>
                {mode === "students" && (
                  <p className="text-sm text-muted-foreground">Leave a student count blank to create just the class.</p>
                )}
              </div>
              <ul className="max-h-64 divide-y divide-border overflow-y-auto px-3">
                {review.map((row) => {
                  let detail = row.message || "No additions";
                  if (row.sections?.length) {
                    detail = row.sections.map(({ name, plannedStudentCount }) => {
                      if (plannedStudentCount === undefined) return name;
                      const label = plannedStudentCount === 1 ? "student" : "students";
                      return `${name} (${plannedStudentCount.toLocaleString()} ${label})`;
                    }).join(", ");
                  } else if (row.sections && !row.classId) {
                    detail = "Create class only";
                  }
                  return (
                    <li key={row.key} className="grid gap-2 py-2 text-sm sm:grid-cols-2">
                      <div className="min-w-0">
                        <span className="font-semibold wrap-break-word">{row.name}</span>
                        {row.askForStudents && (
                          <label className="mt-1 grid max-w-44 gap-1">
                            <span aria-hidden="true">Students</span>
                            <input
                              type="number" min={0} max={sectionCapacity * maxSections} step={1}
                              value={studentCounts[row.key] ?? ""}
                              onChange={(event) => setStudentCounts({ ...studentCounts, [row.key]: event.target.value })}
                              className={fieldStyle}
                              aria-label={`Students in ${row.name}`}
                              aria-invalid={Boolean(row.error)}
                              aria-describedby={row.error ? `class-${row.key}-planning-error` : undefined}
                            />
                          </label>
                        )}
                      </div>
                      <div className="min-w-0 self-center text-muted-foreground wrap-break-word">
                        {row.error ? (
                          <span id={`class-${row.key}-planning-error`} className="text-destructive">{row.error}</span>
                        ) : detail}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="lg" onClick={onClose}>Cancel</Button>
          <Button type="submit" size="lg" disabled={!canSave}>{busy ? "Creating…" : submitLabel}</Button>
        </div>
      </form>
    </SetupDialog>
  );
}
