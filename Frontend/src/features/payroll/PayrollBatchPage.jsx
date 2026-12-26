import { useEffect, useState } from "react";
import { Download, Mail, Play, Wallet } from "lucide-react";
import {
  dispatchPayrollEmails,
  downloadPayrollNeftCsv,
  fetchPayrollBatch,
  fetchPayrollBatches,
  fetchSalaryStructures,
  generatePayrollBatch,
  saveSalaryStructure,
  transitionPayrollBatch,
  updatePayrollBatchItem,
} from "@/api/hr.api.js";
import { downloadAdminSalarySlipPdf } from "@/api/payroll.api.js";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function batchTone(status) {
  if (status === "disbursed" || status === "locked") return "success";
  if (status === "approved") return "info";
  if (status === "pending_approval") return "warning";
  return "muted";
}

export function PayrollBatchPage({ token, user }) {
  const [tab, setTab] = useState("batches");
  const [employees, setEmployees] = useState([]);
  const [batches, setBatches] = useState([]);
  const [activeBatch, setActiveBatch] = useState(null);
  const [activeSlips, setActiveSlips] = useState([]);
  const [structForm, setStructForm] = useState({
    staffIdentityId: "",
    basicSalary: 25000,
    hra: 8000,
    da: 2000,
    otherAllowances: 1500,
    pfEnabled: true,
    esiEnabled: true,
    professionalTax: 200,
    tdsMonthly: 0,
    bankName: "",
    bankAccountNumber: "",
    ifscCode: "",
    panNumber: "",
    uanNumber: "",
  });
  const now = new Date();
  const [genForm, setGenForm] = useState({ month: now.getMonth() + 1, year: now.getFullYear(), workingDays: 26 });
  const [editingSlipId, setEditingSlipId] = useState("");
  const [slipDraft, setSlipDraft] = useState({ arrears: 0, lopDays: 0, otherDeductions: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canApprove = user?.roles?.some((r) => ["admin", "principal"].includes(r));

  async function loadAll() {
    const [sRes, bRes] = await Promise.all([fetchSalaryStructures(token), fetchPayrollBatches(token)]);
    const list = sRes.employees ?? [];
    setEmployees(list);
    setBatches(bRes.batches ?? []);
    if (list[0] && !structForm.staffIdentityId) {
      loadEmployeeStructure(list[0]);
    }
  }

  function loadEmployeeStructure(emp) {
    const st = emp?.structure;
    setStructForm({
      staffIdentityId: emp.staffIdentityId,
      basicSalary: st?.basicSalary ?? 25000,
      hra: st?.hra ?? 0,
      da: st?.da ?? 0,
      otherAllowances: st?.otherAllowances ?? 0,
      pfEnabled: st?.pfEnabled !== false,
      esiEnabled: st?.esiEnabled !== false,
      professionalTax: st?.professionalTax ?? 200,
      tdsMonthly: st?.tdsMonthly ?? 0,
      bankName: st?.bankName ?? "",
      bankAccountNumber: st?.bankAccountNumber ?? "",
      ifscCode: st?.ifscCode ?? "",
      panNumber: st?.panNumber ?? "",
      uanNumber: st?.uanNumber ?? "",
    });
  }

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchSalaryStructures(token, controller.signal),
      fetchPayrollBatches(token, controller.signal),
    ]).then(([sRes, bRes]) => {
      if (controller.signal.aborted) return;
      const list = sRes.employees ?? [];
      setEmployees(list);
      setBatches(bRes.batches ?? []);
      if (list[0]) {
        setStructForm((cur) => (cur.staffIdentityId ? cur : {
          staffIdentityId: list[0].staffIdentityId,
          basicSalary: list[0].structure?.basicSalary ?? 25000,
          hra: list[0].structure?.hra ?? 0,
          da: list[0].structure?.da ?? 0,
          otherAllowances: list[0].structure?.otherAllowances ?? 0,
          pfEnabled: list[0].structure?.pfEnabled !== false,
          esiEnabled: list[0].structure?.esiEnabled !== false,
          professionalTax: list[0].structure?.professionalTax ?? 200,
          tdsMonthly: list[0].structure?.tdsMonthly ?? 0,
          bankName: list[0].structure?.bankName ?? "",
          bankAccountNumber: list[0].structure?.bankAccountNumber ?? "",
          ifscCode: list[0].structure?.ifscCode ?? "",
          panNumber: list[0].structure?.panNumber ?? "",
          uanNumber: list[0].structure?.uanNumber ?? "",
        }));
      }
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message || "Could not load payroll data.");
    });
    return () => controller.abort();
  }, [token]);

  async function openBatch(batchId) {
    setError("");
    const res = await fetchPayrollBatch(token, batchId);
    setActiveBatch(res.batch);
    setActiveSlips(res.slips ?? []);
  }

  async function runAction(fn, msg) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      if (msg) setNotice(msg);
    } catch (err) {
      setError(err.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payroll Batch Runs"
        context="Salary structures, PF/ESI/PT/TDS & LOP calculation, arrears, NEFT advice CSV, PDF payslips & email dispatch"
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}

      <ModuleNavigation
        label="Payroll sections"
        items={[
          { id: "batches", label: "Payroll batches", icon: Play },
          { id: "structures", label: "Salary structures", icon: Wallet },
        ]}
        current={tab}
        onSelect={setTab}
      />

      {tab === "structures" ? (
        <>
          <Panel title="Edit employee salary structure" description="PF (12% capped at ₹15,000 basic) and ESI (0.75% when gross ≤ ₹21,000) compute automatically during batch runs.">
            <form onSubmit={(e) => { e.preventDefault(); runAction(async () => { await saveSalaryStructure(token, structForm.staffIdentityId, structForm); await loadAll(); }, "Salary structure saved."); }} className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
                Employee
                <select className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.staffIdentityId} onChange={(e) => { const found = employees.find((x) => x.staffIdentityId === e.target.value); if (found) loadEmployeeStructure(found); }}>
                  {employees.map((emp) => <option key={emp.staffIdentityId} value={emp.staffIdentityId}>{emp.fullName} ({emp.employeeCode}){emp.structure ? " · Configured" : ""}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-semibold">Basic (₹)<input type="number" min={0} className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.basicSalary} onChange={(e) => setStructForm({ ...structForm, basicSalary: Number(e.target.value) })} /></label>
              <label className="grid gap-1 text-sm font-semibold">HRA (₹)<input type="number" min={0} className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.hra} onChange={(e) => setStructForm({ ...structForm, hra: Number(e.target.value) })} /></label>
              <label className="grid gap-1 text-sm font-semibold">DA (₹)<input type="number" min={0} className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.da} onChange={(e) => setStructForm({ ...structForm, da: Number(e.target.value) })} /></label>
              <label className="grid gap-1 text-sm font-semibold">Other Allowances (₹)<input type="number" min={0} className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.otherAllowances} onChange={(e) => setStructForm({ ...structForm, otherAllowances: Number(e.target.value) })} /></label>
              <label className="grid gap-1 text-sm font-semibold">Prof. Tax (₹)<input type="number" min={0} className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.professionalTax} onChange={(e) => setStructForm({ ...structForm, professionalTax: Number(e.target.value) })} /></label>
              <label className="grid gap-1 text-sm font-semibold">Monthly TDS (₹)<input type="number" min={0} className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.tdsMonthly} onChange={(e) => setStructForm({ ...structForm, tdsMonthly: Number(e.target.value) })} /></label>
              <label className="grid gap-1 text-sm font-semibold">Bank Name<input className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.bankName} onChange={(e) => setStructForm({ ...structForm, bankName: e.target.value })} /></label>
              <label className="grid gap-1 text-sm font-semibold">Account Number<input className="h-10 rounded-md border bg-card px-3 font-normal" value={structForm.bankAccountNumber} onChange={(e) => setStructForm({ ...structForm, bankAccountNumber: e.target.value })} /></label>
              <label className="grid gap-1 text-sm font-semibold">IFSC Code<input className="h-10 rounded-md border bg-card px-3 font-normal uppercase" value={structForm.ifscCode} onChange={(e) => setStructForm({ ...structForm, ifscCode: e.target.value })} /></label>
              <label className="grid gap-1 text-sm font-semibold">PAN / UAN<input className="h-10 rounded-md border bg-card px-3 font-normal uppercase" placeholder="PAN" value={structForm.panNumber} onChange={(e) => setStructForm({ ...structForm, panNumber: e.target.value })} /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={structForm.pfEnabled} onChange={(e) => setStructForm({ ...structForm, pfEnabled: e.target.checked })} /> Enable PF (12%)</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={structForm.esiEnabled} onChange={(e) => setStructForm({ ...structForm, esiEnabled: e.target.checked })} /> Enable ESI (0.75%)</label>
              <div className="sm:col-span-2"><Button type="submit" disabled={busy || !structForm.staffIdentityId}>Save structure</Button></div>
            </form>
          </Panel>
          <Panel title="Configured structures">
            <WorkspaceTable caption="Salary structures" columns={[{ label: "Employee" }, { label: "Basic", numeric: true }, { label: "Gross", numeric: true }, { label: "Bank / IFSC" }, { label: "Status" }]} empty="No employees found.">
              {employees.map((emp) => {
                const st = emp.structure;
                const gross = st ? (st.basicSalary + st.hra + st.da + st.otherAllowances) : 0;
                return (
                  <tr key={emp.staffIdentityId}>
                    <td><button type="button" className="text-left font-semibold hover:underline" onClick={() => loadEmployeeStructure(emp)}>{emp.fullName}</button><span className="block text-xs text-muted-foreground">{emp.employeeCode}</span></td>
                    <td className="text-right tabular-nums">{st ? inr(st.basicSalary) : "—"}</td>
                    <td className="text-right font-semibold tabular-nums">{st ? inr(gross) : "—"}</td>
                    <td className="text-xs">{st?.bankName ? `${st.bankName} · ${st.ifscCode}` : "—"}</td>
                    <td><StatusPill tone={st ? "success" : "warning"}>{st ? "Configured" : "Missing"}</StatusPill></td>
                  </tr>
                );
              })}
            </WorkspaceTable>
          </Panel>
        </>
      ) : (
        <>
          <Panel title="Generate monthly payroll batch" description="Auto-pulls attendance LOP days, applies PF/ESI/PT/TDS, and creates draft salary slips for all employees with configured salary structures.">
            <form onSubmit={(e) => { e.preventDefault(); runAction(async () => { const res = await generatePayrollBatch(token, genForm); await loadAll(); if (res.batch?.id) await openBatch(res.batch.id); }, "Payroll batch generated."); }} className="flex flex-wrap items-end gap-3 p-4">
              <label className="grid gap-1 text-sm font-semibold">Month<input type="number" min={1} max={12} className="h-10 w-24 rounded-md border bg-card px-3 font-normal" value={genForm.month} onChange={(e) => setGenForm({ ...genForm, month: Number(e.target.value) })} /></label>
              <label className="grid gap-1 text-sm font-semibold">Year<input type="number" min={2020} max={2100} className="h-10 w-28 rounded-md border bg-card px-3 font-normal" value={genForm.year} onChange={(e) => setGenForm({ ...genForm, year: Number(e.target.value) })} /></label>
              <label className="grid gap-1 text-sm font-semibold">Working days<input type="number" min={1} max={31} className="h-10 w-28 rounded-md border bg-card px-3 font-normal" value={genForm.workingDays} onChange={(e) => setGenForm({ ...genForm, workingDays: Number(e.target.value) })} /></label>
              <Button type="submit" disabled={busy}><Play size={14} aria-hidden="true" /> Generate / Recalculate draft</Button>
            </form>
          </Panel>

          <Panel title="Payroll batches">
            <WorkspaceTable caption="Payroll batches" columns={[{ label: "Month" }, { label: "Employees", numeric: true }, { label: "Gross", numeric: true }, { label: "Deductions", numeric: true }, { label: "Net Payable", numeric: true }, { label: "Status" }, { label: "Action" }]} empty="No payroll batches generated yet.">
              {batches.map((b) => (
                <tr key={b.id}>
                  <td className="font-semibold">{b.salaryMonth}</td>
                  <td className="text-right tabular-nums">{b.totalEmployees}</td>
                  <td className="text-right tabular-nums">{inr(b.totalGross)}</td>
                  <td className="text-right tabular-nums">{inr(b.totalDeductions)}</td>
                  <td className="text-right font-semibold tabular-nums">{inr(b.totalNet)}</td>
                  <td><StatusPill tone={batchTone(b.status)}>{b.status.replaceAll("_", " ")}</StatusPill></td>
                  <td><Button size="sm" variant="outline" onClick={() => openBatch(b.id)}>Open</Button></td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>

          {activeBatch && (
            <Panel
              title={`Batch: ${activeBatch.salaryMonth} (${activeBatch.status.replaceAll("_", " ")})`}
              description={`Net: ${inr(activeBatch.totalNet)} · LOP: ${inr(activeBatch.totalLop)} · Arrears: ${inr(activeBatch.totalArrears)}`}
              action={
                <div className="flex flex-wrap gap-2">
                  {activeBatch.status === "draft" && <Button size="sm" disabled={busy} onClick={() => runAction(async () => { await transitionPayrollBatch(token, activeBatch.id, "submit"); await openBatch(activeBatch.id); await loadAll(); }, "Batch submitted for approval.")}>Submit</Button>}
                  {activeBatch.status === "pending_approval" && canApprove && <Button size="sm" disabled={busy} onClick={() => runAction(async () => { await transitionPayrollBatch(token, activeBatch.id, "approve"); await openBatch(activeBatch.id); await loadAll(); }, "Batch approved.")}>Approve</Button>}
                  {activeBatch.status === "approved" && <Button size="sm" disabled={busy} onClick={() => runAction(async () => { await transitionPayrollBatch(token, activeBatch.id, "disburse"); await openBatch(activeBatch.id); await loadAll(); }, "Batch marked disbursed.")}>Disburse</Button>}
                  {activeBatch.status === "disbursed" && <Button size="sm" disabled={busy} onClick={() => runAction(async () => { await transitionPayrollBatch(token, activeBatch.id, "lock"); await openBatch(activeBatch.id); await loadAll(); }, "Batch locked.")}>Lock</Button>}
                  <Button size="sm" variant="outline" onClick={() => downloadPayrollNeftCsv(token, activeBatch.id).then((blob) => triggerDownload(blob, `neft-advice-${activeBatch.year}-${activeBatch.month}.csv`))}>
                    <Download size={14} aria-hidden="true" /> NEFT CSV
                  </Button>
                  {["approved", "disbursed", "locked"].includes(activeBatch.status) && (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => runAction(async () => { const res = await dispatchPayrollEmails(token, activeBatch.id); setNotice(res.summary?.reason || "Email dispatch processed."); })}>
                      <Mail size={14} aria-hidden="true" /> Dispatch emails
                    </Button>
                  )}
                </div>
              }
            >
              <WorkspaceTable caption="Batch salary slips" columns={[{ label: "Employee" }, { label: "Gross", numeric: true }, { label: "Arrears", numeric: true }, { label: "PF / ESI / PT / TDS", numeric: true }, { label: "LOP", numeric: true }, { label: "Net", numeric: true }, { label: "Actions" }]} empty="No slips in batch.">
                {activeSlips.map((s) => (
                  <tr key={s.id}>
                    <td><span className="font-semibold">{s.employeeName}</span><span className="block text-xs text-muted-foreground">{s.employeeCode} · {s.paidDays ?? activeBatch.workingDays}/{activeBatch.workingDays} days</span></td>
                    <td className="text-right tabular-nums">{inr(s.grossEarnings)}</td>
                    <td className="text-right tabular-nums">
                      {editingSlipId === s.id ? <input type="number" min={0} className="h-8 w-20 rounded border px-1 text-right" value={slipDraft.arrears} onChange={(e) => setSlipDraft({ ...slipDraft, arrears: Number(e.target.value) })} /> : inr(s.arrears)}
                    </td>
                    <td className="text-right text-xs tabular-nums">
                      {inr((s.deductions?.providentFund || 0) + (s.deductions?.esi || 0) + (s.deductions?.professionalTax || 0) + (s.deductions?.tds || 0))}
                    </td>
                    <td className="text-right tabular-nums">
                      {editingSlipId === s.id ? <input type="number" min={0} max={activeBatch.workingDays} step="0.5" className="h-8 w-16 rounded border px-1 text-right" value={slipDraft.lopDays} onChange={(e) => setSlipDraft({ ...slipDraft, lopDays: Number(e.target.value) })} /> : `${s.lopDays || 0}d (${inr(s.deductions?.lopDeduction)})`}
                    </td>
                    <td className="text-right font-semibold tabular-nums">{inr(s.netSalary)}</td>
                    <td className="flex flex-wrap gap-1">
                      {activeBatch.status === "draft" && (
                        editingSlipId === s.id ? (
                          <Button size="sm" disabled={busy} onClick={() => runAction(async () => { await updatePayrollBatchItem(token, activeBatch.id, s.id, slipDraft); setEditingSlipId(""); await openBatch(activeBatch.id); await loadAll(); }, "Slip updated.")}>Save</Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => { setEditingSlipId(s.id); setSlipDraft({ arrears: s.arrears || 0, lopDays: s.lopDays || 0, otherDeductions: s.deductions?.otherDeductions || 0 }); }}>Edit</Button>
                        )
                      )}
                      <Button size="sm" variant="outline" onClick={() => downloadAdminSalarySlipPdf(token, s.id).then((blob) => triggerDownload(blob, `payslip-${s.employeeCode}-${activeBatch.year}-${activeBatch.month}.pdf`))}>PDF</Button>
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
