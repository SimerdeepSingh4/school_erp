import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { downloadStudentPublicationAttachment, downloadStudentPublicationSubmission } from "@/api/academics.api.js";

function StudentGrade({ item }) {
  const submission = item.submission;
  if (submission?.marks === null || submission?.marks === undefined) return submission?.submitted ? <span className="text-muted-foreground">Awaiting marks</span> : "—";
  const scores = submission.gradedAt ? submission.rubricScores || [] : [];
  const criteria = item.rubric || [];
  return <div className="space-y-1">
    <p className="font-semibold">{submission.marks}/{item.maxMarks}</p>
    {submission.feedback && <p className="text-xs text-muted-foreground">{submission.feedback}</p>}
    {scores.length > 0 && <details className="pt-1 text-xs">
      <summary className="cursor-pointer font-semibold text-primary">View rubric feedback</summary>
      <ul className="mt-2 space-y-2">
        {scores.map((score) => {
          const criterion = criteria.find((itemCriterion) => itemCriterion.id === score.criterionId);
          if (!criterion) return null;
          return <li key={score.criterionId} className="rounded-md border border-border p-2">
            <p className="font-semibold">{criterion.title}: {score.marks}/{criterion.maxMarks}</p>
            {criterion.description && <p className="text-muted-foreground">{criterion.description}</p>}
            {score.feedback && <p className="mt-1">{score.feedback}</p>}
          </li>;
        })}
      </ul>
    </details>}
  </div>;
}

export function StudentPublicationTables({ token, items, loading, onUpload, submissionBusy }) {
  const assignments = items.filter((item) => ["assignment", "homework"].includes(item.type));
  const notices = items.filter((item) => item.type === "notice");
  if (loading) return <Panel><DataState kind="loading">Loading academic content…</DataState></Panel>;
  if (!items.length) return <Panel><DataState>No published content is available for your current or historical enrolments.</DataState></Panel>;
  const resource = (item) => item.attachment && <Button size="sm" variant="outline" onClick={() => downloadStudentPublicationAttachment(token, item.id, item.attachment.fileName)}>Download</Button>;
  return <div className="space-y-4">
    {assignments.length > 0 && <Panel title="Assignments"><div className="overflow-x-auto"><WorkspaceTable columns={[{ label: "Type" }, { label: "Title" }, { label: "Audience" }, { label: "Date" }, { label: "Due" }, { label: "Resources" }, { label: "Your submission" }, { label: "Marks" }]}>{assignments.map((item) => <tr key={item.id}><td className="capitalize">Assignment</td><td><p className="font-semibold">{item.title}</p><p className="max-w-xl whitespace-pre-wrap text-muted-foreground">{item.body}</p></td><td>{item.audienceLabel || item.audienceType}</td><td>{item.publicationDate}</td><td>{item.dueDate || "—"}</td><td>{resource(item)}</td><td>{item.submission?.submitted ? <div className="space-y-1"><p className="text-xs text-muted-foreground">{item.submission.fileName}</p><Button size="sm" variant="outline" onClick={() => downloadStudentPublicationSubmission(token, item.id, item.submission.fileName)}>Download your upload</Button></div> : <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={submissionBusy === item.id} onChange={(event) => onUpload(event, item)} className="max-w-48 text-xs" />}</td><td><StudentGrade item={item} /></td></tr>)}</WorkspaceTable></div></Panel>}
    {notices.length > 0 && <Panel title="Academic notices"><div className="overflow-x-auto"><WorkspaceTable columns={[{ label: "Type" }, { label: "Title" }, { label: "Audience" }, { label: "Date" }, { label: "Resources" }]}>{notices.map((item) => <tr key={item.id}><td>Notice</td><td><p className="font-semibold">{item.title}</p><p className="max-w-xl whitespace-pre-wrap text-muted-foreground">{item.body}</p></td><td>{item.audienceLabel || item.audienceType}</td><td>{item.publicationDate}</td><td>{resource(item)}</td></tr>)}</WorkspaceTable></div></Panel>}
  </div>;
}
