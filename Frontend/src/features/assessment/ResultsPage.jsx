import { useEffect, useState } from "react";
import { StudentResultsTab } from "@/features/students/StudentDashboard.jsx";
import { Eye, RotateCcw } from "lucide-react";
import {
  fetchAdminResultMarksheet,
  fetchAdminResults,
  releaseAdminResult,
  reopenAdminResultSubject,
  unreleaseAdminResult,
} from "@/api/assessment.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { TeacherResultsView } from "./TeacherResultsView.jsx";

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

export function ResultsPage({ token, role, data, session }) {
  if (role === "admin" || role === "principal") return data ? <AdminResults key={session?.id} token={token} session={session} /> : <DataState kind="loading">Loading setup data…</DataState>;
  if (role === "student") return <div className="space-y-4"><PageHeader title="Results" context="Report cards" /><StudentResultsTab token={token} /></div>;
  return <TeacherResultsView key={session?.id} token={token} session={session} />;
}
