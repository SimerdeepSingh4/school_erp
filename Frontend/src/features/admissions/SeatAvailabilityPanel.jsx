import { useEffect, useState } from "react";
import { getSeatAvailability } from "@/api/admissionsCrm.api.js";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { compareSchoolClasses } from "@/features/school-setup/schoolGradePresets.js";

export function SeatAvailabilityPanel({ token }) {
  const [sessionId, setSessionId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getSeatAvailability(token, sessionId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          if (!sessionId && res.session?.id) setSessionId(res.session.id);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load seat availability.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, sessionId]);

  const classes = [...(data?.classes ?? [])].sort(compareSchoolClasses);
  const waitlisted = data?.waitlisted ?? [];
  const totalEnrolled = classes.reduce((sum, c) => sum + c.totalEnrolled, 0);
  const totalWaitlisted = waitlisted.length;
  const totalApprovedPending = classes.reduce((sum, c) => sum + c.approvedPendingEnrol, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-card p-4">
        <label className="grid gap-1 text-sm font-semibold">
          Academic session
          <select
            value={sessionId}
            onChange={(e) => {
              setLoading(true);
              setSessionId(e.target.value);
            }}
            className="h-10 min-w-48 rounded-md border bg-background px-2 font-normal"
          >
            {(data?.sessions ?? []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " · Current" : ""}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="rounded-md bg-muted px-3 py-1.5 font-semibold">Enrolled: {totalEnrolled}</span>
          <span className="rounded-md bg-accent px-3 py-1.5 font-semibold">Approved pending: {totalApprovedPending}</span>
          <span className="rounded-md bg-warning-surface px-3 py-1.5 font-semibold text-warning">Waitlisted: {totalWaitlisted}</span>
        </div>
      </div>

      {error && <DataState kind="error">{error}</DataState>}

      <Panel title="Class & section seat availability" description="Active placements compared against configured section capacity.">
        {loading ? (
          <DataState kind="loading">Loading seat matrix…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Seat availability by class"
              columns={[
                { label: "Class" },
                { label: "Sections" },
                { label: "Enrolled", numeric: true },
                { label: "Capacity", numeric: true },
                { label: "Available", numeric: true },
                { label: "Approved pending", numeric: true },
                { label: "Waitlisted", numeric: true },
              ]}
              empty="No classes configured for this session."
            >
              {classes.map((cls) => (
                <tr key={cls.classId}>
                  <td className="font-semibold">{cls.className}</td>
                  <td className="text-xs text-muted-foreground">
                    {cls.sections.length
                      ? cls.sections.map((s) => `${s.name} (${s.enrolled}${s.capacity ? `/${s.capacity}` : ""})`).join(", ")
                      : "No sections"}
                  </td>
                  <td className="text-right tabular-nums font-semibold">{cls.totalEnrolled}</td>
                  <td className="text-right tabular-nums">{cls.totalCapacity ?? "—"}</td>
                  <td className="text-right tabular-nums">
                    {cls.totalAvailable !== null ? (
                      <StatusPill tone={cls.totalAvailable > 0 ? "success" : "error"}>
                        {cls.totalAvailable}
                      </StatusPill>
                    ) : "—"}
                  </td>
                  <td className="text-right tabular-nums">{cls.approvedPendingEnrol}</td>
                  <td className="text-right tabular-nums">{cls.waitlistedCount}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        )}
      </Panel>

      <Panel title="Waitlisted applicants" description="Applicants currently placed on the waitlist for this session.">
        <div className="overflow-x-auto">
          <WorkspaceTable
            caption="Waitlisted applicants"
            columns={[
              { label: "Reference" },
              { label: "Applicant" },
              { label: "Class" },
              { label: "Guardian / Phone" },
              { label: "Submitted" },
            ]}
            empty="No applicants are currently waitlisted."
          >
            {waitlisted.map((item) => (
              <tr key={item.id}>
                <td className="font-mono text-xs">{item.applicationReference}</td>
                <td className="font-semibold">{item.studentName}</td>
                <td>{item.applyingClass}</td>
                <td className="text-xs">{item.guardianName} · {item.guardianPhone}</td>
                <td className="whitespace-nowrap text-xs">{new Date(item.submittedAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </WorkspaceTable>
        </div>
      </Panel>
    </div>
  );
}
