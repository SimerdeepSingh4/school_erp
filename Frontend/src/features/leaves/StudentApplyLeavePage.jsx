import { useEffect, useRef, useState } from "react";
import { Download, Paperclip, X } from "lucide-react";
import { cancelStudentLeave, downloadStudentLeaveAttachment, fetchStudentLeaves, submitStudentLeave } from "@/api/leaves.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const MAX_FILE_BYTES = 1_048_576;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

function formatBytes(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.includes(",") ? result.split(",").pop() : result);
    };
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

function countDays(startDate, endDate) {
  if (!startDate || !endDate) return 0;
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
  return Math.floor((end - start) / 86_400_000) + 1;
}

const statusTone = (status) => {
  if (status === "approved") return "success";
  if (status === "rejected") return "error";
  if (status === "cancelled") return "muted";
  return "warning";
};

const todayIso = () => new Date().toISOString().slice(0, 10);

export function StudentApplyLeavePage({ token }) {
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(todayIso());
  const [leaveType, setLeaveType] = useState("personal");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState(null);
  const [downloadingId, setDownloadingId] = useState("");
  const [cancellingId, setCancellingId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchStudentLeaves(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setLeaves(res.leaves ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load leave applications.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!startDate || !endDate) {
      setError("Please select both a start date and an end date.");
      return;
    }
    if (startDate < todayIso()) {
      setError("Start date cannot be in the past.");
      return;
    }
    if (endDate < startDate) {
      setError("End date cannot be before start date.");
      return;
    }
    if (!reason.trim() || reason.trim().length < 5) {
      setError("Please enter a reason (at least 5 characters).");
      return;
    }
    if (leaveType === "medical" && countDays(startDate, endDate) >= 3 && !file) {
      setError("A medical certificate is required for medical leave of 3 or more days.");
      return;
    }

    setSubmitting(true);
    try {
      let attachment = null;
      if (file) {
        const contentBase64 = await readFileAsBase64(file);
        attachment = {
          fileName: file.name,
          contentType: file.type,
          contentBase64,
        };
      }
      const res = await submitStudentLeave(token, {
        startDate,
        endDate,
        leaveType,
        reason: reason.trim(),
        ...(attachment ? { attachment } : {}),
      });
      setLeaves((prev) => [res.leave, ...prev]);
      setReason("");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setNotice("Leave application submitted. Your teacher and principal can now review it.");
    } catch (err) {
      setError(err.message || "Could not submit leave application.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleFileChange(event) {
    const selected = event.target.files?.[0] || null;
    setError("");
    if (!selected) {
      setFile(null);
      return;
    }
    if (!ALLOWED_TYPES.has(selected.type)) {
      setError("Only PDF, JPG, PNG, or WebP files are allowed.");
      event.target.value = "";
      setFile(null);
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setError("Supporting document must be 1 MB or smaller.");
      event.target.value = "";
      setFile(null);
      return;
    }
    setFile(selected);
  }

  async function handleDownload(leave) {
    setDownloadingId(leave.id);
    setError("");
    try {
      const blob = await downloadStudentLeaveAttachment(token, leave.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = leave.attachment?.fileName || "document";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || "Could not download the document.");
    } finally {
      setDownloadingId("");
    }
  }

  async function handleCancel(leaveId) {
    setCancellingId(leaveId);
    setError("");
    setNotice("");
    try {
      const res = await cancelStudentLeave(token, leaveId);
      setLeaves((prev) => prev.map((l) => (l.id === leaveId ? res.leave : l)));
      setNotice("Leave request cancelled.");
    } catch (err) {
      setError(err.message || "Could not cancel leave request.");
    } finally {
      setCancellingId("");
    }
  }

  const days = countDays(startDate, endDate);

  return (
    <div className="space-y-5">
      <Panel
        title="Apply for leave"
        description="Submit your leave dates and reason. It will be sent to your class teachers and principal."
      >
        <form onSubmit={handleSubmit} className="grid gap-4 p-4 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-semibold">
            Leave type
            <select
              value={leaveType}
              onChange={(event) => setLeaveType(event.target.value)}
              className="h-11 rounded-md border border-input bg-background px-3 font-normal"
            >
              <option value="personal">Personal</option>
              <option value="medical">Sick / Medical</option>
              <option value="family">Family</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            From date
            <input
              type="date"
              required
              min={todayIso()}
              value={startDate}
              onChange={(event) => {
                const value = event.target.value;
                setStartDate(value);
                if (endDate && value > endDate) setEndDate(value);
              }}
              className="h-11 rounded-md border border-input bg-background px-3 font-normal"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            To date
            <input
              type="date"
              required
              min={startDate}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="h-11 rounded-md border border-input bg-background px-3 font-normal"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold sm:col-span-3">
            Reason
            <textarea
              required
              rows={3}
              minLength={5}
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Briefly explain the reason for your leave..."
              className="rounded-md border border-input bg-background px-3 py-2 font-normal"
            />
          </label>
          <div className="grid gap-1 text-sm sm:col-span-3">
            <label htmlFor="leave-document" className="font-semibold">
              Supporting document {leaveType === "medical" && days >= 3 ? "(required for 3+ day medical leave)" : "(optional)"}
            </label>
            <input
              id="leave-document"
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1 file:text-xs file:font-semibold"
            />
            <span className="text-xs text-muted-foreground">
              Medical certificate or parent note (PDF, JPG, PNG, or WebP · max 1 MB).
            </span>
            {file && (
              <div className="mt-1 flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <Paperclip size={13} className="shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">{file.name}</span>
                  <span className="shrink-0 text-muted-foreground">({formatBytes(file.size)})</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  aria-label="Remove selected file"
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
          {error && (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive sm:col-span-3">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success sm:col-span-3">
              {notice}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-3">
            <span className="text-sm text-muted-foreground">
              {days > 0 ? `${days} day${days === 1 ? "" : "s"} requested` : "Select valid dates"}
            </span>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting…" : "Submit leave application"}
            </Button>
          </div>
        </form>
      </Panel>

      <Panel title="My leave history" description="Track approval status and reviewer notes.">
        {loading ? (
          <DataState kind="loading">Loading leave applications…</DataState>
        ) : error && !leaves.length ? (
          <DataState kind="error" onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }}>
            {error}
          </DataState>
        ) : (
          <WorkspaceTable
            caption="Submitted leave applications"
            columns={[
              { label: "Dates" },
              { label: "Days", numeric: true },
              { label: "Reason" },
              { label: "Document" },
              { label: "Status" },
              { label: "Reviewed by / Note" },
            ]}
            empty="You have not submitted any leave applications yet."
          >
            {leaves.map((leave) => (
              <tr key={leave.id}>
                <td className="whitespace-nowrap font-medium">
                  {leave.startDate === leave.endDate
                    ? leave.startDate
                    : `${leave.startDate} to ${leave.endDate}`}
                </td>
                <td className="text-right tabular-nums">{countDays(leave.startDate, leave.endDate)}</td>
                <td className="max-w-xs break-words">{leave.reason}</td>
                <td>
                  {leave.attachment ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={downloadingId === leave.id}
                      onClick={() => handleDownload(leave)}
                    >
                      <Download size={13} aria-hidden="true" />
                      <span className="max-w-36 truncate">{leave.attachment.fileName}</span>
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
                <td>
                  <StatusPill tone={statusTone(leave.status)}>
                    {leave.status.charAt(0).toUpperCase() + leave.status.slice(1)}
                  </StatusPill>
                </td>
                <td className="text-xs text-muted-foreground">
                  {leave.status === "pending" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={cancellingId === leave.id}
                      onClick={() => handleCancel(leave.id)}
                    >
                      {cancellingId === leave.id ? "Cancelling…" : "Cancel"}
                    </Button>
                  ) : leave.reviewedByName ? (
                    <>
                      <span className="font-semibold text-foreground">{leave.reviewedByName}</span>
                      {leave.reviewedByRole ? ` (${leave.reviewedByRole})` : ""}
                      {leave.decisionNote && <span className="block">{leave.decisionNote}</span>}
                    </>
                  ) : (
                    leave.status === "cancelled" ? "Cancelled by you" : "Pending review"
                  )}
                </td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>
    </div>
  );
}
