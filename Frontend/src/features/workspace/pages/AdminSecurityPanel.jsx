import { useEffect, useState } from "react";
import { fetchSecuritySettings, revokeUserSession, saveSecuritySettings } from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

export function AdminSecurityPanel({ token }) {
  const [policy, setPolicy] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchSecuritySettings(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setPolicy(res.security);
          setSessions(res.sessions ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load security settings.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  async function handleSavePolicy(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await saveSecuritySettings(token, policy);
      setPolicy(res.security);
      setNotice("Security policy updated.");
    } catch (err) {
      setError(err.message || "Could not update policy.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke(sessionId) {
    setBusyId(sessionId);
    setError("");
    setNotice("");
    try {
      await revokeUserSession(token, sessionId);
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, isActive: false, revokedAt: new Date().toISOString(), revokedReason: "admin_force_logout" } : s)),
      );
      setNotice("Session revoked.");
    } catch (err) {
      setError(err.message || "Could not revoke session.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Security & session controls"
        context="Manage password policy, login history, and force-logout active sessions"
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}

      {loading || !policy ? (
        <Panel><DataState kind="loading">Loading security settings…</DataState></Panel>
      ) : (
        <>
          <Panel title="Password & session policy">
            <form onSubmit={handleSavePolicy} className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
              <label className="grid gap-1 font-semibold">
                Minimum password length
                <input type="number" min={8} max={32} value={policy.minPasswordLength} onChange={(e) => setPolicy({ ...policy, minPasswordLength: Number(e.target.value) })} className="h-9 rounded-md border bg-background px-2 font-normal" />
              </label>
              <label className="grid gap-1 font-semibold">
                Session lifetime (hours)
                <input type="number" min={1} max={720} value={policy.sessionMaxHours} onChange={(e) => setPolicy({ ...policy, sessionMaxHours: Number(e.target.value) })} className="h-9 rounded-md border bg-background px-2 font-normal" />
              </label>
              <label className="grid gap-1 font-semibold">
                Max concurrent sessions
                <input type="number" min={1} max={20} value={policy.maxConcurrentSessions} onChange={(e) => setPolicy({ ...policy, maxConcurrentSessions: Number(e.target.value) })} className="h-9 rounded-md border bg-background px-2 font-normal" />
              </label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={policy.requireUppercase} onChange={(e) => setPolicy({ ...policy, requireUppercase: e.target.checked })} /> Require uppercase letter</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={policy.requireNumber} onChange={(e) => setPolicy({ ...policy, requireNumber: e.target.checked })} /> Require number</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={policy.requireSpecialChar} onChange={(e) => setPolicy({ ...policy, requireSpecialChar: e.target.checked })} /> Require special character</label>
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save security policy"}</Button>
              </div>
            </form>
          </Panel>

          <Panel title="Login & session history" description="Recent user sessions across your school.">
            <div className="overflow-x-auto">
              <WorkspaceTable
                caption="User sessions"
                columns={[{ label: "User" }, { label: "Started" }, { label: "Last active" }, { label: "Status" }, { label: "Action" }]}
                empty="No sessions found."
              >
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="font-semibold">{s.fullName}</div>
                      <div className="text-xs text-muted-foreground">{s.email}</div>
                    </td>
                    <td className="whitespace-nowrap text-xs">{new Date(s.createdAt).toLocaleString()}</td>
                    <td className="whitespace-nowrap text-xs">{new Date(s.updatedAt).toLocaleString()}</td>
                    <td>
                      <StatusPill tone={s.isActive ? "success" : "muted"}>
                        {s.isActive ? "Active" : s.revokedReason || "Expired"}
                      </StatusPill>
                    </td>
                    <td>
                      {s.isActive ? (
                        <Button type="button" size="sm" variant="outline" disabled={busyId === s.id} onClick={() => handleRevoke(s.id)}>
                          {busyId === s.id ? "Revoking…" : "Force logout"}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
