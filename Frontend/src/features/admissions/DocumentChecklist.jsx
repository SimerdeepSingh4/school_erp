import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Download, FileCheck2, Paperclip, PenLine, Upload, XCircle } from "lucide-react";
import {
  downloadApplicationDocument,
  getApplicationDocuments,
  updateApplicationDocument,
} from "@/api/admissionsCrm.api.js";
import { Button } from "@/components/ui/button.jsx";
import { StatusPill } from "@/components/ui/workspace.jsx";
import { cn } from "@/lib/utils.js";

const MAX_BYTES = 1_048_576;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

const toneForStatus = (status) => {
  if (status === "verified") return "success";
  if (status === "rejected") return "error";
  if (status === "submitted") return "info";
  return "warning";
};

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      resolve(text.includes(",") ? text.split(",").pop() : text);
    };
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function DocStatusIcon({ status }) {
  if (status === "verified") {
    return (
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#08A66C] text-white shadow-2xs">
        <CheckCircle2 size={15} />
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#E5484D] text-white shadow-2xs">
        <XCircle size={15} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#FFF1E2] text-[#D96D00]">
      <Clock size={15} />
    </span>
  );
}

export function DocumentChecklist({ token, applicationId, canReview }) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState({});
  const [openNoteId, setOpenNoteId] = useState(null);
  const [newDocName, setNewDocName] = useState("");

  useEffect(() => {
    if (!applicationId) return undefined;
    const controller = new AbortController();
    getApplicationDocuments(token, applicationId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDocs(res.documents ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load document checklist.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, applicationId]);

  async function save(docId, payload) {
    setBusyId(docId);
    setError("");
    try {
      const res = await updateApplicationDocument(token, applicationId, { docId, ...payload });
      setDocs(res.documents ?? []);
      setNotes((prev) => {
        const next = { ...prev };
        delete next[docId];
        return next;
      });
      setOpenNoteId(null);
    } catch (err) {
      setError(err.message || "Could not update document.");
    } finally {
      setBusyId("");
    }
  }

  async function handleFileUpload(doc, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      setError("Only PDF, JPG, PNG, or WebP files are allowed.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Document must be 1 MB or smaller.");
      return;
    }
    try {
      const contentBase64 = await readBase64(file);
      await save(doc.id, {
        name: doc.name,
        attachment: { fileName: file.name, contentType: file.type, contentBase64 },
      });
    } catch (err) {
      setError(err.message || "Upload failed.");
    }
  }

  async function handleDownload(doc) {
    setBusyId(doc.id);
    setError("");
    try {
      const blob = await downloadApplicationDocument(token, applicationId, doc.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = doc.fileName || `${doc.id}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || "Could not download file.");
    } finally {
      setBusyId("");
    }
  }

  async function handleAddCustom(event) {
    event.preventDefault();
    const name = newDocName.trim();
    if (!name) return;
    await save("", { name, status: "pending", required: false });
    setNewDocName("");
  }

  const verifiedCount = docs.filter((d) => d.status === "verified").length;
  const pct = docs.length ? Math.round((verifiedCount / docs.length) * 100) : 0;

  return (
    <section
      aria-labelledby="doc-checklist-heading"
      className="min-w-0 overflow-hidden rounded-2xl border border-[#E2E8F0] border-t-4 border-t-[#08A66C] bg-white shadow-[0_3px_14px_rgba(11,31,73,0.05)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#08A66C] text-white shadow-2xs">
            <FileCheck2 size={16} />
          </span>
          <h3
            id="doc-checklist-heading"
            className="truncate text-[0.95rem] font-extrabold tracking-tight text-[#0B1F49]"
          >
            Document verification checklist
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="rounded-full bg-[#08A66C] px-2.5 py-0.5 text-[0.74rem] font-bold whitespace-nowrap tabular-nums text-white shadow-2xs">
            {verifiedCount}/{docs.length} verified
          </span>
          <div
            aria-label={`${pct}% verified`}
            className="hidden h-2 w-24 overflow-hidden rounded-full bg-[#E2E8F0] sm:block"
          >
            <div
              className="h-full rounded-full bg-[#08A66C] transition-[width] duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="mx-4 mt-3 rounded-xl border border-[#FCA5A5] bg-[#FDECEC] px-3 py-2 text-xs font-semibold text-[#E5484D]">
          {error}
        </p>
      )}

      {loading ? (
        <p className="px-5 py-5 text-xs text-muted-foreground">Loading checklist…</p>
      ) : (
        <ul className="divide-y divide-[#F1F5F9]">
          {docs.map((doc) => {
            const noteOpen = openNoteId === doc.id;
            return (
              <li key={doc.id} className="transition-colors hover:bg-[#F8FAFC]">
                <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <DocStatusIcon status={doc.status} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[0.855rem] font-bold text-[#15264B]">
                          {doc.name}
                          {doc.required && <span className="ml-0.5 font-bold text-[#E5484D]">*</span>}
                        </span>
                        {doc.hasFile && (
                          <button
                            type="button"
                            disabled={busyId === doc.id}
                            onClick={() => handleDownload(doc)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#EAF2FF] px-2 py-0.5 text-[0.71rem] font-semibold text-[#1769E8] transition-colors hover:bg-[#DBEAFE]"
                          >
                            <Paperclip size={11} />
                            <span className="max-w-28 truncate">{doc.fileName}</span>
                            <Download size={10} />
                          </button>
                        )}
                      </div>
                      {(doc.note || doc.verifiedByName) && (
                        <p className="mt-0.5 truncate text-[0.75rem] italic text-[#64748B]">
                          {doc.note ? `Note: ${doc.note}` : ""}
                          {doc.note && doc.verifiedByName ? " · " : ""}
                          {doc.verifiedByName ? `Verified by ${doc.verifiedByName}` : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <StatusPill tone={toneForStatus(doc.status)}>
                      {doc.status.charAt(0).toUpperCase() + doc.status.slice(1)}
                    </StatusPill>
                    {canReview && (
                      <div className="inline-flex flex-wrap items-center gap-1">
                        <label className={cn(
                          "inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[0.74rem] font-bold whitespace-nowrap transition-colors",
                          doc.hasFile
                            ? "bg-[#EAF2FF] text-[#1769E8] hover:bg-[#1769E8] hover:text-white"
                            : "border border-[#CBD5E1] bg-white text-[#15264B] hover:border-[#1769E8] hover:bg-[#EAF2FF] hover:text-[#1769E8]",
                        )}>
                          <Upload size={12} /> {doc.hasFile ? "Replace" : "Upload"}
                          <input
                            type="file"
                            className="sr-only"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            disabled={busyId === doc.id}
                            onChange={(e) => handleFileUpload(doc, e)}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyId === doc.id}
                          onClick={() => save(doc.id, { status: "verified", note: notes[doc.id] ?? doc.note })}
                          className="inline-flex h-7 items-center rounded-full bg-[#08A66C] px-2.5 text-[0.74rem] font-bold text-white shadow-2xs transition-colors hover:bg-[#068A59] disabled:opacity-50"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          disabled={busyId === doc.id}
                          onClick={() => {
                            save(doc.id, { status: "rejected", note: notes[doc.id] ?? doc.note });
                            setOpenNoteId(doc.id);
                          }}
                          className="inline-flex h-7 items-center rounded-full bg-[#E5484D] px-2.5 text-[0.74rem] font-bold text-white shadow-2xs transition-colors hover:bg-[#C8373C] disabled:opacity-50"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          aria-label={`Toggle note for ${doc.name}`}
                          title="Add or edit note"
                          onClick={() => setOpenNoteId((cur) => (cur === doc.id ? null : doc.id))}
                          className={cn(
                            "grid size-7 place-items-center rounded-full border border-[#E2E8F0] bg-white text-[#64748B] transition-colors hover:border-[#1769E8] hover:bg-[#EAF2FF] hover:text-[#1769E8]",
                            noteOpen && "border-[#1769E8] bg-[#1769E8] text-white",
                          )}
                        >
                          <PenLine size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {canReview && noteOpen && (
                  <div className="flex flex-wrap items-center gap-2 px-4 pb-3 sm:px-5 sm:pl-14">
                    <input
                      type="text"
                      maxLength={500}
                      placeholder="Optional verification or rejection note..."
                      value={notes[doc.id] ?? doc.note ?? ""}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [doc.id]: e.target.value }))}
                      className="h-8 min-w-[180px] flex-1 rounded-full border border-[#CBD5E1] bg-white px-3 text-xs outline-none focus:border-[#1769E8] focus:ring-2 focus:ring-[#1769E8]/15"
                    />
                    <Button
                      type="button"
                      size="xs"
                      disabled={busyId === doc.id}
                      onClick={() => save(doc.id, { status: doc.status, note: notes[doc.id] ?? doc.note ?? "" })}
                      className="rounded-full bg-[#1769E8] px-3.5 text-white hover:bg-[#1255C2]"
                    >
                      Save note
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      onClick={() => setOpenNoteId(null)}
                      className="rounded-full px-3"
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canReview && (
        <form onSubmit={handleAddCustom} className="flex items-center gap-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          <input
            type="text"
            value={newDocName}
            onChange={(e) => setNewDocName(e.target.value)}
            placeholder="Add extra required document..."
            aria-label="Add extra required document"
            className="h-9 min-w-0 flex-1 rounded-full border border-[#CBD5E1] bg-white px-3.5 text-[0.81rem] outline-none focus:border-[#1769E8] focus:ring-2 focus:ring-[#1769E8]/15"
          />
          <Button
            type="submit"
            disabled={!newDocName.trim() || Boolean(busyId)}
            className="h-9 rounded-full bg-[#1769E8] px-4 text-[0.82rem] font-bold text-white hover:bg-[#1255C2]"
          >
            Add
          </Button>
        </form>
      )}
    </section>
  );
}
