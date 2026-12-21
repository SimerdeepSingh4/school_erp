import { useEffect, useState } from "react";
import {
  applyFeeConcession,
  applyOverdueLateFees,
  fetchFeeConcessions,
  updateFeePolicy,
} from "@/api/fees.api.js";
import { Button } from "@/components/ui/button.jsx";
import { Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const money = (paise) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);

export function FeeSettingsPanel({ token, sessionId, data, canManage, busy, act }) {
  const initialPolicy = data?.policy || { lateFeeMode: "none", lateFeeAmount: 0, graceDays: 0, lateFeeCap: null };
  const [lateFeeMode, setLateFeeMode] = useState(initialPolicy.lateFeeMode || "none");
  const [lateFeeRupees, setLateFeeRupees] = useState(
    initialPolicy.lateFeeAmount ? String(initialPolicy.lateFeeAmount / 100) : "",
  );
  const [graceDays, setGraceDays] = useState(String(initialPolicy.graceDays ?? 0));
  const [capRupees, setCapRupees] = useState(
    initialPolicy.lateFeeCap ? String(initialPolicy.lateFeeCap / 100) : "",
  );

  const pendingObligations = (data?.obligations || []).filter((o) => o.status === "pending");
  const [obligationId, setObligationId] = useState("");
  const [concessionType, setConcessionType] = useState("Scholarship");
  const [concessionMode, setConcessionMode] = useState("fixed");
  const [concessionValue, setConcessionValue] = useState("");
  const [concessionReason, setConcessionReason] = useState("");
  const [concessions, setConcessions] = useState([]);

  useEffect(() => {
    const abort = new AbortController();
    fetchFeeConcessions(token, sessionId, abort.signal)
      .then((res) => {
        if (!abort.signal.aborted) setConcessions(res.concessions || []);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [token, sessionId, data]);

  async function savePolicy(event) {
    event.preventDefault();
    await act(
      () =>
        updateFeePolicy(token, {
          lateFeeMode,
          lateFeeAmount: lateFeeMode === "none" ? 0 : Math.round(Number(lateFeeRupees || 0) * 100),
          graceDays: Number(graceDays || 0),
          lateFeeCap: capRupees ? Math.round(Number(capRupees) * 100) : null,
        }),
      "Late fee policy saved.",
    );
  }

  async function submitConcession(event) {
    event.preventDefault();
    const numericValue =
      concessionMode === "percentage"
        ? Math.round(Number(concessionValue))
        : Math.round(Number(concessionValue) * 100);
    const result = await act(
      () =>
        applyFeeConcession(token, {
          obligationId,
          type: concessionType,
          mode: concessionMode,
          value: numericValue,
          reason: concessionReason,
        }),
      "Concession applied to pending installment.",
    );
    if (result) {
      setObligationId("");
      setConcessionValue("");
      setConcessionReason("");
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title="Late fee policy"
          description="Configure optional late fees for overdue unpaid installments. Never alters paid receipts."
          action={
            <StatusPill tone={lateFeeMode === "none" ? "muted" : "success"}>
              {lateFeeMode === "none" ? "Disabled" : `Active (${lateFeeMode})`}
            </StatusPill>
          }
        >
          <form className="grid gap-3 p-4 sm:grid-cols-2" onSubmit={savePolicy}>
            <label className="grid gap-1 text-sm font-semibold">
              Rule mode
              <select
                className="h-10 rounded-md border bg-background px-2 font-normal"
                value={lateFeeMode}
                disabled={!canManage || busy}
                onChange={(e) => setLateFeeMode(e.target.value)}
              >
                <option value="none">No late fee</option>
                <option value="fixed">Fixed one-time fine</option>
                <option value="daily">Daily fine after grace period</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Grace days
              <input
                type="number"
                min="0"
                max="365"
                className="h-10 rounded-md border bg-background px-2 font-normal"
                value={graceDays}
                disabled={!canManage || busy || lateFeeMode === "none"}
                onChange={(e) => setGraceDays(e.target.value)}
              />
            </label>
            {lateFeeMode !== "none" && (
              <>
                <label className="grid gap-1 text-sm font-semibold">
                  {lateFeeMode === "daily" ? "Daily amount (₹)" : "Fixed amount (₹)"}
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                    value={lateFeeRupees}
                    disabled={!canManage || busy}
                    onChange={(e) => setLateFeeRupees(e.target.value)}
                  />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Maximum cap (₹, optional)
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                    value={capRupees}
                    disabled={!canManage || busy}
                    onChange={(e) => setCapRupees(e.target.value)}
                  />
                </label>
              </>
            )}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button type="submit" disabled={!canManage || busy}>
                Save policy
              </Button>
              {canManage && lateFeeMode !== "none" && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !sessionId}
                  onClick={() =>
                    act(
                      () => applyOverdueLateFees(token, { sessionId }),
                      (res) => `Late fees updated for ${res?.updatedCount ?? 0} overdue installments.`,
                    )
                  }
                >
                  Apply to overdue installments now
                </Button>
              )}
            </div>
          </form>
        </Panel>

        <Panel
          title="Payment gateway settings"
          description="Server-side Razorpay configuration status. Gateway secrets remain strictly on the server."
        >
          <div className="space-y-3 p-4 text-sm">
            <div className="flex items-center justify-between rounded-md border p-3">
              <span>Razorpay Checkout Keys (`RAZORPAY_KEY_ID` / `SECRET`)</span>
              <StatusPill tone={data?.onlinePaymentsConfigured ? "success" : "warning"}>
                {data?.onlinePaymentsConfigured ? "Configured" : "Not configured"}
              </StatusPill>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <span>Razorpay Webhook Secret (`RAZORPAY_WEBHOOK_SECRET`)</span>
              <StatusPill tone={data?.webhookConfigured ? "success" : "muted"}>
                {data?.webhookConfigured ? "Configured" : "Not configured"}
              </StatusPill>
            </div>
            {data?.razorpayKeyId && (
              <p className="text-xs text-muted-foreground">
                Active Key ID: <span className="font-mono">{data.razorpayKeyId}</span>
              </p>
            )}
          </div>
        </Panel>
      </div>

      <Panel
        title="Concessions & scholarships"
        description="Apply an authorized discount to a pending installment. Requires a mandatory reason and is audited."
      >
        {canManage && (
          <form className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={submitConcession}>
            <label className="grid gap-1 text-sm font-semibold lg:col-span-2">
              Pending installment
              <select
                required
                className="h-10 rounded-md border bg-background px-2 font-normal"
                value={obligationId}
                onChange={(e) => setObligationId(e.target.value)}
              >
                <option value="">Select pending student installment</option>
                {pendingObligations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.student?.fullName} ({o.student?.admissionNumber}) · {o.installmentName} · {money(o.amount)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Type
              <select
                className="h-10 rounded-md border bg-background px-2 font-normal"
                value={concessionType}
                onChange={(e) => setConcessionType(e.target.value)}
              >
                <option value="Scholarship">Scholarship</option>
                <option value="Sibling concession">Sibling concession</option>
                <option value="Merit concession">Merit concession</option>
                <option value="Management approved">Management approved</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Mode
              <select
                className="h-10 rounded-md border bg-background px-2 font-normal"
                value={concessionMode}
                onChange={(e) => setConcessionMode(e.target.value)}
              >
                <option value="fixed">Fixed amount (₹)</option>
                <option value="percentage">Percentage (%)</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              {concessionMode === "percentage" ? "Percentage (1–99%)" : "Amount (₹)"}
              <input
                type="number"
                min="1"
                max={concessionMode === "percentage" ? "99" : undefined}
                step={concessionMode === "percentage" ? "1" : "0.01"}
                required
                className="h-10 rounded-md border bg-background px-2 font-normal"
                value={concessionValue}
                onChange={(e) => setConcessionValue(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm font-semibold sm:col-span-2 lg:col-span-4">
              Approval reason (required)
              <input
                required
                maxLength="300"
                className="h-10 rounded-md border bg-background px-2 font-normal"
                value={concessionReason}
                onChange={(e) => setConcessionReason(e.target.value)}
                placeholder="e.g. Merit scholarship approved by Principal"
              />
            </label>
            <div className="flex items-end">
              <Button type="submit" disabled={busy || !obligationId}>
                Apply concession
              </Button>
            </div>
          </form>
        )}

        <WorkspaceTable
          caption="Applied fee concessions"
          columns={[
            { label: "Student" },
            { label: "Type" },
            { label: "Discount", numeric: true },
            { label: "Reason" },
            { label: "Date" },
          ]}
          empty="No concessions have been applied in this session."
        >
          {concessions.map((item) => (
            <tr key={item.id}>
              <td>
                <div className="font-semibold">{item.student?.fullName || "—"}</div>
                <div className="text-xs text-muted-foreground">{item.student?.admissionNumber || ""}</div>
              </td>
              <td>{item.type}</td>
              <td className="text-right tabular-nums">{money(item.amount)}</td>
              <td className="text-xs">{item.reason}</td>
              <td className="whitespace-nowrap text-xs">{new Date(item.createdAt).toLocaleDateString()}</td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    </div>
  );
}
