import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, Search } from "lucide-react";
import {
  downloadAdminSalarySlipPdf,
  downloadMySalarySlipPdf,
  fetchAdminSalarySlips,
  fetchMySalarySlips,
} from "@/api/payroll.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { SalarySlipPreviewModal } from "./SalarySlipPreviewModal.jsx";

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

export function SalarySlipsPage({ token, mode = "teacher" }) {
  const isAdminView = mode === "admin";
  const [salaryMonth, setSalaryMonth] = useState("");
  const [financialYear, setFinancialYear] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [search, setSearch] = useState("");
  const [previewSlip, setPreviewSlip] = useState(null);
  const [downloadingId, setDownloadingId] = useState("");
  const [downloadError, setDownloadError] = useState("");

  const query = useQuery({
    queryKey: [
      isAdminView ? "admin-salary-slips" : "teacher-salary-slips",
      token,
      salaryMonth,
      financialYear,
      paymentStatus,
      search,
    ],
    enabled: Boolean(token),
    queryFn: ({ signal }) => {
      const filters = {
        salaryMonth,
        financialYear,
        ...(isAdminView ? { paymentStatus, q: search.trim() } : {}),
      };
      return isAdminView
        ? fetchAdminSalarySlips(token, filters, signal)
        : fetchMySalarySlips(token, filters, signal);
    },
  });

  async function handleDownloadPdf(slip) {
    setDownloadingId(slip.id);
    setDownloadError("");
    try {
      const blob = isAdminView
        ? await downloadAdminSalarySlipPdf(token, slip.id)
        : await downloadMySalarySlipPdf(token, slip.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `salary-slip-${slip.employeeCode || "emp"}-${slip.salaryMonth || "slip"}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setDownloadError(err.message || "Could not download salary slip PDF.");
    } finally {
      setDownloadingId("");
    }
  }

  const slips = query.data?.slips ?? [];
  const months = query.data?.filters?.months ?? [];
  const financialYears = query.data?.filters?.financialYears ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title={isAdminView ? "Salary Slips" : "My Salary Slips"}
        context={isAdminView ? "School employee payslips (Read-only)" : "Your personal salary slips (Read-only)"}
        description={
          isAdminView
            ? "Search and view stored employee salary slips, inspect breakdowns, and print or download official PDFs."
            : "View, print, and download PDFs of your issued salary slips."
        }
      />

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        {isAdminView && (
          <label className="grid min-w-56 flex-1 gap-1 text-sm font-semibold">
            Search employee
            <span className="relative flex items-center">
              <Search size={15} className="pointer-events-none absolute left-3 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by employee name or ID…"
                className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm font-normal"
              />
            </span>
          </label>
        )}

        <label className="grid gap-1 text-sm font-semibold">
          Salary month
          <select
            value={salaryMonth}
            onChange={(e) => setSalaryMonth(e.target.value)}
            className="h-10 rounded-md border bg-background px-2 font-normal"
          >
            <option value="">All months</option>
            {months.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-sm font-semibold">
          Financial year
          <select
            value={financialYear}
            onChange={(e) => setFinancialYear(e.target.value)}
            className="h-10 rounded-md border bg-background px-2 font-normal"
          >
            <option value="">All financial years</option>
            {financialYears.map((fy) => (
              <option key={fy} value={fy}>{fy}</option>
            ))}
          </select>
        </label>

        {isAdminView && (
          <label className="grid gap-1 text-sm font-semibold">
            Payment status
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
              className="h-10 rounded-md border bg-background px-2 font-normal"
            >
              <option value="">All statuses</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="processing">Processing</option>
              <option value="hold">On Hold</option>
            </select>
          </label>
        )}
      </div>

      {downloadError && (
        <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">
          {downloadError}
        </p>
      )}

      <Panel title={isAdminView ? "Employee salary slips" : "Issued salary slips"}>
        {query.isError ? (
          <DataState kind="error" onRetry={query.refetch}>
            {query.error?.message || "Could not load salary slips."}
          </DataState>
        ) : query.isPending ? (
          <DataState kind="loading">Loading salary slips…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Salary slips"
              columns={[
                { label: "Salary month" },
                { label: "Financial year" },
                { label: "Employee ID" },
                { label: "Employee name" },
                { label: "Designation" },
                { label: "Basic salary", numeric: true },
                { label: "Allowances", numeric: true },
                { label: "Deductions", numeric: true },
                { label: "Net salary", numeric: true },
                { label: "Payment date" },
                { label: "Status" },
                { label: "Actions" },
              ]}
              empty={
                isAdminView
                  ? "No salary slips match the selected filters."
                  : "No salary slips have been issued for your account yet."
              }
            >
              {slips.map((slip) => (
                <tr key={slip.id}>
                  <td className="whitespace-nowrap font-medium">{slip.salaryMonth}</td>
                  <td className="whitespace-nowrap tabular-nums">{slip.financialYear}</td>
                  <td className="whitespace-nowrap tabular-nums">{slip.employeeCode || "—"}</td>
                  <td className="font-semibold">{slip.employeeName || "—"}</td>
                  <td>{slip.designation || "—"}</td>
                  <td className="text-right tabular-nums">{formatInr(slip.earnings?.basicSalary)}</td>
                  <td className="text-right tabular-nums">{formatInr(slip.totalAllowances)}</td>
                  <td className="text-right tabular-nums">{formatInr(slip.totalDeductions)}</td>
                  <td className="text-right font-bold tabular-nums">{formatInr(slip.netSalary)}</td>
                  <td className="whitespace-nowrap tabular-nums">{slip.paymentDate || "—"}</td>
                  <td>
                    <StatusPill tone={statusTone(slip.paymentStatus)}>
                      {slip.paymentStatus}
                    </StatusPill>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewSlip(slip)}
                      >
                        <Eye size={13} /> View
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={downloadingId === slip.id}
                        onClick={() => handleDownloadPdf(slip)}
                      >
                        <Download size={13} />
                        {downloadingId === slip.id ? "…" : "PDF"}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        )}
      </Panel>

      <SalarySlipPreviewModal
        slip={previewSlip}
        downloading={Boolean(previewSlip && downloadingId === previewSlip.id)}
        onDownloadPdf={handleDownloadPdf}
        onClose={() => setPreviewSlip(null)}
      />
    </div>
  );
}
