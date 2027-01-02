
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Download, FileText, XCircle } from "lucide-react";
import {
  downloadLeaveAttachment,
  fetchLeaveRequests,
  fetchTeacherLeaveInbox,
  reviewLeaveRequest,
} from "@/api/leaves.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import {
  DataState,
  KpiTile,
  Panel,
  StatusPill,
  WorkspaceTable,
} from "@/components/ui/workspace.jsx";

function countDays(startDate, endDate) {
  if (!startDate || !endDate) return 0;

  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return 0;
  }

  return Math.floor((end - start) / 86400000) + 1;
}

function statusTone(status) {
  if (status === "approved") return "success";
  if (status === "rejected") return "error";
  return "warning";
}

export function LeaveRequestsPage({ token, isPrincipal, canReviewStaffLeaves = false }) {
  const [leaves, setLeaves] = useState([]);
  const [teacherLeaves, setTeacherLeaves] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);

  const [statusFilter, setStatusFilter] = useState("all");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");

  const [notes, setNotes] = useState({});
  const [loadedKey, setLoadedKey] = useState("");
  const [busyId, setBusyId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  const requestKey = `${token}:${statusFilter}:${classId}:${sectionId}:${attempt}`;
  const loading = loadedKey !== requestKey;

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
          setClasses(res.classes ?? []);
          setSections(res.sections ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message || "Could not load leave requests.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedKey(requestKey);
      });

    return () => controller.abort();
  }, [token, statusFilter, classId, sectionId, attempt, requestKey]);

  useEffect(() => {
    if (!canReviewStaffLeaves) return undefined;

    const controller = new AbortController();

    fetchTeacherLeaveInbox(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setTeacherLeaves(res.leaves ?? []);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message || "Could not load staff leave requests.");
        }
      });

    return () => controller.abort();
  }, [token, canReviewStaffLeaves, attempt]);

  async function handleReview(leaveId, status, type = "student") {
    const decisionNote = (notes[leaveId] || "").trim();

    if (status === "rejected" && !decisionNote) {
      setError("Please enter remarks before rejecting the leave.");
      return;
    }

    setBusyId(leaveId);
    setError("");
    setNotice("");

    try {
      const res = await reviewLeaveRequest(token, leaveId, {
        status,
        decisionNote,
      });

      if (type === "teacher") {
        setTeacherLeaves((prev) =>
          prev.map((item) => item.id === leaveId ? res.leave : item),
        );
      } else {
        setLeaves((prev) =>
          prev.map((item) => item.id === leaveId ? res.leave : item),
        );
      }

      setNotes((prev) => {
        const next = { ...prev };
        delete next[leaveId];
        return next;
      });

      setNotice(`Leave request ${status}.`);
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

  const pendingCount = leaves.filter((leave) => leave.status === "pending").length;

  function reviewControls(leave, type = "student") {
    if (leave.status !== "pending") {
      return (
        <div className="text-xs text-muted-foreground">
          {leave.reviewedByName || "Reviewed"}
          {leave.decisionNote && <p>{leave.decisionNote}</p>}
        </div>
      );
    }

    return (
      <div className="grid min-w-48 gap-2">
        <input
          type="text"
          maxLength={500}
          value={notes[leave.id] || ""}
          onChange={(event) =>
            setNotes((prev) => ({
              ...prev,
              [leave.id]: event.target.value,
            }))
          }
          placeholder="Remarks (required for rejection)"
          className="h-9 rounded-md border bg-background px-2 text-xs"
        />

        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={busyId === leave.id}
            onClick={() => handleReview(leave.id, "approved", type)}
          >
            Approve
          </Button>

          <Button
            size="sm"
            variant="outline"
            disabled={busyId === leave.id}
            onClick={() => handleReview(leave.id, "rejected", type)}
          >
            Reject
          </Button>
        </div>
      </div>
    );
  }

  const allRequests = canReviewStaffLeaves ? [...leaves, ...teacherLeaves] : leaves;
  const totalRequests = allRequests.length;
  const approvedRequests = allRequests.filter((l) => l.status === "approved").length;
  const rejectedRequests = allRequests.filter((l) => l.status === "rejected").length;
  const totalPendingRequests = allRequests.filter((l) => l.status === "pending").length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leave requests"
        context={
          canReviewStaffLeaves && isPrincipal
            ? "Review student and staff leave applications"
            : canReviewStaffLeaves
              ? "Review all staff leave applications and student leaves"
              : "Student leave applications for your assigned classes"
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          label="Total Requests"
          value={totalRequests}
          detail="In current view"
          icon={FileText}
          tone="coral"
          onClick={() => setStatusFilter("all")}
          actionLabel="View All →"
        />
        <KpiTile
          label="Pending Review"
          value={totalPendingRequests}
          detail="Awaiting decision"
          icon={Clock}
          tone="amber"
          onClick={() => setStatusFilter("pending")}
          actionLabel="Review →"
        />
        <KpiTile
          label="Approved"
          value={approvedRequests}
          detail="Granted leaves"
          icon={CheckCircle2}
          tone="emerald"
          onClick={() => setStatusFilter("approved")}
          actionLabel="Filter →"
        />
        <KpiTile
          label="Rejected"
          value={rejectedRequests}
          detail="Declined requests"
          icon={XCircle}
          tone="danger"
          onClick={() => setStatusFilter("rejected")}
          actionLabel="Filter →"
        />
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_3px_14px_rgba(11,31,73,0.05)]">
        <label className="grid min-w-[160px] gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase">
          Status
          <SelectField
            size="compact"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
            }}
            className="h-9.5 normal-case"
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </SelectField>
        </label>

        <label className="grid min-w-[160px] gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase">
          Class
          <SelectField
            size="compact"
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setSectionId("");
            }}
            className="h-9.5 normal-case"
          >
            <option value="">All classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>{cls.name}</option>
            ))}
          </SelectField>
        </label>

        <label className="grid min-w-[160px] gap-1 text-xs font-bold tracking-wide text-[#0B1F49] uppercase">
          Section
          <SelectField
            size="compact"
            value={sectionId}
            onChange={(e) => {
              setSectionId(e.target.value);
            }}
            className="h-9.5 normal-case"
          >
            <option value="">All sections</option>
            {sections
              .filter((sec) => !classId || sec.classId === classId)
              .map((sec) => (
                <option key={sec.id} value={sec.id}>{sec.name}</option>
              ))}
          </SelectField>
        </label>

        <span className="ml-auto rounded-full bg-[#EAF2FF] px-3 py-1 text-xs font-bold text-[#1769E8] tabular-nums">
          {pendingCount} pending in view
        </span>
      </div>

      {error && (
        <DataState
          kind="error"
          onRetry={() => {
            setAttempt((n) => n + 1);
          }}
        >
          {error}
        </DataState>
      )}

      {notice && (
        <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">
          {notice}
        </p>
      )}

      <Panel accent="blue" title="Student leave applications">
        {loading ? (
          <DataState kind="loading">Loading leave requests...</DataState>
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
                { label: "Action / Remarks" },
              ]}
              empty="No student leave applications found."
            >
              {leaves.map((leave) => (
                <tr key={leave.id}>
                  <td>
                    <div className="font-semibold">
                      {leave.studentName || `Student #${leave.studentId}`}
                    </div>
                    {leave.admissionNumber && (
                      <div className="text-xs text-muted-foreground">
                        {leave.admissionNumber}
                      </div>
                    )}
                  </td>

                  <td className="whitespace-nowrap">
                    {[leave.className, leave.sectionName].filter(Boolean).join(" · ") || "—"}
                  </td>

                  <td className="whitespace-nowrap">
                    {leave.startDate} to {leave.endDate}
                  </td>

                  <td className="text-right tabular-nums">
                    {countDays(leave.startDate, leave.endDate)}
                  </td>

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

                  <td>{reviewControls(leave)}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        )}
      </Panel>

      {canReviewStaffLeaves && (
        <Panel accent="purple" title="Staff leave applications">
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Staff leave requests"
              columns={[
                { label: "Staff" },
                { label: "Dates" },
                { label: "Category" },
                { label: "Reason" },
                { label: "Document" },
                { label: "Status" },
                { label: "Action / Remarks" },
              ]}
              empty="No staff leave requests."
            >
              {teacherLeaves.map((leave) => (
                <tr key={leave.id}>
                  <td className="font-semibold">
                    {leave.applicantName || "Teacher"}
                  </td>

                  <td className="whitespace-nowrap">
                    {leave.startDate} to {leave.endDate}
                  </td>

                  <td className="capitalize">{leave.leaveType || "—"}</td>

                  <td className="max-w-xs">{leave.reason}</td>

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

                  <td>{reviewControls(leave, "teacher")}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        </Panel>
      )}
    </div>
  );
}
