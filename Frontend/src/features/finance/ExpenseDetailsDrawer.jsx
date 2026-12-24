import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Plus, Printer, X } from "lucide-react";
import {
  downloadExpenseAttachment,
  fetchExpenseDetails,
  recordExpensePayment,
} from "@/api/expenses.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, StatusPill } from "@/components/ui/workspace.jsx";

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

const todayIso = () => new Date().toISOString().slice(0, 10);

export function ExpenseDetailsDrawer({ token, expenseId, onClose, onUpdated }) {
  const [showPayForm, setShowPayForm] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(todayIso());
  const [payMode, setPayMode] = useState("bank_transfer");
  const [payRef, setPayRef] = useState("");
  const [payRemarks, setPayRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    if (!expenseId) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expenseId, onClose]);

  const query = useQuery({
    queryKey: ["expense-details", token, expenseId],
    enabled: Boolean(token && expenseId),
    queryFn: ({ signal }) => fetchExpenseDetails(token, expenseId, signal),
  });

  if (!expenseId) return null;

  const expense = query.data?.expense;
  const payments = query.data?.payments ?? [];
  const canRecordPayment =
    expense &&
    !["cancelled", "rejected"].includes(expense.approvalStatus) &&
    Number(expense.remainingAmount || 0) > 0;

  async function handleRecordPayment(event) {
    event.preventDefault();
    setErrMsg("");
    setBusy(true);
    try {
      await recordExpensePayment(token, expenseId, {
        amount: Number(payAmount),
        paymentDate: payDate,
        paymentMode: payMode,
        paymentReference: payRef.trim(),
        remarks: payRemarks.trim(),
      });
      setPayAmount("");
      setPayRef("");
      setPayRemarks("");
      setShowPayForm(false);
      await query.refetch();
      onUpdated?.();
    } catch (err) {
      setErrMsg(err.message || "Could not record payment.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadAtt(att) {
    setErrMsg("");
    try {
      const blob = await downloadExpenseAttachment(token, expenseId, att.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = att.fileName || "attachment";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setErrMsg(err.message || "Could not download attachment.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 print:static print:bg-white"
      role="dialog"
      aria-modal="true"
      aria-label="Expense details"
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-card text-card-foreground shadow-xl print:max-w-none print:shadow-none">
        <div className="flex items-center justify-between border-b border-border px-5 py-4 print:hidden">
          <div>
            <h2 className="text-lg font-bold">{expense?.title || "Expense Details"}</h2>
            {expense && (
              <p className="text-xs text-muted-foreground">
                ID #{expense.id} · {expense.categoryName} · {expense.expenseDate}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
              <Printer size={14} /> Print
            </Button>
            <button type="button" onClick={onClose} aria-label="Close details" className="rounded-lg p-1.5 hover:bg-muted">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {errMsg && (
            <p role="alert" className="rounded-md bg-error-surface p-3 text-sm text-destructive">
              {errMsg}
            </p>
          )}

          {query.isError ? (
            <DataState kind="error" onRetry={query.refetch}>
              {query.error?.message || "Could not load expense details."}
            </DataState>
          ) : query.isPending ? (
            <DataState kind="loading">Loading expense details…</DataState>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Final Amount</p>
                  <p className="text-lg font-bold tabular-nums">{formatInr(expense.finalAmount)}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Paid Amount</p>
                  <p className="text-lg font-bold tabular-nums text-success">{formatInr(expense.paidAmount)}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Remaining</p>
                  <p className="text-lg font-bold tabular-nums text-destructive">{formatInr(expense.remainingAmount)}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <StatusPill tone={approvalTone(expense.approvalStatus)}>
                  Approval: {expense.approvalStatus.replace("_", " ")}
                </StatusPill>
                <StatusPill tone={paymentTone(expense.paymentStatus)}>
                  Payment: {expense.paymentStatus.replace("_", " ")}
                </StatusPill>
                {expense.financialYear && <StatusPill tone="muted">FY {expense.financialYear}</StatusPill>}
              </div>

              <section className="rounded-xl border p-4 text-sm space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Expense & Vendor Information
                </h3>
                <div className="grid gap-1 sm:grid-cols-2">
                  <div><span className="text-muted-foreground">Vendor / Payee:</span> {expense.vendorName || expense.staffName || "—"}</div>
                  <div><span className="text-muted-foreground">Invoice No:</span> {expense.invoiceNumber || "—"}</div>
                  <div><span className="text-muted-foreground">Phone:</span> {expense.vendorPhone || "—"}</div>
                  <div><span className="text-muted-foreground">GST:</span> {expense.gstNumber || "—"}</div>
                  <div><span className="text-muted-foreground">Department:</span> {expense.department || "—"}</div>
                  <div><span className="text-muted-foreground">Created by:</span> {expense.recordedByName || "—"}</div>
                </div>
                {expense.description && <p className="pt-1 text-xs">{expense.description}</p>}
                {expense.approvalRemarks && (
                  <p className="text-xs text-success">Approval remarks: {expense.approvalRemarks}</p>
                )}
                {expense.rejectedReason && (
                  <p className="text-xs text-destructive">Rejection reason: {expense.rejectedReason}</p>
                )}
              </section>

              <section className="rounded-xl border p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Payment Transactions ({payments.length})
                  </h3>
                  {canRecordPayment && (
                    <Button
                      type="button"
                      size="sm"
                      className="print:hidden"
                      onClick={() => {
                        setPayAmount(String(expense.remainingAmount));
                        setShowPayForm((v) => !v);
                      }}
                    >
                      <Plus size={13} /> Add payment
                    </Button>
                  )}
                </div>

                {showPayForm && (
                  <form onSubmit={handleRecordPayment} className="mb-4 grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                    <label className="grid gap-1 text-xs font-semibold">
                      Amount (Max {formatInr(expense.remainingAmount)})
                      <input
                        type="number"
                        required
                        min="0.01"
                        max={expense.remainingAmount}
                        step="0.01"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        className="h-9 rounded-md border bg-background px-2 font-normal"
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold">
                      Payment date
                      <input
                        type="date"
                        required
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="h-9 rounded-md border bg-background px-2 font-normal"
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold">
                      Mode
                      <select
                        value={payMode}
                        onChange={(e) => setPayMode(e.target.value)}
                        className="h-9 rounded-md border bg-background px-2 font-normal"
                      >
                        <option value="cash">Cash</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="upi">UPI</option>
                        <option value="cheque">Cheque</option>
                        <option value="card">Card</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-xs font-semibold">
                      Reference
                      <input
                        type="text"
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="UTR / Cheque no."
                        className="h-9 rounded-md border bg-background px-2 font-normal"
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold sm:col-span-2">
                      Remarks
                      <input
                        type="text"
                        value={payRemarks}
                        onChange={(e) => setPayRemarks(e.target.value)}
                        className="h-9 rounded-md border bg-background px-2 font-normal"
                      />
                    </label>
                    <div className="flex gap-2 sm:col-span-2">
                      <Button type="submit" size="sm" disabled={busy}>
                        {busy ? "Recording…" : "Save payment"}
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setShowPayForm(false)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {!payments.length ? (
                  <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-border text-xs">
                    {payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between py-2">
                        <div>
                          <div className="font-semibold">
                            {formatInr(p.amount)} · {String(p.paymentMode).replace("_", " ")}
                          </div>
                          <div className="text-muted-foreground">
                            {p.paymentDate} {p.paymentReference ? `· Ref: ${p.paymentReference}` : ""} · By {p.recordedByName}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {expense.attachments?.length > 0 && (
                <section className="rounded-xl border p-4">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Attachments
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {expense.attachments.map((att) => (
                      <Button
                        key={att.id}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleDownloadAtt(att)}
                      >
                        <Download size={13} /> {att.fileName} ({att.kind})
                      </Button>
                    ))}
                  </div>
                </section>
              )}

              {expense.activityLog?.length > 0 && (
                <section className="rounded-xl border p-4">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Activity Timeline
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {expense.activityLog.map((act, idx) => (
                      <li key={`${act.action}-${idx}`} className="flex justify-between gap-2 border-b border-border/50 pb-1">
                        <span>
                          <strong className="capitalize">{String(act.action).replace(/_/g, " ")}</strong>
                          {act.note ? ` — ${act.note}` : ""} ({act.actorName})
                        </span>
                        <span className="shrink-0 text-muted-foreground">
                          {act.at ? new Date(act.at).toLocaleString() : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
