import { nameKey } from "./schoolSetupNames.js";
import { schoolGradeKey } from "./schoolGradePresets.js";

export const maxSections = 100;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const letterNames = Array.from({ length: maxSections }, (_, index) => {
  const prefix = alphabet[Math.floor(index / alphabet.length) - 1] ?? "";
  return prefix + alphabet[index % alphabet.length];
});
const letterNameSet = new Set(letterNames);
const romanValues = [
  [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"],
  [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
];

function romanName(value) {
  let name = "";
  for (const [amount, numeral] of romanValues) {
    name += numeral.repeat(Math.floor(value / amount));
    value %= amount;
  }
  return name;
}

export const sectionFormats = {
  letters: {
    label: "Letters",
    nameAt: (index) => letterNames[index],
    matches: (name) => letterNameSet.has(name.toUpperCase()),
  },
  roman: {
    label: "Roman numerals",
    nameAt: (index) => romanName(index + 1),
    matches: (name) =>
      /^(?=[ivxlcdm]+$)m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i.test(name),
  },
  numbers: {
    label: "Numbers",
    nameAt: (index) => String(index + 1),
    matches: (name) => /^[1-9]\d*$/.test(name),
  },
};

export function buildClassSetupReview({ grades, capacity, sectionCount, studentCounts, namingFormat, classes, sections }) {
  const format = sectionFormats[namingFormat];
  return grades.map((grade) => {
    const matches = classes.filter(({ name }) => schoolGradeKey(name) === grade.key);
    const row = { key: grade.key, name: matches[0]?.name ?? grade.name, classId: matches[0]?.id };
    if (matches.length > 1) return { ...row, message: "Multiple classes match this grade." };
    const existing = sections.filter(({ classId }) => classId === row.classId);

    if (studentCounts !== null) {
      if (existing.length) return { ...row, message: "Already has sections. Use manual planning to add more." };
      const students = Number(studentCounts[grade.key] ?? "");
      const count = Math.ceil(students / capacity);
      const result = { ...row, askForStudents: true };
      if (!Number.isInteger(students) || students < 0 || count > maxSections) {
        return { ...result, error: `Enter 0 to ${(capacity * maxSections).toLocaleString()} students.` };
      }
      const sections = students === 0 ? [] : Array.from({ length: count }, (_, position) => ({
        name: format.nameAt(position),
        sortOrder: position + 1,
        plannedStudentCount: Math.floor(students / count) + Number(position < students % count),
      }));
      return { ...result, sections };
    }

    if (existing.some((section) => section.namingFormat
      ? section.namingFormat !== namingFormat
      : !format.matches(section.name.trim()))) {
      return { ...row, message: "Existing sections use a different naming format." };
    }
    const existingNames = new Set(existing.map(({ name }) => nameKey(name)));
    const additions = Array.from({ length: sectionCount }, (_, position) => ({
      name: format.nameAt(position), sortOrder: position + 1,
    })).filter(({ name }) => !existingNames.has(nameKey(name)));
    return { ...row, sections: additions };
  });
}
