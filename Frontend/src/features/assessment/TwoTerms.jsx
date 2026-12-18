import { useState } from "react";
import { Button } from "@/components/ui/button.jsx";
import { Panel } from "@/components/ui/workspace.jsx";
import { savePreset } from "@/api/exams.api.js";
import { monthName, splits, suggestSplit, termPattern } from "./termPatterns.js";

export function TwoTerms({ data, session, token, busy, run, cancel }) {
  const [name, setName] = useState("Two-term plan");
  const [months, setMonths] = useState([9, 3]);
  const [options, setOptions] = useState({ pt: 10, rawMax: 20, written: 50, pass: 33 });
  const [selected, setSelected] = useState([]);
  const [changes, setChanges] = useState({});
  const assigned = data.assignments.filter(a => a.academicSessionId === session.id && a.isActive && a.subjectId);
  const groups = data.classes.map(grade => {
    const ids = new Set(assigned.filter(a => a.classId === grade.id).map(a => a.subjectId));
    return { grade, subjects: data.subjects.filter(s => ids.has(s.id)) };
  }).filter(g => g.subjects.length);
  const rows = groups.filter(g => selected.includes(g.grade.id)).flatMap(({ grade, subjects }) =>
    subjects.map(subject => {
      const key = JSON.stringify([grade.id, subject.id]);
      const split = changes[key] ?? suggestSplit(grade, subject.name);
      return { key, grade, subject, split, pattern: termPattern(split, options) };
    }));
  const update = key => e => setOptions({ ...options, [key]: e.target.value });
  function submit(event) {
    event.preventDefault();
    const config = { name, months, classIds: selected, pattern: termPattern("core", options), schedule: true, remarks: true,
      overrides: rows.filter(r => r.split !== "core").map(r => ({ classId: r.grade.id, subjectId: r.subject.id, pattern: r.pattern })) };
    return run(() => savePreset(token, { kind: "twoTerms", config }), "Both templates are ready. Create each exam when its dates are confirmed.", "Annual planner");
  }
  return <form className="exam-fields space-y-4" onSubmit={submit}>
    <Panel title="Two-term plan" description="Save two reusable templates. Each subject is marked out of 100 per term.">
      <div className="grid gap-4 p-4 md:grid-cols-3">
        <label>Plan name<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
        {["Half-Yearly", "Annual"].map((title, i) => <label key={title}>{title} · 50%
          <select value={months[i]} onChange={e => setMonths(months.map((m, j) => i === j ? Number(e.target.value) : m))}>
            {Array.from({ length: 12 }, (_, m) => <option key={m} value={m + 1}>{monthName(m + 1)}</option>)}
          </select></label>)}
        <fieldset className="md:col-span-3"><legend>Classes with assigned subjects</legend>
          <div className="flex flex-wrap gap-2">{groups.map(({ grade }) => {
            const active = selected.includes(grade.id);
            return <Button key={grade.id} type="button" variant={active ? "default" : "outline"} aria-pressed={active}
              onClick={() => setSelected(active ? selected.filter(id => id !== grade.id) : [...selected, grade.id])}>{grade.name}</Button>;
          })}
          {groups.length ? <Button type="button" variant="ghost" onClick={() => setSelected(groups.map(g => g.grade.id))}>Select all</Button> :
            <p>Assign subject teachers for this session first.</p>}</div>
        </fieldset>
      </div>
    </Panel>
    <Panel title="Mark conversion" description="Teachers enter the original test score. Conversion and term totals are automatic.">
      <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label>Periodic test out of<input required type="number" min="1" max="100000" value={options.rawMax} onChange={update("rawMax")} /></label>
        <label>Core and primary internal marks<select value={options.pt} onChange={update("pt")}>
          <option value="10">10 PT + 5 notebook + 5 activity</option><option value="5">5 PT + 5 multiple + 5 notebook + 5 activity</option>
        </select></label>
        <label>Primary written / oral<select value={options.written} onChange={update("written")}>
          {[50,55,60].map(n => <option key={n} value={n}>{n} written + {80-n} oral</option>)}
        </select></label>
        <label>Pass marks out of 100<input required type="number" min="0" max="100" value={options.pass} onChange={update("pass")} /></label>
      </div>
    </Panel>
    <Panel title="Review subject splits" description="Suggestions use class and subject names. New or unrecognized subjects use the core split.">
      {!rows.length && <p className="p-4">Select classes to preview their subjects.</p>}
      <div className="divide-y">{rows.map(({ key, grade, subject, split, pattern }) =>
        <div key={key} className="grid items-center gap-3 p-4 md:grid-cols-[minmax(12rem,1fr)_2fr]">
          <label>{grade.name} · {subject.name}
            <select value={split} onChange={e => setChanges({ ...changes, [key]: e.target.value })}>
              {Object.entries(splits).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
          <div className="space-y-2">
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
              {pattern.parts.map((p,i) => <span key={p.name} style={{ width: p.max + "%" }} className={i === 0 ? "bg-primary" : i % 2 ? "bg-teal-400" : "bg-amber-400"} />)}
            </div>
            <p className="text-sm">{pattern.parts.map(p => p.name + " " + p.max).join(" · ")}</p>
          </div>
        </div>)}</div>
    </Panel>
    <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={cancel}>Cancel</Button>
      <Button type="submit" disabled={busy || !rows.length || !name.trim()}>Save two-term plan</Button></div>
  </form>;
}
