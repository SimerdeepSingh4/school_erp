import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer, X, Plus } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import { getRoster, saveSheet } from "@/api/exams.api.js";

const order = (a, b) => (a.date + a.start).localeCompare(b.date + b.start);
const format = date => new Date(date).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
const lookup = (items, id) => items.find(x => x.id === id)?.name;
const sectionName = (data, id) => {
  const s = data.sections.find(x => x.id === id);
  return [s?.className, s?.name].filter(Boolean).join(" · ");
};

export function PaperList({ rows }) {
  return <ol className="divide-y divide-border">{[...rows].sort(order).map((row, i) =>
    <li key={i} className="grid items-center gap-2 py-3 sm:grid-cols-[11rem_1fr_1fr]">
      <div className="font-semibold">{format(row.date)}<p className="text-sm text-primary">{row.start && row.start + "–" + row.end}</p></div>
      <div><strong>{row.subject}</strong><p>{row.section}</p></div>
      <div>{row.room}{row.duty && <p className="font-semibold text-primary">Invigilation duty</p>}</div>
    </li>)}</ol>;
}

export function ExamPrint({ exam, data, school, token, cards, back }) {
  const roster = useQuery({ queryKey: ["admit", token, exam.id], enabled: cards, gcTime: 0,
    queryFn: ({ signal }) => getRoster(token, exam.id, signal) });
  const rows = (exam.publishedSheet ?? []).map(r => ({ ...r, section: sectionName(data, r.sectionId),
    subject: r.kind || lookup(data.subjects, r.subjectId), room: lookup(data.rooms ?? [], r.roomId) }));
  const people = cards ? roster.data?.students ?? [] : [null];
  return <div className="space-y-4">
    <div className="flex gap-2"><Button variant="outline" onClick={back}>Back</Button>
      <Button disabled={!people.length || (cards && !roster.isSuccess)} onClick={() => window.print()}><Printer /> Print / Save PDF</Button></div>
    {cards && roster.isError ? <DataState kind="error" onRetry={roster.refetch}>Could not load admit cards.</DataState> :
      !people.length ? <DataState>{roster.isPending ? "Loading students…" : "No eligible students."}</DataState> :
        <div className="exam-print">{people.map(person => <article className="mb-3 rounded-xl border p-5" key={person?.id ?? "sheet"}>
          <p className="text-lg font-bold text-primary">{school}</p>
          <h2 className="text-xl font-bold">{exam.title} · {cards ? "Admit card" : "Date sheet"}</h2>
          {person && <p className="my-4 border-y py-3 font-semibold">{person.fullName} · {person.admissionNumber} · {sectionName(data, person.sectionId)}</p>}
          {person && !rows.length && <p>Subjects · {exam.tasks.filter(t => t.sectionId === person.sectionId)
            .map(t => lookup(data.subjects, t.subjectId)).join(", ")}</p>}
          <PaperList rows={rows.filter(row => !person || person.sectionId === row.sectionId)} />
        </article>)}</div>}
  </div>;
}

export function DateSheet({ exam, session, data, token, run, busy, back }) {
  const ids = [...new Set(exam.tasks.map(t => t.sectionId))];
  const [section, setSection] = useState(ids[0]);
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("11:00");
  const [calendar, setCalendar] = useState(false);
  const [month, setMonth] = useState((exam.sheet?.[0]?.date ?? exam.resultDate ?? session.startDate).slice(0, 7));
  const [rows, setRows] = useState(() => [
    ...exam.tasks.map(t => ({ taskId: t.id, sectionId: t.sectionId, subjectId: t.subjectId, date: "", start, end,
      ...exam.sheet?.find(r => r.taskId === t.id) })),
    ...(exam.sheet ?? []).filter(r => r.kind),
  ]);
  const current = rows.filter(r => r.sectionId === section);
  const patch = (row, changes) => setRows(rows.map(r => r === row ? { ...r, ...changes } : r));
  const title = r => r.kind || lookup(data.subjects, r.subjectId);
  const first = new Date(month + "-01");
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const save = publish => run(() => saveSheet(token, exam.id, {
    version: exam.sheetVersion ?? 0, publish, rows: rows.filter(row => row.date),
  }), publish ? "Date sheet published." : "Date sheet draft saved.", "Exams");
  function copy(id) {
    if (!id) return;
    if (current.some(row => row.date) && !window.confirm("Replace matching paper timings and leave dates for this section?")) return;
    const source = rows.filter(r => r.sectionId === id);
    setRows([...rows.filter(r => r.sectionId !== section || !r.kind).map(r => {
      const match = r.sectionId === section && source.find(s => s.subjectId === r.subjectId && !s.kind);
      return match ? { ...r, date: match.date, start: match.start, end: match.end } : r;
    }), ...source.filter(r => r.kind).map(r => ({ ...r, sectionId: section }))]);
  }
  const count = rows.filter(r => !r.kind && r.date).length;
  return <div className="exam-fields space-y-4">
    <Panel title={exam.title + " · Date sheet"} description={count + " of " + exam.tasks.length + " papers scheduled across all sections"}
      action={<Button variant="outline" onClick={back}>Back to exams</Button>}>
      <div className="grid gap-3 bg-warm p-4 sm:grid-cols-2">
        <label>Section<select value={section} onChange={e => setSection(e.target.value)}>{ids.map(id => <option key={id} value={id}>{sectionName(data, id)}</option>)}</select></label>
        {ids.length > 1 && <label>Copy matching dates and times<select value="" onChange={e => copy(e.target.value)}>
          <option value="">Copy from section…</option>{ids.filter(id => id !== section).map(id => <option key={id} value={id}>{sectionName(data, id)}</option>)}</select></label>}
      </div>
      <div className="flex flex-wrap items-end gap-2 p-4">
        <label>Start<input type="time" value={start} onChange={e => setStart(e.target.value)} /></label>
        <label>End<input type="time" value={end} onChange={e => setEnd(e.target.value)} /></label>
        <Button variant="outline" onClick={() => setRows(rows.map(r => current.includes(r) && !r.kind ? { ...r, start, end } : r))}>Apply to section</Button>
        <Button className="sm:ml-auto" variant="outline" onClick={() => setCalendar(!calendar)}>{calendar ? "Edit table" : "Calendar"}</Button>
      </div>
      {calendar ? <div className="space-y-3 p-4">
        <label>Month<input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} /></label>
        <p>Drag a paper onto a date, or use the date field next to its name.</p>
        {current.map((row, i) => <div key={i} draggable onDragStart={e => e.dataTransfer.setData("text/plain", String(i))}
          className="flex cursor-grab flex-wrap items-center justify-between gap-2 rounded-lg bg-accent p-2">
          {title(row)}<input aria-label={title(row)} type="date" value={row.date} onChange={e => patch(row, { date: e.target.value })} />
        </div>)}
        <div className="overflow-auto"><div className="grid min-w-[38rem] grid-cols-7 gap-1">
          {["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d => <strong key={d}>{d}</strong>)}
          {Array.from({ length: days }, (_, i) => {
            const date = month + "-" + String(i + 1).padStart(2, "0");
            return <div key={date} style={!i ? { gridColumnStart: (first.getUTCDay() + 6) % 7 + 1 } : undefined}
              className="min-h-20 rounded-lg border p-2" onDragOver={e => e.preventDefault()} onDrop={e => {
                e.preventDefault();
                const row = current[e.dataTransfer.getData("text/plain")];
                if (row) patch(row, { date });
              }}>{i + 1}{current.filter(row => row.date === date).map((row, j) => <p className="text-xs font-bold text-primary" key={j}>{title(row)}</p>)}</div>;
          })}
        </div></div>
      </div> : <div className="divide-y border-t">{current.map((row, i) =>
        <div key={row.taskId ?? i} className="flex flex-wrap items-end gap-2 p-4">
          <strong className="my-auto w-36">{title(row)}</strong>
          <label>Date<input type="date" min={session.startDate} max={session.endDate} value={row.date} onChange={e => patch(row, { date: e.target.value })} /></label>
          {row.kind ? <Button aria-label="Remove day" variant="ghost" onClick={() => setRows(rows.filter(r => r !== row))}><X /></Button> : <>
            {["start","end"].map(k => <label className="capitalize" key={k}>{k}<input type="time" value={row[k]} onChange={e => patch(row, { [k]: e.target.value })} /></label>)}
            {exam.plan.rooms && <label>Room<select value={row.roomId ?? ""} onChange={e => patch(row, { roomId: e.target.value })}><option value="">Choose room</option>
              {data.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
            {exam.plan.duties && <label>Invigilator<select value={row.invigilatorId ?? ""} onChange={e => patch(row, { invigilatorId: e.target.value })}><option value="">Choose staff</option>
              {data.staff.filter(s => s.isActive && s.isAccountActive && s.roles.includes("teacher")).map(s => <option key={s.id} value={s.id}>{s.fullName}</option>)}</select></label>}
          </>}
        </div>)}</div>}
      <div className="flex flex-wrap gap-2 border-t p-4">{["Preparation leave", "Holiday"].map(kind =>
        <Button key={kind} variant="outline" onClick={() => setRows([...rows, { kind, sectionId: section, date: "" }])}><Plus />{kind}</Button>)}</div>
    </Panel>
    <div className="flex flex-wrap items-center justify-end gap-2">
      <p className="mr-auto text-sm text-muted-foreground">Only dated rows are saved. Publishing updates all sections.</p>
      <Button variant="outline" disabled={busy} onClick={() => save(false)}>Save draft</Button>
      <Button disabled={busy || count !== exam.tasks.length} onClick={() => save(true)}>Publish date sheet</Button>
    </div>
  </div>;
}
