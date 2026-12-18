import { useMemo, useState } from "react";
import { Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { Button } from "@/components/ui/button.jsx";

const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
const today = () => new Date().toISOString().slice(0, 10);

export function OutstandingDuesPanel({ obligations, classes, sections, heads, classId, sectionId, payments = [] }) {
  const [feeHeadId, setFeeHeadId] = useState("");
  const [dueStatus, setDueStatus] = useState("all");
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");
  const [query, setQuery] = useState("");
  const currentDate = today();
  const dues = useMemo(() => obligations.filter((row) => {
    const studentText = `${row.student?.fullName || ""} ${row.student?.admissionNumber || ""}`.toLowerCase();
    return row.status === "pending" && (!classId || row.classId === classId) && (!sectionId || row.sectionId === sectionId) && (!feeHeadId || row.components?.some((item) => item.feeHeadId === feeHeadId) || row.feeHeadId === feeHeadId) && (!dueFrom || row.dueDate >= dueFrom) && (!dueTo || row.dueDate <= dueTo) && (dueStatus === "all" || (dueStatus === "overdue" ? row.dueDate < currentDate : row.dueDate >= currentDate)) && (!query || studentText.includes(query.trim().toLowerCase()));
  }), [obligations, classId, sectionId, feeHeadId, dueFrom, dueTo, dueStatus, query, currentDate]);
  return <Panel title="Outstanding dues" description="Balances come from persisted unpaid installments. Payments must settle an installment in full.">
    <div className="flex flex-wrap gap-3 p-4">
      <label className="grid gap-1 text-sm">Search student<input className="h-10 rounded border px-2" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or admission no." /></label>
      <label className="grid gap-1 text-sm">Fee head<select className="h-10 rounded border px-2" value={feeHeadId} onChange={(event) => setFeeHeadId(event.target.value)}><option value="">All fee heads</option>{heads.map((head) => <option key={head.id} value={head.id}>{head.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Due status<select className="h-10 rounded border px-2" value={dueStatus} onChange={(event) => setDueStatus(event.target.value)}><option value="all">Pending and overdue</option><option value="overdue">Overdue only</option><option value="upcoming">Not overdue</option></select></label>
      <label className="grid gap-1 text-sm">Due from<input type="date" className="h-10 rounded border px-2" value={dueFrom} onChange={(event) => setDueFrom(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Due to<input type="date" className="h-10 rounded border px-2" value={dueTo} onChange={(event) => setDueTo(event.target.value)} /></label>
      <p className="self-end pb-2 text-sm text-muted-foreground">{dues.length} unpaid installments</p>
      {(dueFrom || dueTo) && dueFrom > dueTo && <p role="alert" className="self-end pb-2 text-sm text-destructive">Due from must be on or before due to.</p>}
      {(dueFrom || dueTo) && <Button type="button" variant="outline" size="sm" className="self-end" onClick={() => { setDueFrom(""); setDueTo(""); }}>Clear dates</Button>}
    </div>
    <WorkspaceTable caption="Outstanding fee installments" columns={[{ label: "Student" }, { label: "Admission no." }, { label: "Class / section" }, { label: "Fee head / installment" }, { label: "Due date" }, { label: "Amount due", numeric: true }, { label: "Paid", numeric: true }, { label: "Days overdue", numeric: true }, { label: "Status" }]} empty="No outstanding installments match these filters.">
      {dues.map((row) => {
        const overdueDays = row.dueDate < currentDate ? Math.floor((Date.parse(`${currentDate}T00:00:00Z`) - Date.parse(`${row.dueDate}T00:00:00Z`)) / 86400000) : 0;
        const paidAmount = payments.filter((payment) => payment.obligationId === row.id && payment.status === "confirmed").reduce((sum, payment) => sum + payment.amount, 0);
        return <tr key={row.id}><td>{row.student?.fullName}</td><td>{row.student?.admissionNumber}</td><td>{classes.find((klass) => klass.id === row.classId)?.name} / {sections.find((section) => section.id === row.sectionId)?.name}</td><td><span>{row.installmentName}{row.frequency === "combined" ? " · Combined" : ` · ${row.feeHeadName}`}</span>{row.components?.length > 0 && <ul className="text-xs text-muted-foreground">{row.components.map((item, index) => <li key={`${item.feeHeadId}-${index}`}>{item.feeHeadName}: {money(item.amount)}</li>)}</ul>}</td><td>{row.dueDate}</td><td className="text-right">{money(row.amount)}</td><td className="text-right">{money(paidAmount)}</td><td className="text-right">{overdueDays}</td><td><StatusPill tone={overdueDays ? "warning" : "muted"}>{overdueDays ? "Overdue" : "Pending"}</StatusPill></td></tr>;
      })}
    </WorkspaceTable>
  </Panel>;
}
