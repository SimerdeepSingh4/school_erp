import { useEffect, useState } from "react";
import { AlertTriangle, Megaphone, Plus, Trash2, Users } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, KpiTile, Panel, StatusPill } from "@/components/ui/workspace.jsx";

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

  const urgentCount = items.filter((item) => item.priority === "urgent" || item.priority === "important").length;
  const audienceCount = new Set(items.map((item) => item.audience).filter(Boolean)).size;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Announcements & broadcasts"
        context={canPublish ? "Publish targeted notices to staff, teachers, parents, students, or specific classes" : "School-wide announcements"}
        actions={
          canPublish && (
            <Button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="h-9.5 gap-1.5 rounded-full bg-[#08A66C] px-4 text-[0.84rem] font-bold text-white shadow-xs hover:bg-[#068A59]"
            >
              <Plus size={15} aria-hidden="true" />
              {showForm ? "Close form" : "New announcement"}
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiTile
          label="Total Broadcasts"
          value={items.length}
          detail="Published school notices"
          icon={Megaphone}
          tone="coral"
        />
        <KpiTile
          label="Important / Urgent"
          value={urgentCount}
          detail="High-priority alerts"
          icon={AlertTriangle}
          tone="amber"
        />
        <KpiTile
          label="Active Audiences"
          value={audienceCount}
          detail="Groups reached"
          icon={Users}
          tone="emerald"
        />
      </div>

      {error && <DataState kind="error">{error}</DataState>}
      {notice && (
        <p role="status" className="rounded-xl border border-[#08A66C]/30 bg-[#E6F8F1] px-4 py-3 text-sm font-semibold text-[#066945]">
          {notice}
        </p>
      )}

      <Panel
        accent="blue"
        title="Published broadcasts"
        description="Official notices shared with your campus."
        action={
          canPublish && (
            <Button type="button" size="sm" variant="outline" onClick={() => setShowForm((v) => !v)}>
              <Plus size={14} /> {showForm ? "Close" : "Compose"}
            </Button>
          )
        }
      >
        {showForm && canPublish && (
          <form onSubmit={handlePublish} className="grid gap-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase sm:col-span-2">
              Title *
              <input required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="h-10 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal normal-case text-[#15264B] outline-none focus:border-[#1769E8] focus:ring-3 focus:ring-[#1769E8]/15" />
            </label>
            <label className="grid gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase sm:col-span-2">
              Message *
              <textarea required rows={3} maxLength={2000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-normal normal-case text-[#15264B] outline-none focus:border-[#1769E8] focus:ring-3 focus:ring-[#1769E8]/15" />
            </label>
            <label className="grid gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase">
              Target audience
              <SelectField size="compact" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value, classId: "" })} className="h-10 normal-case">
                {Object.entries(AUDIENCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </SelectField>
            </label>
            <label className="grid gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase">
              Priority
              <SelectField size="compact" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="h-10 normal-case">
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </SelectField>
            </label>
            {form.audience === "class" && (
              <label className="grid gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase">
                Target class *
                <SelectField size="compact" required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="h-10 normal-case">
                  <option value="">Select class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </SelectField>
              </label>
            )}
            <label className="grid gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase">
              Expires on (optional)
              <input type="date" value={form.expiresOn} onChange={(e) => setForm({ ...form, expiresOn: e.target.value })} className="h-10 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal normal-case text-[#15264B] outline-none focus:border-[#1769E8] focus:ring-3 focus:ring-[#1769E8]/15" />
            </label>
            <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={busyId === "create"} className="bg-[#08A66C] hover:bg-[#068A59]">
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
          <div className="space-y-3 p-4">
            {items.map((item) => {
              const borderAccent = item.priority === "urgent"
                ? "border-l-[#E5484D]"
                : item.priority === "important"
                  ? "border-l-[#F08A16]"
                  : "border-l-[#1769E8]";
              return (
                <article
                  key={item.id}
                  className={`space-y-2 rounded-xl border border-[#E2E8F0] border-l-4 ${borderAccent} bg-white p-4 shadow-2xs transition-colors hover:bg-[#F8FAFC]`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EAF2FF] text-[#1769E8]">
                        <Megaphone size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="text-[0.94rem] font-extrabold text-[#0B1F49]">{item.title}</h3>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          {item.publishedByName} · {new Date(item.publishedAt).toLocaleString()} ·{" "}
                          <span className="font-semibold text-[#15264B]">
                            {item.audience === "class" && item.className ? item.className : AUDIENCE_LABELS[item.audience] || item.audience}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill tone={PRIORITY_TONE[item.priority] ?? "muted"}>{item.priority}</StatusPill>
                      {canPublish && (
                        <button
                          type="button"
                          aria-label={`Delete ${item.title}`}
                          disabled={busyId === item.id}
                          onClick={() => handleDelete(item.id)}
                          className="grid size-8 place-items-center rounded-lg border border-[#E2E8F0] bg-white text-[#E5484D] transition-colors hover:border-[#E5484D] hover:bg-[#FEF2F2] disabled:opacity-50"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="whitespace-pre-line pl-12 text-sm leading-relaxed text-[#334155]">{item.body}</p>
                </article>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
