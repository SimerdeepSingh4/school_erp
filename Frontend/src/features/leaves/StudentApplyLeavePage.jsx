
import { useEffect, useRef, useState } from "react";
import { Download, Paperclip, X } from "lucide-react";
import {
  cancelStudentLeave,
  downloadStudentLeaveAttachment,
  fetchStudentLeaves,
  submitStudentLeave,
} from "@/api/leaves.api.js";
import { Button } from "@/components/ui/button.jsx";
import {
  DataState,
  Panel,
  StatusPill,
  WorkspaceTable,
} from "@/components/ui/workspace.jsx";

const MAX_FILE_BYTES = 1_048_576;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const todayIso = () => new Date().toISOString().slice(0, 10);

function countDays(startDate, endDate) {
  if (!startDate || !endDate || endDate < startDate) return 0;

  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);

  return Math.floor((end - start) / 86400000) + 1;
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
        if (!controller.signal.aborted) {
          setError(err.message || "Could not load leave applications.");
        }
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
      setError("Please select both dates.");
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

    if (reason.trim().length < 5) {
      setError("Please enter a reason of at least 5 characters.");
      return;
    }

    if (leaveType === "medical" && countDays(startDate, endDate) >= 3 && !file) {
      setError("Medical certificate is required for medical leave of 3 or more days.");
      return;
    }

    setSubmitting(true);

    try {
      let attachment = null;

      if (file) {
        attachment = {
          fileName: file.name,
          contentType: file.type,
          contentBase64: await readFileAsBase64(file),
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

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      setNotice("Leave application submitted successfully.");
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
      setError("Only PDF, JPG, PNG or WebP files are allowed.");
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

  async function handleCancel(leaveId) {
    setCancellingId(leaveId);
    setError("");
    setNotice("");

    try {
      const res = await cancelStudentLeave(token, leaveId);

      setLeaves((prev) =>
        prev.map((leave) => leave.id === leaveId ? res.leave : leave),
      );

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
        description="Your application will be sent for review to your assigned Class Teacher and the school Principal."
      >
        <form onSubmit={handleSubmit} className="grid gap-4 p-4 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-semibold">
            Leave type
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
              className="h-11 rounded-md border bg-background px-3 font-normal"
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
              required
              type="date"
              min={todayIso()}
              value={startDate}
              onChange={(e) => {
                const value = e.target.value;
                setStartDate(value);
                if (endDate < value) setEndDate(value);
              }}
              className="h-11 rounded-md border bg-background px-3 font-normal"
            />
          </label>

          <label className="grid gap-1 text-sm font-semibold">
            To date
            <input
              required
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-11 rounded-md border bg-background px-3 font-normal"
            />
          </label>

          <label className="grid gap-1 text-sm font-semibold sm:col-span-3">
            Reason
            <textarea
              required
              minLength={5}
              maxLength={1000}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain your reason for leave..."
              className="rounded-md border bg-background px-3 py-2 font-normal"
            />
          </label>

          <div className="grid gap-2 text-sm sm:col-span-3">
            <label htmlFor="student-leave-document" className="font-semibold">
              Supporting document{" "}
              {leaveType === "medical" && days >= 3
                ? "(required for 3+ day medical leave)"
                : "(optional)"}
            </label>

            <input
              id="student-leave-document"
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
            <p role="alert" className="text-sm text-destructive sm:col-span-3">
              {error}
            </p>
          )}

          {notice && (
            <p role="status" className="text-sm text-success sm:col-span-3">
              {notice}
            </p>
          )}

          <div className="flex items-center justify-between sm:col-span-3">
            <span className="text-sm text-muted-foreground">
              {days} day{days === 1 ? "" : "s"} requested
            </span>

            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit leave application"}
            </Button>
          </div>
        </form>
      </Panel>

      <Panel title="My leave history" description="Track status and reviewer remarks.">
        {loading ? (
          <DataState kind="loading">Loading leave applications...</DataState>
        ) : (
          <WorkspaceTable
            caption="Submitted leave applications"
            columns={[
              { label: "Dates" },
              { label: "Days", numeric: true },
              { label: "Category" },
              { label: "Reason" },
              { label: "Document" },
              { label: "Status" },
              { label: "Reviewed by / Remarks" },
            ]}
            empty="You have not submitted any leave applications yet."
          >
            {leaves.map((leave) => (
              <tr key={leave.id}>
                <td className="whitespace-nowrap">
                  {leave.startDate} to {leave.endDate}
                </td>

                <td className="text-right tabular-nums">
                  {countDays(leave.startDate, leave.endDate)}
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
                  {leave.status === "pending" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={cancellingId === leave.id}
                      onClick={() => handleCancel(leave.id)}
                    >
                      {cancellingId === leave.id ? "Cancelling..." : "Cancel"}
                    </Button>
                  ) : (
                    <>
                      {leave.reviewedByName && (
                        <div className="font-semibold">
                          {leave.reviewedByName}
                          {leave.reviewedByRole ? ` (${leave.reviewedByRole})` : ""}
                        </div>
                      )}

                      {leave.decisionNote || (
                        leave.status === "cancelled"
                          ? "Cancelled by you"
                          : "No remarks"
                      )}
                    </>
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
