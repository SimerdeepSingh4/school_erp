import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, CreditCard, ReceiptText } from "lucide-react";
import {
  createParentChildPaymentOrder,
  fetchParentFees,
  updateParentChildPaymentStatus,
  verifyParentChildPayment,
} from "@/api/parent.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

function formatInr(paise) {
  const rupees = (Number(paise) || 0) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}

function formatRupees(rupees) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(rupees) || 0);
}

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (globalThis.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function ParentFeesPage({ token, focusStudentId = null, onPaid }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [payingObligationId, setPayingObligationId] = useState(null);
  const [expandedHistory, setExpandedHistory] = useState({});

  const loadFees = useCallback(async (signal, showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const res = await fetchParentFees(token, signal);
      if (!signal?.aborted) {
        setData(res);
        setError("");
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(err?.message || "Could not load family fees.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        loadFees(controller.signal, false);
      }
    });
    return () => controller.abort();
  }, [loadFees]);

  useEffect(() => {
    if (!focusStudentId || !data) return;
    const el = document.getElementById(`child-fees-${focusStudentId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [focusStudentId, data]);

  async function handlePay(child, obligation) {
    setMessage("");
    setError("");
    setPayingObligationId(obligation.id);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        throw new Error("Could not load Razorpay checkout. Please check your connection.");
      }
      const orderRes = await createParentChildPaymentOrder(token, child.studentId, obligation.id);
      const order = orderRes?.order;
      const keyId = orderRes?.keyId;
      const providerOrderId = order?.providerOrderId || order?.id;
      if (!providerOrderId || !keyId) {
        throw new Error("Online payments are not available for this obligation right now.");
      }

      const checkout = new globalThis.Razorpay({
        key: keyId,
        amount: order.amount,
        currency: order.currency || "INR",
        name: "School Fee Payment",
        description: `${child.fullName} · ${obligation.installmentName || obligation.feeHeadName}`,
        order_id: providerOrderId,
        handler: async (response) => {
          try {
            await verifyParentChildPayment(token, child.studentId, {
              orderId: order.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            setMessage(`Payment recorded for ${child.fullName} (${obligation.installmentName || obligation.feeHeadName}).`);
            await loadFees();
            onPaid?.();
          } catch (verifyErr) {
            setError(verifyErr?.message || "Payment verification failed. Contact the school office before retrying.");
          } finally {
            setPayingObligationId(null);
          }
        },
        modal: {
          ondismiss: () => {
            updateParentChildPaymentStatus(token, child.studentId, {
              orderId: order.id,
              status: "cancelled",
            }).catch(() => {});
            setPayingObligationId(null);
          },
        },
      });
      checkout.open();
    } catch (err) {
      setError(err?.message || "Could not start payment.");
      setPayingObligationId(null);
    }
  }

  if (loading && !data) {
    return <Panel><DataState kind="loading">Loading family fees…</DataState></Panel>;
  }
  if (error && !data) {
    return <Panel><DataState kind="error" onRetry={() => loadFees()}>{error}</DataState></Panel>;
  }

  const summary = data?.familySummary ?? { childCount: 0, totalPending: 0, totalPaid: 0 };
  const children = data?.children ?? [];

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Family fees</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          All linked children grouped individually. Each payment issues its own verified receipt.
        </p>
      </div>

      {message && (
        <div role="status" className="rounded-[10px] border border-[#226247]/30 bg-[#EAF4ED] px-4 py-3 text-sm font-medium text-[#226247]">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-[10px] border border-[#A22C34]/30 bg-[#FBECEF] px-4 py-3 text-sm font-medium text-[#A22C34]">
          {error}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-[10px] bg-[#173D35] p-5 text-[#E5EFE8]">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#DCE7AF]">Family total pending</p>
          <p className="mt-2 text-3xl font-bold tabular-nums">{formatInr(summary.totalPending)}</p>
        </div>
        <div className="rounded-[10px] border border-border bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total paid</p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-foreground">{formatInr(summary.totalPaid)}</p>
        </div>
        <div className="rounded-[10px] border border-border bg-[#F1EFE6] p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Children included</p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-foreground">{summary.childCount}</p>
        </div>
      </div>

      {children.length === 0 ? (
        <Panel><DataState>No fee records found for linked children.</DataState></Panel>
      ) : (
        children.map((child) => {
          const isFocused = focusStudentId && focusStudentId === child.studentId;
          const showHistory = Boolean(expandedHistory[child.studentId]);
          const unpaid = child.obligations.filter((ob) => ob.status === "pending");
          const paidRows = child.payments ?? [];

          return (
            <div
              key={child.studentId}
              id={`child-fees-${child.studentId}`}
              className={`rounded-[10px] transition-shadow ${isFocused ? "ring-2 ring-primary/40" : ""}`}
            >
              <Panel
                title={`${child.fullName}${child.className ? ` · ${child.className}` : ""}${child.sectionName ? ` ${child.sectionName}` : ""}`}
                description={`Adm ${child.admissionNumber} · Pending ${formatInr(child.pendingTotal)} · Paid ${formatInr(child.paidTotal)}`}
              >
                {child.scholarships?.length > 0 && <section className="mb-4 rounded-lg border p-3" aria-label={`Scholarships for ${child.fullName}`}>
                  <h3 className="font-semibold">Scholarships</h3>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {child.scholarships.map((award) => <article key={award.id} className="rounded-md bg-muted/40 p-3 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{award.tierName}</p><p className="text-xs capitalize text-muted-foreground">{award.tierType?.replaceAll("_", " ") || "Scholarship"}</p></div><StatusPill tone={award.status === "renewed" ? "success" : "muted"}>{award.status === "renewed" ? "Renewed" : "Active"}</StatusPill></div>
                      <p className="mt-2">Annual award: <strong>{formatRupees(award.annualAwardAmount)}</strong> · Discount: {award.discountType === "percentage" ? `${award.discountValue}%` : formatRupees(award.discountValue)}</p>
                      <p className="text-xs text-muted-foreground">Valid {award.validFrom} to {award.validTo}{award.sponsorName ? ` · Sponsor: ${award.sponsorName}` : ""}</p>
                    </article>)}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Scholarship awards are shown separately from fee installments.</p>
                </section>}
                {unpaid.length > 0 ? (
                  <WorkspaceTable caption={`Pending fees for ${child.fullName}`}>
                    <thead>
                      <tr>
                        <th scope="col">Fee / Installment</th>
                        <th scope="col">Due date</th>
                        <th scope="col">Status</th>
                        <th scope="col" className="text-right">Amount</th>
                        <th scope="col" className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unpaid.map((ob) => (
                        <tr key={ob.id}>
                          <td className="font-medium">
                            {ob.feeHeadName}
                            {ob.installmentName ? (
                              <span className="block text-xs text-muted-foreground">{ob.installmentName}</span>
                            ) : null}
                          </td>
                          <td className="tabular-nums">{ob.dueDate}</td>
                          <td>
                            <StatusPill tone={ob.isOverdue ? "error" : "warning"}>
                              {ob.isOverdue ? "Overdue" : "Pending"}
                            </StatusPill>
                          </td>
                          <td className="text-right font-semibold tabular-nums">{formatInr(ob.amount)}</td>
                          <td className="text-right">
                            <Button
                              type="button"
                              size="sm"
                              disabled={payingObligationId === ob.id}
                              onClick={() => handlePay(child, ob)}
                            >
                              <CreditCard size={14} aria-hidden="true" />
                              {payingObligationId === ob.id ? "Opening…" : "Pay"}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </WorkspaceTable>
                ) : (
                  <DataState>No pending fee installments for {child.fullName}.</DataState>
                )}

                {paidRows.length > 0 && (
                  <div className="mt-3 border-t border-border pt-3">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between text-left text-xs font-semibold text-muted-foreground hover:text-foreground"
                      onClick={() =>
                        setExpandedHistory((prev) => ({
                          ...prev,
                          [child.studentId]: !prev[child.studentId],
                        }))
                      }
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <ReceiptText size={14} aria-hidden="true" />
                        Paid history &amp; receipts ({paidRows.length})
                      </span>
                      {showHistory ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>

                    {showHistory && (
                      <div className="mt-2">
                        <WorkspaceTable caption={`Payment history for ${child.fullName}`}>
                          <thead>
                            <tr>
                              <th scope="col">Receipt</th>
                              <th scope="col">Date</th>
                              <th scope="col">Method</th>
                              <th scope="col">Status</th>
                              <th scope="col" className="text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {paidRows.map((payment) => (
                              <tr key={payment.id}>
                                <td className="font-mono text-xs">{payment.receiptNumber}</td>
                                <td className="tabular-nums">{payment.paymentDate}</td>
                                <td className="capitalize">{payment.method}</td>
                                <td>
                                  <StatusPill tone={payment.status === "confirmed" ? "success" : "warning"}>
                                    {payment.status}
                                  </StatusPill>
                                </td>
                                <td className="text-right font-semibold tabular-nums">{formatInr(payment.amount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </WorkspaceTable>
                      </div>
                    )}
                  </div>
                )}
              </Panel>
            </div>
          );
        })
      )}
    </div>
  );
}
