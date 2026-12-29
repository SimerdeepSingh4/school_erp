import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Landmark,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Trash2,
} from "lucide-react";
import {
  createAccount,
  createVoucher,
  fetchAccounts,
  fetchGstReport,
  fetchReconciliation,
  fetchTrialBalance,
  fetchVouchers,
  importBankLines,
  matchBankLine,
  reverseVoucher,
  updateBankLineStatus,
} from "@/api/accounting.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, KpiTile, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";

const inr = (v) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(
    Number(v) || 0,
  );

const TABS = [
  { id: "accounts", label: "Chart of Accounts" },
  { id: "vouchers", label: "Vouchers" },
  { id: "trial-balance", label: "Trial Balance" },
  { id: "gst", label: "GST & Tax" },
  { id: "reconciliation", label: "Bank Reconciliation" },
];

export function AccountingPage({ token }) {
  const [tab, setTab] = useState("accounts");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [accounts, setAccounts] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [trialBalance, setTrialBalance] = useState({ rows: [], totals: { debit: 0, credit: 0, isBalanced: true } });
  const [gstReport, setGstReport] = useState({ summary: { outputGst: 0, inputGst: 0, netPayable: 0 }, entries: [] });
  const [recon, setRecon] = useState({ bankAccounts: [], activeBankId: "", lines: [], vouchers: [], summary: { unmatched: 0, matched: 0, ignored: 0 } });

  const [acctForm, setAcctForm] = useState({ code: "", name: "", type: "expense", openingBalance: 0, isBankAccount: false, bankName: "" });
  const [voucherForm, setVoucherForm] = useState({
    voucherType: "journal",
    voucherDate: new Date().toISOString().slice(0, 10),
    reference: "",
    narration: "",
    partyName: "",
    partyGstin: "",
    gstType: "none",
    gstRate: 18,
    taxableAmount: 0,
    lines: [
      { accountId: "", debit: "", credit: "" },
      { accountId: "", debit: "", credit: "" },
    ],
  });
  const [stmtLine, setStmtLine] = useState({
    statementDate: new Date().toISOString().slice(0, 10),
    description: "",
    reference: "",
    debit: "",
    credit: "",
  });

  const loadAll = useCallback(
    async (bankId = "", signal) => {
      setLoading(true);
      setError("");
      try {
        const [a, v, tb, gst, rc] = await Promise.all([
          fetchAccounts(token, signal),
          fetchVouchers(token, signal),
          fetchTrialBalance(token, signal),
          fetchGstReport(token, signal),
          fetchReconciliation(token, bankId, signal),
        ]);
        if (signal?.aborted) return;
        setAccounts(a.accounts || []);
        setVouchers(v.vouchers || []);
        setTrialBalance(tb);
        setGstReport(gst);
        setRecon(rc);
      } catch (err) {
        if (!signal?.aborted) setError(err?.message || "Could not load accounting data.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => loadAll("", controller.signal), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadAll]);

  const voucherTotals = useMemo(() => {
    const debit = voucherForm.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
    const credit = voucherForm.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
    const diff = Math.abs(debit - credit);
    return { debit, credit, diff, balanced: debit > 0 && diff <= 0.01 };
  }, [voucherForm.lines]);

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await createAccount(token, { ...acctForm, openingBalance: Number(acctForm.openingBalance) || 0 });
      setAcctForm({ code: "", name: "", type: "expense", openingBalance: 0, isBankAccount: false, bankName: "" });
      setNotice("Ledger account added.");
      loadAll(recon.activeBankId);
    } catch (err) {
      setError(err?.message || "Could not create account.");
    }
  };

  const handleCreateVoucher = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await createVoucher(token, {
        ...voucherForm,
        lines: voucherForm.lines.map((l) => ({
          accountId: l.accountId,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
        })),
      });
      setVoucherForm((p) => ({
        ...p,
        reference: "",
        narration: "",
        partyName: "",
        partyGstin: "",
        gstType: "none",
        taxableAmount: 0,
        lines: [
          { accountId: "", debit: "", credit: "" },
          { accountId: "", debit: "", credit: "" },
        ],
      }));
      setNotice("Double-entry voucher posted.");
      loadAll(recon.activeBankId);
    } catch (err) {
      setError(err?.message || "Could not post voucher.");
    }
  };

  const handleImportLine = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await importBankLines(token, {
        bankAccountId: recon.activeBankId,
        lines: [
          {
            ...stmtLine,
            debit: Number(stmtLine.debit) || 0,
            credit: Number(stmtLine.credit) || 0,
          },
        ],
      });
      setStmtLine((p) => ({ ...p, description: "", reference: "", debit: "", credit: "" }));
      setNotice("Bank statement entry added.");
      loadAll(recon.activeBankId);
    } catch (err) {
      setError(err?.message || "Could not import bank line.");
    }
  };

  if (loading && !accounts.length) {
    return <DataState loading loadingLabel="Loading double-entry ledger..." />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Accounting & Reconciliation"
        context="Double-entry chart of accounts, journal vouchers, trial balance, GST reports, and bank statement matching."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => loadAll(recon.activeBankId)}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          tone={trialBalance.totals?.isBalanced ? "emerald" : "coral"}
          label="Trial Balance"
          value={trialBalance.totals?.isBalanced ? "Balanced" : "Diff Found"}
          meta={`Dr ${inr(trialBalance.totals?.debit)}`}
          icon={Scale}
        />
        <KpiTile tone="indigo" label="Journal Vouchers" value={vouchers.length} meta="Double-entry records" icon={BookOpen} />
        <KpiTile tone="navy" label="Net GST Payable" value={inr(gstReport.summary?.netPayable)} meta={`Out ${inr(gstReport.summary?.outputGst)} · In ${inr(gstReport.summary?.inputGst)}`} icon={Percent} />
        <KpiTile tone="amber" label="Unmatched Bank Lines" value={recon.summary?.unmatched ?? 0} meta={`${recon.summary?.matched ?? 0} reconciled`} icon={Landmark} />
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-card p-1.5 w-fit">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
              tab === t.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "accounts" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
          <Panel title="Chart of Accounts">
            <WorkspaceTable>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Account Name</th>
                  <th>Type</th>
                  <th className="text-right">Opening</th>
                  <th className="text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td className="font-mono text-xs font-semibold">{a.code}</td>
                    <td>
                      <span className="font-semibold">{a.name}</span>
                      {a.isBankAccount && <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">Bank</span>}
                    </td>
                    <td className="capitalize text-xs text-muted-foreground">{a.type}</td>
                    <td className="text-right tabular-nums text-xs">{inr(a.openingBalance)}</td>
                    <td className="text-right tabular-nums font-bold">{inr(a.currentBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </WorkspaceTable>
          </Panel>

          <Panel title="Add Ledger Account">
            <form onSubmit={handleCreateAccount} className="management space-y-2.5 p-4 text-xs">
              <label className="block">
                Account code *
                <input required value={acctForm.code} onChange={(e) => setAcctForm({ ...acctForm, code: e.target.value })} placeholder="e.g. 1150" />
              </label>
              <label className="block">
                Account name *
                <input required value={acctForm.name} onChange={(e) => setAcctForm({ ...acctForm, name: e.target.value })} placeholder="e.g. HDFC Fee Account" />
              </label>
              <label className="block">
                Type
                <select value={acctForm.type} onChange={(e) => setAcctForm({ ...acctForm, type: e.target.value })}>
                  <option value="asset">Asset</option>
                  <option value="liability">Liability</option>
                  <option value="equity">Equity</option>
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                </select>
              </label>
              <label className="block">
                Opening balance (₹)
                <input type="number" step="0.01" value={acctForm.openingBalance} onChange={(e) => setAcctForm({ ...acctForm, openingBalance: e.target.value })} />
              </label>
              <label className="flex items-center gap-1.5 font-medium">
                <input type="checkbox" checked={acctForm.isBankAccount} onChange={(e) => setAcctForm({ ...acctForm, isBankAccount: e.target.checked })} />
                Bank account (for reconciliation)
              </label>
              <Button type="submit" className="w-full"><Plus size={14} /> Add account</Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === "vouchers" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_28rem] xl:items-start">
          <Panel title="Posted Journal Vouchers">
            {vouchers.length ? (
              <WorkspaceTable>
                <thead>
                  <tr>
                    <th>Voucher</th>
                    <th>Narration & Party</th>
                    <th>Lines</th>
                    <th className="text-right">Amount</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {vouchers.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <p className="font-mono text-xs font-bold">{v.voucherNumber}</p>
                        <p className="text-[11px] text-muted-foreground capitalize">{v.voucherType} · {v.voucherDate}</p>
                      </td>
                      <td className="text-xs">
                        <p className="font-medium">{v.narration || "—"}</p>
                        {v.partyName && <p className="text-muted-foreground">{v.partyName}</p>}
                      </td>
                      <td className="text-[11px]">
                        {(v.lines || []).map((l, idx) => (
                          <div key={idx} className="tabular-nums">
                            {l.accountCode} {l.accountName}: {l.debit > 0 ? `Dr ${inr(l.debit)}` : `Cr ${inr(l.credit)}`}
                          </div>
                        ))}
                      </td>
                      <td className="text-right font-bold tabular-nums">{inr(v.totalDebit)}</td>
                      <td>
                        <StatusPill tone={v.status === "posted" ? "success" : "neutral"}>
                          {v.status}
                        </StatusPill>
                      </td>
                      <td className="text-right">
                        {v.status === "posted" && !v.reversalOfId && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={async () => {
                              await reverseVoucher(token, v.id);
                              setNotice(`Voucher ${v.voucherNumber} reversed.`);
                              loadAll(recon.activeBankId);
                            }}
                          >
                            <RotateCcw size={12} /> Reverse
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </WorkspaceTable>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No vouchers posted yet. Create your first balanced double-entry voucher.
              </div>
            )}
          </Panel>

          <Panel title="New Double-Entry Voucher">
            <form onSubmit={handleCreateVoucher} className="management space-y-2.5 p-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  Type
                  <select value={voucherForm.voucherType} onChange={(e) => setVoucherForm({ ...voucherForm, voucherType: e.target.value })}>
                    <option value="journal">Journal (JV)</option>
                    <option value="receipt">Receipt (RV)</option>
                    <option value="payment">Payment (PV)</option>
                    <option value="contra">Contra (CV)</option>
                  </select>
                </label>
                <label className="block">
                  Date
                  <input type="date" required value={voucherForm.voucherDate} onChange={(e) => setVoucherForm({ ...voucherForm, voucherDate: e.target.value })} />
                </label>
              </div>
              <label className="block">
                Narration
                <input required value={voucherForm.narration} onChange={(e) => setVoucherForm({ ...voucherForm, narration: e.target.value })} placeholder="Describe transaction" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  Party name
                  <input value={voucherForm.partyName} onChange={(e) => setVoucherForm({ ...voucherForm, partyName: e.target.value })} />
                </label>
                <label className="block">
                  GST type
                  <select value={voucherForm.gstType} onChange={(e) => setVoucherForm({ ...voucherForm, gstType: e.target.value })}>
                    <option value="none">No GST</option>
                    <option value="input_gst">Input GST (Credit)</option>
                    <option value="output_gst">Output GST (Payable)</option>
                  </select>
                </label>
              </div>
              {voucherForm.gstType !== "none" && (
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    Taxable ₹
                    <input type="number" min={0} value={voucherForm.taxableAmount} onChange={(e) => setVoucherForm({ ...voucherForm, taxableAmount: e.target.value })} />
                  </label>
                  <label className="block">
                    Rate %
                    <input type="number" min={0} max={28} value={voucherForm.gstRate} onChange={(e) => setVoucherForm({ ...voucherForm, gstRate: e.target.value })} />
                  </label>
                  <label className="block">
                    GSTIN
                    <input value={voucherForm.partyGstin} onChange={(e) => setVoucherForm({ ...voucherForm, partyGstin: e.target.value })} />
                  </label>
                </div>
              )}

              <div className="space-y-1.5 border-t border-border pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Voucher Lines (Dr = Cr)</span>
                  <button
                    type="button"
                    className="font-semibold text-primary hover:underline"
                    onClick={() =>
                      setVoucherForm((p) => ({
                        ...p,
                        lines: [...p.lines, { accountId: "", debit: "", credit: "" }],
                      }))
                    }
                  >
                    + Add line
                  </button>
                </div>
                {voucherForm.lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_4.5rem_4.5rem_auto] items-center gap-1">
                    <select
                      required
                      value={line.accountId}
                      onChange={(e) =>
                        setVoucherForm((p) => ({
                          ...p,
                          lines: p.lines.map((r, i) => (i === idx ? { ...r, accountId: e.target.value } : r)),
                        }))
                      }
                    >
                      <option value="">Account…</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.code} · {a.name}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="Dr"
                      value={line.debit}
                      onChange={(e) =>
                        setVoucherForm((p) => ({
                          ...p,
                          lines: p.lines.map((r, i) => (i === idx ? { ...r, debit: e.target.value, credit: "" } : r)),
                        }))
                      }
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="Cr"
                      value={line.credit}
                      onChange={(e) =>
                        setVoucherForm((p) => ({
                          ...p,
                          lines: p.lines.map((r, i) => (i === idx ? { ...r, credit: e.target.value, debit: "" } : r)),
                        }))
                      }
                    />
                    {voucherForm.lines.length > 2 && (
                      <button
                        type="button"
                        className="p-1 text-destructive"
                        onClick={() =>
                          setVoucherForm((p) => ({
                            ...p,
                            lines: p.lines.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
                <div className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 font-semibold tabular-nums ${voucherTotals.balanced ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-800"}`}>
                  <span>Dr: {inr(voucherTotals.debit)}</span>
                  <span>Cr: {inr(voucherTotals.credit)}</span>
                  <span>{voucherTotals.balanced ? "Balanced" : `Diff: ${inr(voucherTotals.diff)}`}</span>
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={!voucherTotals.balanced}>
                Post voucher
              </Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === "trial-balance" && (
        <Panel title="Trial Balance">
          <WorkspaceTable>
            <thead>
              <tr>
                <th>Code</th>
                <th>Account</th>
                <th>Type</th>
                <th className="text-right">Debit Balance</th>
                <th className="text-right">Credit Balance</th>
              </tr>
            </thead>
            <tbody>
              {(trialBalance.rows || []).map((r) => (
                <tr key={r.accountId}>
                  <td className="font-mono text-xs">{r.code}</td>
                  <td className="font-medium">{r.name}</td>
                  <td className="capitalize text-xs text-muted-foreground">{r.type}</td>
                  <td className="text-right tabular-nums">{r.debitBalance ? inr(r.debitBalance) : "—"}</td>
                  <td className="text-right tabular-nums">{r.creditBalance ? inr(r.creditBalance) : "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/40 font-bold">
                <td colSpan={3}>Total</td>
                <td className="text-right tabular-nums">{inr(trialBalance.totals?.debit)}</td>
                <td className="text-right tabular-nums">{inr(trialBalance.totals?.credit)}</td>
              </tr>
            </tfoot>
          </WorkspaceTable>
        </Panel>
      )}

      {tab === "gst" && (
        <Panel title="GST / Tax Summary Register">
          <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-3 text-sm">
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Output GST (Collected / Payable)</p>
              <p className="text-lg font-bold tabular-nums">{inr(gstReport.summary?.outputGst)}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Input GST (Credit)</p>
              <p className="text-lg font-bold tabular-nums">{inr(gstReport.summary?.inputGst)}</p>
            </div>
            <div className="rounded-xl bg-primary/10 p-3">
              <p className="text-xs text-primary">Net GST Liability</p>
              <p className="text-lg font-bold tabular-nums text-primary">{inr(gstReport.summary?.netPayable)}</p>
            </div>
          </div>
          {gstReport.entries?.length ? (
            <WorkspaceTable>
              <thead>
                <tr>
                  <th>Voucher</th>
                  <th>Date</th>
                  <th>Party / GSTIN</th>
                  <th>Type</th>
                  <th className="text-right">Taxable</th>
                  <th className="text-right">Rate</th>
                  <th className="text-right">GST</th>
                </tr>
              </thead>
              <tbody>
                {gstReport.entries.map((e) => (
                  <tr key={e.id}>
                    <td className="font-mono text-xs font-semibold">{e.voucherNumber}</td>
                    <td className="text-xs">{e.voucherDate}</td>
                    <td className="text-xs">{e.partyName || "—"} {e.partyGstin ? `(${e.partyGstin})` : ""}</td>
                    <td><StatusPill tone={e.gstType === "output_gst" ? "warning" : "info"}>{e.gstType === "output_gst" ? "Output" : "Input"}</StatusPill></td>
                    <td className="text-right tabular-nums">{inr(e.taxableAmount)}</td>
                    <td className="text-right tabular-nums">{e.gstRate}%</td>
                    <td className="text-right font-bold tabular-nums">{inr(e.gstAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </WorkspaceTable>
          ) : (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No GST-tagged vouchers yet. Tag a voucher with Input or Output GST to build this register.
            </div>
          )}
        </Panel>
      )}

      {tab === "reconciliation" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_21rem] xl:items-start">
          <Panel
            title="Bank Statement Matching"
            action={
              <select
                className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold"
                value={recon.activeBankId}
                onChange={(e) => loadAll(e.target.value)}
              >
                {recon.bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>{b.code} · {b.name}</option>
                ))}
              </select>
            }
          >
            {recon.lines.length ? (
              <WorkspaceTable>
                <thead>
                  <tr>
                    <th>Date & Desc</th>
                    <th className="text-right">Debit</th>
                    <th className="text-right">Credit</th>
                    <th>Status / Match</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recon.lines.map((ln) => (
                    <tr key={ln.id}>
                      <td className="text-xs">
                        <p className="font-semibold">{ln.description}</p>
                        <p className="text-muted-foreground">{ln.statementDate} {ln.reference ? `· ${ln.reference}` : ""}</p>
                      </td>
                      <td className="text-right tabular-nums text-xs">{ln.debit ? inr(ln.debit) : "—"}</td>
                      <td className="text-right tabular-nums text-xs">{ln.credit ? inr(ln.credit) : "—"}</td>
                      <td className="text-xs">
                        <StatusPill tone={ln.status === "matched" ? "success" : ln.status === "ignored" ? "neutral" : "warning"}>
                          {ln.status}
                        </StatusPill>
                        {ln.matchedVoucherNumber && <span className="ml-1.5 font-mono">{ln.matchedVoucherNumber}</span>}
                        {ln.status === "unmatched" && ln.suggestedVoucher && (
                          <p className="mt-1 text-[10px] text-primary">
                            Suggested: {ln.suggestedVoucher.voucherNumber}
                          </p>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          {ln.status === "unmatched" && ln.suggestedVoucher && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={async () => {
                                await matchBankLine(token, ln.id, ln.suggestedVoucher.id);
                                setNotice(`Matched with ${ln.suggestedVoucher.voucherNumber}.`);
                                loadAll(recon.activeBankId);
                              }}
                            >
                              <CheckCircle2 size={12} /> Match
                            </Button>
                          )}
                          {ln.status === "unmatched" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={async () => {
                                await updateBankLineStatus(token, ln.id, "ignore");
                                loadAll(recon.activeBankId);
                              }}
                            >
                              Ignore
                            </Button>
                          )}
                          {ln.status !== "unmatched" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={async () => {
                                await updateBankLineStatus(token, ln.id, "unmatch");
                                loadAll(recon.activeBankId);
                              }}
                            >
                              Unmatch
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </WorkspaceTable>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No bank statement lines imported yet. Add entries using the form on the right.
              </div>
            )}
          </Panel>

          <Panel title="Add Bank Statement Entry">
            <form onSubmit={handleImportLine} className="management space-y-2.5 p-4 text-xs">
              <label className="block">
                Date
                <input type="date" required value={stmtLine.statementDate} onChange={(e) => setStmtLine({ ...stmtLine, statementDate: e.target.value })} />
              </label>
              <label className="block">
                Description *
                <input required value={stmtLine.description} onChange={(e) => setStmtLine({ ...stmtLine, description: e.target.value })} placeholder="e.g. NEFT Fee Settlement" />
              </label>
              <label className="block">
                Reference / UTR
                <input value={stmtLine.reference} onChange={(e) => setStmtLine({ ...stmtLine, reference: e.target.value })} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  Debit (Out ₹)
                  <input type="number" min={0} step="0.01" value={stmtLine.debit} onChange={(e) => setStmtLine({ ...stmtLine, debit: e.target.value, credit: "" })} />
                </label>
                <label className="block">
                  Credit (In ₹)
                  <input type="number" min={0} step="0.01" value={stmtLine.credit} onChange={(e) => setStmtLine({ ...stmtLine, credit: e.target.value, debit: "" })} />
                </label>
              </div>
              <Button type="submit" className="w-full" disabled={!recon.activeBankId}>
                <Plus size={14} /> Add statement line
              </Button>
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
}
