import { useEffect, useMemo, useRef, useState } from "react";
import { FinanceControls, PaymentActions, StudentFeeActions } from "./FinanceControls.jsx";
import { Download, Printer } from "lucide-react";
import { assignStudentFeeStructure, clearFeeCheque, collectFee, fetchFeeReceipt, fetchFeeReports, fetchFeeStudents, fetchFeeWorkspace, markFeeChequeBounced } from "@/api/fees.api.js";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { FeeStructuresPanel } from "@/features/fees/FeeStructuresPanel.jsx";
import { FeeSettingsPanel } from "@/features/fees/FeeSettingsPanel.jsx";
import { FeeVerificationPanel } from "@/features/fees/FeeVerificationPanel.jsx";
import { OutstandingDuesPanel } from "@/features/fees/OutstandingDuesPanel.jsx";
import { StudentLedgerTable } from "@/features/fees/StudentLedgerTable.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";

const SECTION_META = {
  controls: { title: "Requests & audit", context: "Review finance decisions and activity" },
  dashboard: { title: "Finance overview", context: "Collections, pending cheques, and payment mode summary" },
  collect: { title: "Collect fees & receipts", context: "Search a student, record installment payments, and print receipts" },
  structures: { title: "Fee structures & heads", context: "Manage fee heads, class-wise structures, and installment schedules" },
  students: { title: "Student fee ledgers", context: "Class-wise student fee status, ledgers, and payment history" },
  dues: { title: "Outstanding dues", context: "Overdue balances and pending installments across classes" },
  verification: { title: "Online payment verification", context: "Gateway orders, server-side reconciliation, and webhook verification logs" },
  settings: { title: "Fee settings & concessions", context: "Concessions, late fee policy, and payment gateway status" },
  reports: { title: "Collection reports", context: "Filter collections by date, fee head, payment method, and collector" },
};
const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
const today = () => new Date().toISOString().slice(0, 10);
const STUDENT_PAGE_SIZE = 25;

function Receipt({ receipt, onClearCheque }) {
  if (!receipt) return null;
  const { payment, obligation, school, student, session } = receipt;
  return <Panel title="Fee receipt" action={<div className="flex gap-2">{payment.method === "cheque" && payment.status === "pending-clearance" && onClearCheque && <Button type="button" variant="outline" onClick={onClearCheque}>Confirm cheque clearance</Button>}<Button type="button" variant="outline" onClick={() => window.print()}><Printer size={15}/> Print</Button></div>}>
    <div className="space-y-2 p-5 text-sm" id="fee-receipt" data-print="fee-receipt">
      <div className="flex justify-between gap-4 border-b pb-3"><div><h2 className="text-lg font-bold">{school?.name || "School"}</h2><p>{school?.code || ""}</p></div><div className="text-right"><p className="font-bold">{payment.receiptNumber}</p><p>{payment.paymentDate}</p></div></div>
      <p><b>Student:</b> {student?.fullName} ({student?.admissionNumber})</p><p><b>Class / section:</b> {receipt.className} / {receipt.sectionName}</p>
      <p><b>Session:</b> {session?.name} · <b>Structure:</b> {receipt.structureName || (obligation?.structureId ? "Fee structure" : "Individual fee")}</p><p><b>Installment:</b> {obligation?.installmentName}</p>
      {obligation?.components?.length ? <div><b>Fee breakdown:</b><ul className="ml-5 list-disc">{obligation.components.map((item, index) => <li key={`${item.feeHeadId}-${index}`}>{item.feeHeadName} · {item.installmentName} · {money(item.amount)}</li>)}</ul></div> : <p><b>Fee:</b> {obligation?.feeHeadName}</p>}
      {obligation?.concession > 0 && <p><b>Concession:</b> {money(obligation.concession)}</p>}
      <p><b>Paid:</b> {money(payment.amount)} · <b>Method:</b> {payment.method} · <b>Status:</b> {payment.status}</p>
      {payment.reference && <p><b>Reference:</b> {payment.reference} {payment.bankName ? "· " + payment.bankName : ""}</p>}
      <p><b>Collected by:</b> {receipt.collectorName} · <b>Remaining student dues:</b> {money(receipt.remainingDues)}</p>
    </div>
  </Panel>;
}

export function FeesPage({ token, workspaceSessionId, section = "dashboard", onNavigate }) {
  const tab = SECTION_META[section] ? section : "dashboard";
  const [sessionId, setSessionId] = useState(workspaceSessionId ?? ""); const [data, setData] = useState(null);
  const can = key => !data?.locked && data?.permissions?.includes(key);
  const canCollect = can("collect");
  const canManage = can("configure");
  const [sectionId, setSectionId] = useState(""); const [classId, setClassId] = useState(""); const [studentId, setStudentId] = useState("");
  const [students, setStudents] = useState([]); const [search, setSearch] = useState(""); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  const [studentPage, setStudentPage] = useState(1); const [studentPageCount, setStudentPageCount] = useState(0); const [studentTotal, setStudentTotal] = useState(0);
  const [receipt, setReceipt] = useState(null); const [refresh, setRefresh] = useState(0); const [reports, setReports] = useState(null);
  const [collectObligationId, setCollectObligationId] = useState("");
  const [assignmentSelection, setAssignmentSelection] = useState({ sessionId: "", studentId: "", structureId: "" });
  const [method, setMethod] = useState("cash"); const [reference, setReference] = useState(""); const [bankName, setBankName] = useState(""); const [chequeDate, setChequeDate] = useState(today()); const [paymentDate, setPaymentDate] = useState(today()); const [remarks, setRemarks] = useState("");
  const [referenceVerified, setReferenceVerified] = useState(false);
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [busy, setBusy] = useState(false);
  const [reportFeeHeadId, setReportFeeHeadId] = useState(""); const [reportMethod, setReportMethod] = useState(""); const [reportCollectorId, setReportCollectorId] = useState("");
  const paymentKey = useRef("");
  useEffect(() => { const abort = new AbortController(); fetchFeeWorkspace(token, sessionId, abort.signal).then((result) => { if (!abort.signal.aborted) { setData(result); if (!sessionId && result.session?.id) setSessionId(result.session.id); } }).catch((e) => { if (!abort.signal.aborted) setError(e.message); }); return () => abort.abort(); }, [token, sessionId, refresh]);
  useEffect(() => { if (!sessionId || !["students", "collect"].includes(tab)) return undefined; const abort = new AbortController(); fetchFeeStudents(token, { sessionId, classId, sectionId, q: search, page: studentPage, pageSize: STUDENT_PAGE_SIZE }, abort.signal).then((result) => { if (!abort.signal.aborted) { setStudents(result.students); setStudentTotal(result.total); setStudentPageCount(result.pageCount); if (result.page !== studentPage) setStudentPage(result.page); } }).catch((e) => { if (!abort.signal.aborted) setError(e.message); }); return () => abort.abort(); }, [token, sessionId, classId, sectionId, search, studentPage, refresh, tab]);
  useEffect(() => { if (tab !== "reports" || !sessionId) return; const abort = new AbortController(); fetchFeeReports(token, { sessionId, from, to, classId, sectionId, feeHeadId: reportFeeHeadId, method: reportMethod, collectedBy: reportCollectorId }, abort.signal).then(setReports).catch((e) => setError(e.message)); return () => abort.abort(); }, [token, sessionId, from, to, classId, sectionId, reportFeeHeadId, reportMethod, reportCollectorId, tab, refresh]);
  const assignmentStructureId = assignmentSelection.sessionId === sessionId && assignmentSelection.studentId === studentId ? assignmentSelection.structureId : "";
  const selectedStudent = students.find((s) => s.id === studentId);
  const studentObligations = useMemo(() => (data?.obligations || []).filter((o) => o.studentId === studentId), [data, studentId]);
  const pendingStudentObligations = useMemo(() => studentObligations.filter((o) => o.status === "pending"), [studentObligations]);
  const selectedCollectObligation = pendingStudentObligations.find((o) => o.id === collectObligationId) || pendingStudentObligations[0];
  const studentTotals = useMemo(() => ({ assigned: studentObligations.reduce((sum, row) => sum + row.amount, 0), paid: studentObligations.filter((row) => row.status === "paid").reduce((sum, row) => sum + row.amount, 0), outstanding: studentObligations.filter((row) => row.status === "pending").reduce((sum, row) => sum + row.amount, 0), overdue: studentObligations.filter((row) => row.status === "pending" && row.dueDate < today()).reduce((sum, row) => sum + row.amount, 0), paidCount: studentObligations.filter((row) => row.status === "paid").length, pendingCount: studentObligations.filter((row) => row.status === "pending").length }), [studentObligations]);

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

  async function act(fn, success) { setBusy(true); setError(""); setMessage(""); try { const result = await fn(); setReceipt(result?.receipt ?? null); setMessage(result?.requestId ? "Sent for principal approval. Track it in Requests & audit." : typeof success === "function" ? success(result) : success); setRefresh((n) => n + 1); return result; } catch (e) { setError(e.message); return null; } finally { setBusy(false); } }
  async function submitInstallmentPayment(event) {
    event.preventDefault();
    const obligation = selectedCollectObligation;
    if (!selectedStudent || !obligation || obligation.status !== "pending") {
      setError("Select a student with an outstanding installment, then try again.");
      return;
    }
    if (!canCollect) {
      setError("Your account can view fees but cannot record collections. Ask the accounts team to record the payment.");
      return;
    }
    const signature = JSON.stringify([studentId, obligation.id, obligation.amount, method, paymentDate, reference, referenceVerified, bankName, chequeDate]);
    if (!paymentKey.current || paymentKey.current.signature !== signature) paymentKey.current = { signature, key: globalThis.crypto.randomUUID() };
    const result = await act(async () => {
      const response = await collectFee(token, { idempotencyKey: paymentKey.current.key, obligationId: obligation.id, amount: obligation.amount, method, paymentDate, reference, referenceVerified, bankName, chequeDate, remarks });
      if (!response?.payment) throw new Error("The server did not confirm the payment. Reload the student account before retrying.");
      return response;
    }, method === "cheque" ? "Cheque recorded pending clearance; receipt will be available after confirmation." : "Payment recorded; receipt generated.");
    if (result) { paymentKey.current = ""; setCollectObligationId(""); }
  }
  function downloadCsv() {
    const rows = reports?.obligations || [];
    const cell = (value) => { const text = String(value ?? ""); const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text; return '"' + safe.replaceAll('"', '""') + '"'; };
    const csv = [ ["Student", "Admission No", "Class", "Section", "Fee", "Installment", "Due date", "Amount paise", "Status"], ...rows.map((o) => [o.student?.fullName, o.student?.admissionNumber, data?.classes.find((c) => c.id === o.classId)?.name, data?.sections.find((s) => s.id === o.sectionId)?.name, o.feeHeadName, o.installmentName, o.dueDate, o.amount, o.status]) ].map((row) => row.map(cell).join(",")).join("\n");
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
  const financeNavItems = [
    { id: "dashboard", label: "Overview" },
    ...(canCollect ? [{ id: "collect", label: "Collect fees" }] : []),
    { id: "structures", label: "Fee structures" },
    { id: "students", label: "Student ledgers" },
    { id: "dues", label: "Outstanding dues" },
    { id: "verification", label: "Payment verification" },
    ...(canManage ? [{ id: "settings", label: "Concessions & settings" }] : []),
    { id: "reports", label: "Reports" },
  ];
  const pendingChequePayments = (data?.payments || []).filter((payment) => payment.method === "cheque" && payment.status === "pending-clearance");
  const modeTotals = useMemo(() => {
    const map = new Map([["cash", 0], ["upi", 0], ["bank-transfer", 0], ["cheque", 0], ["online", 0]]);
    for (const p of data?.payments || []) {
      if (p.status === "confirmed") map.set(p.method, (map.get(p.method) || 0) + Number(p.amount || 0));
    }
    return Array.from(map.entries());
  }, [data]);
  return <div className="space-y-4">
    <PageHeader title={meta.title} context={meta.context} />
    {data?.locked && <p role="status" className="rounded-md border p-3 text-sm">Financial session locked. You can still view reports and print confirmed receipts.</p>}
    {(!workspaceSessionId || tab !== "controls") && <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">{!workspaceSessionId && <label className="grid gap-1 text-sm font-semibold">Academic session<select className="h-10 min-w-48 rounded-md border bg-background px-2 font-normal" value={sessionId} onChange={(e) => { setData(null); setReports(null); setSessionId(e.target.value); setStudentId(""); setStudentPage(1); setReceipt(null); }}><option value="">Select session</option>{data?.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " · Current" : ""}</option>)}</select></label>}
      {tab !== "controls" && <><label className="grid gap-1 text-sm font-semibold">Class<select className="h-10 min-w-40 rounded-md border bg-background px-2 font-normal" value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId(""); setStudentId(""); setStudentPage(1); }}><option value="">All classes</option>{data?.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-semibold">Section<select className="h-10 min-w-40 rounded-md border bg-background px-2 font-normal" value={sectionId} onChange={(e) => { setSectionId(e.target.value); setStudentId(""); setStudentPage(1); }}><option value="">All sections</option>{data?.sections.filter((s) => !classId || s.classId === classId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      </>}
      {showStudents && <label className="grid gap-1 text-sm font-semibold">Find student<input className="h-10 min-w-48 rounded-md border bg-background px-2 font-normal" value={search} onChange={(e) => { setSearch(e.target.value); setStudentPage(1); setStudentId(""); }} placeholder="Name or admission no." /></label>}</div>}
    {error && <DataState kind="error">{error}</DataState>}{message && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{message}</p>}
    {!data ? <Panel><DataState kind="loading">Loading fee records…</DataState></Panel> : <>
      {tab === "dashboard" && <><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Assigned", data.totals.assigned],["Collected", data.totals.collected],["Online collected", data.totals.onlineCollected || 0],["Offline collected", data.totals.offlineCollected || 0],["Outstanding", data.totals.outstanding],["Overdue", data.totals.overdue],["Today", data.totals.today],["Pending cheque amount", data.totals.pendingCheque],["Pending cheques", data.totals.pendingChequeCount],["Fully paid students", data.totals.paidStudents],["Pending students", data.totals.pendingStudents]].map(([label, value]) => <Panel key={label} title={label}><p className="p-4 text-xl font-bold tabular-nums">{label.includes("students") || label === "Pending cheques" ? value : money(value)}</p></Panel>)}</div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Collection by payment mode" description="Confirmed collections in the selected session."><div className="grid gap-2 p-4 sm:grid-cols-3">{modeTotals.map(([modeKey, total]) => <div key={modeKey} className="rounded-md border bg-muted/30 p-3"><p className="text-xs uppercase text-muted-foreground">{modeKey.replace("-", " ")}</p><p className="mt-1 font-bold tabular-nums">{money(total)}</p></div>)}</div></Panel>
          {onNavigate && <Panel title="Quick actions" description="Jump directly to daily accounting workflows."><div className="flex flex-wrap gap-2 p-4">{canCollect && <Button type="button" onClick={() => onNavigate({ page: "finance/collect" })}>Collect fees</Button>}<Button type="button" variant="outline" onClick={() => onNavigate({ page: "finance/dues" })}>Outstanding dues</Button><Button type="button" variant="outline" onClick={() => onNavigate({ page: "finance/students" })}>Student ledgers</Button><Button type="button" variant="outline" onClick={() => onNavigate({ page: "finance/structures" })}>Fee structures</Button><Button type="button" variant="outline" onClick={() => onNavigate({ page: "finance/reports" })}>Collection reports</Button></div></Panel>}
        </div>
        <Panel title="Recent payments"><WorkspaceTable caption="Recent fee payments" columns={[{label:"Receipt"},{label:"Student"},{label:"Date"},{label:"Method"},{label:"Amount",numeric:true},{label:"Status"}]} empty="No payments recorded in this session.">{data.payments.slice(0, 25).map((p) => <tr key={p.id}><td><button disabled={p.status!=="confirmed"} className="font-semibold text-primary underline disabled:text-muted-foreground disabled:no-underline" onClick={() => openReceipt(p.id)}>{p.status==="pending-clearance"?"Receipt after clearance":p.receiptNumber}</button></td><td>{p.student?.fullName}</td><td>{p.paymentDate}</td><td>{p.method}</td><td className="text-right">{money(p.amount)}</td><td>{p.status}{can("clear")&&p.method==="cheque"&&p.status==="pending-clearance"&&<Button size="sm" variant="outline" className="ml-2" disabled={busy} onClick={()=>act(()=>clearFeeCheque(token,p.id),"Cheque cleared and installment marked paid.")}>Confirm clearance</Button>}</td></tr>)}</WorkspaceTable></Panel></>}
      {tab === "controls" && <FinanceControls token={token} data={data} act={act} busy={busy} refresh={refresh} />}
      {tab === "structures" && <FeeStructuresPanel token={token} canWrite={can("configure")} canAssign={can("assign")} busy={busy} data={data} sessionId={sessionId} act={act} />}
      {showStudents && <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(330px,0.8fr)]"><Panel title="Students"><WorkspaceTable caption="Session student fee accounts" columns={[{label:"Student"},{label:"Admission no."},{label:"Class / section"},{label:"Outstanding",numeric:true},{label:"Open"}]} empty="No students match the selected filters.">{students.map((s)=><tr key={s.id}><td>{s.fullName}</td><td>{s.admissionNumber}</td><td>{data.classes.find((c)=>c.id===s.classId)?.name} / {data.sections.find((x)=>x.id===s.sectionId)?.name}</td><td className="text-right">{money(s.outstanding)}</td><td><Button size="sm" variant="outline" data-row-select onClick={()=>setStudentId(s.id)}>View</Button></td></tr>)}</WorkspaceTable><div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm"><span>Showing {studentTotal?((studentPage-1)*STUDENT_PAGE_SIZE+1):0}–{Math.min(studentPage*STUDENT_PAGE_SIZE,studentTotal)} of {studentTotal} students</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={studentPage<=1} onClick={()=>{setStudentId("");setStudentPage((page)=>Math.max(1,page-1));}}>Previous</Button><span className="flex items-center px-2" aria-live="polite">Page {studentPage} of {Math.max(1,studentPageCount)}</span><Button size="sm" variant="outline" disabled={studentPageCount===0||studentPage>=studentPageCount} onClick={()=>{setStudentId("");setStudentPage((page)=>page+1);}}>Next</Button></div></div></Panel>
        <Panel title={selectedStudent?selectedStudent.fullName:"Select a student"} description={selectedStudent?"Admission no. "+selectedStudent.admissionNumber:"Choose a student to inspect their ledger."}>{selectedStudent && <>
          <div className="grid gap-2 border-b p-4 sm:grid-cols-2 xl:grid-cols-3">{[["Session fees assigned",studentTotals.assigned],["Paid",studentTotals.paid],["Outstanding",studentTotals.outstanding],["Overdue",studentTotals.overdue],["Paid installments",studentTotals.paidCount],["Pending installments",studentTotals.pendingCount]].map(([label,value])=><div key={label} className="rounded-md bg-muted/50 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold">{label.includes("installments")?value:money(value)}</p></div>)}</div><StudentFeeActions key={studentId} data={data} student={selectedStudent} dues={pendingStudentObligations} token={token} act={act} busy={busy} /><StudentLedgerTable obligations={studentObligations} />
        </>}</Panel></div>}{showStudents&&selectedStudent&&<Panel title="Payment and receipt history"><WorkspaceTable caption="Student fee payment history" columns={[{label:"Receipt"},{label:"Date"},{label:"Method"},{label:"Amount",numeric:true},{label:"Status"}]} empty="No payments recorded for this student.">{data.payments.filter((p)=>p.studentId===studentId).map((p)=><tr key={p.id}><td>{p.status==="confirmed"?<Button size="sm" variant="ghost" onClick={() => openReceipt(p.id)}>{p.receiptNumber}</Button>:p.status==="pending-clearance"?"Awaiting cheque clearance":p.receiptNumber}</td><td>{p.paymentDate}</td><td>{p.method}</td><td className="text-right">{money(p.amount)}</td><td>{p.status} <PaymentActions data={data} payment={p} token={token} act={act} busy={busy} /></td></tr>)}</WorkspaceTable></Panel>}
      {tab === "collect" && canCollect && <Panel title="Record a student installment payment" description="Select the due installment, review its amount, then record the method and reference. The whole installment amount is recorded.">{selectedStudent?<form className="grid gap-3 p-4 sm:grid-cols-2" onSubmit={submitInstallmentPayment}>
        <label className="grid gap-1 text-sm">Student<select className="h-10 rounded border bg-background px-2" value={selectedStudent.id} disabled><option>{selectedStudent.fullName} · {selectedStudent.admissionNumber}</option></select></label>
        <label className="grid gap-1 text-sm">Installment to pay<select name="obligationId" required className="h-10 rounded border bg-background px-2" value={selectedCollectObligation?.id || ""} onChange={(event)=>setCollectObligationId(event.target.value)}>{pendingStudentObligations.map((o)=><option key={o.id} value={o.id}>{o.installmentName} · {o.components?.map((item)=>item.feeHeadName).join(", ") || o.feeHeadName} · {money(o.amount)} · due {o.dueDate}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Payment method<select className="h-10 rounded border bg-background px-2" value={method} onChange={(e)=>{setMethod(e.target.value);setReferenceVerified(false);}}>{["cash","upi","bank-transfer","cheque"].map((m)=><option key={m} value={m}>{m==="upi"?"UPI (enter transaction reference)":m==="bank-transfer"?"Bank transfer":m}</option>)}</select></label>
        {(method==="upi"||method==="bank-transfer"||method==="cheque")&&<label className="grid gap-1 text-sm">{method==="cheque"?"Cheque number":"Transaction / UTR reference"}<input required className="h-10 rounded border px-2" value={reference} onChange={(e)=>setReference(e.target.value)}/></label>}
        {method==="cheque"&&<label className="grid gap-1 text-sm">Bank name<input required className="h-10 rounded border px-2" value={bankName} onChange={(e)=>setBankName(e.target.value)}/></label>}
        {method==="cheque"&&<label className="grid gap-1 text-sm">Cheque date<input required type="date" className="h-10 rounded border px-2" value={chequeDate} onChange={(e)=>setChequeDate(e.target.value)}/></label>}
        {(method==="upi"||method==="bank-transfer")&&<label className="flex items-start gap-2 rounded-md bg-muted/50 p-3 text-sm sm:col-span-2"><input type="checkbox" checked={referenceVerified} onChange={(event)=>setReferenceVerified(event.target.checked)} required className="mt-1"/><span>I verified this reference against the bank/UPI transaction record. The payment will be confirmed only after I verify the funds were received.</span></label>}
        <label className="grid gap-1 text-sm">Payment date<input required type="date" className="h-10 rounded border px-2" value={paymentDate} onChange={(e)=>setPaymentDate(e.target.value)}/></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Remarks (optional)<input maxLength="500" className="h-10 rounded border px-2" value={remarks} onChange={(e)=>setRemarks(e.target.value)}/></label>
        <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm sm:col-span-2"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">Selected installment breakdown</span><span className="text-xs text-muted-foreground">One full payment is required</span></div>{selectedCollectObligation?.components?.length ? <ul className="divide-y">{selectedCollectObligation.components.map((component,index)=><li className="flex justify-between gap-3 py-1.5" key={`${component.feeHeadId}-${index}`}><span>{component.feeHeadName}</span><span className="tabular-nums">{money(component.amount)}</span></li>)}</ul> : selectedCollectObligation && <div className="flex justify-between gap-3"><span>{selectedCollectObligation.feeHeadName}</span><span className="tabular-nums">{money(selectedCollectObligation.amount)}</span></div>}<div className="flex justify-between border-t pt-2 text-base font-bold"><span>Total to collect now</span><span className="tabular-nums">{money(selectedCollectObligation?.amount || 0)}</span></div></div>
        {error && <p role="alert" className="sm:col-span-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}{message && <p role="status" className="sm:col-span-2 rounded-md bg-success-surface p-3 text-sm text-success">{message}</p>}
        <Button type="submit" disabled={busy||!canCollect||!selectedCollectObligation}>{busy?"Recording payment…":"Record this installment payment"}</Button>
      </form>:<DataState>Choose a student in Student fees or Outstanding dues first.</DataState>}</Panel>}
      {tab === "dues" && <OutstandingDuesPanel obligations={data.obligations} payments={data.payments} classes={data.classes} sections={data.sections} heads={data.heads} classId={classId} sectionId={sectionId} />}
      {tab === "reports" && <><Panel title="Fee reports" action={<div className="flex gap-2"><Button variant="outline" onClick={downloadCsv} disabled={!reports}><Download size={15}/> Export dues CSV</Button><Button variant="outline" onClick={downloadPaymentsCsv} disabled={!reports}><Download size={15}/> Export collections CSV</Button></div>}><div className="flex flex-wrap gap-3 p-4"><label className="grid gap-1 text-sm">From<input type="date" className="h-10 rounded border px-2" value={from} onChange={(e)=>setFrom(e.target.value)}/></label><label className="grid gap-1 text-sm">To<input type="date" className="h-10 rounded border px-2" value={to} onChange={(e)=>setTo(e.target.value)}/></label><label className="grid gap-1 text-sm">Fee head<select className="h-10 rounded border px-2" value={reportFeeHeadId} onChange={(e)=>setReportFeeHeadId(e.target.value)}><option value="">All fee heads</option>{data.heads.map((h)=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label><label className="grid gap-1 text-sm">Payment method<select className="h-10 rounded border px-2" value={reportMethod} onChange={(e)=>setReportMethod(e.target.value)}><option value="">All methods</option>{["cash","upi","bank-transfer","cheque","online"].map((m)=><option key={m} value={m}>{m}</option>)}</select></label><label className="grid gap-1 text-sm">Collected by<select className="h-10 rounded border px-2" value={reportCollectorId} onChange={(e)=>setReportCollectorId(e.target.value)}><option value="">All collectors</option>{(reports?.collectors||[]).map((c)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div><div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(reports?.totals||{}).map(([key,value])=><div key={key} className="rounded-lg border p-3"><p className="text-xs capitalize text-muted-foreground">{key.replace(/[A-Z]/g,(x)=>" "+x)}</p><p className="font-bold">{key.toLowerCase().includes("student")?value:money(value)}</p></div>)}</div></Panel><Panel title="Payment history"><WorkspaceTable caption="Fee payment history" columns={[{label:"Receipt"},{label:"Student"},{label:"Payment date"},{label:"Method"},{label:"Reference"},{label:"Amount",numeric:true},{label:"Status"}]} empty="No payments for this filter.">{reports?.payments.map((p)=><tr key={p.id}><td>{p.status === "confirmed" ? <Button size="sm" variant="ghost" onClick={() => openReceipt(p.id)}>{p.receiptNumber}</Button> : p.receiptNumber}</td><td>{p.student?.fullName} · {p.student?.admissionNumber}</td><td>{p.paymentDate}</td><td>{p.method}</td><td>{p.reference||"—"}</td><td className="text-right">{money(p.amount)}</td><td>{p.status} <PaymentActions data={data} payment={p} token={token} act={act} busy={busy} /></td></tr>)}</WorkspaceTable></Panel></>}
      {receipt&&tab!=="controls"&&<Receipt receipt={receipt} onClearCheque={can("clear")&&receipt.payment.method==="cheque"&&receipt.payment.status==="pending-clearance"?()=>act(()=>clearFeeCheque(token,receipt.payment.id),"Cheque cleared and installment marked paid."):undefined}/>}
    </>}
  </div>;
}
