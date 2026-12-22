import { useEffect, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { createInquiry, deleteInquiry, listInquiries, updateInquiry } from "@/api/admissionsCrm.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const STATUS_TONE = {
  new: "info",
  contacted: "warning",
  visit_scheduled: "accent",
  applied: "success",
  lost: "error",
};

const SOURCE_LABELS = {
  walk_in: "Walk-in",
  phone: "Phone",
  website: "Website",
  referral: "Referral",
  other: "Other",
};

const STATUS_OPTIONS = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "visit_scheduled", label: "Visit scheduled" },
  { value: "applied", label: "Applied" },
  { value: "lost", label: "Lost" },
];

export function InquiriesPanel({ token, canManage, isPrincipal, options }) {
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    studentName: "",
    guardianName: "",
    phone: "",
    email: "",
    source: "walk_in",
    applyingClass: "",
    academicSession: "",
    followUpDate: "",
    notes: "",
  });

  useEffect(() => {
    const controller = new AbortController();
    listInquiries(token, { status: statusFilter, q: query.trim() }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setInquiries(res.inquiries ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load inquiries.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, statusFilter, query]);

  async function handleCreate(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusyId("create");
    try {
      const res = await createInquiry(token, form);
      setInquiries((prev) => [res.inquiry, ...prev]);
      setForm({
        studentName: "",
        guardianName: "",
        phone: "",
        email: "",
        source: "walk_in",
        applyingClass: "",
        academicSession: "",
        followUpDate: "",
        notes: "",
      });
      setShowForm(false);
      setNotice("Admission inquiry recorded.");
    } catch (err) {
      setError(err.message || "Could not save inquiry.");
    } finally {
      setBusyId("");
    }
  }

  async function handleStatusChange(inquiryId, nextStatus) {
    setBusyId(inquiryId);
    setError("");
    try {
      const res = await updateInquiry(token, inquiryId, { status: nextStatus });
      setInquiries((prev) => prev.map((row) => (row.id === inquiryId ? res.inquiry : row)));
    } catch (err) {
      setError(err.message || "Could not update inquiry status.");
    } finally {
      setBusyId("");
    }
  }

  async function handleDelete(inquiryId) {
    setBusyId(inquiryId);
    setError("");
    try {
      await deleteInquiry(token, inquiryId);
      setInquiries((prev) => prev.filter((row) => row.id !== inquiryId));
    } catch (err) {
      setError(err.message || "Could not delete inquiry.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-4">
      <Panel
        title="Admission inquiry & follow-up CRM"
        description="Track walk-in, phone, and website inquiries before they submit an application."
        action={
          canManage && (
            <Button type="button" size="sm" onClick={() => setShowForm((v) => !v)}>
              <Plus size={14} /> {showForm ? "Close form" : "New inquiry"}
            </Button>
          )
        }
      >
        {showForm && canManage && (
          <form onSubmit={handleCreate} className="grid gap-3 border-b border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1 text-xs font-semibold">
              Student name *
              <input required value={form.studentName} onChange={(e) => setForm({ ...form, studentName: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Parent / Guardian *
              <input required value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Phone *
              <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Email
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Source
              <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal">
                {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Class
              <select value={form.applyingClass} onChange={(e) => setForm({ ...form, applyingClass: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal">
                <option value="">Select class</option>
                {(options?.classes ?? []).map((cls) => (
                  <option key={cls.id} value={cls.name}>{cls.name}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Follow-up date
              <input type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Notes
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Call preference, remarks..." className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={busyId === "create"}>
                {busyId === "create" ? "Saving…" : "Save inquiry"}
              </Button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
          <label className="workspace-search min-w-48 flex-1">
            <Search size={15} className="text-muted-foreground" />
            <input
              type="search"
              placeholder="Search student, guardian, or phone..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 w-full outline-none"
            />
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border bg-background px-2 text-sm"
          >
            <option value="all">All statuses</option>
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        {error && <DataState kind="error">{error}</DataState>}
        {notice && <p role="status" className="mx-4 mt-3 rounded-md bg-success-surface p-2 text-sm text-success">{notice}</p>}

        {loading ? (
          <DataState kind="loading">Loading inquiries…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Admission inquiries"
              columns={[
                { label: "Student" },
                { label: "Guardian / Contact" },
                { label: "Class" },
                { label: "Source" },
                { label: "Follow-up" },
                { label: "Status" },
                { label: "Action" },
              ]}
              empty="No admission inquiries recorded yet."
            >
              {inquiries.map((inq) => (
                <tr key={inq.id}>
                  <td className="font-semibold">{inq.studentName}</td>
                  <td>
                    <div>{inq.guardianName}</div>
                    <div className="text-xs text-muted-foreground">{inq.phone}{inq.email ? ` · ${inq.email}` : ""}</div>
                  </td>
                  <td>{inq.applyingClass || "—"}</td>
                  <td className="text-xs">{SOURCE_LABELS[inq.source] || inq.source}</td>
                  <td className="whitespace-nowrap text-xs">{inq.followUpDate || "—"}</td>
                  <td>
                    {canManage ? (
                      <select
                        value={inq.status}
                        disabled={busyId === inq.id}
                        onChange={(e) => handleStatusChange(inq.id, e.target.value)}
                        className="h-8 rounded border bg-background px-2 text-xs"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    ) : (
                      <StatusPill tone={STATUS_TONE[inq.status] ?? "muted"}>
                        {inq.status.replace("_", " ")}
                      </StatusPill>
                    )}
                  </td>
                  <td>
                    {isPrincipal ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === inq.id}
                        onClick={() => handleDelete(inq.id)}
                        aria-label={`Delete inquiry for ${inq.studentName}`}
                      >
                        <Trash2 size={13} />
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">{inq.notes ? inq.notes.slice(0, 24) : "—"}</span>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        )}
      </Panel>
    </div>
  );
}
