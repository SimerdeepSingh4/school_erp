import { useEffect, useState } from "react";
import { CheckCircle2, Download, Upload, XCircle } from "lucide-react";
import {
  downloadApplicationDocument,
  getApplicationDocuments,
  updateApplicationDocument,
} from "@/api/admissionsCrm.api.js";
import { Button } from "@/components/ui/button.jsx";
import { StatusPill } from "@/components/ui/workspace.jsx";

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

export function DocumentChecklist({ token, applicationId, canReview }) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState({});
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

  return (
    <section aria-labelledby="doc-checklist-heading" className="space-y-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <h3
          id="doc-checklist-heading"
          className="text-xs font-semibold tracking-wide uppercase text-muted-foreground"
        >
          Document verification checklist
        </h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {verifiedCount}/{docs.length} verified
        </span>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-xs text-muted-foreground">Loading checklist…</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-background">
          {docs.map((doc) => (
            <li key={doc.id} className="space-y-2 p-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold">{doc.name}</span>
                  {doc.required && <span className="ml-1 text-destructive">*</span>}
                  {doc.verifiedByName && (
                    <span className="ml-2 text-muted-foreground">by {doc.verifiedByName}</span>
                  )}
                </div>
                <StatusPill tone={toneForStatus(doc.status)}>
                  {doc.status.charAt(0).toUpperCase() + doc.status.slice(1)}
                </StatusPill>
              </div>
              {doc.note && <p className="text-muted-foreground">Note: {doc.note}</p>}
              <div className="flex flex-wrap items-center gap-1.5">
                {doc.hasFile && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === doc.id}
                    onClick={() => handleDownload(doc)}
                  >
                    <Download size={12} /> <span className="max-w-28 truncate">{doc.fileName}</span>
                  </Button>
                )}
                {canReview && (
                  <>
                    <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-input bg-card px-2 text-xs font-medium hover:bg-muted">
                      <Upload size={12} /> {doc.hasFile ? "Replace" : "Upload"}
                      <input
                        type="file"
                        className="sr-only"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        disabled={busyId === doc.id}
                        onChange={(e) => handleFileUpload(doc, e)}
                      />
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === doc.id}
                      onClick={() => save(doc.id, { status: "verified", note: notes[doc.id] ?? doc.note })}
                    >
                      <CheckCircle2 size={12} /> Verify
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === doc.id}
                      onClick={() => save(doc.id, { status: "rejected", note: notes[doc.id] ?? doc.note })}
                    >
                      <XCircle size={12} /> Reject
                    </Button>
                  </>
                )}
              </div>
              {canReview && (
                <input
                  type="text"
                  maxLength={500}
                  placeholder="Optional verification or rejection note..."
                  value={notes[doc.id] ?? ""}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [doc.id]: e.target.value }))}
                  className="h-8 w-full rounded-md border border-input bg-card px-2 text-xs"
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {canReview && (
        <form onSubmit={handleAddCustom} className="flex gap-2">
          <input
            type="text"
            value={newDocName}
            onChange={(e) => setNewDocName(e.target.value)}
            placeholder="Add extra required document..."
            className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-xs"
          />
          <Button type="submit" size="sm" variant="outline" disabled={!newDocName.trim() || Boolean(busyId)}>
            Add
          </Button>
        </form>
      )}
    </section>
  );
}
