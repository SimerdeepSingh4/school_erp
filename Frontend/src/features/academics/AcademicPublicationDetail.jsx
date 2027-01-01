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

  function setCriterionScore(row, criterion, patch) {
    setDrafts((current) => {
      const currentScores = current[row.id]?.rubricScores || row.rubricScores || [];
      const previous = currentScores.find((score) => score.criterionId === criterion.id) || { criterionId: criterion.id, marks: "", feedback: "" };
      const rubricScores = [...currentScores.filter((score) => score.criterionId !== criterion.id), { ...previous, ...patch }];
      return { ...current, [row.id]: { ...current[row.id], rubricScores } };
    });
  }

  async function grade(row) {
    const draft = drafts[row.id] || {};
    const rubric = data?.publication?.rubric || [];
    const rubricScores = rubric.map((criterion) => draft.rubricScores?.find((score) => score.criterionId === criterion.id)
      || row.rubricScores?.find((score) => score.criterionId === criterion.id)
      || { criterionId: criterion.id, marks: "", feedback: "" });
    if (rubric.length && rubricScores.some((score) => score.marks === "" || !Number.isInteger(Number(score.marks)) || Number(score.marks) < 0)) {
      setError("Enter a whole-number score for every rubric criterion before saving.");
      return;
    }
    setBusyId(row.id); setError("");
    try {
      await gradeTeacherPublicationSubmission(token, publicationId, row.id, {
        marks: rubric.length ? rubricScores.reduce((sum, score) => sum + Number(score.marks), 0) : draft.marks ?? row.marks,
        feedback: draft.feedback ?? row.feedback,
        ...(rubric.length ? { rubricScores: rubricScores.map((score) => ({ ...score, marks: Number(score.marks) })) } : {}),
      });
      setData(await fetchTeacherPublicationDetail(token, publicationId));
      setDrafts((current) => { const next = { ...current }; delete next[row.id]; return next; });
    } catch (failure) { setError(failure.message || "Marks could not be saved."); }
    finally { setBusyId(""); }
  }

  if (error && !data) return <DataState kind="error">{error}</DataState>;
  if (!data) return <DataState kind="loading">Loading assignment details…</DataState>;
  const assignment = data.publication;
  const rubric = assignment.rubric || [];
  return <div className="space-y-4">
    <PageHeader title={assignment.title} context={`${assignment.type === "notice" ? "Notice" : "Assignment"} · ${assignment.maxMarks} marks`} actions={<Button type="button" variant="outline" onClick={onBack}>Back</Button>} />
    <Panel title="Assignment details" description={`${assignment.audienceLabel || assignment.audienceType} · published ${assignment.publicationDate}${assignment.dueDate ? ` · due ${assignment.dueDate}` : ""}`}>
      <div className="space-y-2 p-4"><p className="whitespace-pre-wrap">{assignment.body}</p><p className="text-sm text-muted-foreground">Maximum marks: {assignment.maxMarks}</p>
        {rubric.length > 0 && <ol className="grid gap-2 sm:grid-cols-2">{rubric.map((criterion) => <li key={criterion.id} className="rounded-lg border border-border p-3"><p className="font-semibold">{criterion.title} <span className="font-normal text-muted-foreground">· {criterion.maxMarks} marks</span></p>{criterion.description && <p className="mt-1 text-sm text-muted-foreground">{criterion.description}</p>}</li>)}</ol>}
      </div>
    </Panel>
    {error && <DataState kind="error">{error}</DataState>}
    <Panel title={`Student submissions (${data.students.length})`} description={`Students without an upload remain ungraded. ${rubric.length ? "Criterion scores and feedback appear to students once grading is saved." : "Marks are visible to the student after saving."}`}>
      <div className="overflow-x-auto"><WorkspaceTable columns={[{ label: "Student" }, { label: "Submission" }, { label: rubric.length ? "Rubric scores" : "Marks" }, { label: "Overall feedback" }, { label: "Action" }]}>{data.students.map((row) => {
        const draft = drafts[row.id] || {};
        const rowScores = draft.rubricScores || row.rubricScores || [];
        return <tr key={row.studentId}>
          <td><p className="font-semibold">{row.studentName}</p><p className="text-xs text-muted-foreground">{row.admissionNumber}</p></td>
          <td>{row.submitted ? <div className="space-y-1"><p>{row.fileName}</p><Button size="sm" variant="outline" disabled={busyId === row.id} onClick={() => downloadTeacherPublicationSubmission(token, publicationId, row.id, row.fileName)}>Download</Button></div> : <span className="text-muted-foreground">Not uploaded</span>}</td>
          <td>{!row.submitted ? "—" : rubric.length ? <div className="min-w-64 space-y-2">{rubric.map((criterion) => {
            const score = rowScores.find((item) => item.criterionId === criterion.id) || { criterionId: criterion.id, marks: "", feedback: "" };
            return <div key={criterion.id} className="rounded-md border border-border p-2">
              <label className="flex items-center justify-between gap-2 text-xs font-semibold">{criterion.title}<span className="flex items-center gap-1"><input aria-label={`${row.studentName}: ${criterion.title} marks`} type="number" min="0" max={criterion.maxMarks} step="1" value={score.marks ?? ""} onChange={(event) => setCriterionScore(row, criterion, { marks: event.target.value === "" ? "" : Number(event.target.value) })} className="h-8 w-16 rounded border bg-background px-2 text-sm" /> / {criterion.maxMarks}</span></label>
              {criterion.description && <p className="mt-1 text-xs text-muted-foreground">{criterion.description}</p>}
              <textarea aria-label={`${row.studentName}: ${criterion.title} feedback`} rows="2" maxLength="1000" placeholder="Feedback for this criterion" value={score.feedback || ""} onChange={(event) => setCriterionScore(row, criterion, { feedback: event.target.value })} className="mt-2 w-full rounded border bg-background p-2 text-sm" />
            </div>;
          })}<p className="text-right text-sm font-semibold">Total: {rowScores.reduce((sum, score) => sum + Number(score.marks || 0), 0)} / {assignment.maxMarks}</p></div> : <input aria-label={`Marks for ${row.studentName}`} type="number" min="0" max={assignment.maxMarks} step="1" value={draft.marks ?? row.marks ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [row.id]: { ...current[row.id], marks: event.target.value === "" ? "" : Number(event.target.value) } }))} className="h-10 w-24 rounded border bg-background px-2" />}</td>
          <td>{row.submitted ? <textarea aria-label={`Overall feedback for ${row.studentName}`} rows="2" maxLength="2000" value={draft.feedback ?? row.feedback ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [row.id]: { ...current[row.id], feedback: event.target.value } }))} className="min-w-48 rounded border bg-background p-2" /> : "—"}</td>
          <td>{row.submitted && <Button size="sm" disabled={busyId === row.id} onClick={() => grade(row)}>{busyId === row.id ? "Saving…" : "Save marks"}</Button>}</td>
        </tr>;
      })}</WorkspaceTable></div>
    </Panel>
  </div>;
}
