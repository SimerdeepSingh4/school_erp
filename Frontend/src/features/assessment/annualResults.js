// A partial release must never look like a final annual grade.
export function annualResults(results) {
  const groups = new Map();
  for (const exam of results) {
    if (!exam.weight) continue;
    const key = JSON.stringify([exam.sessionId, exam.schemeId ?? null]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(exam);
  }
  return Array.from(groups, ([key, exams]) => {
    let score = 0;
    let weight = 0;
    const seen = new Set();
    let complete = true;
    for (const exam of exams) {
      const numeric = exam.marks.filter(m => m.maximumMarks > 0);
      const max = numeric.reduce((n, m) => n + m.maximumMarks, 0);
      const obtained = numeric.reduce((n, m) => n + (m.isAbsent ? 0 : Number(m.marksObtained)), 0);
      if (!max || exam.marks.length !== exam.expectedPapers || (exam.templateId && seen.has(exam.templateId))) complete = false;
      if (exam.templateId) seen.add(exam.templateId);
      if (max) score += obtained / max * exam.weight;
      weight += exam.weight;
    }
    for (const exam of exams) {
      const expected = exam.expectedTemplates;
      if (expected && (expected.length !== exams.length || expected.some(id => !seen.has(id)))) complete = false;
    }
    return { key, name: exams[0].schemeName || "Annual result", session: exams[0].sessionName,
      score: complete && Math.round(weight * 100) === 10000 ? score.toFixed(2) : null };
  });
}
