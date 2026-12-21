import { useMemo, useState } from "react";
import { WorkspaceTable } from "@/components/ui/workspace.jsx";

const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
const today = () => new Date().toISOString().slice(0, 10);

export function StudentLedgerTable({ obligations }) {
  const [feeHeadId, setFeeHeadId] = useState("");
  const [status, setStatus] = useState("all");
  const [installment, setInstallment] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const date = today();
  const feeHeads = [...new Map(obligations.flatMap((row) => row.components?.length ? row.components.map((item) => [item.feeHeadId, { id: item.feeHeadId, name: item.feeHeadName }]) : [[row.feeHeadId, { id: row.feeHeadId, name: row.feeHeadName }]])).values()];
  const rows = useMemo(() => obligations.filter((row) => {
    const rowStatus = row.status === "paid" ? "paid" : row.dueDate < date ? "overdue" : "pending";
    return (!feeHeadId || row.components?.some((item) => item.feeHeadId === feeHeadId) || row.feeHeadId === feeHeadId) && (status === "all" || rowStatus === status) && (!installment || row.installmentName.toLowerCase().includes(installment.trim().toLowerCase())) && (!from || row.dueDate >= from) && (!to || row.dueDate <= to);
  }), [obligations, feeHeadId, status, installment, from, to, date]);
  return <>
    <div className="flex flex-wrap gap-3 border-t p-4">
      <label className="grid gap-1 text-sm">Fee head<select className="h-10 rounded border px-2" value={feeHeadId} onChange={(event) => setFeeHeadId(event.target.value)}><option value="">All fee heads</option>{feeHeads.map((head) => <option key={head.id} value={head.id}>{head.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Installment<input className="h-10 rounded border px-2" value={installment} onChange={(event) => setInstallment(event.target.value)} placeholder="Search installment" /></label>
      <label className="grid gap-1 text-sm">Status<select className="h-10 rounded border px-2" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="overdue">Overdue</option><option value="paid">Paid</option></select></label>
      <label className="grid gap-1 text-sm">Due from<input type="date" className="h-10 rounded border px-2" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Due to<input type="date" className="h-10 rounded border px-2" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <p className="self-end pb-2 text-sm text-muted-foreground">{rows.length} installments</p>
    </div>
    <WorkspaceTable caption="Student fee ledger" columns={[{ label: "Fee head / installment" }, { label: "Due date" }, { label: "Amount", numeric: true }, { label: "Status" }]} empty="No fee obligations match these filters.">
      {rows.map((row) => <tr key={row.id}><td><span>{row.installmentName}</span>{row.components?.length ? <ul className="mt-1 text-xs text-muted-foreground">{row.components.map((item, index) => <li key={`${item.feeHeadId}-${index}`}>{item.feeHeadName}: {money(item.amount)}</li>)}</ul> : <span> · {row.feeHeadName}</span>}{(row.concessionAmount > 0 || row.lateFeeAmount > 0) && <p className="mt-1 text-xs text-muted-foreground">{row.concessionAmount > 0 ? `Concession: -${money(row.concessionAmount)}` : ""}{row.concessionAmount > 0 && row.lateFeeAmount > 0 ? " · " : ""}{row.lateFeeAmount > 0 ? `Late fee: +${money(row.lateFeeAmount)}` : ""}</p>}</td><td>{row.dueDate}</td><td className="text-right">{money(row.amount)}</td><td>{row.status === "paid" ? "Paid" : row.dueDate < date ? "Overdue" : "Pending"}</td></tr>)}
    </WorkspaceTable>
  </>;
}
