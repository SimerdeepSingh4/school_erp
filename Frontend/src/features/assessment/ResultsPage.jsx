import { useEffect, useState } from "react";
import { StudentResultsTab } from "@/features/students/StudentDashboard.jsx";
import { Download, Eye, Lock, RotateCcw } from "lucide-react";
import {
  fetchAdminResultMarksheet,
  fetchAdminResults,
  fetchPeriodicTestSuggestions,
  fetchTeacherResultTask,
  fetchTeacherResultTasks,
  releaseAdminResult,
  reopenAdminResultSubject,
  saveTeacherResultDraft,
  submitTeacherResultMarks,
  unreleaseAdminResult,
} from "@/api/assessment.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

function AdminResults({ token, session }) {
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const sessionId = session?.id;
  const [refresh, setRefresh] = useState(0);
  const [marksheet, setMarksheet] = useState(null);
  const [marksheetLoading, setMarksheetLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchAdminResults(token, sessionId, controller.signal).then((response) => {
      if (!controller.signal.aborted) { setResults(response.results ?? []); setError(""); }
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [token, sessionId, refresh]);

  async function release(result) {
    if (result.submittedSubjects < result.subjectCount) {
      const ok = window.confirm(
        `Only ${result.submittedSubjects} of ${result.subjectCount} subjects have been submitted. Release this result to students anyway?`,
      );
      if (!ok) return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      await releaseAdminResult(token, result.id);
      setNotice("Result released to the student portal.");
      setRefresh((value) => value + 1);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function unrelease(resultId) {
    setBusy(true); setError(""); setNotice("");
    try {
      await unreleaseAdminResult(token, resultId);
      setNotice("Result pulled back to draft.");
      setRefresh((value) => value + 1);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function openMarksheet(resultId) {
    setMarksheetLoading(true);
    setError("");
    try {
      const res = await fetchAdminResultMarksheet(token, resultId);
      setMarksheet(res);
    } catch (failure) { setError(failure.message); }
    finally { setMarksheetLoading(false); }
  }

  async function reopenSubject(resultSubjectId) {
    setBusy(true); setError(""); setNotice("");
    try {
      await reopenAdminResultSubject(token, resultSubjectId);
      setNotice("Subject reopened for teacher correction.");
      setRefresh((value) => value + 1);
      if (marksheet?.result?.id) {
        await openMarksheet(marksheet.result.id);
      }
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <PageHeader title="Results & report cards" context={session?.name} />
    {error && <DataState kind="error" onRetry={() => setRefresh((value) => value + 1)}>{error}</DataState>}
    {notice && <p role="status" className="rounded-lg bg-success-surface px-4 py-2.5 text-sm text-success-foreground">{notice}</p>}

    <Panel title="Results" description="Review marks and release results. Manage marks entry windows in Exams.">
      <WorkspaceTable
        caption="Results progress"
        columns={[{ label: "Exam" }, { label: "Session" }, { label: "Scope" }, { label: "Submitted" }, { label: "Window" }, { label: "Status" }, { label: "Actions" }]}
        empty="No results for this session."
      >
        {results.map((result) => (
          <tr key={result.id}>
            <td className="font-semibold">
              {result.name}
              <div className="text-xs font-normal text-muted-foreground">{result.resultDate}</div>
            </td>
            <td>{result.sessionName}</td>
            <td>{result.className}{result.sectionName ? ` · ${result.sectionName}` : ""}</td>
            <td className="tabular-nums">{result.submittedSubjects} / {result.subjectCount}</td>
            <td>{result.isWindowOpen && result.status !== "released" ? "Open" : "Closed"}</td>
            <td>
              <StatusPill tone={result.status === "released" ? "success" : "warning"}>
                {result.status === "released" ? "Released" : "Draft"}
              </StatusPill>
            </td>
            <td>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="xs" variant="outline" disabled={marksheetLoading} onClick={() => openMarksheet(result.id)}>
                  <Eye size={12} aria-hidden="true" /> Marksheet
                </Button>
                {result.status === "released" ? (
                  <Button type="button" size="xs" variant="outline" disabled={busy} onClick={() => unrelease(result.id)}>
                    Unrelease
                  </Button>
                ) : (
                  <Button type="button" size="xs" disabled={busy} onClick={() => release(result)}>
                    Release result
                  </Button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </WorkspaceTable>
    </Panel>

    {marksheet && (
      <Panel
        title={`Consolidated marksheet — ${marksheet.result.title}`}
        description="Review subject submissions across each section. Reopen any submitted subject if a teacher needs to fix marks."
        action={<Button type="button" size="xs" variant="outline" onClick={() => setMarksheet(null)}>Close</Button>}
      >
        {!marksheet.sections?.length ? (
          <DataState>No section tasks found for this exam.</DataState>
        ) : (
          <div className="divide-y divide-border">
            {marksheet.sections.map((sec) => (
              <div key={sec.sectionId} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-foreground">{sec.className} · {sec.sectionName}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {sec.tasks.map((t) => (
                      <div key={t.id} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs">
                        <span className="font-semibold">{t.subjectName}</span>
                        <span className="text-muted-foreground">({t.teacherName})</span>
                        <StatusPill tone={t.status === "submitted" ? "success" : "muted"}>
                          {t.status === "submitted" ? "Submitted" : "Pending"}
                        </StatusPill>
                        {t.status === "submitted" && marksheet.result.status !== "released" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => reopenSubject(t.id)}
                            className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-accent"
                            title="Reopen for teacher correction"
                          >
                            <RotateCcw size={11} aria-hidden="true" /> Reopen
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/50">
                        <th className="px-2.5 py-2 font-semibold">Roll</th>
                        <th className="px-2.5 py-2 font-semibold">Student</th>
                        {sec.tasks.map((t) => (
                          <th key={t.id} className="px-2.5 py-2 text-right font-semibold">{t.subjectName} ({t.pattern?.mode === "grade" ? "Grade" : t.maxMarks})</th>
                        ))}
                        <th className="px-2.5 py-2 text-right font-semibold">Total</th>
                        <th className="px-2.5 py-2 text-right font-semibold">%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {sec.rows.map((row) => (
                        <tr key={row.studentId}>
                          <td className="px-2.5 py-2 tabular-nums text-muted-foreground">{row.rollNumber || "—"}</td>
                          <td className="px-2.5 py-2 font-semibold">{row.studentName}</td>
                          {sec.tasks.map((t) => {
                            const m = row.subjectMarks[t.subjectId];
                            return (
                              <td key={t.id} className="px-2.5 py-2 text-right tabular-nums">
                                {m ? (m.isAbsent ? "AB" : m.gradeValue ?? m.marksObtained) : "—"}
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-2 text-right font-bold tabular-nums">{row.totalMax ? row.totalObtained + "/" + row.totalMax : "—"}</td>
                          <td className="px-2.5 py-2 text-right font-semibold tabular-nums">{row.totalMax ? row.percentage + "%" : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    )}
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
  const [ptMode, setPtMode] = useState("average");

  useEffect(() => {
    const controller = new AbortController();
    fetchTeacherResultTasks(token, session?.id, controller.signal)
      .then((response) => { if (!controller.signal.aborted) setTasks(response.tasks ?? []); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [token, session?.id, reload]);

  useEffect(() => {
    if (!selected) return undefined;
    const controller = new AbortController();
    fetchTeacherResultTask(token, selected, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setDetail(response);
          setEntries(
            Object.fromEntries(
              response.students.map((student) => [
                student.enrolmentId,
                {
                  status: student.status,
                  scores: student.scores ?? [], gradeValue: student.gradeValue ?? "",
                  marksObtained: student.marksObtained ?? "",
                  remarks: student.remarks ?? "",
                },
              ]),
            ),
          );
        }
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [token, selected, reload]);

  async function save(submit = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      await saveTeacherResultDraft(
        token,
        selected,
        detail.students.map((student) => ({ enrolmentId: student.enrolmentId, ...entries[student.enrolmentId] })),
      );
      if (submit) await submitTeacherResultMarks(token, selected);
      setNotice(submit ? "Marks submitted to the Principal for review and release." : "Draft saved.");
      setReload((n) => n + 1);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function downloadCsvTemplate() {
    if (!activeDetail?.students?.length) return;
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["admissionNumber", "studentName", "marks", ...(notes ? ["note"] : [])].map(esc).join(",");
    const rows = activeDetail.students.map((s) => {
      const e = entries[s.enrolmentId];
      const markVal = e?.status === "absent" ? "absent" : (e?.marksObtained ?? "");
      return [esc(s.admissionNumber || s.rollNumber), esc(s.studentName), esc(markVal), ...(notes ? [esc(e?.remarks ?? "")] : [])].join(",");
    });
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(task?.className ?? "class").replace(/\s+/g, "_")}_${(task?.subjectName ?? "marks").replace(/\s+/g, "_")}_template.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleCsvMarksUpload(file) {
    if (!file || !activeDetail?.students?.length) return;
    const reader = new FileReader();
    reader.onload = () => {
      const lines = String(reader.result || "").split(/\r?\n/).filter(Boolean);
      const next = { ...entries };
      let matched = 0;
      for (const line of lines) {
        const parts = line.split(/[,\t]/).map((v) => v?.replace(/^"|"$/g, "").trim() ?? "");
        const [rawId, rawMarkMaybeName, rawThird, rawFourth] = parts;
        if (!rawId || rawId.toLowerCase() === "admissionnumber") continue;
        const stu = activeDetail.students.find(
          (s) => s.admissionNumber?.toLowerCase() === rawId.toLowerCase() || s.rollNumber?.toLowerCase() === rawId.toLowerCase(),
        );
        if (!stu) continue;
        // Support both (admissionNumber, marks, note) and template (admissionNumber, studentName, marks, note)
        const hasNameCol = parts.length >= 3 && rawMarkMaybeName.toLowerCase() !== "absent" && rawMarkMaybeName.toUpperCase() !== "AB" && !Number.isFinite(Number(rawMarkMaybeName));
        const rawMark = hasNameCol ? rawThird : rawMarkMaybeName;
        const rawNote = hasNameCol ? (rawFourth ?? "") : (rawThird ?? "");
        matched += 1;
        if (rawMark.toLowerCase() === "absent" || rawMark.toUpperCase() === "AB") {
          next[stu.enrolmentId] = { status: "absent", marksObtained: "", remarks: rawNote };
        } else if (rawMark !== "" && Number.isFinite(Number(rawMark))) {
          next[stu.enrolmentId] = { status: "marked", marksObtained: rawMark, remarks: rawNote };
        }
      }
      setEntries(next);
      setNotice(`Loaded marks for ${matched} student(s) from CSV. Review and click Save draft or Submit for review.`);
    };
    reader.readAsText(file);
  }

  async function handleAutoFillPeriodicTests() {
    if (!selected || !activeDetail?.students?.length) return;
    const parts = pattern?.mode === "parts" ? pattern.parts : [];
    const ptIndex = parts.findIndex((p) => /periodic/i.test(p.name));
    const ptPart = ptIndex >= 0 ? parts[ptIndex] : null;
    const targetMax = ptPart ? Number(ptPart.rawMax ?? ptPart.max) : Number(task?.maximumMarks ?? 100);
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await fetchPeriodicTestSuggestions(token, selected, { mode: ptMode, targetMax });
      const suggestions = res.suggestionsByEnrolment ?? {};
      let filled = 0;
      let absentCount = 0;
      const next = { ...entries };
      for (const student of activeDetail.students) {
        const s = suggestions[student.enrolmentId];
        if (!s) continue;
        if (s.status === "absent") {
          next[student.enrolmentId] = { ...next[student.enrolmentId], status: "absent", marksObtained: "" };
          absentCount += 1;
        } else if (s.status === "marked") {
          if (ptIndex >= 0) {
            const scores = [...(next[student.enrolmentId]?.scores ?? parts.map(() => ""))];
            scores[ptIndex] = String(s.marksObtained);
            next[student.enrolmentId] = { ...next[student.enrolmentId], status: "marked", scores };
          } else {
            next[student.enrolmentId] = { ...next[student.enrolmentId], status: "marked", marksObtained: String(s.marksObtained) };
          }
          filled += 1;
        }
      }
      setEntries(next);
      setNotice(
        res.sourceExams === 0
          ? "No prior periodic test marks found for this class and subject in this session."
          : `Auto-filled ${filled} student(s) using ${ptMode} across ${res.sourceExams} prior test(s)${absentCount ? ` (${absentCount} absent)` : ""}. Review and save draft.`,
      );
    } catch (failure) {
      setError(failure.message || "Could not fetch periodic test marks.");
    } finally {
      setBusy(false);
    }
  }

  const activeDetail = detail?.task.resultSubjectId === selected ? detail : null;
  const task = activeDetail?.task;
  const pattern = task?.pattern;
  const gradeOnly = pattern?.mode === "grade";
  const editable = task?.status === "draft" && task.isWindowOpen !== false;
  const notes = task?.allowRemarks !== false;
  function updateScore(id, patch) {
    setEntries(current => ({ ...current, [id]: { ...current[id], ...patch } }));
  }

  return <div className="space-y-5">
    <PageHeader title="Results / marks entry" context="Assigned subjects only" />
    {error && <DataState kind="error">{error}</DataState>}
    {notice && <p role="status" className="rounded-lg bg-success-surface px-4 py-2.5 text-sm text-success-foreground">{notice}</p>}

    <Panel title="Assigned result tasks" description="Marks entry unlocks when the Principal opens an exam result window.">
      <div className="divide-y divide-border">
        {tasks.length === 0 ? (
          <div className="flex items-center gap-3 p-5 text-sm text-muted-foreground">
            <Lock size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>No active exam result window is open right now. Marks entry will unlock automatically once the Principal opens an exam window.</span>
          </div>
        ) : tasks.map((item) => (
          <button
            key={item.resultSubjectId}
            type="button"
            onClick={() => setSelected(item.resultSubjectId)}
            className={`flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/50 ${selected === item.resultSubjectId ? "bg-muted" : ""}`}
          >
            <span>
              <strong>{item.resultName} · {item.subjectName}</strong>
              <span className="block text-sm text-muted-foreground">{item.className} / {item.sectionName} · {item.sessionName}</span>
            </span>
            <span className="text-sm capitalize">{item.status}{item.status === "draft" ? ` · ${item.enteredCount ?? 0} entered` : ""}</span>
          </button>
        ))}
      </div>
    </Panel>

    {task && (
      <Panel title={`${task.resultName ?? "Marks"} · ${task.subjectName ?? "Subject"}`} description={`${task.className} / ${task.sectionName} · ${gradeOnly ? "Grade only" : "Maximum " + task.maximumMarks + " · Passing " + task.passingMarks}`}>
        {task.status === "submitted" && <DataState>Submitted marks are locked and ready for Principal review. Ask the Principal to reopen if corrections are needed.</DataState>}
        {task.status === "draft" && !editable && <DataState>Marks entry is closed.</DataState>}
        {editable && (!pattern || pattern.mode === "single") && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="xs" variant="outline" onClick={downloadCsvTemplate} disabled={!activeDetail?.students?.length}>
                <Download size={13} aria-hidden="true" /> Download CSV template
              </Button>
              <select
                aria-label="Periodic test calculation mode"
                value={ptMode}
                onChange={(e) => setPtMode(e.target.value)}
                className="h-7 rounded border border-input bg-background px-2 text-xs"
              >
                <option value="average">PT: Average</option>
                <option value="best">PT: Best score</option>
              </select>
              <Button type="button" size="xs" variant="outline" onClick={handleAutoFillPeriodicTests} disabled={busy || !activeDetail?.students?.length}>
                Auto-fill PT marks
              </Button>
            </div>
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Upload marks CSV"
              onChange={(e) => { handleCsvMarksUpload(e.target.files?.[0]); e.target.value = ""; }}
              className="text-xs"
            />
          </div>
        )}
        <WorkspaceTable
          caption="Student marks entry"
          columns={[{ label: "Roll no." }, { label: "Enrollment no." }, { label: "Student" }, { label: "Marks / status" }, ...(notes ? [{ label: "Teacher note" }] : [])]}
          empty="No eligible students in this placement on the result date."
        >
          {activeDetail?.students.map((student) => (
            <tr key={student.enrolmentId}>
              <td className="font-semibold tabular-nums">{student.rollNumber || "—"}</td>
              <td className="text-xs tabular-nums text-muted-foreground">{student.admissionNumber || "—"}</td>
              <td className="font-semibold">{student.studentName}</td>
              <td>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`${student.studentName} marks status`}
                    value={entries[student.enrolmentId]?.status ?? "missing"}
                    disabled={!editable || busy}
                    onChange={(e) => setEntries((current) => ({ ...current, [student.enrolmentId]: { ...current[student.enrolmentId], status: e.target.value, marksObtained: "" } }))}
                    className="h-9 rounded-md border border-input bg-background px-2"
                  >
                    <option value="marked">{gradeOnly ? "Grade" : "Marks"}</option>
                    <option value="absent">Absent</option>
                    <option value="missing">Missing</option>
                  </select>
                  {entries[student.enrolmentId]?.status === "marked" && (gradeOnly ? (
                    <select aria-label={student.studentName + " grade"} className="h-10 rounded-lg border border-input px-2"
                      disabled={!editable || busy} value={entries[student.enrolmentId].gradeValue}
                      onChange={e => updateScore(student.enrolmentId, { gradeValue: e.target.value })}>
                      <option value="">Select grade</option>
                      {pattern.grades.map(grade => <option key={grade}>{grade}</option>)}
                    </select>
                  ) : pattern?.mode === "parts" ? pattern.parts.map((part, index) => (
                    <label key={part.name} className="grid gap-1 text-xs">{part.name} / {part.rawMax ?? part.max}
                      <input type="number" min="0" max={part.rawMax ?? part.max} step="0.01" disabled={!editable || busy}
                        value={entries[student.enrolmentId].scores[index] ?? ""} className="h-10 w-24 rounded-lg border border-input px-2"
                        onChange={e => {
                          const scores = [...entries[student.enrolmentId].scores];
                          scores[index] = e.target.value;
                          updateScore(student.enrolmentId, { scores });
                        }} />
                      {part.rawMax && <span className="text-primary">{entries[student.enrolmentId].scores[index] !== "" &&
                        entries[student.enrolmentId].scores[index] != null ? Number((Number(entries[student.enrolmentId].scores[index]) * part.max / part.rawMax).toFixed(2)) : "—"} / {part.max} credited</span>}
                    </label>
                  )) : (
                    <input
                      aria-label={`${student.studentName} mark`}
                      type="number"
                      min="0"
                      max={task.maximumMarks}
                      step="0.01"
                      value={entries[student.enrolmentId]?.marksObtained ?? ""}
                      disabled={!editable || busy}
                      onChange={(e) => setEntries((current) => ({ ...current, [student.enrolmentId]: { ...current[student.enrolmentId], marksObtained: e.target.value } }))}
                      className="h-9 w-24 rounded-md border border-input bg-background px-2"
                    />
                  ))}
                </div>
              </td>
              {notes && <td>
                <input
                  aria-label={`${student.studentName} note`}
                  type="text"
                  maxLength={240}
                  placeholder="Optional note…"
                  disabled={!editable || busy}
                  value={entries[student.enrolmentId]?.remarks ?? ""}
                  onChange={(e) => setEntries((current) => ({ ...current, [student.enrolmentId]: { ...current[student.enrolmentId], remarks: e.target.value } }))}
                  className="h-9 w-full min-w-[10rem] rounded-md border border-input bg-background px-2.5 text-sm"
                />
              </td>}
            </tr>
          ))}
        </WorkspaceTable>
        {editable && (
          <div className="flex flex-wrap gap-2 p-4">
            <Button disabled={busy || !activeDetail?.students.length} onClick={() => save(false)}>{busy ? "Saving…" : "Save draft"}</Button>
            <Button variant="outline" disabled={busy || !activeDetail?.students.length} onClick={() => save(true)}>Submit for review</Button>
          </div>
        )}
      </Panel>
    )}
  </div>;
}

export function ResultsPage({ token, role, data, session }) {
  if (role === "admin" || role === "principal") return data ? <AdminResults key={session?.id} token={token} session={session} /> : <DataState kind="loading">Loading setup data…</DataState>;
  if (role === "student") return <div className="space-y-4"><PageHeader title="Results" context="Report cards" /><StudentResultsTab token={token} /></div>;
  return <TeacherResults key={session?.id} token={token} session={session} />;
}
