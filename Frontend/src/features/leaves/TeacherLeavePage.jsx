import { useEffect, useState } from "react";
import { fetchMyTeacherLeaves, submitTeacherLeave } from "@/api/leaves.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const today = () => new Date().toISOString().slice(0, 10);

export function TeacherLeavePage({ token }) {
  const [leaves, setLeaves] = useState([]);
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetchMyTeacherLeaves(token, controller.signal).then((result) => setLeaves(result.leaves ?? []))
      .catch((err) => { if (!controller.signal.aborted) setError(err.message || "Could not load your requests."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);
  async function submit(event) {
    event.preventDefault(); setError(""); setNotice("");
    if (to < from || !reason.trim()) { setError("Enter valid dates and a reason for your request."); return; }
    setSaving(true);
    try {
      const result = await submitTeacherLeave(token, { startDate: from, endDate: to, reason: reason.trim() });
      setLeaves((current) => [result.leave, ...current]); setReason(""); setNotice("Request sent to the principal.");
    } catch (err) { setError(err.message || "Could not submit your request."); }
    finally { setSaving(false); }
  }
  return <div className="space-y-4"><PageHeader title="Teacher leave" context="Submit a request for principal review" />
    <Panel title="Request leave"><form onSubmit={submit} className="grid gap-3 p-4 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-semibold">From<input required type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" /></label>
      <label className="grid gap-1 text-sm font-semibold">To<input required type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" /></label>
      <label className="grid gap-1 text-sm font-semibold sm:col-span-2">Reason<textarea required maxLength={1000} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="rounded-md border bg-background p-2 font-normal" /></label>
      <div className="sm:col-span-2"><Button disabled={saving}>{saving ? "Sending…" : "Send to principal"}</Button></div>
    </form></Panel>
    {error && <DataState kind="error">{error}</DataState>}{notice && <p role="status" className="text-sm text-success">{notice}</p>}
    <Panel title="My requests">{loading ? <DataState kind="loading">Loading requests…</DataState> : <WorkspaceTable caption="My leave requests" columns={[{ label: "Dates" }, { label: "Reason" }, { label: "Status" }, { label: "Principal note" }]} empty="You have not submitted a leave request.">{leaves.map((leave) => <tr key={leave.id}><td>{leave.startDate} to {leave.endDate}</td><td>{leave.reason}</td><td><StatusPill tone={leave.status === "approved" ? "success" : leave.status === "rejected" ? "error" : "warning"}>{leave.status}</StatusPill></td><td>{leave.decisionNote || "—"}</td></tr>)}</WorkspaceTable>}</Panel>
  </div>;
}
