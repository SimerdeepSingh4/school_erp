import { useEffect, useState } from "react";
import { Megaphone, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

const PRIORITY_TONE = { normal: "muted", important: "warning", urgent: "error" };
const AUDIENCE_LABELS = {
  all: "Everyone",
  staff: "All staff",
  teachers: "Teachers only",
  students: "Students only",
  parents: "Parents only",
  class: "Specific class",
};

export function AnnouncementsPage({ token, canPublish }) {
  const [items, setItems] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [form, setForm] = useState({
    title: "",
    body: "",
    audience: "all",
    classId: "",
    priority: "normal",
    expiresOn: "",
  });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiRequest("/api/v1/operations/announcements", { token, signal: controller.signal }),
      canPublish
        ? apiRequest("/api/v1/operations/lookup", { token, signal: controller.signal }).catch(() => ({ classes: [] }))
        : Promise.resolve({ classes: [] }),
    ])
      .then(([annRes, lookupRes]) => {
        if (!controller.signal.aborted) {
          setItems(annRes.announcements ?? []);
          setClasses(lookupRes.classes ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load announcements.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, canPublish]);

  async function handlePublish(event) {
    event.preventDefault();
    setBusyId("create");
    setError("");
    setNotice("");
    try {
      const res = await apiRequest("/api/v1/operations/announcements", {
        method: "POST",
        token,
        body: JSON.stringify(form),
      });
      setItems((prev) => [res.announcement, ...prev]);
      setForm({ title: "", body: "", audience: "all", classId: "", priority: "normal", expiresOn: "" });
      setShowForm(false);
      setNotice("Announcement broadcast published.");
    } catch (err) {
      setError(err.message || "Could not publish announcement.");
    } finally {
      setBusyId("");
    }
  }

  async function handleDelete(id) {
    setBusyId(id);
    setError("");
    try {
      await apiRequest(`/api/v1/operations/announcements/${encodeURIComponent(id)}`, {
        method: "DELETE",
        token,
      });
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err.message || "Could not delete announcement.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Announcements & broadcasts"
        context={canPublish ? "Publish targeted notices to staff, teachers, parents, students, or specific classes" : "School-wide announcements"}
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}

      <Panel
        title="Published broadcasts"
        action={
          canPublish && (
            <Button type="button" size="sm" onClick={() => setShowForm((v) => !v)}>
              <Plus size={14} /> {showForm ? "Close" : "New announcement"}
            </Button>
          )
        }
      >
        {showForm && canPublish && (
          <form onSubmit={handlePublish} className="grid gap-3 border-b border-border bg-muted/20 p-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
              Title *
              <input required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="h-10 rounded-md border bg-background px-3 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
              Message *
              <textarea required rows={3} maxLength={2000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="rounded-md border bg-background px-3 py-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Target audience
              <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value, classId: "" })} className="h-10 rounded-md border bg-background px-2 font-normal">
                {Object.entries(AUDIENCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Priority
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="h-10 rounded-md border bg-background px-2 font-normal">
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>
            {form.audience === "class" && (
              <label className="grid gap-1 text-sm font-semibold">
                Target class *
                <select required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="h-10 rounded-md border bg-background px-2 font-normal">
                  <option value="">Select class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
            <label className="grid gap-1 text-sm font-semibold">
              Expires on (optional)
              <input type="date" value={form.expiresOn} onChange={(e) => setForm({ ...form, expiresOn: e.target.value })} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={busyId === "create"}>
                {busyId === "create" ? "Publishing…" : "Publish broadcast"}
              </Button>
            </div>
          </form>
        )}

        {loading ? (
          <DataState kind="loading">Loading announcements…</DataState>
        ) : !items.length ? (
          <DataState>No announcements published yet.</DataState>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <li key={item.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <Megaphone size={17} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                      <h3 className="font-semibold">{item.title}</h3>
                      <p className="text-xs text-muted-foreground">
                        {item.publishedByName} · {new Date(item.publishedAt).toLocaleString()} · Audience:{" "}
                        <strong>{item.audience === "class" && item.className ? item.className : AUDIENCE_LABELS[item.audience] || item.audience}</strong>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill tone={PRIORITY_TONE[item.priority] ?? "muted"}>{item.priority}</StatusPill>
                    {canPublish && (
                      <Button type="button" size="sm" variant="outline" disabled={busyId === item.id} onClick={() => handleDelete(item.id)}>
                        <Trash2 size={13} />
                      </Button>
                    )}
                  </div>
                </div>
                <p className="whitespace-pre-line pl-7 text-sm text-foreground/90">{item.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
