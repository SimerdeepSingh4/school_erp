import { useEffect } from "react";
import { Download, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { StatusPill } from "@/components/ui/workspace.jsx";

function formatInr(amount) {
  return `₹${Number(amount ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function statusTone(status) {
  if (status === "paid") return "success";
  if (status === "hold") return "error";
  if (status === "processing") return "info";
  return "warning";
}

export function SalarySlipPreviewModal({ slip, downloading, onDownloadPdf, onClose }) {
  useEffect(() => {
    if (!slip) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slip, onClose]);

  if (!slip) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label="Salary slip preview"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-xl border border-border bg-card text-card-foreground shadow-xl print:max-h-none print:border-0 print:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5 print:hidden">
          <div>
            <h2 className="text-base font-bold">
              Salary Slip · {slip.salaryMonth} (FY {slip.financialYear})
            </h2>
            <p className="text-xs text-muted-foreground">Read-only official payslip preview</p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
              <Printer size={14} /> Print
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={downloading}
              onClick={() => onDownloadPdf(slip)}
            >
              <Download size={14} /> {downloading ? "Downloading…" : "Download PDF"}
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close salary slip preview"
              className="rounded-lg p-1.5 hover:bg-muted"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="space-y-5 overflow-y-auto p-6 print:overflow-visible">
          {/* School Information */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
            <div className="flex items-center gap-3">
              {slip.school?.logoUrl && (
                <img
                  src={slip.school.logoUrl}
                  alt={slip.school.name}
                  className="size-12 rounded-md border object-contain"
                />
              )}
              <div>
                <h3 className="text-lg font-bold">{slip.school?.name || "School ERP"}</h3>
                {slip.school?.address && (
                  <p className="text-xs text-muted-foreground">{slip.school.address}</p>
                )}
                {(slip.school?.phone || slip.school?.email) && (
                  <p className="text-xs text-muted-foreground">
                    {[slip.school.phone, slip.school.email].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Payslip for {slip.salaryMonth}
              </p>
              <p className="text-sm font-semibold">FY {slip.financialYear}</p>
              <div className="mt-1">
                <StatusPill tone={statusTone(slip.paymentStatus)}>
                  {slip.paymentStatus}
                </StatusPill>
              </div>
            </div>
          </div>

          {/* Employee Information */}
          <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-4 text-sm sm:grid-cols-2">
            <div>
              <span className="text-xs text-muted-foreground">Employee Name</span>
              <p className="font-semibold">{slip.employeeName || "—"}</p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">Employee ID</span>
              <p className="font-semibold tabular-nums">{slip.employeeCode || "—"}</p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">Designation</span>
              <p className="font-medium">{slip.designation || "—"}</p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">Department</span>
              <p className="font-medium">{slip.department || "—"}</p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">Date of Joining</span>
              <p className="font-medium tabular-nums">{slip.joiningDate || "—"}</p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">Bank Account (Masked)</span>
              <p className="font-medium tabular-nums">
                {[slip.bankName, slip.bankAccountMasked].filter(Boolean).join(" · ") || "—"}
              </p>
            </div>
          </div>

          {/* Earnings & Deductions */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border">
              <div className="border-b border-border bg-muted/50 px-4 py-2 text-xs font-semibold uppercase tracking-wide">
                Earnings
              </div>
              <div className="divide-y divide-border/60 px-4 py-2 text-sm">
                <div className="flex justify-between py-1.5">
                  <span>Basic salary</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.earnings?.basicSalary)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>HRA</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.earnings?.hra)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>DA</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.earnings?.da)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>Other allowances</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.earnings?.otherAllowances)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>Additional earnings</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.earnings?.additionalEarnings)}</span>
                </div>
                <div className="flex justify-between py-2 font-bold">
                  <span>Gross earnings</span>
                  <span className="tabular-nums">{formatInr(slip.grossEarnings)}</span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border">
              <div className="border-b border-border bg-muted/50 px-4 py-2 text-xs font-semibold uppercase tracking-wide">
                Deductions
              </div>
              <div className="divide-y divide-border/60 px-4 py-2 text-sm">
                <div className="flex justify-between py-1.5">
                  <span>Provident Fund</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.deductions?.providentFund)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>Professional Tax</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.deductions?.professionalTax)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>TDS</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.deductions?.tds)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>Other deductions</span>
                  <span className="font-medium tabular-nums">{formatInr(slip.deductions?.otherDeductions)}</span>
                </div>
                <div className="flex justify-between py-2 font-bold">
                  <span>Total deductions</span>
                  <span className="tabular-nums">{formatInr(slip.totalDeductions)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Salary Summary */}
          <div className="rounded-lg border border-primary/30 bg-accent/25 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Net Payable Salary
                </p>
                <p className="text-2xl font-bold tabular-nums">{formatInr(slip.netSalary)}</p>
                {slip.amountInWords && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    In words: {slip.amountInWords}
                  </p>
                )}
              </div>
              <div className="space-y-1 text-right text-xs">
                <div>
                  <span className="text-muted-foreground">Payment date: </span>
                  <span className="font-semibold tabular-nums">{slip.paymentDate || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Payment reference: </span>
                  <span className="font-semibold tabular-nums">{slip.paymentReferenceMasked || "—"}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
