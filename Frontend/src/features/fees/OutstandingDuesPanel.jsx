import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { Button } from "@/components/ui/button.jsx";

const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
const today = () => new Date().toISOString().slice(0, 10);
const csvCell = (value) => {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

const AGING_BUCKETS = [
  { id: "0-30", label: "0–30 days", min: 1, max: 30 },
  { id: "31-60", label: "31–60 days", min: 31, max: 60 },
  { id: "61-90", label: "61–90 days", min: 61, max: 90 },
  { id: "90+", label: "90+ days", min: 91, max: Infinity },
];

export function OutstandingDuesPanel({ obligations, classes, sections, heads, classId, sectionId, payments = [], onCollectStudent }) {
  const [feeHeadId, setFeeHeadId] = useState("");
  const [dueStatus, setDueStatus] = useState("all");
  const [agingBucket, setAgingBucket] = useState("");
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");
  const [query, setQuery] = useState("");
  const [groupByStudent, setGroupByStudent] = useState(true);
  const currentDate = today();

  const dues = useMemo(() => obligations.filter((row) => {
    const studentText = `${row.student?.fullName || ""} ${row.student?.admissionNumber || ""}`.toLowerCase();
    return row.status === "pending" && (!classId || row.classId === classId) && (!sectionId || row.sectionId === sectionId) && (!feeHeadId || row.components?.some((item) => item.feeHeadId === feeHeadId) || row.feeHeadId === feeHeadId) && (!dueFrom || row.dueDate >= dueFrom) && (!dueTo || row.dueDate <= dueTo) && (dueStatus === "all" || (dueStatus === "overdue" ? row.dueDate < currentDate : row.dueDate >= currentDate)) && (!query || studentText.includes(query.trim().toLowerCase()));
  }), [obligations, classId, sectionId, feeHeadId, dueFrom, dueTo, dueStatus, query, currentDate]);

  const paidByObligation = useMemo(() => {
    const map = new Map();
    for (const payment of payments) {
      if (payment.status !== "confirmed") continue;
      map.set(payment.obligationId, (map.get(payment.obligationId) || 0) + Number(payment.amount || 0));
    }
    return map;
  }, [payments]);

  const agingSummary = useMemo(() => {
    return AGING_BUCKETS.map((bucket) => {
      let amount = 0;
      let count = 0;
      for (const row of dues) {
        if (row.dueDate >= currentDate) continue;
        const days = Math.floor((Date.parse(`${currentDate}T00:00:00Z`) - Date.parse(`${row.dueDate}T00:00:00Z`)) / 86400000);
        if (days >= bucket.min && days <= bucket.max) {
          amount += Number(row.amount || 0);
          count += 1;
        }
      }
      return { ...bucket, amount, count };
    });
  }, [dues, currentDate]);

  const filteredDues = useMemo(() => {
    if (!agingBucket) return dues;
    const bucket = AGING_BUCKETS.find((b) => b.id === agingBucket);
    if (!bucket) return dues;
    return dues.filter((row) => {
      if (row.dueDate >= currentDate) return false;
      const days = Math.floor((Date.parse(`${currentDate}T00:00:00Z`) - Date.parse(`${row.dueDate}T00:00:00Z`)) / 86400000);
      return days >= bucket.min && days <= bucket.max;
    });
  }, [dues, agingBucket, currentDate]);

  const groupedDues = useMemo(() => {
    const byStudent = new Map();
    for (const row of filteredDues) {
      const key = row.studentId || row.student?.id || row.student?.admissionNumber || row.id;
      const paid = paidByObligation.get(row.id) || 0;
      const overdueDays = row.dueDate < currentDate ? Math.floor((Date.parse(`${currentDate}T00:00:00Z`) - Date.parse(`${row.dueDate}T00:00:00Z`)) / 86400000) : 0;
      const existing = byStudent.get(key);
      const parts = row.components?.length
        ? row.components.map((item) => ({ label: item.feeHeadName, amount: Number(item.amount || 0) }))
        : [{ label: row.feeHeadName || row.installmentName, amount: Number(row.amount || 0) }];

      if (!existing) {
        byStudent.set(key, {
          key,
          studentId: row.studentId || row.student?.id,
          student: row.student,
          classId: row.classId,
          sectionId: row.sectionId,
          earliestDueDate: row.dueDate,
          totalDue: Number(row.amount || 0),
          totalPaid: paid,
          maxOverdueDays: overdueDays,
          installmentCount: 1,
          parts,
        });
      } else {
        if (row.dueDate < existing.earliestDueDate) existing.earliestDueDate = row.dueDate;
        existing.totalDue += Number(row.amount || 0);
        existing.totalPaid += paid;
        if (overdueDays > existing.maxOverdueDays) existing.maxOverdueDays = overdueDays;
        existing.installmentCount += 1;
        existing.parts.push(...parts);
      }
    }
    return Array.from(byStudent.values()).sort((a, b) => b.totalDue - a.totalDue);
  }, [filteredDues, paidByObligation, currentDate]);

  function exportCsv() {
    let headers;
    let rows;
    if (groupByStudent) {
      headers = ["Student", "Admission No", "Class", "Section", "Installments", "Breakdown", "Earliest Due", "Total Due (INR)", "Paid (INR)", "Days Overdue", "Status"];
      rows = groupedDues.map((g) => [
        g.student?.fullName,
        g.student?.admissionNumber,
        classes.find((k) => k.id === g.classId)?.name,
        sections.find((s) => s.id === g.sectionId)?.name,
        g.installmentCount,
        g.parts.map((p) => `${p.label}: ${(p.amount / 100).toFixed(2)}`).join("; "),
        g.earliestDueDate,
        (g.totalDue / 100).toFixed(2),
        (g.totalPaid / 100).toFixed(2),
        g.maxOverdueDays,
        g.maxOverdueDays ? "Overdue" : "Pending",
      ]);
    } else {
      headers = ["Student", "Admission No", "Class", "Section", "Installment", "Fee Head", "Due Date", "Amount Due (INR)", "Paid (INR)", "Days Overdue", "Status"];
      rows = filteredDues.map((r) => {
        const overdueDays = r.dueDate < currentDate ? Math.floor((Date.parse(`${currentDate}T00:00:00Z`) - Date.parse(`${r.dueDate}T00:00:00Z`)) / 86400000) : 0;
        const paid = paidByObligation.get(r.id) || 0;
        return [
          r.student?.fullName,
          r.student?.admissionNumber,
          classes.find((k) => k.id === r.classId)?.name,
          sections.find((s) => s.id === r.sectionId)?.name,
          r.installmentName,
          r.feeHeadName,
          r.dueDate,
          (r.amount / 100).toFixed(2),
          (paid / 100).toFixed(2),
          overdueDays,
          overdueDays ? "Overdue" : "Pending",
        ];
      });
    }
    const csv = [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `outstanding-dues-${currentDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {agingSummary.map((bucket) => {
          const active = agingBucket === bucket.id;
          return (
            <button
              key={bucket.id}
              type="button"
              onClick={() => setAgingBucket(active ? "" : bucket.id)}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                active ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted/40"
              }`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{bucket.label} overdue</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{money(bucket.amount)}</p>
              <p className="text-xs text-muted-foreground">{bucket.count} installment{bucket.count === 1 ? "" : "s"}</p>
            </button>
          );
        })}
      </div>

      <Panel
        title="Outstanding dues"
        description="Grouped as one total per student by default. Click an aging card above to filter."
        action={
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={exportCsv} disabled={!filteredDues.length}>
              <Download size={14} /> Export CSV
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setGroupByStudent((v) => !v)}>
              {groupByStudent ? "Show by installment" : "Group by student"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap gap-3 p-4">
          <label className="grid gap-1 text-sm">Search student<input className="h-10 rounded border px-2" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or admission no." /></label>
          <label className="grid gap-1 text-sm">Fee head<select className="h-10 rounded border px-2" value={feeHeadId} onChange={(event) => setFeeHeadId(event.target.value)}><option value="">All fee heads</option>{heads.map((head) => <option key={head.id} value={head.id}>{head.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Due status<select className="h-10 rounded border px-2" value={dueStatus} onChange={(event) => setDueStatus(event.target.value)}><option value="all">Pending and overdue</option><option value="overdue">Overdue only</option><option value="upcoming">Not overdue</option></select></label>
          <label className="grid gap-1 text-sm">Due from<input type="date" className="h-10 rounded border px-2" value={dueFrom} onChange={(event) => setDueFrom(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">Due to<input type="date" className="h-10 rounded border px-2" value={dueTo} onChange={(event) => setDueTo(event.target.value)} /></label>
          <p className="self-end pb-2 text-sm text-muted-foreground">
            {groupByStudent ? `${groupedDues.length} students · ${filteredDues.length} unpaid installments` : `${filteredDues.length} unpaid installments`}
          </p>
          {(dueFrom || dueTo || agingBucket) && (
            <Button type="button" variant="outline" size="sm" className="self-end" onClick={() => { setDueFrom(""); setDueTo(""); setAgingBucket(""); }}>
              Clear filters
            </Button>
          )}
        </div>

        {groupByStudent ? (
          <WorkspaceTable
            caption="Outstanding student fee totals"
            columns={[
              { label: "Student" },
              { label: "Admission no." },
              { label: "Class / section" },
              { label: "Fee breakdown" },
              { label: "Earliest due" },
              { label: "Total due", numeric: true },
              { label: "Paid", numeric: true },
              { label: "Days overdue", numeric: true },
              { label: "Status" },
              ...(onCollectStudent ? [{ label: "Action" }] : []),
            ]}
            empty="No outstanding dues match these filters."
          >
            {groupedDues.map((group) => (
              <tr key={group.key}>
                <td className="font-semibold">{group.student?.fullName}</td>
                <td>{group.student?.admissionNumber}</td>
                <td>{classes.find((klass) => klass.id === group.classId)?.name} / {sections.find((section) => section.id === group.sectionId)?.name}</td>
                <td>
                  <span className="text-xs font-medium">{group.installmentCount} unpaid installment{group.installmentCount === 1 ? "" : "s"}</span>
                  <ul className="text-xs text-muted-foreground">
                    {group.parts.map((part, idx) => <li key={`${group.key}-${idx}`}>{part.label}: {money(part.amount)}</li>)}
                  </ul>
                </td>
                <td className="whitespace-nowrap">{group.earliestDueDate}</td>
                <td className="text-right font-semibold tabular-nums">{money(group.totalDue)}</td>
                <td className="text-right tabular-nums">{money(group.totalPaid)}</td>
                <td className="text-right tabular-nums">{group.maxOverdueDays}</td>
                <td><StatusPill tone={group.maxOverdueDays ? "warning" : "muted"}>{group.maxOverdueDays ? "Overdue" : "Pending"}</StatusPill></td>
                {onCollectStudent && (
                  <td>
                    <Button type="button" size="sm" onClick={() => onCollectStudent({ id: group.studentId, fullName: group.student?.fullName, admissionNumber: group.student?.admissionNumber, classId: group.classId, sectionId: group.sectionId })}>
                      Collect
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </WorkspaceTable>
        ) : (
          <WorkspaceTable
            caption="Outstanding fee installments"
            columns={[
              { label: "Student" },
              { label: "Admission no." },
              { label: "Class / section" },
              { label: "Fee head / installment" },
              { label: "Due date" },
              { label: "Amount due", numeric: true },
              { label: "Paid", numeric: true },
              { label: "Days overdue", numeric: true },
              { label: "Status" },
            ]}
            empty="No outstanding installments match these filters."
          >
            {filteredDues.map((row) => {
              const overdueDays = row.dueDate < currentDate ? Math.floor((Date.parse(`${currentDate}T00:00:00Z`) - Date.parse(`${row.dueDate}T00:00:00Z`)) / 86400000) : 0;
              const paidAmount = paidByObligation.get(row.id) || 0;
              return (
                <tr key={row.id}>
                  <td>{row.student?.fullName}</td>
                  <td>{row.student?.admissionNumber}</td>
                  <td>{classes.find((klass) => klass.id === row.classId)?.name} / {sections.find((section) => section.id === row.sectionId)?.name}</td>
                  <td>
                    <span>{row.installmentName}{row.frequency === "combined" ? " · Combined" : ` · ${row.feeHeadName}`}</span>
                    {row.components?.length > 0 && (
                      <ul className="text-xs text-muted-foreground">
                        {row.components.map((item, index) => <li key={`${item.feeHeadId}-${index}`}>{item.feeHeadName}: {money(item.amount)}</li>)}
                      </ul>
                    )}
                  </td>
                  <td>{row.dueDate}</td>
                  <td className="text-right">{money(row.amount)}</td>
                  <td className="text-right">{money(paidAmount)}</td>
                  <td className="text-right">{overdueDays}</td>
                  <td><StatusPill tone={overdueDays ? "warning" : "muted"}>{overdueDays ? "Overdue" : "Pending"}</StatusPill></td>
                </tr>
              );
            })}
          </WorkspaceTable>
        )}
      </Panel>
    </div>
  );
}
