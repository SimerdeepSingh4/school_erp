import { AppError } from "../../middleware/requestContext.js";

export function ensure(condition, message) {
  if (!condition) throw new AppError(400, "INVALID_EXAM", message);
}

export function nameOf(value) {
  ensure(typeof value === "string" && value.trim() && value.length <= 120, "Enter a name of up to 120 characters.");
  return value.trim();
}

export function amount(value, min = 0, max = 100000) {
  ensure(["number", "string"].includes(typeof value) && /^\d+(\.\d{1,2})?$/.test(String(value))
    && Number(value) >= min && Number(value) <= max, `Enter a number between ${min} and ${max} with up to two decimal places.`);
  return Number(value);
}

const sum = values => Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;

export function patternOf(raw) {
  const mode = raw?.mode;
  ensure(["single", "parts", "grade"].includes(mode), "Choose a scoring method.");
  if (mode === "grade") {
    ensure(Array.isArray(raw.grades) && raw.grades.length && raw.grades.length <= 30, "Add the available grades.");
    return { mode, grades: [...new Set(raw.grades.map(nameOf))], max: 0, pass: 0 };
  }
  const parts = [];
  if (mode === "parts") {
    ensure(Array.isArray(raw.parts) && raw.parts.length >= 2 && raw.parts.length <= 12, "Add 2 to 12 components.");
    for (const part of raw.parts) {
      const name = nameOf(part?.name);
      ensure(!parts.some(p => p.name === name), "Component names must be unique.");
      const max = amount(part.max, 0.01);
      parts.push({ name, max, ...(part.rawMax != null && { rawMax: amount(part.rawMax, 0.01) }) });
    }
  }
  const max = parts.length ? sum(parts.map(p => p.max)) : amount(raw.max, 1);
  return { mode, parts, max, pass: amount(raw.pass, 0, max) };
}

export function settingsOf(raw) {
  ensure(raw && Array.isArray(raw.classIds) && raw.classIds.length, "Select at least one class.");
  const classIds = [...new Set(raw.classIds.map(nameOf))];
  ensure(Array.isArray(raw.overrides) && raw.overrides.length <= 500, "Check the subject overrides.");
  const overrides = raw.overrides.map(o => ({ subjectId: nameOf(o?.subjectId), pattern: patternOf(o.pattern),
    ...(o.classId && { classId: nameOf(o.classId) }) }));
  ensure(overrides.every(o => !o.classId || classIds.includes(o.classId)), "Check the classes in subject overrides.");
  ensure(new Set(overrides.map(o => JSON.stringify([o.classId, o.subjectId]))).size === overrides.length,
    "Choose each subject once per class.");
  ensure(raw.subjectIds == null || (Array.isArray(raw.subjectIds) && raw.subjectIds.length <= 500), "Check the selected subjects.");
  const subjectIds = [...new Set((raw.subjectIds ?? []).map(nameOf))];
  ensure(!subjectIds.length || overrides.every(o => subjectIds.includes(o.subjectId)), "Remove overrides for excluded subjects.");
  const schedule = raw.schedule === true;
  return { name: nameOf(raw.name), classIds, subjectIds, pattern: patternOf(raw.pattern), overrides, schedule,
    rooms: schedule && raw.rooms === true, duties: schedule && raw.duties === true,
    cards: raw.cards === true, remarks: raw.remarks === true, weight: 0 };
}

export function scoreFor(pattern, entry, absent) {
  if (absent) return { marksObtained: 0, gradeValue: null, scores: [], rawScores: [] };
  if (pattern?.mode === "grade") {
    ensure(pattern.grades.includes(entry.gradeValue), "Choose a valid grade.");
    return { marksObtained: null, gradeValue: entry.gradeValue, scores: [] };
  }
  if (pattern?.mode === "parts") {
    ensure(Array.isArray(entry.scores) && entry.scores.length === pattern.parts.length, "Enter every component score.");
    const rawScores = pattern.parts.map((p, i) => amount(entry.scores[i], 0, p.rawMax ?? p.max));
    const scores = pattern.parts.map((p, i) => p.rawMax
      ? Math.round(Math.round(rawScores[i] * 100) * Math.round(p.max * 100) / Math.round(p.rawMax * 100)) / 100
      : rawScores[i]);
    return { rawScores, scores, marksObtained: sum(scores), gradeValue: null };
  }
  return { marksObtained: amount(entry.marksObtained, 0, pattern?.max ?? 100000) };
}

export function checkConflicts(rows, existing = []) {
  const seen = new Map();
  for (const row of [...existing, ...rows]) {
    for (const key of ["sectionId", "roomId", "invigilatorId"]) {
      if (!row[key]) continue;
      const id = JSON.stringify([row.date, key, row[key]]);
      const slots = seen.get(id) ?? [];
      if (rows.includes(row) && slots.some(s => !s.start || !row.start || (row.start < s.end && row.end > s.start))) {
        throw new AppError(409, "EXAM_CONFLICT", `Overlapping ${{ sectionId: "section", roomId: "room", invigilatorId: "invigilator" }[key]} on ${row.date}. Check the date sheet.`);
      }
      slots.push(row);
      seen.set(id, slots);
    }
  }
}

export function schemeOf(raw) {
  ensure(Array.isArray(raw?.items) && raw.items.length && raw.items.length <= 50, "Add exams to this scheme.");
  const items = raw.items.map(item => ({
    templateId: nameOf(item?.templateId), month: amount(item.month, 1, 12), weight: 100 / raw.items.length,
  }));
  ensure(items.every(i => Number.isInteger(i.month)) && new Set(items.map(i => i.templateId)).size === items.length,
    "Select a month and a distinct template for each exam.");
  return { name: nameOf(raw.name), equalShares: true, items };
}
