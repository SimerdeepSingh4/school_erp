import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { Panel, DataState } from "@/components/ui/workspace.jsx";
import { createAdminResult } from "@/api/assessment.api.js";
import { splits, termPattern, percent } from "./termPatterns.js";
import { savePreset } from "@/api/exams.api.js";

const single = { mode: "single", max: 100, pass: 33 };
const initial = { name: "", classIds: [], overrides: [], pattern: single, remarks: true };
const methods = { single: "Single score", parts: "Components", grade: "Grade only" };
const options = { schedule: "Date sheet", cards: "Admit cards", remarks: "Teacher remarks", rooms: "Room allocation", duties: "Invigilators" };
const presets = ["Unit Test 1", "Unit Test 2", "Quarterly", "Half Yearly", "Pre-Board", "Annual"];
const replace = (items, index, next) => items.map((item, i) => i === index ? next : item);
const toggle = (items, id) => items.includes(id) ? items.filter(x => x !== id) : [...items, id];

function Pattern({ value, update }) {
  const change = patch => update({ ...value, ...patch });
  const total = value.mode === "parts" ? value.parts.reduce((n, p) => n + Number(p.max), 0) : value.max;
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Scoring method">
      {Object.entries(methods).map(([mode, label]) => <Button key={mode} type="button" size="sm"
        aria-pressed={value.mode === mode} variant={value.mode === mode ? "default" : "outline"}
        onClick={() => change({ mode, grades: value.grades ?? ["A", "B", "C", "D"],
          parts: value.parts?.length ? value.parts : [{ name: "Written", max: 80 }, { name: "Internal", max: 20 }],
          max: value.max || 100, pass: value.pass ?? 33 })}>{label}</Button>)}
    </div>
    {value.mode === "grade" ? <label>Grades, separated by commas
      <input required value={value.grades.join(",")} onChange={e => change({ grades: e.target.value.split(",") })} />
    </label> : <>
      {value.mode === "parts" && <>
        <label>Apply a 100-mark pattern<select value="" onChange={e => { if (e.target.value) update(termPattern(e.target.value)); }}>
          <option value="">Choose a split…</option>
          {Object.entries(splits).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        {value.parts.map((part, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2">
          <label>Component<input required value={part.name} onChange={e => change({ parts: replace(value.parts, i, { ...part, name: e.target.value }) })} /></label>
          <label>Counts for<input required type="number" min="0.01" step="0.01" value={part.max}
            onChange={e => change({ parts: replace(value.parts, i, { ...part, max: e.target.value }) })} /></label>
          <Button type="button" variant="ghost" aria-label="Remove component" disabled={value.parts.length <= 2}
            onClick={() => change({ parts: value.parts.filter((_, j) => i !== j) })}><X /></Button>
          {part.rawMax != null && <label className="col-span-full">Original test maximum<input type="number" min="0.01" required step="0.01"
            value={part.rawMax} onChange={e => change({ parts: replace(value.parts, i, { ...part, rawMax: e.target.value }) })} /></label>}
        </div>)}
        <Button type="button" variant="outline" size="sm" onClick={() => change({ parts: [...value.parts, { name: "", max: 10 }] })}><Plus /> Component</Button>
      </>}
      <div className="grid grid-cols-2 gap-3">
        <label>Maximum marks<input type="number" min="1" step="0.01" required readOnly={value.mode === "parts"} value={total}
          onChange={e => change({ max: e.target.value })} /></label>
        <label>Pass marks<input type="number" min="0" max={total} step="0.01" required value={value.pass}
          onChange={e => change({ pass: e.target.value })} /></label>
      </div>
    </>}
  </div>;
}

export function ExamForm({ editor, token, data, session, run, busy, cancel }) {
  const { template, scheme, prior, kind } = editor;
  const reusable = kind === "template";
  const [plan, setPlan] = useState(template?.config ?? prior?.plan ?? (prior ? {
    ...initial, name: prior.title, classIds: [...new Set(prior.tasks.map(task => task.classId))],
  } : initial));
  const [excluded, setExcluded] = useState([]);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(data.today >= session.startDate && data.today <= session.endDate ? data.today : session.startDate ?? "");
  const change = patch => setPlan({ ...plan, ...patch });
  const assignments = data.assignments.filter(a => a.academicSessionId === session.id && a.isActive && a.subjectId &&
    (reusable || ((!a.startsOn || a.startsOn <= date) && (!a.endsOn || a.endsOn >= date))));
  const eligible = data.sections.filter(s => (s.academicSessionId ?? s.sessionId) === session.id && assignments.some(a => a.sectionId === s.id));
  const sections = eligible.filter(s => plan.classIds.includes(s.classId));
  const sectionIds = sections.filter(s => !excluded.includes(s.id)).map(s => s.id);
  const available = data.subjects.filter(s => reusable || assignments.some(a => sectionIds.includes(a.sectionId) && a.subjectId === s.id));
  const subjectIds = plan.subjectIds ?? [];
  const subjects = available.filter(s => !subjectIds.length || subjectIds.includes(s.id));
  const stale = subjectIds.some(id => !available.some(s => s.id === id));
  const invalid = stale || !plan.classIds.length || (!reusable && plan.classIds.some(id => !sections.some(s => s.classId === id && sectionIds.includes(s.id))));
  const weight = scheme?.config.items.find(item => item.templateId === template._id)?.weight ?? 0;

  function submit(event) {
    event.preventDefault();
    if (reusable) return run(() => savePreset(token, { kind, id: template?._id, revision: template?.revision, config: plan }), "Template saved.", "Templates");
    const snapshot = { ...plan, templateId: template?._id ?? plan.templateId, schemeId: scheme?._id };
    return run(() => createAdminResult(token, { name: plan.name, academicSessionId: session.id, resultDate: date,
      classIds: plan.classIds, sectionIds, isWindowOpen: open, plan: snapshot }), "Exam created. Results remain private until released.", "Exams");
  }

  return <form onSubmit={submit} className="exam-fields space-y-4">
    <Panel title={reusable ? "Exam template" : "Create exam"} description={reusable ? "Reusable across academic sessions." : "Changes here apply only to this exam."}>
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap gap-2">{presets.map(name => <Button key={name} type="button" size="sm" variant="outline"
          onClick={() => change({ name })}>{name}</Button>)}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>{reusable ? "Template name" : "Exam name"}<input required maxLength={120} value={plan.name} placeholder="e.g. Oral assessment" onChange={e => change({ name: e.target.value })} /></label>
          {!reusable && <label>Result date<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>}
        </div>
        <fieldset><legend>Classes</legend><div className="flex flex-wrap gap-2">
          {data.classes.map(item => <Button type="button" key={item.id} aria-pressed={plan.classIds.includes(item.id)}
            variant={plan.classIds.includes(item.id) ? "default" : "outline"} onClick={() => change({ classIds: toggle(plan.classIds, item.id) })}>{item.name}</Button>)}
          <Button type="button" variant="ghost" onClick={() => change({ classIds: data.classes.filter(c => reusable || eligible.some(s => s.classId === c.id)).map(c => c.id) })}>Select all eligible</Button>
        </div></fieldset>
        {!reusable && <fieldset><legend>Sections with subject teachers</legend>
          <div className="flex flex-wrap gap-2">{sections.map(s => <label key={s.id} className="exam-check">
            <input type="checkbox" checked={!excluded.includes(s.id)} onChange={() => setExcluded(toggle(excluded, s.id))} />{s.className} · {s.name}</label>)}</div>
          {invalid && <p className="mt-2 text-sm text-muted-foreground">Choose at least one assigned section for each class.</p>}
        </fieldset>}
        {!!(available.length || subjectIds.length) && <fieldset><legend>Subjects</legend>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" aria-pressed={!subjectIds.length} variant={subjectIds.length ? "outline" : "default"}
              onClick={() => change({ subjectIds: [] })}>All assigned subjects</Button>
            {available.map(s => <Button type="button" size="sm" key={s.id} aria-pressed={subjectIds.includes(s.id)}
              variant={subjectIds.includes(s.id) ? "default" : "outline"}
              onClick={() => change({ subjectIds: toggle(subjectIds, s.id) })}>{s.name}</Button>)}
          </div>
          {stale && <p role="alert">Some selected subjects are unavailable. Choose all assigned subjects to reset.</p>}
        </fieldset>}
      </div>
    </Panel>
    <div className="grid items-start gap-4 lg:grid-cols-[1.25fr_1fr]">
      <Panel title="Scoring" description="Use the default for every subject or add exceptions.">
        <div className="space-y-4 p-4">
          <Pattern value={plan.pattern} update={pattern => change({ pattern })} />
          {plan.overrides.map((item, i) => <details className="space-y-3 rounded-lg bg-muted p-3" key={i} open={!item.subjectId}>
            <summary className="cursor-pointer font-semibold">{[data.classes.find(c => c.id === item.classId)?.name,
              data.subjects.find(s => s.id === item.subjectId)?.name ?? "Choose subject", item.pattern.mode === "parts" ? item.pattern.parts.map(p => p.max).join(" + ") : methods[item.pattern.mode]].filter(Boolean).join(" · ")}</summary>
            <div className="flex items-end gap-2">
              <label className="flex-1">Subject<select required value={item.subjectId} onChange={e => change({ overrides: replace(plan.overrides, i, { ...item, subjectId: e.target.value }) })}>
                <option value="">Choose subject</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              <Button type="button" variant="ghost" aria-label="Remove override" onClick={() => change({ overrides: plan.overrides.filter((_, j) => i !== j) })}><X /></Button>
            </div>
            <Pattern value={item.pattern} update={pattern => change({ overrides: replace(plan.overrides, i, { ...item, pattern }) })} />
          </details>)}
          <Button type="button" variant="outline" disabled={subjects.length <= plan.overrides.filter(o => !o.classId).length}
            onClick={() => change({ overrides: [...plan.overrides, { subjectId: "", pattern: plan.pattern }] })}><Plus /> Subject override</Button>
        </div>
      </Panel>
      <Panel title="Exam options">
        <div className="space-y-3 p-4">
          {Object.entries(options).filter(([key]) => plan.schedule || !["rooms", "duties"].includes(key)).map(([key, label]) =>
            <label className="exam-check" key={key}><input type="checkbox" checked={!!plan[key]} onChange={e => change({ [key]: e.target.checked })} />{label}</label>)}
          <p className="rounded-lg bg-warm p-3 text-sm">{scheme ? scheme.config.name + " · " + percent(weight) + " of the annual result" :
            "Standalone exams stay independent. Create exams from the annual planner to include them in the annual result."}</p>
          {!reusable && <label className="exam-check"><input type="checkbox" checked={open} onChange={e => setOpen(e.target.checked)} />Open marks entry immediately</label>}
        </div>
      </Panel>
    </div>
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={cancel}>Cancel</Button>
      <Button type="submit" disabled={busy || invalid || !plan.name.trim()}>{busy ? "Saving…" : reusable ? "Save template" : "Create exam"}</Button>
    </div>
  </form>;
}

export function SchemeForm({ token, templates, scheme, run, busy, cancel }) {
  const [config, set] = useState(scheme?.config ?? { name: "", items: [] });
  const { items } = config;
  const share = items.length ? percent(100 / items.length) : "—";
  if (!templates.length) return <DataState action={<Button onClick={cancel}>Back</Button>}>Create a template before adding a scheme.</DataState>;
  return <Panel title="Annual examination scheme" description="Group templates by class range. Each exam uses the classes in its template.">
    <form className="exam-fields space-y-4 p-4" onSubmit={e => {
      e.preventDefault();
      run(() => savePreset(token, { kind: "scheme", config, id: scheme?._id, revision: scheme?.revision }), "Scheme saved.", "Annual planner");
    }}>
      <label>Scheme name<input placeholder="Primary · Classes 1–5" required value={config.name} onChange={e => set({ ...config, name: e.target.value })} /></label>
      {items.map((item, i) => {
        const patch = changes => set({ ...config, items: replace(items, i, { ...item, ...changes }) });
        return <div key={i} className="grid items-end gap-2 rounded-lg bg-muted p-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
          <label>Exam template<select required value={item.templateId} onChange={e => patch({ templateId: e.target.value })}>
            <option value="">Choose template</option>{templates.map(t => <option key={t._id} value={t._id}>{t.config.name}</option>)}</select></label>
          <label>Month<select value={item.month} onChange={e => patch({ month: Number(e.target.value) })}>
            {Array.from({ length: 12 }, (_, m) => <option key={m} value={m + 1}>{new Date(2026, m, 1).toLocaleString("en", { month: "long" })}</option>)}</select></label>
          <p className="pb-2 font-semibold">{share} each</p>
          <Button type="button" variant="ghost" aria-label="Remove exam" onClick={() => set({ ...config, items: items.filter((_, j) => j !== i) })}><X /></Button>
        </div>;
      })}
      <Button type="button" variant="outline" onClick={() => set({ ...config, items: [...items, { templateId: "", month: 1 }] })}><Plus /> Add exam</Button>
      <p role="status">{items.length ? items.length + " exams · " + share + " each" : "Add exams to calculate their equal shares."} Shares update automatically. Existing exams keep their saved weights.</p>
      <div className="flex gap-2"><Button type="submit" disabled={busy || !items.length}>Save scheme</Button>
        <Button type="button" variant="outline" onClick={cancel}>Cancel</Button></div>
    </form>
  </Panel>;
}
