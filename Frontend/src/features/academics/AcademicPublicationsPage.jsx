import { useEffect, useMemo, useState } from "react";
import {
  fetchStudentPublications,
  fetchTeacherPublicationHistory,
  fetchTeacherPublications,
  publishTeacherPublication,
  saveTeacherPublicationDraft,
} from "@/api/academics.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

function schoolToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function AcademicPublicationsPage({ token, teacher, session, assignments = [] }) {
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [historyLoadedKey, setHistoryLoadedKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [historyId, setHistoryId] = useState("");
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState({ type: "homework", audienceType: "section", academicSessionId: session?.id ?? "", classId: "", sectionId: "", subjectId: "", title: "", body: "", publicationDate: schoolToday(), dueDate: "" });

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

  const requestKey = `${teacher ? "teacher" : "student"}:${token}:${filter}:${attempt}`;
  const loading = loadedKey !== requestKey;
  const historyRequestKey = `${historyId}:${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    const load = teacher
      ? fetchTeacherPublications(token, controller.signal)
      : fetchStudentPublications(token, filter || undefined, controller.signal);
    load.then((result) => {
      if (!controller.signal.aborted) { setItems(result.items); setError(""); }
    }).catch((failure) => {
      if (!controller.signal.aborted) { setError(failure.message || "Academic content could not be loaded."); setItems([]); }
    }).finally(() => {
      if (!controller.signal.aborted) setLoadedKey(requestKey);
    });
    return () => controller.abort();
  }, [token, teacher, filter, requestKey]);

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
    setBusy(true); setError(""); setMessage("");
    try {
      await saveTeacherPublicationDraft(token, { ...form, dueDate: form.dueDate || null }, selectedId || undefined);
      setMessage("Draft saved."); setSelectedId(""); setHistoryId("");
      setForm((current) => ({ ...current, title: "", body: "", dueDate: "" }));
      setAttempt((value) => value + 1);
    } catch (failure) { setError(failure.message || "Draft could not be saved."); }
    finally { setBusy(false); }
  }

  async function publish(id) {
    setBusy(true); setError(""); setMessage("");
    try {
      await publishTeacherPublication(token, id);
      setMessage("Published to the selected academic audience."); setSelectedId(""); setHistoryId(""); setAttempt((value) => value + 1);
    } catch (failure) { setError(failure.message || "Publication failed. The draft is still available."); }
    finally { setBusy(false); }
  }

  function edit(item) {
    setSelectedId(item.id);
    setForm({ type: item.type, audienceType: item.audienceType, academicSessionId: item.academicSessionId, classId: item.classId, sectionId: item.sectionId || "", subjectId: item.subjectId || "", title: item.title, body: item.body, publicationDate: item.publicationDate, dueDate: item.dueDate || "" });
  }

  const targetKey = form.audienceType === "subject"
      ? `${form.academicSessionId}:${form.classId}:${form.sectionId}:${form.subjectId}`
    : form.audienceType === "section"
      ? `${form.academicSessionId}:${form.classId}:${form.sectionId}:section`
      : `${form.academicSessionId}:${form.classId}`;

  return <div className="space-y-4">
    <PageHeader title={teacher ? "Homework and academic notices" : "My academic content"} context={teacher ? session?.name : "Published for your enrolments"} />
    {error && <DataState kind="error" onRetry={() => setAttempt((value) => value + 1)}>{error}</DataState>}
    {message && <DataState>{message}</DataState>}
    {teacher && <Panel title={selectedId ? "Edit draft" : "Create academic content"} description="Drafts stay private. Publishing rechecks your active assignment and records an immutable history entry.">
      <form onSubmit={saveDraft} className="grid gap-3 p-4 md:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">Content type<select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} className="h-11 rounded-md border border-input bg-background px-3"><option value="homework">Homework</option><option value="notice">Academic notice</option></select></label>
        <label className="grid gap-1 text-sm font-medium">Audience<select value={form.audienceType} onChange={(event) => changeAudienceType(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="class">Assigned class</option><option value="section">Assigned section</option><option value="subject">Assigned subject</option></select></label>
        {assignments.some((item) => item.academicSessionId !== session?.id) && <label className="grid gap-1 text-sm font-medium">Academic session<select value={form.academicSessionId} onChange={(event) => setForm({ ...form, academicSessionId: event.target.value, classId: "", sectionId: "", subjectId: "" })} className="h-11 rounded-md border border-input bg-background px-3">{Array.from(new Map(assignments.filter((item) => item.isActive).map((item) => [item.academicSessionId, item.sessionName])).entries()).map(([id, name]) => <option key={id} value={id}>{name || `Session ${id}`}</option>)}</select></label>}
        <label className="grid gap-1 text-sm font-medium">Target<select required value={targetKey} onChange={(event) => selectTarget(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="">Choose assigned audience</option>{availableTargets.map((item) => <option key={item.key} value={item.key}>{item.className}{form.audienceType !== "class" ? ` · ${item.sectionName}` : ""}{form.audienceType === "subject" ? ` · ${item.subjectName}` : ""}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-medium">Publication date<input required type="date" value={form.publicationDate} onChange={(event) => setForm({ ...form, publicationDate: event.target.value })} className="h-11 rounded-md border border-input bg-background px-3" /></label>
        {form.type === "homework" && <label className="grid gap-1 text-sm font-medium">Due date<input type="date" min={form.publicationDate} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} className="h-11 rounded-md border border-input bg-background px-3" /></label>}
        <label className="grid gap-1 text-sm font-medium md:col-span-2">Title<input required maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="h-11 rounded-md border border-input bg-background px-3" /></label>
        <label className="grid gap-1 text-sm font-medium md:col-span-2">Instructions or notice<textarea required maxLength={10000} rows={5} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} className="rounded-md border border-input bg-background p-3" /></label>
        <div className="flex flex-wrap gap-2 md:col-span-2"><Button disabled={busy || !form.classId || !form.publicationDate}>{busy ? "Saving…" : "Save draft"}</Button>{selectedId && <Button type="button" variant="outline" disabled={busy} onClick={() => { setSelectedId(""); setForm({ ...form, title: "", body: "", dueDate: "" }); }}>Cancel edit</Button>}</div>
      </form>
    </Panel>}
    {!teacher && <div className="flex justify-end"><label className="grid gap-1 text-sm">Show<select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="">All published content</option><option value="homework">Homework</option><option value="notice">Academic notices</option></select></label></div>}
    <Panel title={teacher ? "Your publications and drafts" : "Published homework and notices"}>
      {loading ? <DataState kind="loading">Loading academic content…</DataState> : items.length === 0 ? <DataState>{teacher ? "No drafts or publications yet." : "No published content is available for your current or historical enrolments."}</DataState> : <div className="overflow-x-auto"><WorkspaceTable columns={[{ label: "Type" }, { label: "Title" }, { label: "Audience" }, { label: "Date" }, ...(teacher ? [{ label: "Status" }, { label: "Actions" }] : [{ label: "Due" }])]}>{items.map((item) => <tr key={item.id}><td className="capitalize">{item.type}</td><td><p className="font-semibold">{item.title}</p><p className="max-w-xl whitespace-pre-wrap text-muted-foreground">{item.body}</p></td><td>{item.audienceLabel || item.audienceType}</td><td>{item.publicationDate}</td>{teacher ? <><td className="capitalize">{item.status}</td><td><div className="flex flex-wrap gap-2">{item.status === "draft" && <><Button size="sm" variant="outline" disabled={busy} onClick={() => edit(item)}>Edit</Button><Button size="sm" disabled={busy} onClick={() => publish(item.id)}>Publish</Button></>}<Button size="sm" variant="ghost" disabled={busy} onClick={() => setHistoryId(item.id)}>History</Button></div></td></> : <td>{item.dueDate || "—"}</td>}</tr>)}</WorkspaceTable></div>}
    </Panel>
    {teacher && historyId && <Panel title="Publication history">{historyLoadedKey !== historyRequestKey ? <DataState kind="loading">Loading history…</DataState> : history.length ? <ol className="divide-y divide-border px-4">{history.map((event) => <li key={event.version} className="py-3"><p className="font-semibold capitalize">{event.eventType.replace("_", " ")} · version {event.version}</p><p className="text-sm text-muted-foreground">{event.actorName} · {new Date(event.occurredAt).toLocaleString()}</p></li>)}</ol> : <DataState>No history entries.</DataState>}</Panel>}
  </div>;
}
