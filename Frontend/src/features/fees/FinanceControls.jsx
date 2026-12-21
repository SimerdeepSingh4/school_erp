import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { assignStudentFeeStructure, fetchFinanceControls, financeAction } from "@/api/fees.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

const money = value => (value / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const field = "min-h-10 min-w-0 rounded-md border bg-background px-3 text-sm";
const labels = {
  head: "Fee head", structure: "Fee structure", configure: "Configure fees", assign: "Assign fees",
  collect: "Collect fees", clear: "Clear cheques", concession: "Concession", cancel: "Receipt cancellation", refund: "Refund",
  approve: "Review requests", lock: "Lock sessions", auditAll: "Full audit", permissions: "Manage permissions",
};

export function StudentFeeActions({ data, student, dues, token, act, busy }) {
  const can = key => data.permissions.includes(key);
  const sessionId = data.session.id;
  const choices = data.structures.filter(row => row.isActive && (row.classIds?.length ? row.classIds : [row.classId]).includes(student.classId)
    && (!row.sectionId || row.sectionId === student.sectionId));
  if (data.locked || (!can("assign") && !can("concession"))) return null;
  return <div className="grid gap-3 border-b p-4">
    {can("assign") && <form className="flex flex-wrap gap-2" onSubmit={event => {
      event.preventDefault();
      const structureId = new FormData(event.currentTarget).get("structureId");
      act(() => assignStudentFeeStructure(token, { sessionId, structureId, placementId: student.placementId }),
        result => result.assigned + " installments assigned.");
    }}>
      <select name="structureId" aria-label="Active fee structure" className={field + " flex-1"} required>
        <option value="">{choices.length ? "Choose a fee structure" : "No active fee structure for this class"}</option>
        {choices.map(row => <option key={row.id} value={row.id}>{row.name || row.feeHeadId} · {money(row.amount)}</option>)}
      </select>
      <Button type="submit" disabled={busy || !choices.length}>Assign fees</Button>
    </form>}
    {can("concession") && dues.length > 0 && <details>
      <summary className="cursor-pointer font-semibold">Request a concession</summary>
      <form className="mt-3 grid gap-2" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const { targetId, amount, reason } = Object.fromEntries(new FormData(form));
        if (await act(() => financeAction(token, "concession", { targetId, sessionId, amount: Math.round(Number(amount) * 100), reason }), "Concession sent for approval.")) form.reset();
      }}>
        <select name="targetId" className={field} aria-label="Installment" required>
          {dues.map(row => <option key={row.id} value={row.id}>{row.installmentName} · {row.dueDate} · {money(row.amount)}</option>)}
        </select>
        <input className={field} name="amount" aria-label="Concession in rupees" type="number" min="0.01" step="0.01" placeholder="Concession in rupees" required />
        <input className={field} name="reason" aria-label="Concession reason" placeholder="Reason" maxLength={500} required />
        <Button type="submit" disabled={busy}>Send for approval</Button>
      </form>
    </details>}
  </div>;
}

export function PaymentActions({ data, payment, act, token, busy }) {
  if (data.locked) return null;
  if (payment.status === "pending-clearance" && data.permissions.includes("clear")) {
    return <Button size="sm" variant="outline" disabled={busy} onClick={() =>
      act(() => financeAction(token, "payments/" + encodeURIComponent(payment.id) + "/clear-cheque", {}), "Cheque cleared.")}>Confirm clearance</Button>;
  }
  if (payment.status !== "confirmed") return null;
  return ["refund", "cancel"].filter(key => data.permissions.includes(key)).map(key =>
    <Button key={key} size="sm" variant="outline" disabled={busy} onClick={() => {
      const reason = window.prompt(labels[key] + " · " + payment.receiptNumber + " · " + money(payment.amount) + "\nEnter a reason for review.");
      if (reason?.trim()) act(() => financeAction(token, key, { sessionId: data.session.id, targetId: payment.id, reason }), "Request sent for approval.");
    }}>{key === "refund" ? "Request refund" : "Request cancellation"}</Button>);
}

function RequestDetails({ row, data }) {
  const p = row.preview;
  const lookup = (records, id) => records.find(item => item.id === id)?.name || id;
  return <div className="grid gap-1 text-sm">
    <strong>{labels[row.kind]} · {p.prior && p.prior + " → "}{p.name} {p.receipt} {p.amount != null && money(p.amount)}</strong>
    <span>{row.requester} · {new Date(row.createdAt).toLocaleString()} · {row.status}
      {row.reviewer && " · Reviewed by " + row.reviewer}{row.processor && " · Processed by " + row.processor}</span>
    {row.kind === "head" && <span>School-wide · {p.isActive ? "Active" : "Inactive"}</span>}
    {p.installment && <span>{p.installment} · {p.dueDate} {row.kind === "concession" && " · Remaining " + money(p.original - p.amount)}</span>}
    {p.items && <details>
      <summary className="cursor-pointer">{p.classIds.map(id => lookup(data.classes, id)).join(", ")} · {lookup(data.sections, p.sectionId) || "All sections"} · {p.status} · View schedule</summary>
      {p.affected > 0 && <strong>{p.affected} existing dues will be replaced.</strong>}
      {p.items.map((item, index) => <div className="mt-2" key={index}>
        <b>{lookup(data.heads, item.feeHeadId)} · {money(item.amount)} · {item.frequency}</b>
        {item.installments.map((part, i) => <div key={i}>{part.name} · {part.dueDate} · {money(part.amount)}</div>)}
      </div>)}
    </details>}
    {row.reason && <span>Reason · {row.reason}</span>}
    {row.note && <span>Rejected · {row.note}</span>}
    {row.reference && <span>Payout · {row.reference}</span>}
  </div>;
}

export function FinanceControls({ token, data, busy, act, refresh }) {
  const [page, setPage] = useState(1);
  const client = useQueryClient();
  const sessionId = data.session?.id;
  const query = useQuery({
    queryKey: ["finance-controls", token, sessionId, page, refresh],
    queryFn: ({ signal }) => fetchFinanceControls(token, sessionId, page, signal),
    enabled: Boolean(sessionId),
  });
  if (!sessionId) return <DataState>Choose an academic session.</DataState>;
  if (query.isError) return <DataState kind="error" onRetry={() => query.refetch()}>{query.error.message}</DataState>;
  if (!query.data) return <DataState kind="loading">Loading requests…</DataState>;
  const { requests, permissions, locked, closed, events, more, settings } = query.data;
  const can = key => permissions.includes(key);
  const send = (path, body, message) => act(async () => {
    const result = await financeAction(token, path, body);
    if (path === "permissions") await client.invalidateQueries({ queryKey: ["finance-access"] });
    return result;
  }, message);
  function decide(row, action) {
    const body = { action };
    if (action === "reject") body.note = window.prompt("Why are you rejecting this request?");
    if (action === "process") body.reference = window.prompt("Record the reference for the completed external payout. This reopens the installment.");
    if (action === "approve" && !window.confirm("Approve this " + labels[row.kind].toLowerCase() + " request?" +
      (row.kind === "cancel" ? " The installment will become due again." : ""))) return;
    if (action === "reject" && !body.note?.trim() || action === "process" && !body.reference?.trim()) return;
    send("requests/" + row.id, body, "Request updated.");
  }
  return <>
    <Panel title="Finance requests" description="Open requests and the latest 30 decisions. Fee heads apply across sessions."
      action={<Button size="sm" variant="outline" onClick={() => query.refetch()}>Refresh</Button>}>
      {!requests.length && <DataState>No requests to review.</DataState>}
      {requests.map(row => <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4" key={row.id}>
        <RequestDetails row={row} data={data} />
        {can("approve") && row.status === "pending" && (row.own ? <span>Needs another principal</span> :
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(row, "reject")}>Reject</Button>
            <Button size="sm" disabled={busy || (locked && row.kind !== "head")} onClick={() => decide(row, "approve")}>Approve</Button>
          </div>)}
        {can("refund") && row.status === "approved" && !row.reviewed &&
          <Button disabled={busy || locked} onClick={() => decide(row, "process")}>Record completed payout</Button>}
      </div>)}
    </Panel>
    {can("lock") && <Panel title="Financial session" description={closed ? "Academic session closed" : locked ? "Session locked" : "Session open"}>
      <div className="p-4"><Button disabled={busy || closed} variant="outline" onClick={() => {
        const reason = window.prompt((locked ? "Unlock " : "Lock ") + data.session.name + " · Enter a reason");
        if (reason?.trim()) send("lock", { sessionId, locked: !locked, reason }, "Session lock updated.");
      }}>{locked ? "Unlock session" : "Lock session"}</Button></div>
    </Panel>}
    {settings && <Panel title="Additional permissions" description="Applies to everyone with the selected role in this school. Clear additional grants to restore defaults.">
      {Object.entries(settings.templates).map(([role, defaults]) => <form key={role + JSON.stringify(settings.extra[role])} className="grid gap-2 border-b p-4" onSubmit={event => {
        event.preventDefault();
        const extra = new FormData(event.currentTarget).getAll("extra");
        if (window.confirm("Apply these permissions to all " + role + " users?")) send("permissions", { role, extra }, "Permissions updated.");
      }}>
        <h3 className="font-semibold capitalize">{role}</h3>
        <p className="text-sm">Default access · {defaults.map(key => labels[key]).join(", ")}</p>
        <div className="flex flex-wrap items-center gap-3">
          {settings.delegable.filter(key => !defaults.includes(key)).map(key =>
            <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" name="extra" value={key} defaultChecked={settings.extra[role]?.includes(key)} />{labels[key]}</label>)}
          <Button type="submit" size="sm" variant="outline" disabled={busy}>Save permissions</Button>
        </div>
      </form>)}
    </Panel>}
    <Panel title={can("auditAll") ? "Financial audit · all sessions" : "My financial activity · all sessions"}>
      <WorkspaceTable caption="Financial audit" columns={[{ label: "When" }, { label: "Who" }, { label: "Action" }, { label: "Record" }]} empty="No activity recorded.">
        {events.map(event => <tr key={event.id}><td>{new Date(event.createdAt).toLocaleString()}</td><td>{event.actor}</td>
          <td>{event.action.slice(4).replaceAll(".", " ").replaceAll("_", " ")}</td>
          <td><details><summary className="cursor-pointer">{event.targetType} · {event.targetId}</summary>
            <pre className="max-w-sm whitespace-pre-wrap text-xs">{JSON.stringify(event.metadata, null, 2)}</pre></details></td></tr>)}
      </WorkspaceTable>
      <div className="flex items-center justify-end gap-3 p-3"><Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
        {page}<Button variant="outline" disabled={!more} onClick={() => setPage(page + 1)}>Next</Button></div>
    </Panel>
  </>;
}
