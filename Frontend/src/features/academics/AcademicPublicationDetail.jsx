import { useEffect, useState } from "react";
import { downloadTeacherPublicationSubmission, fetchTeacherPublicationDetail, gradeTeacherPublicationSubmission } from "@/api/academics.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

export function AcademicPublicationDetail({ token, publicationId, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [drafts, setDrafts] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    fetchTeacherPublicationDetail(token, publicationId, controller.signal)
      .then((result) => { if (!controller.signal.aborted) { setData(result); setError(""); } })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message || "Assignment details could not be loaded."); });
    return () => controller.abort();
  }, [token, publicationId]);

  async function grade(row) {
    const draft = drafts[row.id] || {};
    setBusyId(row.id); setError("");
    try {
      await gradeTeacherPublicationSubmission(token, publicationId, row.id, { marks: draft.marks ?? row.marks, feedback: draft.feedback ?? row.feedback });
      setData(await fetchTeacherPublicationDetail(token, publicationId));
    } catch (failure) { setError(failure.message || "Marks could not be saved."); }
    finally { setBusyId(""); }
  }

  if (error && !data) return <DataState kind="error">{error}</DataState>;
  if (!data) return <DataState kind="loading">Loading assignment details…</DataState>;
  const assignment = data.publication;
  return <div className="space-y-4">
    <PageHeader title={assignment.title} context={`${assignment.type === "notice" ? "Notice" : "Assignment"} · ${assignment.maxMarks} marks`} actions={<Button type="button" variant="outline" onClick={onBack}>Back</Button>} />
    <Panel title="Assignment details" description={`${assignment.audienceLabel || assignment.audienceType} · published ${assignment.publicationDate}${assignment.dueDate ? ` · due ${assignment.dueDate}` : ""}`}>
      <div className="space-y-2 p-4"><p className="whitespace-pre-wrap">{assignment.body}</p><p className="text-sm text-muted-foreground">Maximum marks: {assignment.maxMarks}</p></div>
    </Panel>
    {error && <DataState kind="error">{error}</DataState>}
    <Panel title={`Student submissions (${data.students.length})`} description="Students without an upload remain ungraded. Marks are visible to the student after saving.">
      <div className="overflow-x-auto"><WorkspaceTable columns={[{ label: "Student" }, { label: "Submission" }, { label: "Marks" }, { label: "Feedback" }, { label: "Action" }]}>{data.students.map((row) => {
        const draft = drafts[row.id] || {};
        return <tr key={row.studentId}><td><p className="font-semibold">{row.studentName}</p><p className="text-xs text-muted-foreground">{row.admissionNumber}</p></td><td>{row.submitted ? <div className="space-y-1"><p>{row.fileName}</p><Button size="sm" variant="outline" disabled={busyId === row.id} onClick={() => downloadTeacherPublicationSubmission(token, publicationId, row.id, row.fileName)}>Download</Button></div> : <span className="text-muted-foreground">Not uploaded</span>}</td><td>{row.submitted ? <input aria-label={`Marks for ${row.studentName}`} type="number" min="0" max={assignment.maxMarks} step="1" value={draft.marks ?? row.marks ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [row.id]: { ...current[row.id], marks: event.target.value === "" ? "" : Number(event.target.value) } }))} className="h-10 w-24 rounded border bg-background px-2" /> : "—"}</td><td>{row.submitted ? <textarea aria-label={`Feedback for ${row.studentName}`} rows="2" value={draft.feedback ?? row.feedback ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [row.id]: { ...current[row.id], feedback: event.target.value } }))} className="min-w-48 rounded border bg-background p-2" /> : "—"}</td><td>{row.submitted && <Button size="sm" disabled={busyId === row.id} onClick={() => grade(row)}>{busyId === row.id ? "Saving…" : "Save marks"}</Button>}</td></tr>;
      })}</WorkspaceTable></div>
    </Panel>
  </div>;
}
