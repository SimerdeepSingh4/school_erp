
import { useEffect, useRef, useState } from "react";
import { Download, Paperclip, X } from "lucide-react";
import {
  downloadLeaveAttachment,
  fetchMyTeacherLeaves,
  submitTeacherLeave,
} from "@/api/leaves.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import {
  DataState,
  Panel,
  StatusPill,
  WorkspaceTable,
} from "@/components/ui/workspace.jsx";

const MAX_FILE_BYTES = 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const today = () => new Date().toISOString().slice(0, 10);

function countDays(start, end) {
  if (!start || !end || end < start) return 0;
  const a = new Date(`${start}T00:00:00Z`);
  const b = new Date(`${end}T00:00:00Z`);
  return Math.floor((b - a) / 86400000) + 1;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.split(",").pop());
    };
    reader.onerror = () => reject(new Error("Could not read selected file."));
    reader.readAsDataURL(file);
  });
}

function statusTone(status) {
  if (status === "approved") return "success";
  if (status === "rejected") return "error";
  if (status === "cancelled") return "muted";
  return "warning";
}

export function TeacherLeavePage({ token }) {
  const [leaves, setLeaves] = useState([]);
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [leaveType, setLeaveType] = useState("personal");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  const fileInputRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();

    fetchMyTeacherLeaves(token, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setLeaves(result.leaves ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message || "Could not load your requests.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [token, attempt]);

  function handleFileChange(event) {
    const selected = event.target.files?.[0] || null;
    setError("");

    if (!selected) {
      setFile(null);
      return;
    }

    if (!ALLOWED_TYPES.has(selected.type)) {
      setError("Only PDF, JPG, PNG and WebP files are allowed.");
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

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!from || !to || to < from || !reason.trim()) {
      setError("Please enter valid dates and a reason.");
      return;
    }

    setSaving(true);

    try {
      let attachment = null;

      if (file) {
        attachment = {
          fileName: file.name,
          contentType: file.type,
          contentBase64: await readFileAsBase64(file),
        };
      }

      const result = await submitTeacherLeave(token, {
        startDate: from,
        endDate: to,
        leaveType,
        reason: reason.trim(),
        ...(attachment ? { attachment } : {}),
      });

      setLeaves((current) => [result.leave, ...current]);
      setReason("");
      setFile(null);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      setNotice("Leave request sent to the principal.");
    } catch (err) {
      setError(err.message || "Could not submit your request.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDownload(leave) {
    setDownloadingId(leave.id);
    setError("");

    try {
      const blob = await downloadLeaveAttachment(token, leave.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = leave.attachment?.fileName || "document";
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err.message || "Could not download document.");
    } finally {
      setDownloadingId("");
    }
  }

  const days = countDays(from, to);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Teacher leave"
        context="Submit a leave application for principal approval"
      />

      <Panel title="Request leave">
        <form
          onSubmit={handleSubmit}
          className="grid gap-4 p-4 sm:grid-cols-2"
        >
          <label className="grid gap-1 text-sm font-semibold">
            Leave category
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
              className="h-10 rounded-md border bg-background px-2 font-normal"
            >
              <option value="personal">Personal</option>
              <option value="medical">Medical</option>
              <option value="family">Family</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label className="grid gap-1 text-sm font-semibold">
            From date
            <input
              required
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                if (to < e.target.value) setTo(e.target.value);
              }}
              className="h-10 rounded-md border bg-background px-2 font-normal"
            />
          </label>

          <label className="grid gap-1 text-sm font-semibold">
            To date
            <input
              required
              type="date"
              min={from}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-10 rounded-md border bg-background px-2 font-normal"
            />
          </label>

          <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
            Reason
            <textarea
              required
              minLength={1}
              maxLength={1000}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain your reason for leave..."
              className="rounded-md border bg-background p-2 font-normal"
            />
          </label>

          <div className="grid gap-2 text-sm sm:col-span-2">
            <label htmlFor="teacher-leave-document" className="font-semibold">
              Supporting document (optional)
            </label>

            <input
              id="teacher-leave-document"
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="block w-full rounded-md border bg-background p-2 text-sm"
            />

            <span className="text-xs text-muted-foreground">
              PDF, JPG, PNG or WebP. Maximum 1 MB.
            </span>

            {file && (
              <div className="flex items-center justify-between rounded-md border p-2">
                <span className="flex items-center gap-2 truncate text-xs">
                  <Paperclip size={14} />
                  {file.name}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    if (fileInputRef.current) {
                      fileInputRef.current.value = "";
                    }
                  }}
                  aria-label="Remove attachment"
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              {error}
            </p>
          )}

          {notice && (
            <p role="status" className="text-sm text-success sm:col-span-2">
              {notice}
            </p>
          )}

          <div className="flex items-center justify-between sm:col-span-2">
            <span className="text-sm text-muted-foreground">
              {days} day{days === 1 ? "" : "s"} requested
            </span>

            <Button type="submit" disabled={saving}>
              {saving ? "Submitting..." : "Send to principal"}
            </Button>
          </div>
        </form>
      </Panel>

      <Panel title="My leave history">
        {loading ? (
          <DataState kind="loading">Loading leave requests...</DataState>
        ) : (
          <WorkspaceTable
            caption="My leave requests"
            columns={[
              { label: "Dates" },
              { label: "Category" },
              { label: "Reason" },
              { label: "Document" },
              { label: "Status" },
              { label: "Principal remarks" },
            ]}
            empty="You have not submitted a leave request."
          >
            {leaves.map((leave) => (
              <tr key={leave.id}>
                <td className="whitespace-nowrap">
                  {leave.startDate} to {leave.endDate}
                </td>

                <td className="capitalize">{leave.leaveType || "—"}</td>

                <td className="max-w-xs break-words">{leave.reason}</td>

                <td>
                  {leave.attachment ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={downloadingId === leave.id}
                      onClick={() => handleDownload(leave)}
                    >
                      <Download size={13} />
                      Download
                    </Button>
                  ) : "—"}
                </td>

                <td>
                  <StatusPill tone={statusTone(leave.status)}>
                    {leave.status}
                  </StatusPill>
                </td>

                <td className="max-w-xs text-xs">
                  {leave.reviewedByName && (
                    <div className="font-semibold">
                      {leave.reviewedByName}
                    </div>
                  )}
                  {leave.decisionNote || "Awaiting principal review"}
                </td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>
    </div>
  );
}
