import { useEffect, useMemo, useState } from "react";
import { createAdminResult, fetchAdminResults, fetchTeacherResultTask, fetchTeacherResultTasks, saveTeacherResultDraft, submitTeacherResultMarks } from "@/api/assessment.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function Field({ label, ...props }) {
  return <label className="grid gap-1 text-sm font-semibold text-foreground">{label}<input {...props} className="h-10 rounded-md border border-input bg-background px-3 font-normal" /></label>;
}

function Select({ label, value, onChange, children, disabled = false }) {
  return <label className="grid gap-1 text-sm font-semibold text-foreground">{label}<select value={value} disabled={disabled} onChange={onChange} className="h-10 rounded-md border border-input bg-background px-3 font-normal disabled:opacity-60">{children}</select></label>;
}

function AdminResults({ token, data, session }) {
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sessionId, setSessionId] = useState(session?.id ?? "");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [name, setName] = useState("");
  const [resultDate, setResultDate] = useState(today());
  const [marks, setMarks] = useState({});
  const [refresh, setRefresh] = useState(0);

  const sections = useMemo(() => data.sections.filter((section) => section.sessionId === sessionId && section.classId === classId), [data.sections, sessionId, classId]);
  const assignments = useMemo(() => data.assignments.filter((a) => a.isActive && a.academicSessionId === sessionId && a.classId === classId && a.sectionId === sectionId && a.subjectId), [data.assignments, sessionId, classId, sectionId]);
  const subjectRows = useMemo(() => Array.from(assignments.reduce((groups, assignment) => {
    const row = groups.get(assignment.subjectId) ?? { subjectId: assignment.subjectId, subjectName: assignment.subjectName, assignments: [] };
    row.assignments.push(assignment); groups.set(assignment.subjectId, row); return groups;
  }, new Map()).values()), [assignments]);
  useEffect(() => {
    const controller = new AbortController();
    fetchAdminResults(token, sessionId, controller.signal).then((response) => {
      if (!controller.signal.aborted) { setResults(response.results ?? []); setError(""); }
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [token, sessionId, refresh]);

  function configFor(row) {
    const current = marks[row.subjectId] ?? {};
    const assignmentId = row.assignments.some((item) => item.id === current.teacherAssignmentId) ? current.teacherAssignmentId : row.assignments[0]?.id;
    return { teacherAssignmentId: assignmentId, maximumMarks: current.maximumMarks ?? "100", passingMarks: current.passingMarks ?? "33" };
  }

  async function create(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await createAdminResult(token, { academicSessionId: sessionId, classId, sectionId, name, resultDate,
        subjects: subjectRows.map((row) => ({ subjectId: row.subjectId, ...configFor(row) })) });
      setNotice("Result created. Marks entry is now available to the assigned subject teachers."); setName(""); setRefresh((value) => value + 1);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5"><PageHeader title="Results & report cards" context="Offline examination marks" />
    {error && <DataState kind="error" onRetry={() => setRefresh((value) => value + 1)}>{error}</DataState>}{notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    <Panel title="Create result" description="Configure each subject using an active assignment for the selected session and section.">
      <form onSubmit={create} className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select label="Academic session" value={sessionId} onChange={(e) => { setSessionId(e.target.value); setClassId(""); setSectionId(""); setMarks({}); }}><option value="">Select session</option>{data.sessions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
          <Select label="Class" value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId(""); setMarks({}); }}><option value="">Select class</option>{data.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
          <Select label="Section" value={sectionId} onChange={(e) => setSectionId(e.target.value)} disabled={!classId}><option value="">Select section</option>{sections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
          <Field label="Result date" type="date" value={resultDate} onChange={(e) => setResultDate(e.target.value)} required />
        </div>
        <Field label="Result name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Unit Test, Half Yearly, Annual" maxLength={120} required />
        {subjectRows.length > 0 && <div className="space-y-2">{subjectRows.map((row) => <div key={row.subjectId} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1.2fr_1.2fr_1fr_1fr] sm:items-end">
          <p className="font-semibold">{row.subjectName}</p>
          <Select label="Marks-entry teacher" value={configFor(row).teacherAssignmentId ?? ""} onChange={(e) => setMarks((current) => ({ ...current, [row.subjectId]: { ...current[row.subjectId], teacherAssignmentId: e.target.value } }))}>{row.assignments.map((assignment) => <option key={assignment.id} value={assignment.id}>{assignment.staffName}</option>)}</Select>
          <Field label="Maximum marks" type="number" min="0.01" step="0.01" value={configFor(row).maximumMarks} onChange={(e) => setMarks((current) => ({ ...current, [row.subjectId]: { ...current[row.subjectId], maximumMarks: e.target.value } }))} required />
          <Field label="Passing marks" type="number" min="0" step="0.01" value={configFor(row).passingMarks} onChange={(e) => setMarks((current) => ({ ...current, [row.subjectId]: { ...current[row.subjectId], passingMarks: e.target.value } }))} required />
        </div>)}</div>}
        {sectionId && subjectRows.length === 0 && <DataState>No active subject-teacher assignments exist for this section.</DataState>}
        <Button type="submit" disabled={busy || !sessionId || !classId || !sectionId || !name.trim() || subjectRows.length === 0}>{busy ? "Saving…" : "Create result"}</Button>
      </form>
    </Panel>
    <Panel title="Results" description="Subject submission progress. Review and publication are disabled pending permission-grant policy.">
      <WorkspaceTable caption="Results progress" columns={[{ label: "Result" }, { label: "Session" }, { label: "Class / section" }, { label: "Subjects submitted" }, { label: "Status" }, { label: "Release" }]} empty="No results for this session.">
        {results.map((result) => <tr key={result.id}><td className="font-semibold">{result.name}<div className="text-xs font-normal text-muted-foreground">{result.resultDate}</div></td><td>{result.sessionName}</td><td>{result.className} / {result.sectionName}</td><td>{result.submittedSubjects} / {result.subjectCount}</td><td className="capitalize">{result.status.replaceAll("_", " ")}</td><td>Disabled</td></tr>)}
      </WorkspaceTable>
    </Panel>
  </div>;
}

function TeacherResults({ token, session }) {
  const [tasks, setTasks] = useState([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState(null);
  const [entries, setEntries] = useState({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => { const controller = new AbortController(); fetchTeacherResultTasks(token, session?.id, controller.signal)
    .then((response) => { if (!controller.signal.aborted) setTasks(response.tasks ?? []); })
    .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); }); return () => controller.abort(); }, [token, session?.id, reload]);
  useEffect(() => { if (!selected) return undefined; const controller = new AbortController();
    fetchTeacherResultTask(token, selected, controller.signal).then((response) => { if (!controller.signal.aborted) { setDetail(response); setEntries(Object.fromEntries(response.students.map((student) => [student.enrolmentId, { status: student.status, marksObtained: student.marksObtained ?? "" }]))); } })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); }); return () => controller.abort(); }, [token, selected, reload]);

  async function save(submit = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      await saveTeacherResultDraft(token, selected, detail.students.map((student) => ({ enrolmentId: student.enrolmentId, ...entries[student.enrolmentId] })));
      if (submit) await submitTeacherResultMarks(token, selected);
      setNotice(submit ? "Marks submitted. They remain private while review and publication are disabled." : "Draft saved.");
      setReload((n) => n + 1);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const activeDetail = detail?.task.resultSubjectId === selected ? detail : null;
  const task = activeDetail?.task;
  return <div className="space-y-5"><PageHeader title="Results / marks entry" context="Assigned subjects only" />
    {error && <DataState kind="error">{error}</DataState>}{notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    <Panel title="Assigned result tasks" description="Only tasks assigned through your active subject-teacher assignment are shown.">
      <div className="divide-y divide-border">{tasks.length === 0 ? <DataState>No result-entry tasks are assigned for this session.</DataState> : tasks.map((item) => <button key={item.resultSubjectId} type="button" onClick={() => setSelected(item.resultSubjectId)} className={`flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/50 ${selected === item.resultSubjectId ? "bg-muted" : ""}`}>
        <span><strong>{item.resultName} · {item.subjectName}</strong><span className="block text-sm text-muted-foreground">{item.className} / {item.sectionName} · {item.sessionName}</span></span>
        <span className="text-sm capitalize">{item.status}{item.status === "draft" ? ` · ${item.missingCount} missing` : ""}</span>
      </button>)}</div>
    </Panel>
    {task && <Panel title={`${task.resultName ?? "Marks"} · ${task.subjectName ?? "Subject"}`} description={`${task.className} / ${task.sectionName} · Maximum ${task.maximumMarks} · Passing ${task.passingMarks}`}>
      {task.status === "submitted" && <DataState>Submitted marks are locked. Review and publication remain disabled pending the school permission policy.</DataState>}
      <WorkspaceTable caption="Student marks entry" columns={[{ label: "Roll number" }, { label: "Student" }, { label: "Marks / status" }]} empty="No eligible students in this placement on the result date.">
        {activeDetail?.students.map((student) => <tr key={student.enrolmentId}><td>{student.rollNumber || "—"}</td><td>{student.studentName}</td><td><div className="flex flex-wrap items-center gap-2">
          <select aria-label={`${student.studentName} marks status`} value={entries[student.enrolmentId]?.status ?? "missing"} disabled={task.status !== "draft"} onChange={(e) => setEntries((current) => ({ ...current, [student.enrolmentId]: { ...current[student.enrolmentId], status: e.target.value, marksObtained: "" } }))} className="h-9 rounded-md border border-input bg-background px-2"><option value="marked">Marks</option><option value="absent">Absent</option><option value="missing">Missing</option></select>
          {entries[student.enrolmentId]?.status === "marked" && <input aria-label={`${student.studentName} mark`} type="number" min="0" max={task.maximumMarks} step="0.01" value={entries[student.enrolmentId]?.marksObtained ?? ""} disabled={task.status !== "draft"} onChange={(e) => setEntries((current) => ({ ...current, [student.enrolmentId]: { ...current[student.enrolmentId], marksObtained: e.target.value } }))} className="h-9 w-28 rounded-md border border-input bg-background px-2" />}
        </div></td></tr>)}
      </WorkspaceTable>
      {task.status === "draft" && <div className="flex flex-wrap gap-2 p-4"><Button disabled={busy || !activeDetail?.students.length} onClick={() => save(false)}>{busy ? "Saving…" : "Save draft"}</Button><Button variant="outline" disabled={busy || !activeDetail?.students.length} onClick={() => save(true)}>Submit for review</Button></div>}
    </Panel>}
  </div>;
}

export function ResultsPage({ token, role, data, session }) {
  if (role === "admin" || role === "principal") return data ? <AdminResults key={session?.id} token={token} data={data} session={session} /> : <DataState kind="loading">Loading setup data…</DataState>;
  if (role === "student") return <div className="space-y-4"><PageHeader title="Results" context="Report cards" /><Panel title="Results are not available yet"><DataState>Results remain private until the school’s review and publication permissions are configured.</DataState></Panel></div>;
  return <TeacherResults token={token} session={session} />;
}
