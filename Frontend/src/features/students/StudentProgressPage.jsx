import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, BookOpenCheck, ClipboardCheck, TrendingUp } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { fetchStudentPublications } from "@/api/academics.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

const dateLabel = (value) => value ? new Date(value + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Date not set";
const monthLabel = (value) => value ? new Date(value + "-01T12:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : "Attendance";

function resultPercent(result) {
  const numeric = (result.marks || []).filter((mark) => !mark.isAbsent && mark.marksObtained !== null && mark.marksObtained !== undefined && Number(mark.maximumMarks) > 0);
  const total = numeric.reduce((sum, mark) => sum + Number(mark.maximumMarks), 0);
  if (!total) return null;
  return numeric.reduce((sum, mark) => sum + Number(mark.marksObtained || 0), 0) * 100 / total;
}

function resultTitle(result) {
  return result.title || result.name || "Released result";
}

export function StudentProgressPage({ token, onNavigate }) {
  const [data, setData] = useState(null);
  const [publications, setPublications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([
      apiRequest("/api/v1/student/progress", { token, signal: controller.signal }),
      fetchStudentPublications(token, undefined, controller.signal),
    ]).then(([progress, content]) => {
      if (!controller.signal.aborted) {
        setData(progress);
        setPublications(content.items || []);
        setError("");
      }
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message || "Your progress could not be loaded.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, attempt]);

  const assignments = useMemo(() => publications
    .filter((item) => ["assignment", "homework"].includes(item.type))
    .sort((a, b) => (b.dueDate || b.publicationDate || "").localeCompare(a.dueDate || a.publicationDate || "")), [publications]);
  const submittedCount = assignments.filter((item) => item.submission?.id || item.submission?.submitted).length;
  const attendance = data?.attendance || [];
  const attendanceTotals = attendance.reduce((total, row) => ({
    present: total.present + Number(row.present || 0),
    absent: total.absent + Number(row.absent || 0),
    late: total.late + Number(row.late || 0),
    excused: total.excused + Number(row.excused || 0),
  }), { present: 0, absent: 0, late: 0, excused: 0 });
  const markedDays = attendanceTotals.present + attendanceTotals.absent + attendanceTotals.late + attendanceTotals.excused;
  const results = data?.results || [];
  const subjectProgress = useMemo(() => {
    const bySubject = new Map();
    for (const result of results) {
      for (const mark of result.marks || []) {
        const maximum = Number(mark.maximumMarks);
        if (mark.isAbsent || mark.marksObtained === null || mark.marksObtained === undefined || maximum <= 0 || !Number.isFinite(Number(mark.marksObtained))) continue;
        const id = String(mark.subjectId || mark.subjectName || "subject");
        const name = mark.subjectName || mark.subjectId || "Subject";
        const rows = bySubject.get(id)?.rows || [];
        rows.push({ resultId: result.id, title: resultTitle(result), sessionName: result.sessionName, resultDate: result.resultDate, percent: Math.max(0, Math.min(100, Number(mark.marksObtained) * 100 / maximum)) });
        bySubject.set(id, { id, name, rows });
      }
    }
    return [...bySubject.values()].map((subject) => ({ ...subject, rows: subject.rows.sort((a, b) => (a.resultDate || "").localeCompare(b.resultDate || "")).slice(-6) }));
  }, [results]);

  if (loading) return <Panel title="Student progress"><DataState kind="loading">Loading released results, assignment status, and attendance…</DataState></Panel>;
  if (error) return <Panel title="Student progress"><DataState kind="error" onRetry={() => setAttempt((value) => value + 1)}>{error}</DataState></Panel>;

  const latest = results[0];
  const latestPercent = latest ? resultPercent(latest) : null;
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3">
      <Panel title={<span className="flex items-center gap-2"><TrendingUp size={17} aria-hidden="true" />Released assessments</span>}>
        <div className="px-5 py-4"><p className="text-2xl font-bold tabular-nums">{results.length}</p><p className="text-xs text-muted-foreground">Results available to you</p>{latest && <p className="mt-2 text-xs text-muted-foreground">Latest: {resultTitle(latest)}{latestPercent !== null ? " · " + latestPercent.toFixed(1) + "%" : ""}</p>}<Button type="button" size="sm" variant="ghost" className="mt-2 px-0 text-primary" onClick={() => onNavigate({ page: "results" })}>Open report cards <ArrowUpRight size={14} /></Button></div>
      </Panel>
      <Panel title={<span className="flex items-center gap-2"><BookOpenCheck size={17} aria-hidden="true" />Assignments submitted</span>}>
        <div className="px-5 py-4"><p className="text-2xl font-bold tabular-nums">{submittedCount} / {assignments.length}</p><p className="text-xs text-muted-foreground">Published assignments with an upload</p><Button type="button" size="sm" variant="ghost" className="mt-2 px-0 text-primary" onClick={() => onNavigate({ page: "homework" })}>Open assignments <ArrowUpRight size={14} /></Button></div>
      </Panel>
      <Panel title={<span className="flex items-center gap-2"><ClipboardCheck size={17} aria-hidden="true" />Attendance record</span>}>
        <div className="px-5 py-4"><p className="text-2xl font-bold tabular-nums">{markedDays ? Math.round(attendanceTotals.present * 100 / markedDays) + "%" : "—"}</p><p className="text-xs text-muted-foreground">Present marks across {markedDays} recorded days</p><Button type="button" size="sm" variant="ghost" className="mt-2 px-0 text-primary" onClick={() => onNavigate({ page: "attendance" })}>Open attendance <ArrowUpRight size={14} /></Button></div>
      </Panel>
    </div>

    <Panel title="Subject progress" description="Percentages use your released marks only. Each entry names the report card and term it came from.">
      {!subjectProgress.length ? <DataState>No released numeric marks are available yet.</DataState> : <div className="grid gap-3 p-4 md:grid-cols-2">{subjectProgress.map((subject) => <section key={subject.id} className="rounded-xl border border-border p-3">
        <h2 className="font-bold">{subject.name}</h2>
        <ol className="mt-3 space-y-3">{subject.rows.map((row) => <li key={row.resultId}>
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-xs"><span className="font-semibold">{row.title}</span><span className="text-muted-foreground">{[row.sessionName, dateLabel(row.resultDate)].filter(Boolean).join(" · ")}</span></div>
          <div className="flex items-center gap-2"><div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted" role="img" aria-label={subject.name + ", " + row.title + ": " + row.percent.toFixed(1) + " percent"}><div className="h-full rounded-full bg-primary" style={{ width: row.percent + "%" }} /></div><span className="w-12 text-right text-xs font-semibold tabular-nums">{row.percent.toFixed(1)}%</span></div>
          <button type="button" className="mt-1 text-xs font-semibold text-primary underline-offset-2 hover:underline" onClick={() => onNavigate({ page: "results" })}>View released result</button>
        </li>)}</ol>
      </section>)}</div>}
    </Panel>

    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Attendance by month" description="Counts come from your own marked attendance records.">
        {!attendance.length ? <DataState>No attendance records are available yet.</DataState> : <div className="space-y-3 p-4">{attendance.slice(-12).map((row) => {
          const total = Number(row.present || 0) + Number(row.absent || 0) + Number(row.late || 0) + Number(row.excused || 0);
          const percent = total ? Number(row.present || 0) * 100 / total : 0;
          return <div key={row.sessionId + "-" + row.month}>
            <div className="mb-1 flex justify-between gap-2 text-xs"><span className="font-semibold">{monthLabel(row.month)}{row.sessionName ? " · " + row.sessionName : ""}</span><span className="tabular-nums">{row.present} present · {row.absent} absent · {row.late} late</span></div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={monthLabel(row.month) + " present rate " + percent.toFixed(1) + " percent"}><div className="h-full rounded-full bg-primary" style={{ width: percent + "%" }} /></div>
          </div>;
        })}</div>}
      </Panel>
      <Panel title="Assignment activity" description="Published assignments only. Review each title and its submission status." action={<StatusPill tone={assignments.length && submittedCount === assignments.length ? "success" : "info"}>{assignments.length ? submittedCount + " of " + assignments.length + " submitted" : "No assignments"}</StatusPill>}>
        {!assignments.length ? <DataState>No published assignments are available.</DataState> : <ul className="divide-y divide-border">{assignments.slice(0, 8).map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0"><p className="font-semibold">{item.title}</p><p className="text-xs text-muted-foreground">{item.dueDate ? "Due " + dateLabel(item.dueDate) : "Published " + dateLabel(item.publicationDate)}</p>{item.submission?.marks !== null && item.submission?.marks !== undefined && <p className="text-xs text-muted-foreground">Marked {item.submission.marks}/{item.maxMarks}</p>}</div>
          <StatusPill tone={item.submission?.marks !== null && item.submission?.marks !== undefined ? "success" : item.submission?.id || item.submission?.submitted ? "info" : "warning"}>{item.submission?.marks !== null && item.submission?.marks !== undefined ? "Graded" : item.submission?.id || item.submission?.submitted ? "Submitted" : "Not submitted"}</StatusPill>
        </li>)}</ul>}
      </Panel>
    </div>
  </div>;
}
