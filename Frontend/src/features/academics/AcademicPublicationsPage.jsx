import { useEffect, useMemo, useState } from "react";
import {
  fetchStudentPublications,
  fetchTeacherPublicationHistory,
  fetchTeacherPublications,
  fetchTeacherRubricTemplates,
  createTeacherRubricTemplate,
  updateTeacherRubricTemplate,
  deleteTeacherRubricTemplate,
  publishTeacherPublication,
  saveTeacherPublicationDraft,
  unpublishTeacherPublication,
  deleteTeacherPublication,
  uploadTeacherPublicationAttachment,
  downloadStudentPublicationAttachment,
  uploadStudentPublicationSubmission,
  downloadStudentPublicationSubmission,
} from "@/api/academics.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { AcademicPublicationDetail } from "./AcademicPublicationDetail.jsx";
import { StudentPublicationTables } from "./StudentPublicationTables.jsx";

function schoolToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function AcademicPublicationsPage({ token, teacher, session, assignments = [], contentType = "" }) {
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [historyLoadedKey, setHistoryLoadedKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [historyId, setHistoryId] = useState("");
  const [detailId, setDetailId] = useState("");
  const [submissionBusy, setSubmissionBusy] = useState("");
  const [rubricTemplates, setRubricTemplates] = useState([]);
  const [rubricTemplateId, setRubricTemplateId] = useState("");
  const [rubricTemplateName, setRubricTemplateName] = useState("");
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState({ type: contentType || "assignment", audienceType: "section", academicSessionId: session?.id ?? "", classId: "", sectionId: "", subjectId: "", title: "", body: "", publicationDate: schoolToday(), dueDate: "", maxMarks: 10, rubric: [], attachment: null });

  const options = useMemo(() => assignments.filter((item) => item.isActive && item.academicSessionId === (form.academicSessionId || session?.id)).map((item) => ({
    ...item,
    key: form.audienceType === "class"
      ? `${item.academicSessionId}:${item.classId}`
      : form.audienceType === "section"
        ? `${item.academicSessionId}:${item.classId}:${item.sectionId}:section`
        : `${item.academicSessionId}:${item.classId}:${item.sectionId}:${item.subjectId}`,
  })), [assignments, form.academicSessionId, form.audienceType, session?.id]);
  const availableTargets = form.audienceType === "class"
    ? Array.from(new Map(options.filter((item) => !item.subjectId).map((item) => [`${item.academicSessionId}:${item.classId}`, item])).values())
    : options.filter((item) => form.audienceType === "section" ? !item.subjectId : Boolean(item.subjectId));

  const requestKey = `${teacher ? "teacher" : "student"}:${token}:${filter}:${contentType}:${attempt}`;
  const loading = loadedKey !== requestKey;
  const historyRequestKey = `${historyId}:${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    const load = teacher
      ? fetchTeacherPublications(token, controller.signal)
      : fetchStudentPublications(token, filter || undefined, controller.signal);
    load.then((result) => {
      if (!controller.signal.aborted) { const filtered = contentType ? result.items.filter((item) => item.type === contentType || (contentType === "assignment" && item.type === "homework")) : result.items; setItems((current) => filtered.map((item) => item.submission || !current.find((old) => old.id === item.id)?.submission ? item : { ...item, submission: current.find((old) => old.id === item.id).submission })); setError(""); }
    }).catch((failure) => {
      if (!controller.signal.aborted) { setError(failure.message || "Academic content could not be loaded."); setItems([]); }
    }).finally(() => {
      if (!controller.signal.aborted) setLoadedKey(requestKey);
    });
    return () => controller.abort();
  }, [token, teacher, filter, contentType, requestKey]);

  useEffect(() => {
    if (!teacher) return undefined;
    const controller = new AbortController();
    fetchTeacherRubricTemplates(token, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setRubricTemplates(result.items || []); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message || "Rubric templates could not be loaded."); });
    return () => controller.abort();
  }, [token, teacher]);

  useEffect(() => {
    if (teacher) return undefined;
    const refresh = () => setAttempt((value) => value + 1);
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [teacher]);

  useEffect(() => {
    if (!teacher || !historyId) return undefined;
    const controller = new AbortController();
    fetchTeacherPublicationHistory(token, historyId, controller.signal)
      .then((result) => { if (!controller.signal.aborted) { setHistory(result.history); setHistoryLoadedKey(historyRequestKey); } })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setHistory([]);
          setHistoryLoadedKey(historyRequestKey);
          setError(failure.message || "Publication history could not be loaded.");
        }
      });
    return () => controller.abort();
  }, [token, teacher, historyId, historyRequestKey]);

  function changeAudienceType(audienceType) {
    setForm((current) => ({ ...current, audienceType, classId: "", sectionId: "", subjectId: "" }));
  }

  function selectTarget(key) {
    const target = availableTargets.find((item) => item.key === key);
    setForm((current) => ({ ...current, classId: target?.classId ?? "", sectionId: current.audienceType === "class" ? "" : target?.sectionId ?? "", subjectId: current.audienceType === "subject" ? target?.subjectId ?? "" : "" }));
  }

  async function saveDraft(event) {
    event.preventDefault();
    if (!form.academicSessionId || !form.classId || (form.audienceType !== "class" && !form.sectionId) || (form.audienceType === "subject" && !form.subjectId)) {
      setError("Choose an assigned target before saving the draft.");
      return;
    }
    if (!form.title.trim() || !form.body.trim()) {
      setError("Enter a title and instructions or notice before saving the draft.");
      return;
    }
    const rubricTotal = (form.rubric || []).reduce((sum, criterion) => sum + Number(criterion.maxMarks || 0), 0);
    if (form.rubric?.length && rubricTotal !== Number(form.maxMarks)) {
      setError(`Rubric criteria total ${rubricTotal} marks, but the assignment is worth ${form.maxMarks}.`);
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      await saveTeacherPublicationDraft(token, { ...form, dueDate: form.dueDate || null }, selectedId || undefined);
      setMessage("Draft saved."); setSelectedId(""); setHistoryId("");
      setForm((current) => ({ ...current, title: "", body: "", dueDate: "", rubric: [], attachment: null }));
      setRubricTemplateId(""); setRubricTemplateName("");
      setAttempt((value) => value + 1);
    } catch (failure) { setError(failure.message || "Draft could not be saved."); }
    finally { setBusy(false); }
  }

  async function uploadAttachment(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!form.classId || (form.audienceType !== "class" && !form.sectionId) || (form.audienceType === "subject" && !form.subjectId)) {
      setError("Choose an assigned target before uploading an attachment.");
      return;
    }
    setAttachmentBusy(true); setError(""); setMessage("");
    try {
      const result = await uploadTeacherPublicationAttachment(token, form, file);
      setForm((current) => ({ ...current, attachment: result.attachment }));
      setMessage(`${file.name} uploaded and will be included with the draft.`);
    } catch (failure) { setError(failure.message || "Attachment could not be uploaded."); }
    finally { setAttachmentBusy(false); }
  }

  async function uploadSubmission(event, item) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setSubmissionBusy(item.id); setError(""); setMessage("");
    try {
      const result = await uploadStudentPublicationSubmission(token, item.id, file);
      setItems((current) => current.map((publication) => publication.id === item.id ? { ...publication, submission: result.submission } : publication));
      setMessage("Completed assignment uploaded.");
    } catch (failure) { setError(failure.message || "Completed assignment could not be uploaded."); }
    finally { setSubmissionBusy(""); }
  }

  async function publish(id) {
    setBusy(true); setError(""); setMessage("");
    try {
      await publishTeacherPublication(token, id);
      setMessage("Published to the selected academic audience."); setSelectedId(""); setHistoryId(""); setAttempt((value) => value + 1);
    } catch (failure) { setError(failure.message || "Publication failed. The draft is still available."); }
    finally { setBusy(false); }
  }

  async function unpublish(id) {
    if (!window.confirm("Unpublish this item? Students will no longer see it, and it will return to your private drafts.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await unpublishTeacherPublication(token, id);
      setMessage("Publication unpublished and returned to drafts."); setAttempt((value) => value + 1);
    } catch (failure) { setError(failure.message || "Publication could not be unpublished."); }
    finally { setBusy(false); }
  }

  async function removePublication(id) {
    if (!window.confirm("Delete this homework or notice permanently?")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await deleteTeacherPublication(token, id);
      setMessage("Academic content deleted."); setSelectedId(""); setHistoryId(""); setAttempt((value) => value + 1);
    } catch (failure) { setError(failure.message || "Academic content could not be deleted."); }
    finally { setBusy(false); }
  }

  function edit(item) {
    setSelectedId(item.id);
    setForm({ type: item.type, audienceType: item.audienceType, academicSessionId: item.academicSessionId, classId: item.classId, sectionId: item.sectionId || "", subjectId: item.subjectId || "", title: item.title, body: item.body, publicationDate: item.publicationDate, dueDate: item.dueDate || "", maxMarks: item.maxMarks ?? 10, rubric: item.rubric || [], attachment: item.attachment || null });
    setRubricTemplateId(""); setRubricTemplateName("");
  }

  function applyRubricTemplate(id) {
    const template = rubricTemplates.find((item) => item.id === id);
    setRubricTemplateId(id);
    setRubricTemplateName(template?.name || "");
    if (template) setForm((current) => ({ ...current, rubric: template.criteria.map((criterion) => ({ ...criterion })), maxMarks: template.maxMarks }));
  }

  async function saveRubricTemplate() {
    const criteria = form.rubric || [];
    const maxMarks = criteria.reduce((sum, criterion) => sum + Number(criterion.maxMarks || 0), 0);
    if (!rubricTemplateName.trim() || !criteria.length || criteria.some((criterion) => !criterion.title.trim() || Number(criterion.maxMarks) < 1)) {
      setError("Enter a template name and complete every rubric criterion before saving."); return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      const payload = { name: rubricTemplateName.trim(), criteria, maxMarks };
      const result = rubricTemplateId
        ? await updateTeacherRubricTemplate(token, rubricTemplateId, payload)
        : await createTeacherRubricTemplate(token, payload);
      const template = result.item;
      setRubricTemplates((current) => [template, ...current.filter((item) => item.id !== template.id)]);
      setRubricTemplateId(template.id); setMessage("Rubric template saved.");
    } catch (failure) { setError(failure.message || "Rubric template could not be saved."); }
    finally { setBusy(false); }
  }

  async function removeRubricTemplate() {
    if (!rubricTemplateId) return;
    setBusy(true); setError("");
    try {
      await deleteTeacherRubricTemplate(token, rubricTemplateId);
      setRubricTemplates((current) => current.filter((item) => item.id !== rubricTemplateId));
      setRubricTemplateId(""); setRubricTemplateName(""); setMessage("Rubric template deleted.");
    } catch (failure) { setError(failure.message || "Rubric template could not be deleted."); }
    finally { setBusy(false); }
  }

  const targetKey = form.audienceType === "subject"
      ? `${form.academicSessionId}:${form.classId}:${form.sectionId}:${form.subjectId}`
    : form.audienceType === "section"
      ? `${form.academicSessionId}:${form.classId}:${form.sectionId}:section`
      : `${form.academicSessionId}:${form.classId}`;

  if (teacher && detailId) return <AcademicPublicationDetail token={token} publicationId={detailId} onBack={() => setDetailId("")} />;

  return <div className="space-y-4">
    <PageHeader title={teacher ? (contentType === "notice" ? "Academic notices" : "Assignments") : (contentType === "notice" ? "Academic notices" : "Assignments")} context={teacher ? session?.name : "Published for your enrolments"} />
    {error && <DataState kind="error" onRetry={() => setAttempt((value) => value + 1)}>{error}</DataState>}
    {message && <DataState>{message}</DataState>}
    {teacher && <Panel title={selectedId ? "Edit draft" : "Create academic content"} description="Drafts stay private. Publishing rechecks your active assignment and records an immutable history entry.">
      <form onSubmit={saveDraft} className="grid gap-3 p-4 md:grid-cols-2">
        {!contentType && <label className="grid gap-1 text-sm font-medium">Content type<select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} className="h-11 rounded-md border border-input bg-background px-3"><option value="assignment">Assignment</option><option value="notice">Academic notice</option></select></label>}
        <label className="grid gap-1 text-sm font-medium">Audience<select value={form.audienceType} onChange={(event) => changeAudienceType(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="class">Assigned class</option><option value="section">Assigned section</option><option value="subject">Assigned subject</option></select></label>
        {assignments.some((item) => item.academicSessionId !== session?.id) && <label className="grid gap-1 text-sm font-medium">Academic session<select value={form.academicSessionId} onChange={(event) => setForm({ ...form, academicSessionId: event.target.value, classId: "", sectionId: "", subjectId: "" })} className="h-11 rounded-md border border-input bg-background px-3">{Array.from(new Map(assignments.filter((item) => item.isActive).map((item) => [item.academicSessionId, item.sessionName])).entries()).map(([id, name]) => <option key={id} value={id}>{name || `Session ${id}`}</option>)}</select></label>}
        <label className="grid gap-1 text-sm font-medium">Target<select required value={targetKey} onChange={(event) => selectTarget(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="">Choose assigned audience</option>{availableTargets.map((item) => <option key={item.key} value={item.key}>{item.className}{form.audienceType !== "class" ? ` · ${item.sectionName}` : ""}{form.audienceType === "subject" ? ` · ${item.subjectName}` : ""}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-medium">Publication date<input required type="date" value={form.publicationDate} onChange={(event) => setForm({ ...form, publicationDate: event.target.value })} className="h-11 rounded-md border border-input bg-background px-3" /></label>
        {(form.type === "assignment" || form.type === "homework") && <><label className="grid gap-1 text-sm font-medium">Due date<input type="date" min={form.publicationDate} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} className="h-11 rounded-md border border-input bg-background px-3" /></label><label className="grid gap-1 text-sm font-medium">Maximum marks<input required type="number" min="1" max="100000" step="1" value={form.maxMarks} onChange={(event) => setForm({ ...form, maxMarks: event.target.value === "" ? "" : Number(event.target.value) })} className="h-11 rounded-md border border-input bg-background px-3" /></label></>}
        {(form.type === "assignment" || form.type === "homework") && <section className="grid gap-3 rounded-xl border border-border bg-muted/30 p-3 md:col-span-2" aria-labelledby="assignment-rubric-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h3 id="assignment-rubric-heading" className="font-semibold">Grading rubric <span className="font-normal text-muted-foreground">(optional)</span></h3><p className="text-xs text-muted-foreground">Criterion points must add up to the assignment maximum. Students see criterion feedback after grading.</p></div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs font-medium">Reuse template<select value={rubricTemplateId} onChange={(event) => applyRubricTemplate(event.target.value)} className="h-9 min-w-44 rounded-md border border-input bg-background px-2"><option value="">Choose a template</option>{rubricTemplates.map((template) => <option key={template.id} value={template.id}>{template.name} ({template.maxMarks} marks)</option>)}</select></label>
              <Button type="button" size="sm" variant="outline" disabled={busy || form.rubric.length >= 20} onClick={() => setForm((current) => ({ ...current, rubric: [...(current.rubric || []), { id: `criterion-${Date.now()}-${current.rubric.length}`, title: "", description: "", maxMarks: 1 }] }))}>Add criterion</Button>
            </div>
          </div>
          {!!form.rubric?.length && <div className="grid gap-2">{form.rubric.map((criterion, index) => <div key={criterion.id || index} className="grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_7rem_auto]">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-medium">Criterion<input maxLength={100} value={criterion.title} onChange={(event) => setForm((current) => ({ ...current, rubric: current.rubric.map((row, rowIndex) => rowIndex === index ? { ...row, title: event.target.value } : row) }))} className="h-9 rounded-md border border-input bg-background px-2 text-sm" /></label>
              <label className="grid gap-1 text-xs font-medium">What earns these marks?<input maxLength={300} value={criterion.description || ""} onChange={(event) => setForm((current) => ({ ...current, rubric: current.rubric.map((row, rowIndex) => rowIndex === index ? { ...row, description: event.target.value } : row) }))} className="h-9 rounded-md border border-input bg-background px-2 text-sm" /></label>
            </div>
            <label className="grid gap-1 text-xs font-medium">Max marks<input type="number" min="1" max="100000" step="1" value={criterion.maxMarks} onChange={(event) => setForm((current) => ({ ...current, rubric: current.rubric.map((row, rowIndex) => rowIndex === index ? { ...row, maxMarks: event.target.value === "" ? "" : Number(event.target.value) } : row) }))} className="h-9 rounded-md border border-input bg-background px-2 text-sm" /></label>
            <Button type="button" size="sm" variant="outline" aria-label={`Remove criterion ${index + 1}`} onClick={() => setForm((current) => ({ ...current, rubric: current.rubric.filter((_, rowIndex) => rowIndex !== index) }))}>Remove</Button>
          </div>)}
          <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
            <label className="grid gap-1 text-xs font-medium">Template name<input maxLength={80} value={rubricTemplateName} onChange={(event) => setRubricTemplateName(event.target.value)} placeholder="e.g. Written response" className="h-9 min-w-48 rounded-md border border-input bg-background px-2 text-sm" /></label>
            <Button type="button" size="sm" variant="outline" disabled={busy || !form.rubric.length} onClick={saveRubricTemplate}>{rubricTemplateId ? "Update template" : "Save as template"}</Button>
            {rubricTemplateId && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={removeRubricTemplate}>Delete template</Button>}
            <span className={`ml-auto text-sm font-semibold tabular-nums ${form.rubric.reduce((sum, criterion) => sum + Number(criterion.maxMarks || 0), 0) === Number(form.maxMarks) ? "text-success" : "text-warning"}`}>Rubric total: {form.rubric.reduce((sum, criterion) => sum + Number(criterion.maxMarks || 0), 0)} / {form.maxMarks || 0}</span>
          </div></div>}
        </section>}
        <label className="grid gap-1 text-sm font-medium md:col-span-2">Title<input required maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="h-11 rounded-md border border-input bg-background px-3" /></label>
        <label className="grid gap-1 text-sm font-medium md:col-span-2">Instructions or notice<textarea required maxLength={10000} rows={5} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} className="rounded-md border border-input bg-background p-3" /></label>
        <div className="grid gap-1 text-sm font-medium md:col-span-2"><span>Attachment (optional)</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={uploadAttachment} disabled={attachmentBusy || busy} className="h-11 rounded-md border border-input bg-background px-3 py-2" />{attachmentBusy && <span className="text-xs text-muted-foreground">Uploading attachment…</span>}{form.attachment && <span className="text-xs text-muted-foreground">Attached: {form.attachment.fileName}</span>}</div>
        <div className="flex flex-wrap gap-2 md:col-span-2"><Button type="submit" disabled={busy || attachmentBusy || !form.publicationDate}>{busy ? "Saving…" : "Save draft"}</Button>{selectedId && <Button type="button" variant="outline" disabled={busy || attachmentBusy} onClick={() => { setSelectedId(""); setRubricTemplateId(""); setRubricTemplateName(""); setForm({ ...form, title: "", body: "", dueDate: "", rubric: [], attachment: null }); }}>Cancel edit</Button>}</div>
      </form>
    </Panel>}
    {!teacher && !contentType && <div className="flex justify-end"><label className="grid gap-1 text-sm">Show<select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="">All published content</option><option value="assignment">Assignments</option><option value="notice">Academic notices</option></select></label></div>}
    {teacher ? <Panel title="Your publications and drafts">
      {loading ? <DataState kind="loading">Loading academic content…</DataState> : items.length === 0 ? <DataState>{teacher ? "No drafts or publications yet." : "No published content is available for your current or historical enrolments."}</DataState> : <div className="overflow-x-auto"><WorkspaceTable columns={[{ label: "Type" }, { label: "Title" }, { label: "Audience" }, { label: "Date" }, ...(teacher ? [{ label: "Status" }, { label: "Actions" }] : [{ label: "Due" }, { label: "Resources" }, { label: "Your submission" }, { label: "Marks" }])]}>{items.map((item) => <tr key={item.id}><td className="capitalize">{item.type === "homework" ? "assignment" : item.type}</td><td><p className="font-semibold">{item.title}</p><p className="max-w-xl whitespace-pre-wrap text-muted-foreground">{item.body}</p></td><td>{item.audienceLabel || item.audienceType}</td><td>{item.publicationDate}</td>{teacher ? <><td className="capitalize">{item.status}</td><td><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => setDetailId(item.id)}>Details</Button>{item.status === "draft" && <><Button size="sm" variant="outline" disabled={busy} onClick={() => edit(item)}>Edit</Button><Button size="sm" disabled={busy} onClick={() => publish(item.id)}>Publish</Button></>}{item.status === "published" && <Button size="sm" variant="outline" disabled={busy} onClick={() => unpublish(item.id)}>Unpublish</Button>}<Button size="sm" variant="ghost" disabled={busy} onClick={() => setHistoryId(item.id)}>History</Button><Button size="sm" variant="destructive" disabled={busy} onClick={() => removePublication(item.id)}>Delete</Button></div></td></> : <><td>{item.dueDate || "—"}</td><td>{item.attachment && <Button size="sm" variant="outline" onClick={() => downloadStudentPublicationAttachment(token, item.id, item.attachment.fileName)}>Download</Button>}</td><td>{item.type === "assignment" || item.type === "homework" ? <div className="space-y-1">{item.submission?.submitted ? <><p className="text-xs text-muted-foreground">{item.submission.fileName}</p><Button size="sm" variant="outline" onClick={() => downloadStudentPublicationSubmission(token, item.id, item.submission.fileName)}>Download your upload</Button></> : <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={submissionBusy === item.id} onChange={(event) => uploadSubmission(event, item)} className="max-w-48 text-xs" />}</div> : "—"}</td><td>{item.submission?.marks !== null && item.submission?.marks !== undefined ? <div><p className="font-semibold">{item.submission.marks}/{item.maxMarks}</p>{item.submission.feedback && <p className="text-xs text-muted-foreground">{item.submission.feedback}</p>}</div> : item.submission?.submitted ? <span className="text-muted-foreground">Awaiting marks</span> : "—"}</td></>}</tr>)}</WorkspaceTable></div>}
    </Panel> : <StudentPublicationTables token={token} items={items} loading={loading} onUpload={uploadSubmission} submissionBusy={submissionBusy} />}
    {teacher && historyId && <Panel title="Publication history">{historyLoadedKey !== historyRequestKey ? <DataState kind="loading">Loading history…</DataState> : history.length ? <ol className="divide-y divide-border px-4">{history.map((event) => <li key={event.version} className="py-3"><p className="font-semibold capitalize">{event.eventType.replace("_", " ")} · version {event.version}</p><p className="text-sm text-muted-foreground">{event.actorName} · {new Date(event.occurredAt).toLocaleString()}</p></li>)}</ol> : <DataState>No history entries.</DataState>}</Panel>}
  </div>;
}
