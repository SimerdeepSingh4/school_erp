import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { downloadLeaveAttachment, fetchLeaveRequests, fetchTeacherLeaveInbox, reviewLeaveRequest } from "@/api/leaves.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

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
  return "warning";
};

export function LeaveRequestsPage({ token, isPrincipal }) {
  const [leaves, setLeaves] = useState([]);
  const [teacherLeaves, setTeacherLeaves] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [notes, setNotes] = useState({});

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchLeaveRequests(
      token,
      {
        status: statusFilter === "all" ? "" : statusFilter,
        classId,
        sectionId,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setLeaves(res.leaves ?? []);
          if (res.classes?.length) setClasses(res.classes);
          if (res.sections?.length) setSections(res.sections);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load leave requests.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, statusFilter, classId, sectionId, attempt]);

  useEffect(() => {
    if (!isPrincipal) return undefined;
    const controller = new AbortController();
    fetchTeacherLeaveInbox(token, controller.signal).then((res) => setTeacherLeaves(res.leaves ?? []))
      .catch((err) => { if (!controller.signal.aborted) setError(err.message || "Could not load teacher leave requests."); });
    return () => controller.abort();
  }, [token, isPrincipal, attempt]);

  async function handleReview(leaveId, status) {
    setBusyId(leaveId);
    setError("");
    setNotice("");
    try {
      const res = await reviewLeaveRequest(token, leaveId, {
        status,
        decisionNote: (notes[leaveId] || "").trim(),
      });
      setLeaves((prev) => prev.map((item) => (item.id === leaveId ? res.leave : item)));
      setNotes((prev) => {
        const next = { ...prev };
        delete next[leaveId];
        return next;
      });
      setNotice(`Leave request marked as ${status}.`);
    } catch (err) {
      setError(err.message || "Could not update leave request.");
    } finally {
      setBusyId("");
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
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || "Could not download the document.");
    } finally {
      setDownloadingId("");
    }
  }

  const pendingCount = leaves.filter((l) => l.status === "pending").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Leave requests"
        context={
          isPrincipal
            ? "All student leave applications across the school"
            : "Student leave applications for your assigned classes"
        }
      />

      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        <label className="grid gap-1 text-sm font-semibold">
          Status
          <select
            value={statusFilter}
            onChange={(event) => {
              setLoading(true);
              setStatusFilter(event.target.value);
            }}
            className="h-10 min-w-36 rounded-md border bg-background px-2 font-normal"
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Class
          <select
            value={classId}
            onChange={(event) => {
              setLoading(true);
              setClassId(event.target.value);
              setSectionId("");
            }}
            className="h-10 min-w-40 rounded-md border bg-background px-2 font-normal"
          >
            <option value="">All classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>{cls.name}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Section
          <select
            value={sectionId}
            onChange={(event) => {
              setLoading(true);
              setSectionId(event.target.value);
            }}
            className="h-10 min-w-40 rounded-md border bg-background px-2 font-normal"
          >
            <option value="">All sections</option>
            {sections
              .filter((sec) => !classId || sec.classId === classId)
              .map((sec) => (
                <option key={sec.id} value={sec.id}>{sec.name}</option>
              ))}
          </select>
        </label>
        <div className="ml-auto text-sm text-muted-foreground">
          {pendingCount} pending in view
        </div>
      </div>

      {error && <DataState kind="error" onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }}>{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}

      <Panel title="Student leave applications">
        {loading ? (
          <DataState kind="loading">Loading leave requests…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Student leave requests"
              columns={[
                { label: "Student" },
                { label: "Class / Section" },
                { label: "Dates" },
                { label: "Days", numeric: true },
                { label: "Reason" },
                { label: "Document" },
                { label: "Status" },
                { label: "Action / Note" },
              ]}
              empty="No leave applications found for the selected filters."
            >
              {leaves.map((leave) => (
                <tr key={leave.id}>
                  <td>
                    <div className="font-semibold">{leave.studentName || `Student #${leave.studentId}`}</div>
                    {leave.admissionNumber && (
                      <div className="text-xs text-muted-foreground">{leave.admissionNumber}</div>
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    {[leave.className, leave.sectionName].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="whitespace-nowrap">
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
                    {leave.reviewedByName && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        By {leave.reviewedByName}
                        {leave.decisionNote ? ` · ${leave.decisionNote}` : ""}
                      </div>
                    )}
                  </td>
                  <td className="min-w-56">
                    {leave.status === "pending" ? (
                      <div className="grid gap-2">
                        <input
                          type="text"
                          maxLength={500}
                          value={notes[leave.id] || ""}
                          onChange={(event) =>
                            setNotes((prev) => ({ ...prev, [leave.id]: event.target.value }))
                          }
                          placeholder="Optional note"
                          className="h-9 rounded-md border bg-background px-2 text-xs"
                        />
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === leave.id}
                            onClick={() => handleReview(leave.id, "approved")}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyId === leave.id}
                            onClick={() => handleReview(leave.id, "rejected")}
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Reviewed</span>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        )}
      </Panel>
      {isPrincipal && <Panel title="Teacher leave requests">
        <div className="overflow-x-auto"><WorkspaceTable caption="Teacher leave requests" columns={[{ label: "Teacher" }, { label: "Dates" }, { label: "Reason" }, { label: "Status" }, { label: "Decision" }]} empty="No teacher leave requests.">
          {teacherLeaves.map((leave) => <tr key={leave.id}><td className="font-semibold">{leave.applicantName || "Teacher"}</td><td className="whitespace-nowrap">{leave.startDate} to {leave.endDate}</td><td>{leave.reason}</td><td><StatusPill tone={statusTone(leave.status)}>{leave.status}</StatusPill></td><td>{leave.status === "pending" ? <div className="flex gap-2"><Button size="sm" disabled={busyId === leave.id} onClick={async () => { setBusyId(leave.id); try { const res = await reviewLeaveRequest(token, leave.id, { status: "approved" }); setTeacherLeaves((old) => old.map((item) => item.id === leave.id ? res.leave : item)); } catch (err) { setError(err.message || "Could not update request."); } finally { setBusyId(""); } }}>Approve</Button><Button size="sm" variant="outline" disabled={busyId === leave.id} onClick={async () => { setBusyId(leave.id); try { const res = await reviewLeaveRequest(token, leave.id, { status: "rejected" }); setTeacherLeaves((old) => old.map((item) => item.id === leave.id ? res.leave : item)); } catch (err) { setError(err.message || "Could not update request."); } finally { setBusyId(""); } }}>Reject</Button></div> : leave.decisionNote || "Reviewed"}</td></tr>)}
        </WorkspaceTable></div>
      </Panel>}
    </div>
  );
}
