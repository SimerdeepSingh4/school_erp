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
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#e6f5ef] text-[#1B6B4F]">
        <CheckCircle2 size={14} />
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#fcebef] text-[#8f2d3e]">
        <XCircle size={14} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#fff4d6] text-[#8f4700]">
      <Clock size={14} />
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
      className="overflow-hidden rounded-[18px] border border-[#d5e0e0] bg-white shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8efef] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[#e4f2f2] text-[#057878]">
            <FileCheck2 size={16} />
          </span>
          <h3
            id="doc-checklist-heading"
            className="text-[0.93rem] font-bold tracking-tight text-[#142020]"
          >
            Document verification checklist
          </h3>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full border border-[#057878]/25 bg-[#e4f2f2] px-2.5 py-0.5 text-[0.74rem] font-bold whitespace-nowrap tabular-nums text-[#057878]">
            {verifiedCount}/{docs.length} verified
          </span>
          <div
            aria-label={`${pct}% verified`}
            className="h-[7px] w-28 overflow-hidden rounded-full bg-[#eef3f3]"
          >
            <div
              className="h-full rounded-full bg-[#057878] transition-[width] duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="mx-[18px] mt-3 rounded-lg border border-[#B0435F]/40 bg-[#fcebef] px-3 py-2 text-xs font-medium text-[#8f2d3e]">
          {error}
        </p>
      )}

      {loading ? (
        <p className="px-[18px] py-5 text-xs text-muted-foreground">Loading checklist…</p>
      ) : (
        <ul className="divide-y divide-[#eef3f3]">
          {docs.map((doc) => {
            const noteOpen = openNoteId === doc.id;
            return (
              <li key={doc.id} className="transition-colors hover:bg-[#f9fcfc]">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div className="flex min-w-[200px] flex-1 items-center gap-2.5">
                    <DocStatusIcon status={doc.status} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[0.855rem] font-semibold text-[#142020]">
                          {doc.name}
                          {doc.required && <span className="ml-0.5 font-bold text-[#8f2d3e]">*</span>}
                        </span>
                        {doc.hasFile && (
                          <button
                            type="button"
                            disabled={busyId === doc.id}
                            onClick={() => handleDownload(doc)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#1E4D6B]/25 bg-[#e8f0f6] px-1.5 py-0.5 text-[0.71rem] font-medium text-[#1E4D6B] transition-colors hover:bg-[#dce8f2]"
                          >
                            <Paperclip size={11} />
                            <span className="max-w-32 truncate">{doc.fileName}</span>
                            <Download size={10} />
                          </button>
                        )}
                      </div>
                      {(doc.note || doc.verifiedByName) && (
                        <p className="mt-0.5 text-[0.75rem] italic text-[#4c5e5e]">
                          {doc.note ? `Note: ${doc.note}` : ""}
                          {doc.note && doc.verifiedByName ? " · " : ""}
                          {doc.verifiedByName ? `Verified by ${doc.verifiedByName}` : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusPill tone={toneForStatus(doc.status)}>
                      {doc.status.charAt(0).toUpperCase() + doc.status.slice(1)}
                    </StatusPill>
                    {canReview && (
                      <div className="ml-1 inline-flex items-center gap-1">
                        <label className={cn(
                          "inline-flex h-[30px] cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-[0.76rem] font-semibold transition-colors",
                          doc.hasFile
                            ? "border-[#1E4D6B]/30 bg-[#e8f0f6] text-[#1E4D6B] hover:bg-[#dce8f2]"
                            : "border-[#d5e0e0] bg-white text-[#4c5e5e] hover:border-[#057878]/40 hover:bg-[#e4f2f2] hover:text-[#057878]",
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
                          className="inline-flex h-[30px] items-center gap-1 rounded-lg border border-[#1B6B4F]/30 bg-[#e6f5ef] px-2.5 text-[0.76rem] font-semibold text-[#1B6B4F] transition-colors hover:bg-[#1B6B4F] hover:text-white disabled:opacity-50"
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
                          className="inline-flex h-[30px] items-center gap-1 rounded-lg border border-[#8f2d3e]/25 bg-[#fcebef] px-2.5 text-[0.76rem] font-semibold text-[#8f2d3e] transition-colors hover:bg-[#8f2d3e] hover:text-white disabled:opacity-50"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          aria-label={`Toggle note for ${doc.name}`}
                          title="Add or edit note"
                          onClick={() => setOpenNoteId((cur) => (cur === doc.id ? null : doc.id))}
                          className={cn(
                            "grid size-[30px] place-items-center rounded-lg border border-transparent text-[#4c5e5e] transition-colors hover:border-[#d5e0e0] hover:bg-[#eef3f3] hover:text-[#142020]",
                            noteOpen && "border-[#d5e0e0] bg-[#eef3f3] text-[#057878]",
                          )}
                        >
                          <PenLine size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {canReview && noteOpen && (
                  <div className="flex flex-wrap items-center gap-2 px-[18px] pb-3 sm:pl-14">
                    <input
                      type="text"
                      maxLength={500}
                      placeholder="Optional verification or rejection note..."
                      value={notes[doc.id] ?? doc.note ?? ""}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [doc.id]: e.target.value }))}
                      className="h-8 min-w-[200px] flex-1 rounded-lg border border-[#d5e0e0] bg-white px-2.5 text-xs outline-none focus:border-[#057878] focus:ring-2 focus:ring-[#057878]/15"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === doc.id}
                      onClick={() => save(doc.id, { status: doc.status, note: notes[doc.id] ?? doc.note ?? "" })}
                      className="h-8 rounded-lg bg-[#057878] px-3 text-xs font-semibold text-white hover:bg-[#046060]"
                    >
                      Save note
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setOpenNoteId(null)}
                      className="h-8 rounded-lg px-2.5 text-xs"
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
        <form onSubmit={handleAddCustom} className="flex items-center gap-3 border-t border-[#eef3f3] bg-[#f6f9f9] px-5 py-3.5">
          <input
            type="text"
            value={newDocName}
            onChange={(e) => setNewDocName(e.target.value)}
            placeholder="Add extra required document..."
            aria-label="Add extra required document"
            className="h-9 flex-1 rounded-[10px] border border-[#d5e0e0] bg-white px-3 text-[0.81rem] outline-none focus:border-[#057878] focus:ring-2 focus:ring-[#057878]/15"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={!newDocName.trim() || Boolean(busyId)}
            className="h-9 rounded-[10px] px-4 text-[0.84rem] font-semibold"
          >
            Add
          </Button>
        </form>
      )}
    </section>
  );
}
