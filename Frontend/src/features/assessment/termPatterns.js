export const splits = {
  core: "Core · 80 + 20",
  primary: "Primary · 50 + 30 + 20",
  skill: "Computer / activity · 50 + 50",
  lab: "Lab / skill · 70 + 30",
};

export function suggestSplit(grade, subject) {
  const label = grade.name.toUpperCase().replace(/(\d+)(ST|ND|RD|TH)\b/g, "$1");
  const roman = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const level = Number(label.match(/\d+/)?.[0]) || roman.indexOf(label.match(/\b[IVX]+\b/)?.[0]);
  if (level >= 1 && level <= 5) return "primary";
  if (level >= 11 && /\b(physics|chemistry|biology|science|biotechnology)\b/i.test(subject)) return "lab";
  if (/\b(computer\w*|informatics|it|ai|art|arts|music|pe|physical education|artificial intelligence|information technology)\b/i.test(subject))
    return level >= 9 ? "lab" : "skill";
  return "core";
}

export function termPattern(split, { pt = 10, rawMax = 20, written = 50, pass = 33 } = {}) {
  const part = (name, max) => ({ name, max });
  const periodic = { name: "Periodic test", max: Number(pt), rawMax: Number(rawMax) };
  const internal = [periodic, ...(Number(pt) === 5 ? [part("Multiple assessment", 5)] : []),
    part("Notebook / portfolio", 5), part("Subject enrichment / practical", 5)];
  const parts = {
    core: [part("Theory", 80), ...internal],
    primary: [part("Written", Number(written)), part("Oral / worksheet", 80 - Number(written)), ...internal],
    skill: [part("Theory", 50), part("Lab / viva", 40), { ...periodic, max: 5 }, part("Practical file", 5)],
    lab: [part("Theory", 70), part("Lab experiment", 15), part("Practical record", 5), part("Viva", 5), part("Project", 5)],
  }[split];
  return { mode: "parts", max: 100, pass: Number(pass), parts };
}

export const percent = value => Number(value.toFixed(2)) + "%";
export const monthName = n => new Date(2026, n - 1, 1).toLocaleString("en", { month: "long" });
