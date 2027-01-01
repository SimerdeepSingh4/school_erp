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

const inputCls =
  "h-10 w-full rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-normal text-[#142020] placeholder:text-[#7a8f8f] transition-colors focus:border-[#057878] focus:ring-2 focus:ring-[#057878]/15 focus:outline-none";

function InquiryLabel({ children, required = false, optional = false }) {
  return (
    <span className="flex items-center justify-between gap-1.5 text-xs font-bold tracking-wide text-[#057878] uppercase">
      <span>
        {children}
        {required && <span className="ml-0.5 text-[#B0435F]">*</span>}
      </span>
      {optional && (
        <span className="rounded bg-[#e4f2f2] px-1.5 py-0.5 text-[10px] font-semibold tracking-normal text-[#4c5e5e] normal-case">
          Optional
        </span>
      )}
    </span>
  );
}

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
            <Button
              type="button"
              size="sm"
              onClick={() => setShowForm((v) => !v)}
              className={showForm
                ? "rounded-full border-0 bg-[#B0435F] px-4 font-bold text-white hover:bg-[#8F2D3E]"
                : "rounded-full border-0 bg-[#057878] px-4 font-bold text-white shadow-xs hover:bg-[#B8860B]"}
            >
              <Plus size={14} className={showForm ? "rotate-45 transition-transform" : "transition-transform"} />{" "}
              {showForm ? "Close form" : "New inquiry"}
            </Button>
          )
        }
      >
        {showForm && canManage && (
          <form onSubmit={handleCreate} className="space-y-4 border-b-2 border-[#B8860B] bg-[#f4f9f9] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-[#d5e0e0] pb-2">
              <h3 className="text-xs font-extrabold tracking-wider text-[#057878] uppercase">
                New Admission Inquiry
              </h3>
              <span className="rounded-full bg-[#fff6dc] px-2.5 py-0.5 text-[10.5px] font-bold text-[#8F6800]">
                Required fields marked *
              </span>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <label className="grid gap-1.5">
                <InquiryLabel required>Student name</InquiryLabel>
                <input
                  required
                  value={form.studentName}
                  onChange={(e) => setForm({ ...form, studentName: e.target.value })}
                  placeholder="Enter student name"
                  className={inputCls}
                />
              </label>
              <label className="grid gap-1.5">
                <InquiryLabel required>Parent / Guardian</InquiryLabel>
                <input
                  required
                  value={form.guardianName}
                  onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                  placeholder="Guardian full name"
                  className={inputCls}
                />
              </label>
              <label className="grid gap-1.5">
                <InquiryLabel required>Phone</InquiryLabel>
                <input
                  required
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="10-digit mobile"
                  className={inputCls}
                />
              </label>
              <label className="grid gap-1.5">
                <InquiryLabel optional>Email</InquiryLabel>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="name@example.com"
                  className={inputCls}
                />
              </label>
              <label className="grid gap-1.5">
                <InquiryLabel>Source</InquiryLabel>
                <select
                  value={form.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value })}
                  className={inputCls}
                >
                  {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5">
                <InquiryLabel optional>Class</InquiryLabel>
                <select
                  value={form.applyingClass}
                  onChange={(e) => setForm({ ...form, applyingClass: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Select class</option>
                  {(options?.classes ?? []).map((cls) => (
                    <option key={cls.id} value={cls.name}>{cls.name}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5">
                <InquiryLabel optional>Follow-up date</InquiryLabel>
                <input
                  type="date"
                  value={form.followUpDate}
                  onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="grid gap-1.5">
                <InquiryLabel optional>Notes</InquiryLabel>
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Call preference, remarks…"
                  className={inputCls}
                />
              </label>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#d5e0e0] pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-full border-[#b9cfcf] bg-white px-4 font-semibold text-[#142020] hover:bg-[#e4f2f2]"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={busyId === "create"}
                className="h-9 rounded-full border-0 bg-[#057878] px-5 font-bold text-white shadow-xs hover:bg-[#B8860B]"
              >
                {busyId === "create" ? "Saving…" : "Save inquiry"}
              </Button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-3 border-b border-[#d5e0e0] bg-[#f8fbfb] p-3">
          <label className="flex min-w-48 flex-1 items-center gap-2 rounded-lg border border-[#b9cfcf] bg-white px-3 focus-within:border-[#057878] focus-within:ring-2 focus-within:ring-[#057878]/15">
            <Search size={15} className="shrink-0 text-[#057878]" />
            <input
              type="search"
              placeholder="Search student, guardian, or phone..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 w-full bg-transparent text-sm outline-none"
            />
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-semibold text-[#142020] focus:border-[#057878] focus:outline-none"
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
