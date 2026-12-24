import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, Eye, Plus, Search, XCircle } from "lucide-react";
import {
  approveExpense,
  cancelExpense,
  createExpense,
  createExpenseCategory,
  downloadExpenseReportPdf,
  fetchExpenseCategories,
  fetchExpenseLedger,
  fetchExpenseReports,
  fetchExpenses,
  rejectExpense,
  submitExpense,
  updateExpense,
  updateExpenseCategory,
} from "@/api/expenses.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { ExpenseDetailsDrawer } from "./ExpenseDetailsDrawer.jsx";

function formatInr(amount) {
  return `₹${Number(amount ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function approvalTone(status) {
  if (status === "approved") return "success";
  if (status === "rejected" || status === "cancelled") return "error";
  if (status === "draft") return "muted";
  return "warning";
}

function paymentTone(status) {
  if (status === "paid") return "success";
  if (status === "partially_paid") return "warning";
  return "error";
}

function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || "").split(",").pop());
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function downloadCsv(filename, headers, rows) {
  const escape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const todayIso = () => new Date().toISOString().slice(0, 10);

const REPORT_TYPES = [
  { id: "daily", label: "Daily Expense Report" },
  { id: "monthly", label: "Monthly Expense Report" },
  { id: "annual", label: "Annual Expense Report" },
  { id: "category", label: "Category-wise Expense Report" },
  { id: "teacher_salary", label: "Teacher Salary Expense Report" },
  { id: "staff_salary", label: "Staff Salary Expense Report" },
  { id: "vendor", label: "Vendor-wise Expense Report" },
  { id: "paid", label: "Paid Expense Report" },
  { id: "unpaid", label: "Unpaid Expense Report" },
  { id: "pending_approval", label: "Pending Approval Report" },
  { id: "transactions", label: "Payment Transaction Report" },
  { id: "expense_vs_income", label: "Expense vs Income Report" },
];

export function ExpensesPage({ token, session, canApprove }) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("dashboard");
  const [detailExpenseId, setDetailExpenseId] = useState("");
  const [editingExpenseId, setEditingExpenseId] = useState("");

  // List filters
  const [search, setSearch] = useState("");
  const [categoryIdFilter, setCategoryIdFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("");
  const [fyFilter, setFyFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortBy, setSortBy] = useState("date");
  const [page, setPage] = useState(1);

  // Add / Edit Expense Form
  const [formCategoryId, setFormCategoryId] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formDate, setFormDate] = useState(todayIso());
  const [formDept, setFormDept] = useState("");
  const [formVendor, setFormVendor] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formAddress, setFormAddress] = useState("");
  const [formInvoice, setFormInvoice] = useState("");
  const [formGst, setFormGst] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formTax, setFormTax] = useState("0");
  const [formDiscount, setFormDiscount] = useState("0");
  const [formMode, setFormMode] = useState("cash");
  const [formRef, setFormRef] = useState("");
  const [formInitialPaid, setFormInitialPaid] = useState("0");
  const [formRemarks, setFormRemarks] = useState("");
  const [formFile, setFormFile] = useState(null);
  const [formFileKind, setFormFileKind] = useState("invoice");

  // Salary Expense Form
  const [salStaffId, setSalStaffId] = useState("");
  const [salMonth, setSalMonth] = useState(
    new Intl.DateTimeFormat("en-US", { month: "long" }).format(new Date()),
  );
  const [salFy, setSalFy] = useState("2026-2027");
  const [salBasic, setSalBasic] = useState("");
  const [salAllowances, setSalAllowances] = useState("0");
  const [salDeductions, setSalDeductions] = useState("0");
  const [salDate, setSalDate] = useState(todayIso());
  const [salMode, setSalMode] = useState("bank_transfer");
  const [salRef, setSalRef] = useState("");
  const [salRemarks, setSalRemarks] = useState("");

  // Category Form
  const [catName, setCatName] = useState("");
  const [catType, setCatType] = useState("operational");
  const [catDesc, setCatDesc] = useState("");

  // Ledger & Report filters
  const [ledgerVendor, setLedgerVendor] = useState("");
  const [ledgerKind, setLedgerKind] = useState("");
  const [reportType, setReportType] = useState("monthly");

  const [approvalNotes, setApprovalNotes] = useState({});
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const mainQuery = useQuery({
    queryKey: [
      "expenses-main",
      token,
      session?.id ?? "",
      search,
      categoryIdFilter,
      statusFilter,
      paymentStatusFilter,
      fyFilter,
      fromDate,
      toDate,
      sortBy,
      page,
    ],
    enabled: Boolean(token),
    queryFn: ({ signal }) =>
      fetchExpenses(
        token,
        {
          sessionId: session?.id,
          q: search.trim(),
          categoryId: categoryIdFilter,
          status: statusFilter,
          paymentStatus: paymentStatusFilter,
          financialYear: fyFilter,
          from: fromDate,
          to: toDate,
          sortBy,
          page,
          pageSize: 20,
        },
        signal,
      ),
  });

  const categoriesQuery = useQuery({
    queryKey: ["expense-categories-all", token],
    enabled: Boolean(token && activeTab === "categories"),
    queryFn: ({ signal }) => fetchExpenseCategories(token, true, signal),
  });

  const ledgerQuery = useQuery({
    queryKey: ["expense-ledger", token, categoryIdFilter, fyFilter, fromDate, toDate, ledgerVendor, ledgerKind],
    enabled: Boolean(token && activeTab === "ledger"),
    queryFn: ({ signal }) =>
      fetchExpenseLedger(
        token,
        {
          categoryId: categoryIdFilter,
          financialYear: fyFilter,
          from: fromDate,
          to: toDate,
          vendor: ledgerVendor.trim(),
          expenseKind: ledgerKind,
        },
        signal,
      ),
  });

  const reportsQuery = useQuery({
    queryKey: ["expense-reports", token, reportType, categoryIdFilter, fyFilter, fromDate, toDate],
    enabled: Boolean(token && activeTab === "reports"),
    queryFn: ({ signal }) =>
      fetchExpenseReports(
        token,
        {
          type: reportType,
          categoryId: categoryIdFilter,
          financialYear: fyFilter,
          from: fromDate,
          to: toDate,
        },
        signal,
      ),
  });

  const data = mainQuery.data;
  const activeCategories = useMemo(
    () => (data?.categories ?? []).filter((c) => c.isActive !== false),
    [data],
  );
  const expenses = useMemo(() => data?.expenses ?? [], [data]);
  const staff = useMemo(() => data?.staff ?? [], [data]);
  const salarySlips = useMemo(() => data?.salarySlips ?? [], [data]);
  const summary = data?.summary ?? {};
  const pagination = data?.pagination ?? { page: 1, pageCount: 1, total: 0 };

  const computedFinal = Math.max(
    0,
    (Number(formAmount || 0) || 0) + (Number(formTax || 0) || 0) - (Number(formDiscount || 0) || 0),
  );
  const computedNetSalary = Math.max(
    0,
    (Number(salBasic || 0) || 0) + (Number(salAllowances || 0) || 0) - (Number(salDeductions || 0) || 0),
  );

  async function refreshAllExpenseViews() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["expenses-main"] }),
      queryClient.invalidateQueries({ queryKey: ["expense-ledger"] }),
      queryClient.invalidateQueries({ queryKey: ["expense-reports"] }),
      queryClient.invalidateQueries({ queryKey: ["expense-categories-all"] }),
      queryClient.invalidateQueries({ queryKey: ["teacher-salary-slips"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-salary-slips"] }),
    ]);
  }

  function resetExpenseForm() {
    setEditingExpenseId("");
    setFormTitle("");
    setFormDesc("");
    setFormDept("");
    setFormVendor("");
    setFormPhone("");
    setFormAddress("");
    setFormInvoice("");
    setFormGst("");
    setFormAmount("");
    setFormTax("0");
    setFormDiscount("0");
    setFormRef("");
    setFormInitialPaid("0");
    setFormRemarks("");
    setFormFile(null);
  }

  async function handleSaveExpense(event, asDraft = false) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusyId("save-exp");
    try {
      const attachments = [];
      if (formFile) {
        attachments.push({
          kind: formFileKind,
          fileName: formFile.name,
          contentType: formFile.type,
          contentBase64: await readFileBase64(formFile),
        });
      }

      if (editingExpenseId) {
        await updateExpense(token, editingExpenseId, {
          title: formTitle.trim(),
          description: formDesc.trim(),
          expenseDate: formDate,
          vendorName: formVendor.trim(),
          invoiceNumber: formInvoice.trim(),
          amount: Number(formAmount),
          taxAmount: Number(formTax || 0),
          discountAmount: Number(formDiscount || 0),
          remarks: formRemarks.trim(),
          submitForApproval: !asDraft,
        });
        setNotice("Expense updated.");
      } else {
        await createExpense(token, {
          sessionId: session?.id || null,
          categoryId: formCategoryId || activeCategories[0]?.id,
          title: formTitle.trim(),
          description: formDesc.trim(),
          department: formDept.trim(),
          expenseDate: formDate,
          vendorName: formVendor.trim(),
          vendorPhone: formPhone.trim(),
          vendorAddress: formAddress.trim(),
          invoiceNumber: formInvoice.trim(),
          gstNumber: formGst.trim(),
          amount: Number(formAmount),
          taxAmount: Number(formTax || 0),
          discountAmount: Number(formDiscount || 0),
          paymentMode: formMode,
          paymentReference: formRef.trim(),
          initialPaidAmount: Number(formInitialPaid || 0),
          remarks: formRemarks.trim(),
          status: asDraft ? "draft" : "pending_approval",
          attachments,
        });
        setNotice(asDraft ? "Expense saved as draft." : "Expense submitted for approval.");
      }
      resetExpenseForm();
      setActiveTab("list");
      await refreshAllExpenseViews();
    } catch (err) {
      setError(err.message || "Could not save expense.");
    } finally {
      setBusyId("");
    }
  }

  async function handleSaveSalaryExpense(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusyId("save-sal");
    try {
      const selectedStaff = staff.find((s) => s.id === (salStaffId || staff[0]?.id));
      const isTeaching = (selectedStaff?.jobTitle || "").toLowerCase().includes("teacher");
      const salaryCat =
        activeCategories.find((c) => c.name === (isTeaching ? "Teacher Salary" : "Staff Salary")) ||
        activeCategories.find((c) => c.categoryType === "salary") ||
        activeCategories[0];

      await createExpense(token, {
        sessionId: session?.id || null,
        expenseKind: "salary",
        categoryId: salaryCat?.id,
        title: `${selectedStaff?.fullName || "Staff"} Salary - ${salMonth} (${salFy})`,
        staffIdentityId: selectedStaff?.id,
        designation: selectedStaff?.jobTitle || "",
        department: selectedStaff?.department || "",
        salaryMonth: salMonth,
        financialYear: salFy,
        basicSalary: Number(salBasic || 0),
        allowances: Number(salAllowances || 0),
        deductions: Number(salDeductions || 0),
        amount: computedNetSalary,
        expenseDate: salDate,
        paymentDate: salDate,
        paymentMode: salMode,
        paymentReference: salRef.trim(),
        initialPaidAmount: computedNetSalary,
        remarks: salRemarks.trim(),
        status: "pending_approval",
      });
      setSalBasic("");
      setSalAllowances("0");
      setSalDeductions("0");
      setSalRef("");
      setSalRemarks("");
      setNotice("Salary expense recorded and submitted for approval.");
      await refreshAllExpenseViews();
    } catch (err) {
      setError(err.message || "Could not record salary expense.");
    } finally {
      setBusyId("");
    }
  }

  async function handleApprove(expenseId) {
    setError("");
    setNotice("");
    setBusyId(expenseId);
    try {
      await approveExpense(token, expenseId, (approvalNotes[expenseId] || "").trim());
      setNotice("Expense approved.");
      await refreshAllExpenseViews();
    } catch (err) {
      setError(err.message || "Could not approve expense.");
    } finally {
      setBusyId("");
    }
  }

  async function handleReject(expenseId) {
    const reason = (approvalNotes[expenseId] || "").trim();
    if (!reason) {
      setError("Please enter rejection remarks before rejecting.");
      return;
    }
    setError("");
    setNotice("");
    setBusyId(expenseId);
    try {
      await rejectExpense(token, expenseId, reason);
      setNotice("Expense rejected.");
      await refreshAllExpenseViews();
    } catch (err) {
      setError(err.message || "Could not reject expense.");
    } finally {
      setBusyId("");
    }
  }

  async function handleCancel(expenseId) {
    const reason = window.prompt("Enter cancellation reason:");
    if (!reason || !reason.trim()) return;
    setError("");
    setNotice("");
    setBusyId(expenseId);
    try {
      await cancelExpense(token, expenseId, reason.trim());
      setNotice("Expense cancelled.");
      await refreshAllExpenseViews();
    } catch (err) {
      setError(err.message || "Could not cancel expense.");
    } finally {
      setBusyId("");
    }
  }

  async function handleCreateCategory(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusyId("cat");
    try {
      await createExpenseCategory(token, {
        name: catName.trim(),
        categoryType: catType,
        description: catDesc.trim(),
      });
      setCatName("");
      setCatDesc("");
      setNotice("Category added.");
      await Promise.all([mainQuery.refetch(), categoriesQuery.refetch()]);
    } catch (err) {
      setError(err.message || "Could not add category.");
    } finally {
      setBusyId("");
    }
  }

  async function handleToggleCategory(cat) {
    setError("");
    try {
      await updateExpenseCategory(token, cat.id, { isActive: !cat.isActive });
      await Promise.all([mainQuery.refetch(), categoriesQuery.refetch()]);
    } catch (err) {
      setError(err.message || "Could not update category.");
    }
  }

  async function handleDownloadReportPdf() {
    setError("");
    try {
      const blob = await downloadExpenseReportPdf(token, {
        type: reportType,
        categoryId: categoryIdFilter,
        financialYear: fyFilter,
        from: fromDate,
        to: toDate,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `expense-report-${reportType}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err.message || "Could not download PDF report.");
    }
  }

  const tabs = [
    { id: "dashboard", label: "Dashboard" },
    { id: "list", label: "All Expenses" },
    { id: "add", label: editingExpenseId ? "Edit Expense" : "Add Expense" },
    { id: "salary", label: "Salary Expenses" },
    { id: "approvals", label: `Approvals (${summary.pendingApprovalCount ?? 0})` },
    { id: "categories", label: "Categories" },
    { id: "ledger", label: "Ledger" },
    { id: "reports", label: "Reports" },
  ];

  const pendingApprovals = useMemo(
    () =>
      data?.pendingApprovals ??
      expenses.filter((e) => ["pending_approval", "recorded"].includes(e.approvalStatus)),
    [data, expenses],
  );
  const salaryExpenses = useMemo(
    () => data?.salaryExpenses ?? expenses.filter((e) => e.expenseKind === "salary"),
    [data, expenses],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Expenses & Ledger Management"
        context={session?.name || "Finance"}
        description="Manage school expenditures, staff salaries, multi-step approvals, installment payments, ledgers, and financial reports."
        action={
          <Button type="button" size="sm" onClick={() => { resetExpenseForm(); setActiveTab("add"); }}>
            <Plus size={14} /> Add expense
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Expenses sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => { setActiveTab(t.id); setError(""); setNotice(""); }}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              activeTab === t.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">{error}</p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">{notice}</p>
      )}

      {/* TAB 1: DASHBOARD */}
      {activeTab === "dashboard" && (
        mainQuery.isPending ? (
          <DataState kind="loading">Loading expenses dashboard…</DataState>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Total Expenses", value: summary.totalExpenses, cls: "" },
                { label: "Current Month", value: summary.currentMonthExpenses, cls: "" },
                { label: "Today’s Expenses", value: summary.todaysExpenses, cls: "" },
                { label: "Pending Approval", value: summary.pendingApprovalTotal, cls: "text-warning" },
                { label: "Approved Expenses", value: summary.approvedTotal, cls: "text-success" },
                { label: "Paid Expenses", value: summary.paidTotal, cls: "text-success" },
                { label: "Unpaid / Remaining", value: summary.unpaidTotal, cls: "text-destructive" },
                { label: "Cancelled Expenses", value: summary.cancelledTotal, cls: "text-muted-foreground" },
              ].map((card) => (
                <div key={card.label} className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{card.label}</p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${card.cls}`}>{formatInr(card.value)}</p>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-border bg-warm p-4">
                <p className="text-xs font-semibold text-muted-foreground">Total Fee Income</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-success">{formatInr(summary.totalIncome)}</p>
              </div>
              <div className="rounded-xl border border-border bg-warm p-4">
                <p className="text-xs font-semibold text-muted-foreground">Total Expenses</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-destructive">{formatInr(summary.totalExpenses)}</p>
              </div>
              <div className="rounded-xl border border-border bg-warm p-4">
                <p className="text-xs font-semibold text-muted-foreground">Net Balance</p>
                <p className={`mt-1 text-xl font-bold tabular-nums ${(summary.netBalance ?? 0) >= 0 ? "text-success" : "text-destructive"}`}>
                  {formatInr(summary.netBalance)}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-warm p-4">
                <p className="text-xs font-semibold text-muted-foreground">Salary Expenses</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{formatInr(summary.salaryTotal)}</p>
              </div>
              <div className="rounded-xl border border-border bg-warm p-4">
                <p className="text-xs font-semibold text-muted-foreground">Operational Expenses</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{formatInr(summary.operationalTotal)}</p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Category-wise Distribution">
                {!(summary.categoryBreakdown ?? []).length ? (
                  <DataState>No category expenses recorded yet.</DataState>
                ) : (
                  <div className="space-y-2.5 p-4">
                    {summary.categoryBreakdown.slice(0, 8).map((item) => {
                      const pct = summary.totalExpenses ? Math.round((item.total / summary.totalExpenses) * 100) : 0;
                      return (
                        <div key={item.categoryName} className="space-y-1 text-xs">
                          <div className="flex justify-between font-medium">
                            <span>{item.categoryName}</span>
                            <span className="tabular-nums">{formatInr(item.total)} ({pct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-muted">
                            <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>

              <Panel title="Monthly Expense Trend">
                {!(summary.monthlyTrend ?? []).length ? (
                  <DataState>No monthly expense trend yet.</DataState>
                ) : (
                  <div className="space-y-2.5 p-4">
                    {summary.monthlyTrend.map((m) => {
                      const maxVal = Math.max(...summary.monthlyTrend.map((x) => x.total), 1);
                      const pct = Math.round((m.total / maxVal) * 100);
                      return (
                        <div key={m.month} className="space-y-1 text-xs">
                          <div className="flex justify-between font-medium">
                            <span className="tabular-nums">{m.month}</span>
                            <span className="tabular-nums">{formatInr(m.total)}</span>
                          </div>
                          <div className="h-2 rounded-full bg-muted">
                            <div className="h-2 rounded-full bg-info" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </div>
          </div>
        )
      )}

      {/* TAB 2: ALL EXPENSES */}
      {activeTab === "list" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
            <label className="grid min-w-48 flex-1 gap-1 text-xs font-semibold">
              Search
              <span className="relative flex items-center">
                <Search size={14} className="pointer-events-none absolute left-2.5 text-muted-foreground" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Title, vendor, or ID…"
                  className="h-9 w-full rounded-md border bg-background pl-8 pr-2 font-normal"
                />
              </span>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Category
              <select value={categoryIdFilter} onChange={(e) => { setCategoryIdFilter(e.target.value); setPage(1); }} className="h-9 rounded-md border bg-background px-2 font-normal">
                <option value="">All</option>
                {activeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Approval
              <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="h-9 rounded-md border bg-background px-2 font-normal">
                <option value="">All</option>
                <option value="draft">Draft</option>
                <option value="pending_approval">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Payment
              <select value={paymentStatusFilter} onChange={(e) => { setPaymentStatusFilter(e.target.value); setPage(1); }} className="h-9 rounded-md border bg-background px-2 font-normal">
                <option value="">All</option>
                <option value="unpaid">Unpaid</option>
                <option value="partially_paid">Partially Paid</option>
                <option value="paid">Paid</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              FY
              <select value={fyFilter} onChange={(e) => { setFyFilter(e.target.value); setPage(1); }} className="h-9 rounded-md border bg-background px-2 font-normal">
                <option value="">All</option>
                {(data?.financialYears ?? []).map((fy) => <option key={fy} value={fy}>{fy}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Sort
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal">
                <option value="date">Latest Date</option>
                <option value="amount">Highest Amount</option>
              </select>
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCsv(
                  "school-expenses.csv",
                  ["ID", "Date", "Title", "Category", "Vendor", "Final Amount", "Paid", "Remaining", "Payment Status", "Approval Status"],
                  expenses.map((e) => [e.id, e.expenseDate, e.title, e.categoryName, e.vendorName, e.finalAmount, e.paidAmount, e.remainingAmount, e.paymentStatus, e.approvalStatus]),
                )
              }
            >
              <Download size={13} /> Export CSV
            </Button>
          </div>

          <Panel title="Expense register">
            <div className="overflow-x-auto">
              <WorkspaceTable
                caption="All school expenses"
                columns={[
                  { label: "ID & Date" },
                  { label: "Title & Vendor" },
                  { label: "Category" },
                  { label: "Amount", numeric: true },
                  { label: "Paid", numeric: true },
                  { label: "Remaining", numeric: true },
                  { label: "Payment" },
                  { label: "Approval" },
                  { label: "Actions" },
                ]}
                empty="No expenses match these filters."
              >
                {expenses.map((exp) => (
                  <tr key={exp.id}>
                    <td className="whitespace-nowrap text-xs">
                      <div className="font-semibold tabular-nums">#{exp.id}</div>
                      <div className="text-muted-foreground tabular-nums">{exp.expenseDate}</div>
                    </td>
                    <td>
                      <div className="font-semibold">{exp.title}</div>
                      <div className="text-xs text-muted-foreground">{exp.vendorName || exp.staffName || "—"}</div>
                    </td>
                    <td className="whitespace-nowrap text-xs">{exp.categoryName}</td>
                    <td className="text-right font-semibold tabular-nums">{formatInr(exp.finalAmount)}</td>
                    <td className="text-right tabular-nums text-success">{formatInr(exp.paidAmount)}</td>
                    <td className="text-right tabular-nums text-destructive">{formatInr(exp.remainingAmount)}</td>
                    <td><StatusPill tone={paymentTone(exp.paymentStatus)}>{exp.paymentStatus.replace("_", " ")}</StatusPill></td>
                    <td><StatusPill tone={approvalTone(exp.approvalStatus)}>{exp.approvalStatus.replace("_", " ")}</StatusPill></td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        <Button type="button" size="sm" variant="outline" onClick={() => setDetailExpenseId(exp.id)}>
                          <Eye size={13} /> View
                        </Button>
                        {["draft", "pending_approval", "rejected"].includes(exp.approvalStatus) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingExpenseId(exp.id);
                              setFormCategoryId(exp.categoryId);
                              setFormTitle(exp.title);
                              setFormDesc(exp.description || "");
                              setFormDate(exp.expenseDate);
                              setFormVendor(exp.vendorName || "");
                              setFormInvoice(exp.invoiceNumber || "");
                              setFormAmount(String(exp.amount));
                              setFormTax(String(exp.taxAmount || 0));
                              setFormDiscount(String(exp.discountAmount || 0));
                              setFormRemarks(exp.remarks || "");
                              setActiveTab("add");
                            }}
                          >
                            Edit
                          </Button>
                        )}
                        {exp.approvalStatus === "draft" && (
                          <Button type="button" size="sm" onClick={() => submitExpense(token, exp.id).then(() => mainQuery.refetch())}>
                            Submit
                          </Button>
                        )}
                        {exp.approvalStatus !== "cancelled" && (
                          <Button type="button" size="sm" variant="outline" onClick={() => handleCancel(exp.id)}>
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            </div>
            {pagination.pageCount > 1 && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-xs">
                <span>Page {pagination.page} of {pagination.pageCount} ({pagination.total} items)</span>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                  <Button type="button" size="sm" variant="outline" disabled={page >= pagination.pageCount} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 3: ADD / EDIT EXPENSE */}
      {activeTab === "add" && (
        <Panel title={editingExpenseId ? `Edit Expense #${editingExpenseId}` : "Add New Expense"}>
          <form onSubmit={(e) => handleSaveExpense(e, false)} className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1 text-sm font-semibold">
              Category
              <select
                required
                disabled={Boolean(editingExpenseId)}
                value={formCategoryId || activeCategories[0]?.id || ""}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="h-10 rounded-md border bg-background px-2 font-normal"
              >
                {activeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Expense Title
              <input type="text" required maxLength={200} value={formTitle} onChange={(e) => setFormTitle(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Expense Date
              <input type="date" required value={formDate} onChange={(e) => setFormDate(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Department (optional)
              <input type="text" value={formDept} onChange={(e) => setFormDept(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Vendor / Payee Name
              <input type="text" value={formVendor} onChange={(e) => setFormVendor(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Contact Number
              <input type="text" value={formPhone} onChange={(e) => setFormPhone(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Invoice Number
              <input type="text" value={formInvoice} onChange={(e) => setFormInvoice(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              GST Number (optional)
              <input type="text" value={formGst} onChange={(e) => setFormGst(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Base Amount (₹)
              <input type="number" required min="0.01" step="0.01" value={formAmount} onChange={(e) => setFormAmount(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Tax Amount (₹)
              <input type="number" min="0" step="0.01" value={formTax} onChange={(e) => setFormTax(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Discount (₹)
              <input type="number" min="0" step="0.01" value={formDiscount} onChange={(e) => setFormDiscount(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <div className="grid gap-1 text-sm font-semibold">
              Final Amount
              <div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 font-bold tabular-nums">
                {formatInr(computedFinal)}
              </div>
            </div>
            {!editingExpenseId && (
              <>
                <label className="grid gap-1 text-sm font-semibold">
                  Initial Paid Amount (₹)
                  <input type="number" min="0" max={computedFinal} step="0.01" value={formInitialPaid} onChange={(e) => setFormInitialPaid(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Payment Mode
                  <select value={formMode} onChange={(e) => setFormMode(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal">
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="upi">UPI</option>
                    <option value="cheque">Cheque</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Reference No.
                  <input type="text" value={formRef} onChange={(e) => setFormRef(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
                <div className="grid gap-1 text-sm font-semibold">
                  Attachment (Bill/Receipt)
                  <div className="flex gap-1">
                    <select value={formFileKind} onChange={(e) => setFormFileKind(e.target.value)} className="h-10 rounded-md border bg-background px-1 text-xs font-normal">
                      <option value="invoice">Invoice</option>
                      <option value="receipt">Receipt</option>
                      <option value="supporting">Support</option>
                    </select>
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setFormFile(e.target.files?.[0] || null)} className="h-10 w-full rounded-md border bg-background p-1.5 text-xs font-normal" />
                  </div>
                </div>
              </>
            )}
            <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
              Description
              <input type="text" value={formDesc} onChange={(e) => setFormDesc(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
              Remarks
              <input type="text" value={formRemarks} onChange={(e) => setFormRemarks(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
            </label>
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
              <Button type="submit" disabled={busyId === "save-exp"}>
                {busyId === "save-exp" ? "Saving…" : editingExpenseId ? "Update & Resubmit" : "Submit for Approval"}
              </Button>
              {!editingExpenseId && (
                <Button type="button" variant="outline" disabled={busyId === "save-exp"} onClick={(e) => handleSaveExpense(e, true)}>
                  Save as Draft
                </Button>
              )}
              {editingExpenseId && (
                <Button type="button" variant="outline" onClick={() => { resetExpenseForm(); setActiveTab("list"); }}>
                  Cancel Edit
                </Button>
              )}
            </div>
          </form>
        </Panel>
      )}

      {/* TAB 4: SALARY EXPENSES */}
      {activeTab === "salary" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <Panel title="Record Teacher / Staff Salary Expense" description="Uses existing staff records and prevents duplicate period entries.">
            <form onSubmit={handleSaveSalaryExpense} className="space-y-3 p-4">
              <label className="grid gap-1 text-sm font-semibold">
                Teacher / Staff Member
                <select
                  required
                  value={salStaffId || staff[0]?.id || ""}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSalStaffId(nextId);
                    const slip = salarySlips.find((s) => s.staffIdentityId === nextId && s.salaryMonth === salMonth);
                    if (slip) {
                      setSalBasic(String(slip.basicSalary));
                      setSalAllowances(String(slip.allowances));
                      setSalDeductions(String(slip.deductions));
                    }
                  }}
                  className="h-10 rounded-md border bg-background px-2 font-normal"
                >
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.employeeCode}) {s.jobTitle ? `· ${s.jobTitle}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold">
                  Salary Month
                  <input type="text" required value={salMonth} onChange={(e) => setSalMonth(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Financial Year
                  <input type="text" required value={salFy} onChange={(e) => setSalFy(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-sm font-semibold">
                  Basic (₹)
                  <input type="number" required min="0" step="0.01" value={salBasic} onChange={(e) => setSalBasic(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Allowances (₹)
                  <input type="number" min="0" step="0.01" value={salAllowances} onChange={(e) => setSalAllowances(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Deductions (₹)
                  <input type="number" min="0" step="0.01" value={salDeductions} onChange={(e) => setSalDeductions(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
              </div>
              <div className="rounded-lg border bg-muted/40 p-3 text-sm font-bold">
                Net Salary Payable: <span className="tabular-nums">{formatInr(computedNetSalary)}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-sm font-semibold">
                  Payment Date
                  <input type="date" required value={salDate} onChange={(e) => setSalDate(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Mode
                  <select value={salMode} onChange={(e) => setSalMode(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal">
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                    <option value="cash">Cash</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Reference
                  <input type="text" value={salRef} onChange={(e) => setSalRef(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
                </label>
              </div>
              <label className="grid gap-1 text-sm font-semibold">
                Remarks
                <input type="text" value={salRemarks} onChange={(e) => setSalRemarks(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
              </label>
              <Button type="submit" disabled={busyId === "save-sal" || !staff.length || computedNetSalary <= 0}>
                {busyId === "save-sal" ? "Recording…" : "Record Salary Expense"}
              </Button>
            </form>
          </Panel>

          <Panel
            title="Recorded Salary Expenses"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "salary-expenses.csv",
                    ["ID", "Staff Name", "Employee Code", "Designation", "Salary Month", "Financial Year", "Basic", "Allowances", "Deductions", "Net Salary", "Payment Status", "Approval Status"],
                    salaryExpenses
                      .map((e) => [e.id, e.staffName || e.vendorName, e.employeeCode, e.designation, e.salaryMonth, e.financialYear, e.basicSalary, e.allowances, e.deductions, e.finalAmount, e.paymentStatus, e.approvalStatus]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <div className="overflow-x-auto">
              <WorkspaceTable
                caption="Salary expenses"
                columns={[{ label: "Staff" }, { label: "Period" }, { label: "Net Salary", numeric: true }, { label: "Status" }, { label: "View" }]}
                empty="No salary expenses recorded yet."
              >
                {salaryExpenses.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <div className="font-semibold">{e.staffName || e.vendorName}</div>
                      <div className="text-xs text-muted-foreground">{e.employeeCode} · {e.designation}</div>
                    </td>
                    <td className="text-xs">{e.salaryMonth} · {e.financialYear}</td>
                    <td className="text-right font-bold tabular-nums">{formatInr(e.finalAmount)}</td>
                    <td><StatusPill tone={approvalTone(e.approvalStatus)}>{e.approvalStatus.replace("_", " ")}</StatusPill></td>
                    <td><Button type="button" size="sm" variant="outline" onClick={() => setDetailExpenseId(e.id)}>Details</Button></td>
                  </tr>
                ))}
              </WorkspaceTable>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 5: APPROVALS */}
      {activeTab === "approvals" && (
        <Panel
          title="Expense Approval Queue"
          description={canApprove ? "Approve or reject pending expenses with remarks." : "Pending expenses awaiting Principal/Admin approval."}
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCsv(
                  "expense-approvals.csv",
                  ["ID", "Date", "Title", "Category", "Vendor", "Amount", "Created By", "Status"],
                  pendingApprovals.map((e) => [e.id, e.expenseDate, e.title, e.categoryName, e.vendorName, e.finalAmount, e.recordedByName, e.approvalStatus]),
                )
              }
            >
              <Download size={13} /> Excel
            </Button>
          }
        >
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Pending approvals"
              columns={[{ label: "Date & ID" }, { label: "Title & Vendor" }, { label: "Category" }, { label: "Amount", numeric: true }, { label: "Created By" }, { label: "Action / Remarks" }]}
              empty="No expenses are pending approval."
            >
              {pendingApprovals.map((exp) => (
                <tr key={exp.id}>
                  <td className="text-xs tabular-nums">#{exp.id}<br />{exp.expenseDate}</td>
                  <td><div className="font-semibold">{exp.title}</div><div className="text-xs text-muted-foreground">{exp.vendorName || "—"}</div></td>
                  <td className="text-xs">{exp.categoryName}</td>
                  <td className="text-right font-bold tabular-nums">{formatInr(exp.finalAmount)}</td>
                  <td className="text-xs">{exp.recordedByName}</td>
                  <td>
                    {canApprove ? (
                      <div className="grid min-w-52 gap-1.5">
                        <input
                          type="text"
                          value={approvalNotes[exp.id] || ""}
                          onChange={(e) => setApprovalNotes((prev) => ({ ...prev, [exp.id]: e.target.value }))}
                          placeholder="Approval / rejection remarks"
                          className="h-8 rounded-md border bg-background px-2 text-xs"
                        />
                        <div className="flex gap-1.5">
                          <Button type="button" size="sm" disabled={busyId === exp.id} onClick={() => handleApprove(exp.id)}>
                            <CheckCircle2 size={13} /> Approve
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={busyId === exp.id} onClick={() => handleReject(exp.id)}>
                            <XCircle size={13} /> Reject
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <StatusPill tone="warning">Awaiting Principal/Admin</StatusPill>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        </Panel>
      )}

      {/* TAB 6: CATEGORIES */}
      {activeTab === "categories" && (
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.5fr]">
          <Panel title="Add Expense Category">
            <form onSubmit={handleCreateCategory} className="space-y-3 p-4">
              <label className="grid gap-1 text-sm font-semibold">
                Category Name
                <input type="text" required maxLength={80} value={catName} onChange={(e) => setCatName(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                Type
                <select value={catType} onChange={(e) => setCatType(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal">
                  <option value="operational">Operational</option>
                  <option value="salary">Salary</option>
                  <option value="utility">Utility</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="transport">Transport</option>
                  <option value="academic">Academic</option>
                  <option value="events">Events & Activities</option>
                  <option value="admin">Administrative</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                Description
                <input type="text" maxLength={300} value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className="h-10 rounded-md border bg-background px-2 font-normal" />
              </label>
              <Button type="submit" disabled={busyId === "cat"}>{busyId === "cat" ? "Adding…" : "Add Category"}</Button>
            </form>
          </Panel>

          <Panel
            title="Expense Categories (24 Defaults + Custom)"
            description="Used categories cannot be deleted; deactivate instead."
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "expense-categories.csv",
                    ["ID", "Category", "Type", "Description", "Expense Count", "Total Amount", "Status"],
                    (categoriesQuery.data?.categories ?? []).map((c) => [c.id, c.name, c.categoryType, c.description, c.expenseCount ?? 0, c.totalAmount ?? 0, c.isActive ? "Active" : "Inactive"]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            {categoriesQuery.isPending ? (
              <DataState kind="loading">Loading categories…</DataState>
            ) : (
              <div className="overflow-x-auto">
                <WorkspaceTable
                  caption="Expense categories"
                  columns={[{ label: "Category" }, { label: "Type" }, { label: "Expenses", numeric: true }, { label: "Total", numeric: true }, { label: "Status" }, { label: "Action" }]}
                  empty="No categories found."
                >
                  {(categoriesQuery.data?.categories ?? []).map((cat) => (
                    <tr key={cat.id}>
                      <td><div className="font-semibold">{cat.name}</div><div className="text-xs text-muted-foreground">{cat.description}</div></td>
                      <td className="text-xs capitalize">{cat.categoryType}</td>
                      <td className="text-right tabular-nums">{cat.expenseCount ?? 0}</td>
                      <td className="text-right font-semibold tabular-nums">{formatInr(cat.totalAmount ?? 0)}</td>
                      <td><StatusPill tone={cat.isActive ? "success" : "muted"}>{cat.isActive ? "Active" : "Inactive"}</StatusPill></td>
                      <td>
                        <Button type="button" size="sm" variant="outline" onClick={() => handleToggleCategory(cat)}>
                          {cat.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 7: LEDGER */}
      {activeTab === "ledger" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
            <label className="grid gap-1 text-xs font-semibold">
              Vendor search
              <input type="text" value={ledgerVendor} onChange={(e) => setLedgerVendor(e.target.value)} placeholder="Vendor / Staff…" className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Ledger Scope
              <select value={ledgerKind} onChange={(e) => setLedgerKind(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal">
                <option value="">All Active Expenses</option>
                <option value="salary">Teacher & Staff Salaries</option>
                <option value="general">Operational / General</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              From
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              To
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <div className="ml-auto flex gap-4 text-xs">
              <div>Debit: <strong className="tabular-nums">{formatInr(ledgerQuery.data?.totals?.totalDebit)}</strong></div>
              <div>Paid: <strong className="tabular-nums text-success">{formatInr(ledgerQuery.data?.totals?.totalPaid)}</strong></div>
              <div>Balance: <strong className="tabular-nums text-destructive">{formatInr(ledgerQuery.data?.totals?.totalBalance)}</strong></div>
            </div>
          </div>

          <Panel
            title="Expense Ledger"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "expense-ledger.csv",
                    ["Txn ID", "Date", "Financial Year", "Category", "Description", "Vendor", "Debit", "Paid", "Balance", "Mode", "Reference", "Approval Status", "Payment Status"],
                    (ledgerQuery.data?.entries ?? []).map((r) => [r.transactionId, r.transactionDate, r.financialYear, r.categoryName, r.description, r.vendorName, r.debitAmount, r.paymentAmount, r.balance, r.paymentMode, r.referenceNumber, r.approvalStatus, r.paymentStatus]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            {ledgerQuery.isPending ? (
              <DataState kind="loading">Loading ledger…</DataState>
            ) : (
              <div className="overflow-x-auto">
                <WorkspaceTable
                  caption="Expense ledger"
                  columns={[
                    { label: "Txn ID" },
                    { label: "Date" },
                    { label: "Category" },
                    { label: "Description & Vendor" },
                    { label: "Debit", numeric: true },
                    { label: "Paid", numeric: true },
                    { label: "Balance", numeric: true },
                    { label: "Mode & Ref" },
                    { label: "Status" },
                  ]}
                  empty="No ledger entries match these filters."
                >
                  {(ledgerQuery.data?.entries ?? []).map((row) => (
                    <tr key={row.transactionId}>
                      <td className="tabular-nums text-xs">#{row.transactionId}</td>
                      <td className="whitespace-nowrap tabular-nums text-xs">{row.transactionDate}</td>
                      <td className="text-xs">{row.categoryName}</td>
                      <td><div className="font-semibold text-xs">{row.description}</div><div className="text-[11px] text-muted-foreground">{row.vendorName}</div></td>
                      <td className="text-right tabular-nums">{formatInr(row.debitAmount)}</td>
                      <td className="text-right tabular-nums text-success">{formatInr(row.paymentAmount)}</td>
                      <td className="text-right tabular-nums text-destructive">{formatInr(row.balance)}</td>
                      <td className="text-xs">{String(row.paymentMode).replace("_", " ")} · {row.referenceNumber}</td>
                      <td><StatusPill tone={approvalTone(row.approvalStatus)}>{row.approvalStatus.replace("_", " ")}</StatusPill></td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 8: REPORTS */}
      {activeTab === "reports" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
            <label className="grid min-w-56 gap-1 text-xs font-semibold">
              Report Type
              <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal">
                {REPORT_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              From
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              To
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal" />
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCsv(
                  `expense-report-${reportType}.csv`,
                  ["Group / Item", "Count", "Total Amount", "Paid Amount"],
                  (reportsQuery.data?.rows ?? []).map((r) => [r.label, r.count, r.totalAmount, r.paidAmount]),
                )
              }
            >
              <Download size={13} /> Excel / CSV
            </Button>
            <Button type="button" size="sm" onClick={handleDownloadReportPdf}>
              <Download size={13} /> Download PDF
            </Button>
          </div>

          <Panel title={REPORT_TYPES.find((r) => r.id === reportType)?.label || "Report"}>
            {reportsQuery.isPending ? (
              <DataState kind="loading">Generating report…</DataState>
            ) : (
              <WorkspaceTable
                caption="Expense report"
                columns={[{ label: "Group / Entry" }, { label: "Entries", numeric: true }, { label: "Total Amount", numeric: true }, { label: "Paid Amount", numeric: true }]}
                empty="No records found for this report."
              >
                {(reportsQuery.data?.rows ?? []).map((r, idx) => (
                  <tr key={`${r.label}-${idx}`}>
                    <td className="font-medium">{r.label}</td>
                    <td className="text-right tabular-nums">{r.count}</td>
                    <td className="text-right font-semibold tabular-nums">{formatInr(r.totalAmount)}</td>
                    <td className="text-right tabular-nums text-success">{formatInr(r.paidAmount)}</td>
                  </tr>
                ))}
              </WorkspaceTable>
            )}
          </Panel>
        </div>
      )}

      <ExpenseDetailsDrawer
        token={token}
        expenseId={detailExpenseId}
        onClose={() => setDetailExpenseId("")}
        onUpdated={() => refreshAllExpenseViews()}
      />
    </div>
  );
}
