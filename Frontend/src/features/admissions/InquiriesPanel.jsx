import { useEffect, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { createInquiry, deleteInquiry, listInquiries, updateInquiry } from "@/api/admissionsCrm.api.js";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const STATUS_SELECT_STYLE = {
  new: "border-[#93C5FD] bg-[#EAF2FF] text-[#1769E8]",
  contacted: "border-[#FCD34D] bg-[#FFF6E0] text-[#B45309]",
  visit_scheduled: "border-[#C4B5FD] bg-[#EDE9FE] text-[#6D28D9]",
  applied: "border-[#6EE7B7] bg-[#E6F7F0] text-[#067A4F]",
  lost: "border-[#FCA5A5] bg-[#FDECEC] text-[#DC2626]",
};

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
  "h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#15264B] placeholder:text-[#7a8f8f] transition-colors focus:border-[#1769E8] focus:ring-2 focus:ring-[#1769E8]/15 focus:outline-none";

function InquiryLabel({ children, required = false, optional = false }) {
  return (
    <span className="flex items-center justify-between gap-1.5 text-xs font-bold tracking-wide text-[#1769E8] uppercase">
      <span>
        {children}
        {required && <span className="ml-0.5 text-[#E5484D]">*</span>}
      </span>
      {optional && (
        <span className="rounded bg-[#EAF2FF] px-1.5 py-0.5 text-[10px] font-semibold tracking-normal text-[#64748B] normal-case">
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
                ? "rounded-full border-0 bg-[#E5484D] px-4 font-bold text-white hover:bg-[#E5484D]"
                : "rounded-full border-0 bg-[#08A66C] px-4 font-bold text-white shadow-xs hover:bg-[#068A59]"}
            >
              <Plus size={14} className={showForm ? "rotate-45 transition-transform" : "transition-transform"} />{" "}
              {showForm ? "Close form" : "New inquiry"}
            </Button>
          )
        }
      >
        {showForm && canManage && (
          <form onSubmit={handleCreate} className="space-y-4 border-b-2 border-[#F08A16] bg-[#f4f9f9] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
              <h3 className="text-xs font-extrabold tracking-wider text-[#1769E8] uppercase">
                New Admission Inquiry
              </h3>
              <span className="rounded-full bg-[#fff6dc] px-2.5 py-0.5 text-[10.5px] font-bold text-[#C97A00]">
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

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#E2E8F0] pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-full border-[#CBD5E1] bg-white px-4 font-semibold text-[#15264B] hover:bg-[#EAF2FF]"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={busyId === "create"}
                className="h-9 rounded-full border-0 bg-[#1769E8] px-5 font-bold text-white shadow-xs hover:bg-[#F08A16]"
              >
                {busyId === "create" ? "Saving…" : "Save inquiry"}
              </Button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <label className="flex min-w-48 flex-1 items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3 focus-within:border-[#1769E8] focus-within:ring-2 focus-within:ring-[#1769E8]/15">
            <Search size={15} className="shrink-0 text-[#1769E8]" />
            <input
              type="search"
              placeholder="Search student, guardian, or phone..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 w-full bg-transparent text-sm outline-none"
            />
          </label>
          <SelectField
            size="compact"
            aria-label="Filter inquiries by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            wrapperClassName="min-w-40"
          >
            <option value="all">All statuses</option>
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </SelectField>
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
                  <td className="text-xs">
                    <span className="inline-flex rounded-full bg-[#EAF2FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1769E8]">
                      {SOURCE_LABELS[inq.source] || inq.source}
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-xs font-medium text-[#475569]">{inq.followUpDate || "—"}</td>
                  <td>
                    {canManage ? (
                      <select
                        value={inq.status}
                        disabled={busyId === inq.id}
                        onChange={(e) => handleStatusChange(inq.id, e.target.value)}
                        className={`h-8 cursor-pointer rounded-full border px-3 text-xs font-bold outline-none transition-colors [&_option]:bg-white [&_option]:text-[#15264B] ${STATUS_SELECT_STYLE[inq.status] ?? "border-[#CBD5E1] bg-[#F8FAFC] text-[#15264B]"}`}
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
                        size="icon-sm"
                        disabled={busyId === inq.id}
                        onClick={() => handleDelete(inq.id)}
                        aria-label={`Delete inquiry for ${inq.studentName}`}
                        className="rounded-full border-0 bg-[#E5484D] text-white shadow-2xs hover:bg-[#C8373C]"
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
