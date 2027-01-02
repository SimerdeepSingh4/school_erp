import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const todayIso = () => new Date().toISOString().slice(0, 10);

export function SubstitutionsPage({ token, session, staff = [] }) {
  const [substitutions, setSubstitutions] = useState([]);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [timetableEntryId, setTimetableEntryId] = useState("");
  const [substituteStaffIdentityId, setSubstituteStaffIdentityId] = useState("");
  const [substitutionDate, setSubstitutionDate] = useState(todayIso());

  const sessionId = session?.id ?? "";

  useEffect(() => {
    if (!sessionId) return undefined;
    const controller = new AbortController();
    Promise.all([
      apiRequest(`/api/v1/timetable/admin/substitutions?academicSessionId=${encodeURIComponent(sessionId)}`, {
        token,
        signal: controller.signal,
      }),
      apiRequest(`/api/v1/timetable/admin/entries?academicSessionId=${encodeURIComponent(sessionId)}`, {
        token,
        signal: controller.signal,
      }),
    ])
      .then(([subRes, entryRes]) => {
        if (!controller.signal.aborted) {
          setSubstitutions(subRes.substitutions ?? []);
          setEntries(entryRes.entries ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load substitutions.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, sessionId]);

  const staffName = (id) => staff.find((s) => s.id === id)?.name || `#${id}`;

  async function handleAssign(event) {
    event.preventDefault();
    setBusyId("create");
    setError("");
    setNotice("");
    try {
      const res = await apiRequest("/api/v1/timetable/admin/substitutions", {
        method: "POST",
        token,
        body: JSON.stringify({
          timetableEntryId,
          substituteStaffIdentityId,
          substitutionDate,
        }),
      });
      if (res.substitution) {
        setSubstitutions((prev) => [res.substitution, ...prev]);
      }
      setTimetableEntryId("");
      setSubstituteStaffIdentityId("");
      setShowForm(false);
      setNotice("Substitute teacher assigned.");
    } catch (err) {
      setError(err.message || "Could not assign substitute teacher.");
    } finally {
      setBusyId("");
    }
  }

  async function handleRevoke(subId) {
    setBusyId(subId);
    setError("");
    try {
      await apiRequest(`/api/v1/timetable/admin/substitutions/${encodeURIComponent(subId)}`, {
        method: "DELETE",
        token,
      });
      setSubstitutions((prev) => prev.filter((s) => s.id !== subId));
    } catch (err) {
      setError(err.message || "Could not revoke substitution.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Substitution manager"
        context={session?.name ? `Assign cover teachers for ${session.name}` : "Assign substitute teachers when staff are absent"}
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}

      <Panel
        title="Active substitutions"
        action={
          <Button
            type="button"
            size="sm"
            className="rounded-full bg-[#08A66C] px-4 font-bold text-white shadow-xs hover:bg-[#068A59]"
            disabled={!sessionId}
            onClick={() => setShowForm((v) => !v)}
            className={showForm
              ? "rounded-full border-0 bg-[#E5484D] px-4 font-bold text-white hover:bg-[#E5484D]"
              : "rounded-full border-0 bg-[#1769E8] px-4 font-bold text-white shadow-xs hover:bg-[#F08A16]"}
          >
            <Plus size={14} className={showForm ? "rotate-45 transition-transform" : "transition-transform"} />{" "}
            {showForm ? "Close" : "Assign substitute"}
          </Button>
        }
      >
        {showForm && (
          <form onSubmit={handleAssign} className="grid gap-3.5 border-b-2 border-[#F08A16] bg-[#F8FAFC] p-4 sm:grid-cols-3">
            <label className="grid gap-1.5 text-xs font-bold tracking-wide text-[#1769E8] uppercase">
              Date *
              <input
                type="date"
                required
                value={substitutionDate}
                onChange={(e) => setSubstitutionDate(e.target.value)}
                className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-medium normal-case text-[#15264B] focus:border-[#1769E8] focus:ring-2 focus:ring-[#1769E8]/15 focus:outline-none"
              />
            </label>
            <label className="grid gap-1.5 text-xs font-bold tracking-wide text-[#1769E8] uppercase">
              Timetable period *
              <select
                required
                value={timetableEntryId}
                onChange={(e) => setTimetableEntryId(e.target.value)}
                className="h-10 rounded-md border bg-background px-2 font-normal"
              >
                <option value="">Select period to cover</option>
                {entries.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.className} {entry.sectionName} · {entry.subjectName} · {entry.startsAt}–{entry.endsAt} ({entry.staffName || staffName(entry.staffIdentityId)})
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Substitute teacher *
              <select
                required
                value={substituteStaffIdentityId}
                onChange={(e) => setSubstituteStaffIdentityId(e.target.value)}
                className="h-10 rounded-md border bg-background px-2 font-normal"
              >
                <option value="">Select substitute teacher</option>
                {staff.filter((s) => s.isActive !== false).map((member) => (
                  <option key={member.id} value={member.id}>{member.name}</option>
                ))}
              </select>
            </label>
            <div className="sm:col-span-3 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={busyId === "create"}>
                {busyId === "create" ? "Assigning…" : "Save substitution"}
              </Button>
            </div>
          </form>
        )}

        {Boolean(sessionId) && loading ? (
          <DataState kind="loading">Loading substitutions…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Timetable substitutions"
              columns={[
                { label: "Date" },
                { label: "Time" },
                { label: "Original teacher" },
                { label: "Substitute teacher" },
                { label: "Status" },
                { label: "Action" },
              ]}
              empty="No substitutions assigned for this session."
            >
              {substitutions.map((sub) => (
                <tr key={sub.id}>
                  <td className="whitespace-nowrap font-medium">{sub.substitutionDate}</td>
                  <td className="whitespace-nowrap text-xs">{sub.startsAt}–{sub.endsAt}</td>
                  <td>{sub.originalStaffName || staffName(sub.originalStaffIdentityId)}</td>
                  <td className="font-semibold">{sub.substituteStaffName || staffName(sub.substituteStaffIdentityId)}</td>
                  <td>
                    <StatusPill tone={sub.revokedAt ? "muted" : "success"}>
                      {sub.revokedAt ? "Revoked" : "Active"}
                    </StatusPill>
                  </td>
                  <td>
                    {!sub.revokedAt && (
                      <Button
                        type="button"
                        size="xs"
                        disabled={busyId === sub.id}
                        onClick={() => handleRevoke(sub.id)}
                        className="rounded-full border-0 bg-[#E5484D] px-3 font-bold text-white shadow-xs transition-colors hover:bg-[#C8373C]"
                      >
                        <Trash2 size={13} /> Revoke
                      </Button>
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
