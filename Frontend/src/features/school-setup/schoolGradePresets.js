import { nameKey } from "./schoolSetupNames.js";

const kindergarten = [
  { key: "nursery", name: "Nursery", aliases: ["nursery", "balvatika1"] },
  { key: "lkg", name: "LKG", aliases: ["lkg", "lowerkg", "lowerkindergarten", "jrkg", "juniorkg", "kg1", "kga", "balvatika2"] },
  { key: "ukg", name: "UKG", aliases: ["ukg", "upperkg", "upperkindergarten", "srkg", "seniorkg", "kg2", "kgb", "balvatika3"] },
];
const romanGrades = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
const grades = [
  ...kindergarten,
  ...romanGrades.map((_, index) => ({ key: String(index + 1), name: `Class ${index + 1}` })),
];
const preschoolByAlias = new Map(kindergarten.flatMap(({ key, aliases }) => aliases.map((alias) => [alias, key])));
const gradeOrder = new Map(grades.map(({ key }, index) => [key, index]));

// UDISE+ grade ranges, with LKG and UKG as optional lead-in years for schools offering kindergarten.
// https://www.epunjabschool.gov.in/Grievances/GrievanceDoc/DCF/guidelines_detail2022_23.pdf#page=7
export const schoolGradePresetGroups = [
  {
    label: "With kindergarten",
    presets: [
      { id: "lkg-ukg", label: "LKG–UKG", first: "lkg", last: "ukg" },
      { id: "lkg-5", label: "LKG–Class 5", first: "lkg", last: "5" },
      { id: "lkg-8", label: "LKG–Class 8", first: "lkg", last: "8" },
      { id: "lkg-10", label: "LKG–Class 10", first: "lkg", last: "10" },
      { id: "lkg-12", label: "LKG–Class 12", first: "lkg", last: "12" },
    ],
  },
  {
    label: "Starting at Class 1",
    presets: [
      { id: "1-5", label: "Classes 1–5", first: "1", last: "5" },
      { id: "1-8", label: "Classes 1–8", first: "1", last: "8" },
      { id: "1-10", label: "Classes 1–10", first: "1", last: "10" },
      { id: "1-12", label: "Classes 1–12", first: "1", last: "12" },
    ],
  },
  {
    label: "Starting at Class 6 or later",
    presets: [
      { id: "6-8", label: "Classes 6–8", first: "6", last: "8" },
      { id: "6-10", label: "Classes 6–10", first: "6", last: "10" },
      { id: "6-12", label: "Classes 6–12", first: "6", last: "12" },
      { id: "9-10", label: "Classes 9–10", first: "9", last: "10" },
      { id: "9-12", label: "Classes 9–12", first: "9", last: "12" },
      { id: "11-12", label: "Classes 11–12", first: "11", last: "12" },
    ],
  },
];

export function gradesForPreset(preset, includeNursery) {
  const first = preset.first === "lkg" && includeNursery ? "nursery" : preset.first;
  return grades.slice(gradeOrder.get(first), gradeOrder.get(preset.last) + 1);
}

export function schoolGradeKey(name) {
  const label = nameKey(name).replace(/^(?:class|grade)\s+/, "");
  const preschool = preschoolByAlias.get(label.replace(/[ .-]/g, ""));
  if (preschool) return preschool;
  const romanIndex = romanGrades.indexOf(label);
  if (romanIndex >= 0) return String(romanIndex + 1);
  return /^\d+$/.test(label) ? String(Number(label)) : undefined;
}

export function compareSchoolClasses(left, right) {
  const leftName = left?.name ?? "";
  const rightName = right?.name ?? "";
  const leftOrder = gradeOrder.get(schoolGradeKey(leftName)) ?? grades.length;
  const rightOrder = gradeOrder.get(schoolGradeKey(rightName)) ?? grades.length;
  return leftOrder - rightOrder || leftName.localeCompare(rightName, undefined, { numeric: true });
}
