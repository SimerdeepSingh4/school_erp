import { useEffect, useMemo, useRef, useState } from "react";
import { FinanceControls, PaymentActions, StudentFeeActions } from "./FinanceControls.jsx";
import { AlertTriangle, BarChart3, CheckCircle2, Clock, CreditCard, Download, IndianRupee, Landmark, Printer, ReceiptText, Users, Wallet } from "lucide-react";
import {
  clearFeeCheque,
  collectFee,
  collectFeeBatch,
  fetchFeeReceipt,
  fetchFeeReports,
  fetchFeeStudents,
  fetchFeeWorkspace,
  markFeeChequeBounced,
} from "@/api/fees.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, KpiTile, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { FeeStructuresPanel } from "@/features/fees/FeeStructuresPanel.jsx";
import { FeeSettingsPanel } from "@/features/fees/FeeSettingsPanel.jsx";
import { FeeVerificationPanel } from "@/features/fees/FeeVerificationPanel.jsx";
import { OutstandingDuesPanel } from "@/features/fees/OutstandingDuesPanel.jsx";
import { StudentLedgerTable } from "@/features/fees/StudentLedgerTable.jsx";
import { formatRupeesInWords } from "@/features/fees/amountInWords.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";

const SECTION_META = {
  controls: { title: "Requests & audit", context: "Review finance decisions and activity" },
  dashboard: { title: "Finance overview", context: "Collections, pending cheques, and payment mode summary" },
  collect: { title: "Collect fees & receipts", context: "Search a student, collect one or multiple installments, and print receipts" },
  structures: { title: "Fee structures & heads", context: "Manage fee heads, class-wise structures, and installment schedules" },
  students: { title: "Student fee ledgers", context: "Class-wise student fee status, ledgers, and payment history" },
  dues: { title: "Outstanding dues", context: "Overdue balances, aging buckets, and pending installments across classes" },
  verification: { title: "Online payment verification", context: "Gateway orders, server-side reconciliation, and webhook verification logs" },
  settings: { title: "Fee settings & concessions", context: "Concessions, late fee policy, and payment gateway status" },
  reports: { title: "Collection reports & cashbook", context: "Filter collections by date, fee head, payment method, and collector" },
};
const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
const moneyWhole = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format((Number(paise) || 0) / 100);
const moneyRupees = (rupees) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(rupees) || 0);
const today = () => new Date().toISOString().slice(0, 10);
const STUDENT_PAGE_SIZE = 25;

function ReceiptCopy({ copyLabel, receipt }) {
  const { payment, obligation, school, student, session, batchItems } = receipt;
  return (
    <div className={`space-y-3 p-4 text-sm print:space-y-1.5 print:p-2 print:text-xs ${copyLabel === "Parent Copy" ? "print-break border-t-2 border-dashed border-[#057878]/40" : ""}`}>
      <div className="flex items-start justify-between gap-4 rounded-t-lg border-b-2 border-[#B8860B] bg-[#057878] px-4 py-3 text-white print:px-3 print:py-2">
        <div>
          <span className="inline-block rounded-full bg-[#FCE883] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#142020]">{copyLabel}</span>
          <h2 className="mt-1 text-lg font-bold leading-tight text-white print:text-base">{school?.name || "School"}</h2>
          {school?.code && <p className="text-xs text-white/80 print:text-[0.6875rem]">{school.code}</p>}
        </div>
        <div className="text-right">
          <p className="font-bold tabular-nums text-[#FCE883]">{payment.receiptNumber}</p>
          <p className="text-xs text-white/85 print:text-[0.6875rem]">Date: {payment.paymentDate}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg border border-[#d5e0e0] border-l-4 border-l-[#B8860B] bg-[#f4f9f9] px-3.5 py-2.5 leading-snug">
        <p><b className="text-[#057878]">Student:</b> {student?.fullName} ({student?.admissionNumber})</p>
        <p><b className="text-[#057878]">Class / section:</b> {receipt.className || "—"} / {receipt.sectionName || "—"}</p>
        <p><b className="text-[#057878]">Session:</b> {session?.name || "—"}</p>
        <p><b className="text-[#057878]">Method:</b> {String(payment.method || "").replace("-", " ").toUpperCase()} · <b className="text-[#057878]">Status:</b> {payment.status}</p>
      </div>
      {batchItems?.length ? (
        <table className="mt-1.5 w-full border-collapse text-xs">
          <thead>
            <tr className="border-b-2 border-[#B8860B] bg-[#057878] text-left text-white">
              <th className="px-3 py-2">Installment / Fee Head</th>
              <th className="px-3 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#d5e0e0]">
            {batchItems.map((item) => (
              <tr key={item.id}>
                <td className="px-3 py-1.5">
                  <span className="font-semibold text-[#142020]">{item.installmentName}</span>
                  {item.feeHeadName ? ` · ${item.feeHeadName}` : ""}
                </td>
                <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{money(item.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 leading-snug px-1">
          <p><b>Structure:</b> {receipt.structureName || (obligation?.structureId ? "Fee structure" : "Individual fee")} · <b>Installment:</b> {obligation?.installmentName}</p>
          {obligation?.components?.length ? (
            <div className="col-span-2">
              <ul className="ml-4 list-disc text-xs">
                {obligation.components.map((item, index) => (
                  <li key={`${item.feeHeadId}-${index}`}>{item.feeHeadName} · {item.installmentName} · {money(item.amount)}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p><b>Fee:</b> {obligation?.feeHeadName}</p>
          )}
          {obligation?.concession > 0 && <p><b>Concession:</b> {money(obligation.concession)}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#b7d8c9] bg-[#e6f5ef] px-3.5 py-2">
        <p className="text-xs italic text-[#14533C] print:text-[0.6875rem]">{formatRupeesInWords(payment.amount)}</p>
        <p className="text-base font-bold tabular-nums text-[#14533C] print:text-sm">Total Paid: {money(payment.amount)}</p>
      </div>
      {payment.reference && <p className="text-xs"><b>Reference:</b> {payment.reference} {payment.bankName ? `· ${payment.bankName}` : ""}</p>}
      <div className="flex flex-wrap items-end justify-between gap-2 pt-3 text-xs text-muted-foreground print:pt-2 print:text-[0.6875rem]">
        <p><b>Collected by:</b> {receipt.collectorName} · <b>Remaining dues:</b> {money(receipt.remainingDues)}</p>
        <p className="font-semibold text-[#057878]">Authorized signature: ____________________</p>
      </div>
    </div>
  );
}

function Receipt({ receipt, onClearCheque, onBounceCheque }) {
  if (!receipt) return null;
  const { payment } = receipt;
  return (
    <Panel
      title="Fee receipt"
      action={
        <div className="flex flex-wrap gap-2">
          {payment.method === "cheque" && payment.status === "pending-clearance" && onClearCheque && (
            <Button type="button" variant="outline" size="sm" onClick={onClearCheque}>Confirm cheque clearance</Button>
          )}
          {payment.method === "cheque" && payment.status === "pending-clearance" && onBounceCheque && (
            <Button type="button" variant="outline" size="sm" onClick={onBounceCheque}>Mark bounced</Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer size={15} /> Print receipt
          </Button>
        </div>
      }
    >
      <div id="fee-receipt" data-print="fee-receipt">
        <ReceiptCopy copyLabel="School Copy" receipt={receipt} />
        <ReceiptCopy copyLabel="Parent Copy" receipt={receipt} />
      </div>
    </Panel>
  );
}

export function FeesPage({ token, workspaceSessionId, section = "dashboard", onNavigate }) {
  const tab = SECTION_META[section] ? section : "dashboard";
  const [sessionId, setSessionId] = useState(workspaceSessionId ?? "");
  const [data, setData] = useState(null);
  const can = (key) => !data?.locked && data?.permissions?.includes(key);
  const canCollect = can("collect");

  const [sectionId, setSectionId] = useState("");
  const [classId, setClassId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [preselectedStudent, setPreselectedStudent] = useState(null);
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const [studentPageCount, setStudentPageCount] = useState(0);
  const [studentTotal, setStudentTotal] = useState(0);
  const [receipt, setReceipt] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [reports, setReports] = useState(null);
  const [selectedObligationIds, setSelectedObligationIds] = useState([]);
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [bankName, setBankName] = useState("");
  const [chequeDate, setChequeDate] = useState(today());
  const [paymentDate, setPaymentDate] = useState(today());
  const [remarks, setRemarks] = useState("");
  const [referenceVerified, setReferenceVerified] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [reportFeeHeadId, setReportFeeHeadId] = useState("");
  const [reportMethod, setReportMethod] = useState("");
  const [reportCollectorId, setReportCollectorId] = useState("");
  const paymentKey = useRef("");

  useEffect(() => {
    const abort = new AbortController();
    fetchFeeWorkspace(token, sessionId, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) {
          setData(result);
          if (!sessionId && result.session?.id) setSessionId(result.session.id);
        }
      })
      .catch((e) => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [token, sessionId, refresh]);

  useEffect(() => {
    if (!sessionId || !["students", "collect"].includes(tab)) return undefined;
    const abort = new AbortController();
    fetchFeeStudents(token, { sessionId, classId, sectionId, q: search, page: studentPage, pageSize: STUDENT_PAGE_SIZE }, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) {
          setStudents(result.students);
          setStudentTotal(result.total);
          setStudentPageCount(result.pageCount);
          if (result.page !== studentPage) setStudentPage(result.page);
        }
      })
      .catch((e) => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [token, sessionId, classId, sectionId, search, studentPage, refresh, tab]);

  useEffect(() => {
    if (tab !== "reports" || !sessionId) return undefined;
    const abort = new AbortController();
    fetchFeeReports(token, { sessionId, from, to, classId, sectionId, feeHeadId: reportFeeHeadId, method: reportMethod, collectedBy: reportCollectorId }, abort.signal)
      .then((result) => { if (!abort.signal.aborted) setReports(result); })
      .catch((e) => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [token, sessionId, from, to, classId, sectionId, reportFeeHeadId, reportMethod, reportCollectorId, tab, refresh]);

  const selectedStudent = students.find((s) => s.id === studentId) || (preselectedStudent?.id === studentId ? preselectedStudent : null);
  const selectedScholarships = useMemo(() => (data?.scholarships || []).filter((award) => award.studentId === studentId), [data, studentId]);
  const studentObligations = useMemo(() => (data?.obligations || []).filter((o) => o.studentId === studentId), [data, studentId]);
  const pendingStudentObligations = useMemo(() => studentObligations.filter((o) => o.status === "pending"), [studentObligations]);
  const activeSelectedIds = useMemo(() => {
    const valid = new Set(pendingStudentObligations.map((o) => o.id));
    const filtered = selectedObligationIds.filter((id) => valid.has(id));
    return filtered.length ? filtered : (pendingStudentObligations[0] ? [pendingStudentObligations[0].id] : []);
  }, [pendingStudentObligations, selectedObligationIds]);
  const selectedObligations = useMemo(
    () => pendingStudentObligations.filter((o) => activeSelectedIds.includes(o.id)),
    [pendingStudentObligations, activeSelectedIds],
  );
  const totalSelectedAmount = useMemo(
    () => selectedObligations.reduce((sum, o) => sum + Number(o.amount || 0), 0),
    [selectedObligations],
  );

  const studentTotals = useMemo(() => ({
    assigned: studentObligations.reduce((sum, row) => sum + row.amount, 0),
    paid: studentObligations.filter((row) => row.status === "paid").reduce((sum, row) => sum + row.amount, 0),
    outstanding: studentObligations.filter((row) => row.status === "pending").reduce((sum, row) => sum + row.amount, 0),
    overdue: studentObligations.filter((row) => row.status === "pending" && row.dueDate < today()).reduce((sum, row) => sum + row.amount, 0),
    paidCount: studentObligations.filter((row) => row.status === "paid").length,
    pendingCount: studentObligations.filter((row) => row.status === "pending").length,
  }), [studentObligations]);

  function selectStudentAndResetBanners(stu) {
    setError("");
    setMessage("");
    setReceipt(null);
    setSelectedObligationIds([]);
    setStudentId(stu.id);
    setPreselectedStudent(stu);
  }

  function jumpToCollect(stu) {
    selectStudentAndResetBanners(stu);
    setSearch(stu.admissionNumber || stu.fullName || "");
    onNavigate?.({ page: "finance/collect" });
  }

  async function openReceipt(id) {
    setError("");
    setReceipt(null);
    try {
      const result = await fetchFeeReceipt(token, id);
      setReceipt(result.receipt);
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function act(fn, success) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await fn();
      setReceipt(result?.receipt ?? null);
      setMessage(
        result?.requestId
          ? "Sent for principal approval. Track it in Requests & audit."
          : typeof success === "function"
            ? success(result)
            : success,
      );
      setRefresh((n) => n + 1);
      return result;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  function toggleObligation(id) {
    setSelectedObligationIds((prev) => {
      const base = prev.length ? prev : activeSelectedIds;
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    });
  }

  async function submitInstallmentPayment(event) {
    event.preventDefault();
    if (!selectedStudent || !selectedObligations.length) {
      setError("Select a student and at least one outstanding installment.");
      return;
    }
    if (!canCollect) {
      setError("Your account can view fees but cannot record collections. Ask the accounts team to record the payment.");
      return;
    }
    const ids = selectedObligations.map((o) => o.id);
    const signature = JSON.stringify([studentId, ids, totalSelectedAmount, method, paymentDate, reference, referenceVerified, bankName, chequeDate]);
    if (!paymentKey.current || paymentKey.current.signature !== signature) {
      paymentKey.current = { signature, key: globalThis.crypto.randomUUID() };
    }
    const result = await act(async () => {
      const response = ids.length > 1
        ? await collectFeeBatch(token, { idempotencyKey: paymentKey.current.key, obligationIds: ids, method, paymentDate, reference, referenceVerified, bankName, chequeDate, remarks })
        : await collectFee(token, { idempotencyKey: paymentKey.current.key, obligationId: ids[0], amount: selectedObligations[0].amount, method, paymentDate, reference, referenceVerified, bankName, chequeDate, remarks });
      if (!response?.payment) throw new Error("The server did not confirm the payment. Reload the student account before retrying.");
      return response;
    }, method === "cheque" ? "Cheque recorded pending clearance; receipt will be available after confirmation." : ids.length > 1 ? `Collected ${ids.length} installments under one consolidated receipt.` : "Payment recorded; receipt generated.");
    if (result) {
      paymentKey.current = "";
      setSelectedObligationIds([]);
      setReference("");
      setRemarks("");
    }
  }

  async function handleBounceCheque(paymentId) {
    const reason = window.prompt("Enter reason for bounced cheque:");
    if (!reason || !reason.trim()) return;
    await act(() => markFeeChequeBounced(token, paymentId, reason.trim()), "Cheque marked bounced. The installment is open for payment again.");
  }

  function downloadCsv() {
    const rows = reports?.obligations || [];
    const cell = (value) => { const text = String(value ?? ""); const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text; return '"' + safe.replaceAll('"', '""') + '"'; };
    const csv = [["Student", "Admission No", "Class", "Section", "Fee", "Installment", "Due date", "Amount paise", "Status"], ...rows.map((o) => [o.student?.fullName, o.student?.admissionNumber, data?.classes.find((c) => c.id === o.classId)?.name, data?.sections.find((s) => s.id === o.sectionId)?.name, o.feeHeadName, o.installmentName, o.dueDate, o.amount, o.status])].map((row) => row.map(cell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "fee-report.csv"; link.click(); URL.revokeObjectURL(url);
  }

  function downloadPaymentsCsv() {
    const rows = reports?.payments || [];
    const cell = (value) => { const text = String(value ?? ""); const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text; return '"' + safe.replaceAll('"', '""') + '"'; };
    const csv = [["Receipt", "Student", "Admission No", "Installment", "Fee-head allocations", "Payment Date", "Method", "Reference", "Amount Paise", "Status", "Collected By"], ...rows.map((payment) => [payment.receiptNumber, payment.student?.fullName, payment.student?.admissionNumber, payment.installmentName, payment.allocations.map((allocation) => `${allocation.feeHeadName}: ${allocation.amount}`).join("; "), payment.paymentDate, payment.method, payment.reference, payment.amount, payment.status, reports?.collectors.find((collector) => collector.id === payment.collectedBy)?.name])].map((row) => row.map(cell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "fee-collections.csv"; link.click(); URL.revokeObjectURL(url);
  }

  const showStudents = tab === "students" || tab === "collect";
  const meta = SECTION_META[tab];
  const modeTotals = useMemo(() => {
    const map = new Map([["cash", 0], ["upi", 0], ["bank-transfer", 0], ["cheque", 0], ["online", 0]]);
    for (const p of data?.payments || []) {
      if (p.status === "confirmed") map.set(p.method, (map.get(p.method) || 0) + Number(p.amount || 0));
    }
    return Array.from(map.entries());
  }, [data]);

  const cashbookByMode = useMemo(() => {
    const map = new Map([["cash", 0], ["upi", 0], ["bank-transfer", 0], ["cheque", 0], ["online", 0]]);
    for (const p of reports?.payments || []) {
      if (p.status === "confirmed") map.set(p.method, (map.get(p.method) || 0) + Number(p.amount || 0));
    }
    return Array.from(map.entries());
  }, [reports]);

  return (
    <div className="space-y-4">
      <PageHeader title={meta.title} context={meta.context} />
      {data?.locked && <p role="status" className="rounded-md border p-3 text-sm">Financial session locked. You can still view reports and print confirmed receipts.</p>}
      {(!workspaceSessionId || tab !== "controls") && (
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#d5e0e0] border-t-[3px] border-t-[#B8860B] bg-[#f8fbfb] p-4 shadow-xs">
          {!workspaceSessionId && (
            <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-[#057878]">
              Academic session
              <select
                className="h-10 min-w-48 rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-semibold normal-case text-[#142020] focus:border-[#057878] focus:outline-none"
                value={sessionId}
                onChange={(e) => {
                  setData(null); setReports(null); setError(""); setMessage("");
                  setSessionId(e.target.value); setStudentId(""); setPreselectedStudent(null);
                  setSelectedObligationIds([]); setStudentPage(1); setReceipt(null);
                }}
              >
                <option value="">Select session</option>
                {data?.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " · Current" : ""}</option>)}
              </select>
            </label>
          )}
          {tab !== "controls" && (
            <>
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-[#057878]">
                Class
                <select className="h-10 min-w-40 rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-semibold normal-case text-[#142020] focus:border-[#057878] focus:outline-none" value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId(""); setStudentId(""); setStudentPage(1); setError(""); }}>
                  <option value="">All classes</option>
                  {data?.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-[#057878]">
                Section
                <select className="h-10 min-w-40 rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-semibold normal-case text-[#142020] focus:border-[#057878] focus:outline-none" value={sectionId} onChange={(e) => { setSectionId(e.target.value); setStudentId(""); setStudentPage(1); setError(""); }}>
                  <option value="">All sections</option>
                  {data?.sections.filter((s) => !classId || s.classId === classId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            </>
          )}
          {showStudents && (
            <label className="grid min-w-52 flex-1 gap-1.5 text-xs font-bold uppercase tracking-wide text-[#057878]">
              Find student
              <input className="h-10 w-full rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-normal normal-case text-[#142020] focus:border-[#057878] focus:outline-none" value={search} onChange={(e) => { setSearch(e.target.value); setStudentPage(1); setStudentId(""); setError(""); }} placeholder="Name or admission no." />
            </label>
          )}
        </div>
      )}
      {error && <DataState kind="error">{error}</DataState>}
      {message && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{message}</p>}
      {!data ? (
        <Panel><DataState kind="loading">Loading fee records…</DataState></Panel>
      ) : (
        <>
          {tab === "dashboard" && (
            <>
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                <KpiTile
                  label="Total assigned"
                  value={moneyWhole(data.totals.assigned)}
                  detail={`${(data.totals.paidStudents || 0) + (data.totals.pendingStudents || 0)} fee accounts`}
                  icon={Landmark}
                  tone="indigo"
                />
                <KpiTile
                  label="Total collected"
                  value={moneyWhole(data.totals.collected)}
                  detail={`${data.totals.assigned > 0 ? Math.round((data.totals.collected / data.totals.assigned) * 100) : 0}% of target collected`}
                  icon={CheckCircle2}
                  tone="emerald"
                />
                <KpiTile
                  label="Outstanding"
                  value={moneyWhole(data.totals.outstanding)}
                  detail={`${data.totals.pendingStudents || 0} student(s) with balance`}
                  icon={Wallet}
                  tone="coral"
                />
                <KpiTile
                  label="Overdue dues"
                  value={moneyWhole(data.totals.overdue)}
                  detail="Past due date installments"
                  icon={AlertTriangle}
                  tone="navy"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                {[
                  { label: "Today's collection", value: moneyWhole(data.totals.today), icon: IndianRupee, cls: "border-[#B8860B]/35 bg-[#fff6dc] text-[#8F6800]" },
                  { label: "Online collected", value: moneyWhole(data.totals.onlineCollected || 0), icon: CreditCard, cls: "border-[#057878]/30 bg-[#e4f2f2] text-[#057878]" },
                  { label: "Offline collected", value: moneyWhole(data.totals.offlineCollected || 0), icon: Wallet, cls: "border-[#1E4D6B]/30 bg-[#e8f0f6] text-[#1E4D6B]" },
                  { label: "Pending cheques", value: `${moneyWhole(data.totals.pendingCheque)} (${data.totals.pendingChequeCount || 0})`, icon: Clock, cls: "border-[#C94F14]/35 bg-[#fef0e9] text-[#A6400F]" },
                  { label: "Fully paid students", value: data.totals.paidStudents || 0, icon: CheckCircle2, cls: "border-[#1B6B4F]/30 bg-[#e6f5ef] text-[#14533C]" },
                  { label: "Pending students", value: data.totals.pendingStudents || 0, icon: Users, cls: "border-[#B0435F]/35 bg-[#fcebef] text-[#8F2D3E]" },
                ].map(({ label, value, icon: CardIcon, cls }) => (
                  <div key={label} className={`rounded-xl border border-l-4 p-3 shadow-2xs ${cls}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[10px] font-bold uppercase tracking-wider opacity-85">{label}</p>
                      <CardIcon size={14} aria-hidden="true" className="shrink-0 opacity-80" />
                    </div>
                    <p className="mt-1 truncate text-base font-extrabold tabular-nums text-[#142020]">{value}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Collection by payment mode" description="Confirmed collections in the selected session.">
                  <div className="grid gap-2.5 p-4 sm:grid-cols-3">
                    {modeTotals.map(([modeKey, total], index) => {
                      const borders = ["border-t-[#057878]", "border-t-[#B8860B]", "border-t-[#1B6B4F]", "border-t-[#C94F14]", "border-t-[#1E4D6B]"];
                      return (
                        <div key={modeKey} className={`rounded-xl border border-[#d5e0e0] border-t-[3px] ${borders[index % borders.length]} bg-[#f8fbfb] p-3.5 shadow-2xs`}>
                          <p className="text-[11px] font-bold uppercase tracking-wide text-[#4c5e5e]">{modeKey.replace("-", " ")}</p>
                          <p className="mt-1 text-base font-extrabold tabular-nums text-[#142020]">{money(total)}</p>
                        </div>
                      );
                    })}
                  </div>
                </Panel>
                {onNavigate && (
                  <Panel title="Quick actions" description="Jump directly to daily accounting workflows.">
                    <div className="grid gap-2.5 p-4 sm:grid-cols-2">
                      {canCollect && (
                        <Button type="button" className="h-10 justify-start border-0 bg-[#057878] font-bold text-white hover:bg-[#046060]" onClick={() => onNavigate({ page: "finance/collect" })}>
                          <ReceiptText size={16} /> Collect fees
                        </Button>
                      )}
                      <Button type="button" className="h-10 justify-start border-0 bg-[#B0435F] font-bold text-white hover:bg-[#8F2D3E]" onClick={() => onNavigate({ page: "finance/dues" })}>
                        <AlertTriangle size={16} /> Outstanding dues
                      </Button>
                      <Button type="button" className="h-10 justify-start border-0 bg-[#1E4D6B] font-bold text-white hover:bg-[#163a52]" onClick={() => onNavigate({ page: "finance/students" })}>
                        <Users size={16} /> Student ledgers
                      </Button>
                      <Button type="button" className="h-10 justify-start border-0 bg-[#B8860B] font-bold text-white hover:bg-[#996f08]" onClick={() => onNavigate({ page: "finance/structures" })}>
                        <Landmark size={16} /> Fee structures
                      </Button>
                      <Button type="button" className="h-10 justify-start border-0 bg-[#1B6B4F] font-bold text-white hover:bg-[#14533C]" onClick={() => onNavigate({ page: "finance/reports" })}>
                        <BarChart3 size={16} /> Collection reports
                      </Button>
                    </div>
                  </Panel>
                )}
              </div>
              <Panel title="Recent payments">
                <WorkspaceTable caption="Recent fee payments" columns={[{ label: "Receipt" }, { label: "Student" }, { label: "Date" }, { label: "Method" }, { label: "Amount", numeric: true }, { label: "Status" }]} empty="No payments recorded in this session.">
                  {data.payments.slice(0, 25).map((p) => (
                    <tr key={p.id}>
                      <td>
                        <button disabled={p.status !== "confirmed"} className="font-semibold text-[#057878] underline underline-offset-2 disabled:text-muted-foreground disabled:no-underline" onClick={() => openReceipt(p.id)}>
                          {p.status === "pending-clearance" ? "Receipt after clearance" : p.receiptNumber}
                        </button>
                      </td>
                      <td className="font-semibold text-[#142020]">{p.student?.fullName}</td>
                      <td className="tabular-nums text-muted-foreground">{p.paymentDate}</td>
                      <td>
                        <span className="inline-flex rounded-full bg-[#e4f2f2] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#057878]">
                          {p.method}
                        </span>
                      </td>
                      <td className="text-right font-bold tabular-nums text-[#142020]">{money(p.amount)}</td>
                      <td>
                        <StatusPill tone={p.status === "confirmed" ? "success" : p.status === "bounced" ? "error" : "warning"}>{p.status}</StatusPill>
                        {can("clear") && p.method === "cheque" && p.status === "pending-clearance" && (
                          <span className="ml-2 inline-flex gap-1.5">
                            <Button size="sm" className="border-0 bg-[#1B6B4F] font-semibold text-white hover:bg-[#14533C]" disabled={busy} onClick={() => act(() => clearFeeCheque(token, p.id), "Cheque cleared and installment marked paid.")}>Clear</Button>
                            <Button size="sm" className="border-0 bg-[#B0435F] font-semibold text-white hover:bg-[#8F2D3E]" disabled={busy} onClick={() => handleBounceCheque(p.id)}>Bounce</Button>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </Panel>
            </>
          )}
          {tab === "controls" && <FinanceControls token={token} data={data} act={act} busy={busy} refresh={refresh} />}
          {tab === "structures" && <FeeStructuresPanel token={token} canWrite={can("configure")} canAssign={can("assign")} busy={busy} data={data} sessionId={sessionId} act={act} />}
          {showStudents && (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(330px,0.8fr)]">
              <Panel title="Students">
                <WorkspaceTable caption="Session student fee accounts" columns={[{ label: "Student" }, { label: "Admission no." }, { label: "Class / section" }, { label: "Outstanding", numeric: true }, { label: "Action" }]} empty="No students match the selected filters.">
                  {students.map((s) => (
                    <tr key={s.id}>
                      <td className="font-bold text-[#057878]">{s.fullName}</td>
                      <td className="tabular-nums text-muted-foreground">{s.admissionNumber}</td>
                      <td>{data.classes.find((c) => c.id === s.classId)?.name} / {data.sections.find((x) => x.id === s.sectionId)?.name}</td>
                      <td className="text-right tabular-nums">
                        {s.outstanding > 0 ? (
                          <span className="inline-flex rounded-full bg-[#fcebef] px-2.5 py-0.5 text-xs font-bold text-[#8F2D3E]">
                            {money(s.outstanding)}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-[#e6f5ef] px-2.5 py-0.5 text-xs font-bold text-[#14533C]">
                            Paid
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="outline" data-row-select onClick={() => selectStudentAndResetBanners(s)}>View</Button>
                          {tab === "students" && canCollect && s.outstanding > 0 && (
                            <Button size="sm" className="border-0 bg-[#1B6B4F] font-semibold text-white hover:bg-[#14533C]" onClick={() => jumpToCollect(s)}>Collect</Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm">
                  <span>Showing {studentTotal ? ((studentPage - 1) * STUDENT_PAGE_SIZE + 1) : 0}–{Math.min(studentPage * STUDENT_PAGE_SIZE, studentTotal)} of {studentTotal} students</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={studentPage <= 1} onClick={() => { setStudentId(""); setStudentPage((page) => Math.max(1, page - 1)); }}>Previous</Button>
                    <span className="flex items-center px-2" aria-live="polite">Page {studentPage} of {Math.max(1, studentPageCount)}</span>
                    <Button size="sm" variant="outline" disabled={studentPageCount === 0 || studentPage >= studentPageCount} onClick={() => { setStudentId(""); setStudentPage((page) => page + 1); }}>Next</Button>
                  </div>
                </div>
              </Panel>
              <Panel title={selectedStudent ? selectedStudent.fullName : "Select a student"} description={selectedStudent ? `Admission no. ${selectedStudent.admissionNumber}` : "Choose a student to inspect their ledger."}>
                {selectedStudent && (
                  <>
                    <div className="grid gap-2 border-b p-4 sm:grid-cols-2 xl:grid-cols-3">
                      {[
                        ["Session fees assigned", studentTotals.assigned],
                        ["Paid", studentTotals.paid],
                        ["Outstanding", studentTotals.outstanding],
                        ["Overdue", studentTotals.overdue],
                        ["Paid installments", studentTotals.paidCount],
                        ["Pending installments", studentTotals.pendingCount],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-md bg-muted/50 p-3">
                          <p className="text-xs text-muted-foreground">{label}</p>
                          <p className="font-semibold tabular-nums">{label.includes("installments") ? value : money(value)}</p>
                        </div>
                      ))}
                    </div>
                    <section className="border-b p-4" aria-label={`Scholarships for ${selectedStudent.fullName}`}>
                      <h3 className="font-semibold">Scholarships</h3>
                      {selectedScholarships.length ? <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {selectedScholarships.map((award) => <article key={award.id} className="rounded-md border bg-muted/20 p-3 text-sm">
                          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{award.tierName}</p><p className="text-xs capitalize text-muted-foreground">{award.tierType?.replaceAll("_", " ") || "Scholarship"}</p></div><StatusPill tone={award.status === "renewed" ? "success" : "muted"}>{award.status === "renewed" ? "Renewed" : award.status === "active" ? "Active" : award.status}</StatusPill></div>
                          <p className="mt-2">Annual award: <strong>{moneyRupees(award.annualAwardAmount)}</strong> · Discount: {award.discountType === "percentage" ? `${award.discountValue}%` : moneyRupees(award.discountValue)}</p>
                          <p className="text-xs text-muted-foreground">Valid {award.validFrom} to {award.validTo}{award.sponsorName ? ` · Sponsor: ${award.sponsorName}` : ""}</p>
                        </article>)}
                      </div> : <p className="mt-2 text-sm text-muted-foreground">No scholarship awards are recorded for this student in the selected session.</p>}
                      <p className="mt-2 text-xs text-muted-foreground">Scholarship awards are tracked separately from fee installments.</p>
                    </section>
                    <StudentFeeActions key={studentId} data={data} student={selectedStudent} dues={pendingStudentObligations} token={token} act={act} busy={busy} />
                    <StudentLedgerTable obligations={studentObligations} />
                  </>
                )}
              </Panel>
            </div>
          )}
          {showStudents && selectedStudent && (
            <Panel title="Payment and receipt history">
              <WorkspaceTable caption="Student fee payment history" columns={[{ label: "Receipt" }, { label: "Date" }, { label: "Method" }, { label: "Amount", numeric: true }, { label: "Status" }]} empty="No payments recorded for this student.">
                {data.payments.filter((p) => p.studentId === studentId).map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.status === "confirmed" ? (
                        <Button size="sm" variant="ghost" onClick={() => openReceipt(p.id)}>{p.receiptNumber}</Button>
                      ) : p.status === "pending-clearance" ? "Awaiting cheque clearance" : p.receiptNumber}
                    </td>
                    <td>{p.paymentDate}</td>
                    <td>{p.method}</td>
                    <td className="text-right tabular-nums">{money(p.amount)}</td>
                    <td>
                      {p.status} <PaymentActions data={data} payment={p} token={token} act={act} busy={busy} />
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            </Panel>
          )}
          {tab === "collect" && canCollect && (
            <Panel title="Record student fee payment" description="Select one or more pending installments to collect together under one consolidated receipt.">
              {selectedStudent ? (
                <form className="grid gap-3 p-4 sm:grid-cols-2" onSubmit={submitInstallmentPayment}>
                  <div className="space-y-2 rounded-md border bg-muted/20 p-3 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">Pending installments for {selectedStudent.fullName}</span>
                      {pendingStudentObligations.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setSelectedObligationIds(
                              activeSelectedIds.length === pendingStudentObligations.length
                                ? [pendingStudentObligations[0].id]
                                : pendingStudentObligations.map((o) => o.id),
                            )
                          }
                        >
                          {activeSelectedIds.length === pendingStudentObligations.length ? "Keep first only" : `Select all (${pendingStudentObligations.length})`}
                        </Button>
                      )}
                    </div>
                    {pendingStudentObligations.length ? (
                      <ul className="divide-y rounded-md border bg-background">
                        {pendingStudentObligations.map((o) => {
                          const checked = activeSelectedIds.includes(o.id);
                          return (
                            <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                                <input type="checkbox" checked={checked} onChange={() => toggleObligation(o.id)} className="size-4 accent-primary" />
                                <span className="min-w-0">
                                  <span className="font-medium">{o.installmentName}</span>
                                  <span className="block text-xs text-muted-foreground">{o.components?.map((item) => item.feeHeadName).join(", ") || o.feeHeadName} · Due {o.dueDate}</span>
                                </span>
                              </label>
                              <span className="shrink-0 font-semibold tabular-nums">{money(o.amount)}</span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-sm text-muted-foreground">No pending installments for this student.</p>
                    )}
                  </div>
                  <label className="grid gap-1 text-sm">
                    Payment method
                    <select className="h-10 rounded border bg-background px-2" value={method} onChange={(e) => { setMethod(e.target.value); setReferenceVerified(false); }}>
                      {["cash", "upi", "bank-transfer", "cheque"].map((m) => (
                        <option key={m} value={m}>{m === "upi" ? "UPI (enter transaction reference)" : m === "bank-transfer" ? "Bank transfer" : m}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">
                    Payment date
                    <input required type="date" className="h-10 rounded border px-2" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                  </label>
                  {(method === "upi" || method === "bank-transfer" || method === "cheque") && (
                    <label className="grid gap-1 text-sm">
                      {method === "cheque" ? "Cheque number" : "Transaction / UTR reference"}
                      <input required className="h-10 rounded border px-2" value={reference} onChange={(e) => setReference(e.target.value)} />
                    </label>
                  )}
                  {method === "cheque" && (
                    <label className="grid gap-1 text-sm">
                      Bank name
                      <input required className="h-10 rounded border px-2" value={bankName} onChange={(e) => setBankName(e.target.value)} />
                    </label>
                  )}
                  {method === "cheque" && (
                    <label className="grid gap-1 text-sm">
                      Cheque date
                      <input required type="date" className="h-10 rounded border px-2" value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} />
                    </label>
                  )}
                  {(method === "upi" || method === "bank-transfer") && (
                    <label className="flex items-start gap-2 rounded-md bg-muted/50 p-3 text-sm sm:col-span-2">
                      <input type="checkbox" checked={referenceVerified} onChange={(event) => setReferenceVerified(event.target.checked)} required className="mt-1" />
                      <span>I verified this reference against the bank/UPI transaction record.</span>
                    </label>
                  )}
                  <label className="grid gap-1 text-sm sm:col-span-2">
                    Remarks (optional)
                    <input maxLength="500" className="h-10 rounded border px-2" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                  </label>
                  <div className="space-y-1 rounded-md border bg-muted/30 p-3 text-sm sm:col-span-2">
                    <div className="flex items-center justify-between text-base font-bold">
                      <span>Total to collect ({selectedObligations.length} installment{selectedObligations.length === 1 ? "" : "s"})</span>
                      <span className="tabular-nums">{money(totalSelectedAmount)}</span>
                    </div>
                    <p className="text-xs italic text-muted-foreground">{formatRupeesInWords(totalSelectedAmount)}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit" disabled={busy || !canCollect || !selectedObligations.length}>
                      {busy ? "Recording payment…" : selectedObligations.length > 1 ? `Collect ${selectedObligations.length} installments (1 receipt)` : "Record installment payment"}
                    </Button>
                  </div>
                </form>
              ) : (
                <DataState>Select a student above, or click Collect on a student row in Outstanding dues or Student ledgers.</DataState>
              )}
            </Panel>
          )}
          {tab === "dues" && (
            <OutstandingDuesPanel
              obligations={data.obligations}
              payments={data.payments}
              classes={data.classes}
              sections={data.sections}
              heads={data.heads}
              classId={classId}
              sectionId={sectionId}
              onCollectStudent={canCollect ? jumpToCollect : undefined}
            />
          )}
          {tab === "verification" && (
            <FeeVerificationPanel
              token={token}
              sessionId={sessionId}
              canReconcile={can("clear")}
              busy={busy}
              act={act}
            />
          )}
          {tab === "settings" && (
            <FeeSettingsPanel
              token={token}
              sessionId={sessionId}
              data={data}
              canManage={can("configure") || can("concession")}
              busy={busy}
              act={act}
            />
          )}
          {tab === "reports" && (
            <>
              <Panel
                title="Fee reports & daily cashbook"
                action={
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={downloadCsv} disabled={!reports}><Download size={15} /> Export dues CSV</Button>
                    <Button variant="outline" size="sm" onClick={downloadPaymentsCsv} disabled={!reports}><Download size={15} /> Export collections CSV</Button>
                    <Button variant="outline" size="sm" onClick={() => window.print()} disabled={!reports}><Printer size={15} /> Print cashbook</Button>
                  </div>
                }
              >
                <div className="flex flex-wrap gap-3 p-4">
                  <label className="grid gap-1 text-sm">From<input type="date" className="h-10 rounded border px-2" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
                  <label className="grid gap-1 text-sm">To<input type="date" className="h-10 rounded border px-2" value={to} onChange={(e) => setTo(e.target.value)} /></label>
                  <label className="grid gap-1 text-sm">Fee head<select className="h-10 rounded border px-2" value={reportFeeHeadId} onChange={(e) => setReportFeeHeadId(e.target.value)}><option value="">All fee heads</option>{data.heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
                  <label className="grid gap-1 text-sm">Payment method<select className="h-10 rounded border px-2" value={reportMethod} onChange={(e) => setReportMethod(e.target.value)}><option value="">All methods</option>{["cash", "upi", "bank-transfer", "cheque", "online"].map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
                  <label className="grid gap-1 text-sm">Collected by<select className="h-10 rounded border px-2" value={reportCollectorId} onChange={(e) => setReportCollectorId(e.target.value)}><option value="">All collectors</option>{(reports?.collectors || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                </div>
                <div className="grid gap-3 border-t p-4 sm:grid-cols-2 lg:grid-cols-5">
                  {cashbookByMode.map(([m, total]) => (
                    <div key={m} className="rounded-lg border bg-muted/20 p-3">
                      <p className="text-xs uppercase text-muted-foreground">{m.replace("-", " ")} total</p>
                      <p className="font-bold tabular-nums">{money(total)}</p>
                    </div>
                  ))}
                </div>
                <div className="grid gap-3 border-t p-4 sm:grid-cols-2 lg:grid-cols-4">
                  {Object.entries(reports?.totals || {}).map(([key, value]) => (
                    <div key={key} className="rounded-lg border p-3">
                      <p className="text-xs capitalize text-muted-foreground">{key.replace(/[A-Z]/g, (x) => " " + x)}</p>
                      <p className="font-bold tabular-nums">{key.toLowerCase().includes("student") ? value : money(value)}</p>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Payment history">
                <WorkspaceTable caption="Fee payment history" columns={[{ label: "Receipt" }, { label: "Student" }, { label: "Payment date" }, { label: "Method" }, { label: "Reference" }, { label: "Amount", numeric: true }, { label: "Status" }]} empty="No payments for this filter.">
                  {reports?.payments.map((p) => (
                    <tr key={p.id}>
                      <td>{p.status === "confirmed" ? <Button size="sm" variant="ghost" onClick={() => openReceipt(p.id)}>{p.receiptNumber}</Button> : p.receiptNumber}</td>
                      <td>{p.student?.fullName} · {p.student?.admissionNumber}</td>
                      <td>{p.paymentDate}</td>
                      <td>{p.method}</td>
                      <td>{p.reference || "—"}</td>
                      <td className="text-right tabular-nums">{money(p.amount)}</td>
                      <td>{p.status} <PaymentActions data={data} payment={p} token={token} act={act} busy={busy} /></td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </Panel>
            </>
          )}
          {receipt && tab !== "controls" && (
            <Receipt
              receipt={receipt}
              onClearCheque={can("clear") && receipt.payment.method === "cheque" && receipt.payment.status === "pending-clearance" ? () => act(() => clearFeeCheque(token, receipt.payment.id), "Cheque cleared and installment marked paid.") : undefined}
              onBounceCheque={can("clear") && receipt.payment.method === "cheque" && receipt.payment.status === "pending-clearance" ? () => handleBounceCheque(receipt.payment.id) : undefined}
            />
          )}
        </>
      )}
    </div>
  );
}
