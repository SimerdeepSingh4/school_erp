import { useEffect } from "react";
import { Download, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { StatusPill } from "@/components/ui/workspace.jsx";

function formatInr(amount) {
  return "₹" + Number(amount ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function statusTone(status) {
  if (status === "paid") return "success";
  if (status === "hold") return "error";
  if (status === "processing") return "info";
  return "warning";
}

function SlipTable({ title, rows, totalLabel, total }) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#087f7f] bg-white">
      <h3 className="border-b-2 border-[#B8860B] bg-[#087f7f] px-4 py-3 text-sm font-extrabold uppercase tracking-wide text-white">
        {title}
      </h3>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-[#c8dddd] bg-[#eaf5f4] px-3 py-2 text-[0.6875rem] font-bold uppercase tracking-wide text-[#075757] sm:px-4">
        <span>Particulars</span><span className="text-right">Amount (INR)</span>
      </div>
      <div className="divide-y divide-[#e2ebeb] px-3 sm:px-4">
        {rows.map(([label, amount]) => (
          <div key={label} className="grid min-h-9 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-1.5 text-sm">
            <span>{label}</span><span className="text-right font-medium tabular-nums">{formatInr(amount)}</span>
          </div>
        ))}
      </div>
      <div className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-[#b5d7d5] bg-[#eaf5f4] px-3 py-2 text-sm font-extrabold text-[#075757] sm:px-4">
        <span>{totalLabel}</span><span className="text-right tabular-nums">{formatInr(total)}</span>
      </div>
    </section>
  );
}

export function SalarySlipPreviewModal({ slip, downloading, downloadNotice, onDownloadPdf, onClose }) {
  useEffect(() => {
    if (!slip) return undefined;
    const onKeyDown = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slip, onClose]);

  if (!slip) return null;

  const earnings = [
    ["Basic salary", slip.earnings?.basicSalary],
    ["HRA", slip.earnings?.hra],
    ["DA", slip.earnings?.da],
    ["Other allowances", slip.earnings?.otherAllowances],
    ["Arrears / extra", slip.earnings?.additionalEarnings || slip.arrears],
  ];
  const deductions = [
    ["Provident Fund (PF)", slip.deductions?.providentFund],
    ["ESI", slip.deductions?.esi],
    ["Professional Tax", slip.deductions?.professionalTax],
    ["TDS", slip.deductions?.tds],
    ["LOP deduction", slip.deductions?.lopDeduction],
    ["Other deductions", slip.deductions?.otherDeductions],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#102323]/55 p-2 sm:p-4 print:static print:bg-white print:p-0">
      <section className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#c9dada] bg-white shadow-2xl print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:shadow-none" role="dialog" aria-modal="true" aria-label="Salary slip preview">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-4 py-3 sm:px-5 print:hidden">
          <div><h2 className="text-base font-bold text-[#173b3b]">Salary slip preview</h2><p className="text-xs text-muted-foreground">Review the payslip before printing or downloading it.</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button>
            <Button type="button" size="sm" disabled={downloading} onClick={() => onDownloadPdf(slip)}><Download size={14} /> {downloading ? "Preparing PDF…" : "Download PDF"}</Button>
            <button type="button" onClick={onClose} aria-label="Close salary slip preview" className="flex size-9 items-center justify-center rounded-lg hover:bg-muted"><X size={18} /></button>
          </div>
        </header>
        {downloadNotice && <p role="status" className="border-b border-border bg-accent/30 px-5 py-2 text-xs font-medium print:hidden">{downloadNotice}</p>}

        <div className="overflow-y-auto bg-[#f3f8f7] p-3 sm:p-6 print:overflow-visible print:bg-white print:p-0">
          <article data-print="salary-slip" className="mx-auto max-w-[820px] space-y-4 border border-[#d4e2e1] bg-white p-4 text-[#172525] shadow-sm sm:p-6 print:max-w-none print:space-y-3 print:border-0 print:p-0 print:shadow-none">
            <div className="flex items-center gap-4 border-b-4 border-[#087f7f] pb-4">
              {slip.school?.logoUrl ? <img src={slip.school.logoUrl} alt="" className="size-16 shrink-0 rounded-lg border border-[#d6e3e2] object-contain p-1" /> : (
                <div aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-[#087f7f] text-xl font-extrabold text-white">
                  {(slip.school?.name || "School").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="text-xl font-extrabold leading-tight text-[#075757] sm:text-2xl">{slip.school?.name || "School ERP"}</h3>
                {slip.school?.code && <p className="mt-0.5 text-xs font-semibold text-[#526767]">School code: {slip.school.code}</p>}
                <p className="mt-1 text-xs leading-relaxed text-[#526767]">{[slip.school?.address, slip.school?.phone, slip.school?.email].filter(Boolean).join(" · ") || "Official school payroll document"}</p>
              </div>
            </div>
            <div className="relative flex items-center justify-center py-1">
              <div className="absolute inset-x-0 top-1/2 border-t-2 border-[#B8860B]" />
              <h2 className="relative rounded-lg bg-[#087f7f] px-7 py-2 text-lg font-extrabold uppercase tracking-[0.12em] text-white shadow-sm sm:text-xl">Salary Slip</h2>
            </div>
            <div className="rounded-xl border-2 border-[#b9d9d7] bg-[#edf7f6] p-4">
              <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {[
                  ["Employee name", slip.employeeName], ["Salary month", slip.salaryMonth],
                  ["Employee ID", slip.employeeCode], ["Payment date", slip.paymentDate],
                  ["Designation", slip.designation], ["Financial year", slip.financialYear],
                  ["Department", slip.department], ["Joining date", slip.joiningDate],
                  ["Bank account", [slip.bankName, slip.bankAccountMasked].filter(Boolean).join(" ")],
                  ["Payment status", slip.paymentStatus],
                ].map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[minmax(100px,0.8fr)_minmax(0,1.2fr)] gap-2 text-sm">
                    <span className="font-bold text-[#075757]">{label}</span>
                    <span className="min-w-0 font-medium">{label === "Payment status" ? <StatusPill tone={statusTone(slip.paymentStatus)}>{slip.paymentStatus}</StatusPill> : value || "—"}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid items-stretch gap-3 md:grid-cols-2 print:grid-cols-2">
              <SlipTable title="Earnings" rows={earnings} totalLabel="Gross earnings" total={slip.grossEarnings} />
              <SlipTable title="Deductions" rows={deductions} totalLabel="Total deductions" total={slip.totalDeductions} />
            </div>
            <section className="overflow-hidden rounded-xl border-2 border-[#075757]">
              <div className="grid sm:grid-cols-[150px_minmax(0,1fr)]">
                <div className="flex flex-col items-center justify-center bg-[#075757] px-4 py-4 text-center text-white">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f8df82]">Salary</p><p className="text-lg font-extrabold uppercase tracking-wide">Summary</p>
                </div>
                <div className="divide-y divide-[#d7e4e3]">
                  <div className="flex justify-between gap-4 px-4 py-2.5 text-sm"><span className="font-semibold">Gross salary</span><span className="font-bold tabular-nums">{formatInr(slip.grossEarnings)}</span></div>
                  <div className="flex justify-between gap-4 px-4 py-2.5 text-sm"><span className="font-semibold">Total deductions</span><span className="font-bold tabular-nums">{formatInr(slip.totalDeductions)}</span></div>
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#eaf5f4] px-4 py-3 text-[#075757]"><span className="font-extrabold uppercase tracking-wide">Net payable salary</span><span className="text-xl font-extrabold tabular-nums">{formatInr(slip.netSalary)}</span></div>
                  {slip.amountInWords && <p className="px-4 py-2 text-center text-xs italic text-[#526767]">{slip.amountInWords}</p>}
                </div>
              </div>
            </section>
            <footer className="grid gap-4 pt-1 sm:grid-cols-[1.3fr_0.7fr]">
              <div className="rounded-lg border border-[#d8c37e] bg-[#fff9e8] p-3 text-xs">
                <p className="font-extrabold uppercase tracking-wide text-[#765700]">Note</p><p className="mt-1">This is a computer generated salary slip.</p><p className="mt-1">For any query, please contact the Accounts Department.</p>
              </div>
              <div className="flex flex-col justify-end px-2 pb-1 text-center text-xs"><div className="mb-1 border-b border-[#526767] pb-5" /><p className="font-bold text-[#075757]">Authorized signature</p><p className="mt-0.5 text-[#526767]">{slip.school?.name || "School"}</p></div>
            </footer>
          </article>
        </div>
      </section>
    </div>
  );
}
