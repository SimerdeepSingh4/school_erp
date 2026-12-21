import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { fetchGatewayOrders, refreshGatewayOrderStatus } from "@/api/fees.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const money = (paise) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);

const toneForStatus = (status) => {
  if (status === "paid" || status === "processed") return "success";
  if (status === "created" || status === "pending") return "warning";
  if (status === "failed" || status === "cancelled" || status === "expired") return "error";
  return "muted";
};

export function FeeVerificationPanel({ token, sessionId, canReconcile, busy, act }) {
  const [statusFilter, setStatusFilter] = useState("");
  const [ordersData, setOrdersData] = useState(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    fetchGatewayOrders(token, { sessionId, status: statusFilter }, abort.signal)
      .then((res) => {
        if (!abort.signal.aborted) {
          setOrdersData(res);
          setError("");
        }
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setError(failure.message || "Could not load online payment records.");
      });
    return () => abort.abort();
  }, [token, sessionId, statusFilter, reload]);

  return (
    <div className="space-y-4">
      <Panel
        title="Gateway status & verification"
        description="Online payments are verified server-side via Razorpay signature and order status checks. Staff cannot manually mark an unverified online order as paid."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={ordersData?.onlinePaymentsConfigured ? "success" : "warning"}>
              {ordersData?.onlinePaymentsConfigured ? "Gateway Configured" : "Gateway Not Configured"}
            </StatusPill>
            <StatusPill tone={ordersData?.webhookConfigured ? "success" : "muted"}>
              {ordersData?.webhookConfigured ? "Webhook Active" : "Webhook Secret Missing"}
            </StatusPill>
          </div>
        }
      >
        <div className="flex flex-wrap items-end gap-3 p-4">
          <label className="grid gap-1 text-sm font-semibold">
            Order status
            <select
              className="h-10 min-w-44 rounded-md border bg-background px-2 font-normal"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">All statuses</option>
              <option value="created">Created / Awaiting</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid & Verified</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <Button type="button" variant="outline" onClick={() => setReload((n) => n + 1)}>
            <RefreshCw size={15} /> Refresh
          </Button>
        </div>

        {error && <DataState kind="error">{error}</DataState>}
        {!ordersData ? (
          <DataState kind="loading">Loading online gateway orders…</DataState>
        ) : (
          <WorkspaceTable
            caption="Online payment gateway orders"
            columns={[
              { label: "Order ID" },
              { label: "Student" },
              { label: "Installment" },
              { label: "Amount", numeric: true },
              { label: "Payment ID" },
              { label: "Created" },
              { label: "Status" },
              { label: "Verify" },
            ]}
            empty="No online payment orders recorded for this filter."
          >
            {ordersData.orders.map((order) => (
              <tr key={order.id}>
                <td className="font-mono text-xs">{order.providerOrderId}</td>
                <td>
                  <div className="font-semibold">{order.student?.fullName || "—"}</div>
                  <div className="text-xs text-muted-foreground">{order.student?.admissionNumber || ""}</div>
                </td>
                <td>{order.obligation?.installmentName || "Installment"}</td>
                <td className="text-right tabular-nums">{money(order.amount)}</td>
                <td className="font-mono text-xs">{order.providerPaymentId || "—"}</td>
                <td className="whitespace-nowrap text-xs">{new Date(order.createdAt).toLocaleString()}</td>
                <td>
                  <StatusPill tone={toneForStatus(order.status)}>{order.status}</StatusPill>
                  {order.failureReason && (
                    <p className="mt-1 text-xs text-destructive">{order.failureReason}</p>
                  )}
                </td>
                <td>
                  {canReconcile && (order.status === "created" || order.status === "pending") && ordersData.onlinePaymentsConfigured ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        act(async () => {
                          const res = await refreshGatewayOrderStatus(token, order.id);
                          setReload((n) => n + 1);
                          return res;
                        }, (res) =>
                          res?.order?.status === "paid"
                            ? "Gateway payment verified and receipt generated."
                            : `Order status checked: ${res?.order?.status || "unchanged"}.`,
                        )
                      }
                    >
                      Reconcile
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {order.verifiedAt ? `Verified ${new Date(order.verifiedAt).toLocaleDateString()}` : "—"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>

      <Panel title="Webhook verification log" description="Recent idempotent webhook events received from the payment gateway.">
        <WorkspaceTable
          caption="Gateway webhook events"
          columns={[
            { label: "Event ID" },
            { label: "Type" },
            { label: "Order ID" },
            { label: "Status" },
            { label: "Received" },
          ]}
          empty="No gateway webhook events recorded yet."
        >
          {(ordersData?.events || []).map((ev) => (
            <tr key={ev.id}>
              <td className="font-mono text-xs">{ev.providerEventId}</td>
              <td>{ev.eventType}</td>
              <td className="font-mono text-xs">{ev.providerOrderId || "—"}</td>
              <td><StatusPill tone={toneForStatus(ev.status)}>{ev.status}</StatusPill></td>
              <td className="whitespace-nowrap text-xs">{new Date(ev.receivedAt).toLocaleString()}</td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    </div>
  );
}
