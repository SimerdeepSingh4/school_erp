import { useMemo, useState } from "react";
import { StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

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
    const rowStatus = row.status === "waived" ? "waived" : row.status === "paid" ? "paid" : row.dueDate < date ? "overdue" : "pending";
    return (!feeHeadId || row.components?.some((item) => item.feeHeadId === feeHeadId) || row.feeHeadId === feeHeadId) && (status === "all" || rowStatus === status) && (!installment || row.installmentName.toLowerCase().includes(installment.trim().toLowerCase())) && (!from || row.dueDate >= from) && (!to || row.dueDate <= to);
  }), [obligations, feeHeadId, status, installment, from, to, date]);
  return <>
    <div className="flex flex-wrap gap-3 border-t-2 border-[#B8860B] bg-[#f8fbfb] p-4">
      <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-[#057878]">Fee head<select className="h-9 rounded-lg border border-[#b9cfcf] bg-white px-2.5 text-sm font-semibold normal-case text-[#142020]" value={feeHeadId} onChange={(event) => setFeeHeadId(event.target.value)}><option value="">All fee heads</option>{feeHeads.map((head) => <option key={head.id} value={head.id}>{head.name}</option>)}</select></label>
      <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-[#057878]">Installment<input className="h-9 rounded-lg border border-[#b9cfcf] bg-white px-2.5 text-sm font-normal normal-case text-[#142020]" value={installment} onChange={(event) => setInstallment(event.target.value)} placeholder="Search installment" /></label>
      <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-[#057878]">Status<select className="h-9 rounded-lg border border-[#b9cfcf] bg-white px-2.5 text-sm font-semibold normal-case text-[#142020]" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="overdue">Overdue</option><option value="waived">Waived</option><option value="paid">Paid</option></select></label>
      <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-[#057878]">Due from<input type="date" className="h-9 rounded-lg border border-[#b9cfcf] bg-white px-2.5 text-sm font-semibold normal-case text-[#142020]" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-[#057878]">Due to<input type="date" className="h-9 rounded-lg border border-[#b9cfcf] bg-white px-2.5 text-sm font-semibold normal-case text-[#142020]" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <span className="self-end rounded-full bg-[#057878] px-3 py-1.5 text-xs font-bold text-white">{rows.length} installments</span>
    </div>
    <WorkspaceTable caption="Student fee ledger" columns={[{ label: "Fee head / installment" }, { label: "Due date" }, { label: "Amount", numeric: true }, { label: "Status" }]} empty="No fee obligations match these filters.">
      {rows.map((row) => {
        const label = row.status === "waived" ? "Waived" : row.status === "paid" ? "Paid" : row.dueDate < date ? "Overdue" : "Pending";
        const tone = label === "Paid" ? "success" : label === "Overdue" ? "error" : label === "Waived" ? "info" : "warning";
        return (
          <tr key={row.id}>
            <td>
              <span className="font-semibold text-[#142020]">{row.installmentName}</span>
              {row.concession > 0 && <p className="text-xs font-medium text-[#1B6B4F]">Concession · {money(row.concession)}</p>}
              {row.components?.length ? <ul className="mt-1 text-xs text-muted-foreground">{row.components.map((item, index) => <li key={`${item.feeHeadId}-${index}`}>{item.feeHeadName}: {money(item.amount)}</li>)}</ul> : <span className="text-muted-foreground"> · {row.feeHeadName}</span>}
            </td>
            <td className="tabular-nums text-muted-foreground">{row.dueDate}</td>
            <td className="text-right font-bold tabular-nums text-[#142020]">{money(row.amount)}</td>
            <td><StatusPill tone={tone}>{label}</StatusPill></td>
          </tr>
        );
      })}
    </WorkspaceTable>
  </>;
}
