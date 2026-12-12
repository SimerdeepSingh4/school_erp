import { useState } from "react";
import { Button } from "@/components/ui/button.jsx";
import { CountStepper } from "./CountStepper.jsx";
import { nameKey } from "./schoolSetupNames.js";

const maxSections = 100;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const letterNames = Array.from({ length: maxSections }, (_, index) => {
  const prefix = alphabet[Math.floor(index / alphabet.length) - 1] ?? "";
  return prefix + alphabet[index % alphabet.length];
});
const letterNameSet = new Set(letterNames);
const romanValues = [
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

function romanName(value) {
  let name = "";
  for (const [amount, numeral] of romanValues) {
    name += numeral.repeat(Math.floor(value / amount));
    value %= amount;
  }
  return name;
}

const sectionFormats = {
  letters: {
    label: "Letters",
    nameAt: (index) => letterNames[index],
    matches: (name) => letterNameSet.has(name.toUpperCase()),
  },
  roman: {
    label: "Roman numerals",
    nameAt: (index) => romanName(index + 1),
    matches: (name) =>
      /^(?=[ivxlcdm]+$)m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i.test(
        name,
      ),
  },
  numbers: {
    label: "Numbers",
    nameAt: (index) => String(index + 1),
    matches: (name) => /^[1-9]\d*$/.test(name),
  },
};

function buildReview(count, namingFormat, sectionCount, classes, sections) {
  const format = sectionFormats[namingFormat];
  const plannedNames = Array.from({ length: sectionCount }, (_, index) =>
    format.nameAt(index),
  );
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const matches = classes.filter(({ name }) => {
      const classNumber = nameKey(name).match(/^(?:class )?(\d+)$/)?.[1];
      return Number(classNumber) === number;
    });
    const existingClass = matches[0];
    const name = existingClass?.name ?? `Class ${number}`;
    const existing = sections.filter(
      (section) => section.classId === existingClass?.id,
    );
    const classId = existingClass?.id;
    if (matches.length > 1) {
      return { number, name, needsReview: "Multiple classes use this number." };
    }
    if (
      existing.some((section) =>
        section.namingFormat
          ? section.namingFormat !== namingFormat
          : !format.matches(section.name.trim()),
      )
    ) {
      return {
        number,
        name,
        needsReview: "Existing sections use a different naming format.",
      };
    }
    const existingNames = new Set(
      existing.map((section) => nameKey(section.name)),
    );
    return {
      number,
      name,
      classId,
      sectionNames: plannedNames.filter(
        (label) => !existingNames.has(nameKey(label)),
      ),
    };
  });
}

export function QuickClassSetup({
  classes,
  sections,
  onSave,
  onClose,
  fieldStyle,
}) {
  const [classCount, setClassCount] = useState("1");
  const [sectionCount, setSectionCount] = useState("2");
  const [format, setFormat] = useState("letters");
  const [capacity, setCapacity] = useState("");
  const count = Number(classCount);
  const sectionsPerClass = Number(sectionCount);
  const validCount = Number.isInteger(count) && count >= 1 && count <= 12;
  const validSectionCount =
    Number.isInteger(sectionsPerClass) &&
    sectionsPerClass >= 1 &&
    sectionsPerClass <= maxSections;
  const countError = !validCount
    ? "Enter a class count from 1 to 12."
    : !validSectionCount
      ? `Enter a section count from 1 to ${maxSections}.`
      : "";
  const review = countError
    ? []
    : buildReview(count, format, sectionsPerClass, classes, sections);
  const additions = review.filter((row) => row.sectionNames?.length);
  const newClasses = additions.filter((row) => !row.classId).length;
  const newSections = additions.reduce(
    (total, row) => total + row.sectionNames.length,
    0,
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (newSections) onSave(additions, Number(capacity), format);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <CountStepper
          label="Number of classes"
          value={classCount}
          onChange={setClassCount}
          max={12}
          autoFocus
        />
        <label className="grid content-start gap-1.5 text-sm font-semibold">
          Student capacity per new section
          <input
            type="number"
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            step={1}
            value={capacity}
            onChange={(event) => setCapacity(event.target.value)}
            className={fieldStyle}
            placeholder="e.g. 35"
            required
          />
        </label>
        <div className="space-y-2">
          <CountStepper
            label="Sections per class"
            value={sectionCount}
            onChange={setSectionCount}
            max={maxSections}
          />
          <div
            role="group"
            aria-label="Section count presets"
            className="flex flex-wrap gap-2"
          >
            {[1, 2, 4, 6].map((amount) => (
              <Button
                key={amount}
                type="button"
                variant={sectionsPerClass === amount ? "default" : "outline"}
                size="icon-lg"
                aria-pressed={sectionsPerClass === amount}
                onClick={() => setSectionCount(String(amount))}
              >
                {amount}
              </Button>
            ))}
          </div>
        </div>
        <label className="grid content-start gap-1.5 text-sm font-semibold">
          Section naming
          <select
            value={format}
            onChange={(event) => setFormat(event.target.value)}
            className={fieldStyle}
          >
            {Object.entries(sectionFormats).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-5 rounded-lg border border-border">
        <div className="border-b border-border bg-muted/60 px-3 py-2">
          <h3 className="font-semibold">Review additions</h3>
          <p role="status" className="text-sm text-muted-foreground">
            {countError ||
              `${newClasses} new ${newClasses === 1 ? "class" : "classes"} · ${newSections} new ${newSections === 1 ? "section" : "sections"}`}
          </p>
        </div>
        <ul className="max-h-56 divide-y divide-border overflow-y-auto px-3">
          {review.map((row) => (
            <li
              key={row.number}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 py-2 text-sm"
            >
              <span className="font-semibold wrap-break-word">{row.name}</span>
              <span
                className={
                  row.needsReview ? "text-warning" : "text-muted-foreground"
                }
              >
                {row.needsReview
                  ? `Needs review · ${row.needsReview}`
                  : row.sectionNames.join(", ") || "No additions"}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="lg" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={!newSections}>
          Create classes and sections
        </Button>
      </div>
    </form>
  );
}
