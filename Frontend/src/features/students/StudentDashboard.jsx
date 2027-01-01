import { annualResults } from "@/features/assessment/annualResults.js";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  CalendarOff,
  ClipboardCheck,
  Download,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Library,
  Printer,
  Sparkles,
  TrendingUp,
  UserCircle2,
} from "lucide-react";
import { apiRequest } from "@/api/client.js";
import {
  createStudentPaymentOrder,
  updateStudentPaymentOrderStatus,
  verifyStudentPayment,
} from "@/api/fees.api.js";
import {
  downloadAcademicDocument,
  fetchStudentLessonMaterials,
  fetchStudentSyllabi,
} from "@/api/timetable.api.js";
import { AcademicPublicationsPage } from "@/features/academics/AcademicPublicationsPage.jsx";
import { AttendancePortalPage } from "@/features/attendance/AttendancePortalPage.jsx";
import ExamsPage from "@/features/assessment/ExamsPage.jsx";
import { TimetablePage } from "@/features/timetable/TimetablePage.jsx";
import { StudentApplyLeavePage } from "@/features/leaves/StudentApplyLeavePage.jsx";
import { StudentProfileTab } from "./StudentProfileTab.jsx";
import { StudentCalendarTab } from "./StudentCalendarTab.jsx";
import { StudentNotificationsTab } from "./StudentNotificationsTab.jsx";
import { StudentProgressPage } from "./StudentProgressPage.jsx";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { buildPdfDocumentHtml, escapePdfHtml, openAndPrintPdf } from "@/lib/pdfPrint.js";

import { StudentOverview } from "./StudentOverview.jsx";
import { AIIntelligencePage } from "@/features/ai/AIIntelligencePage.jsx";

const STUDENT_TABS = [
  { id: "dashboard", label: "Overview", icon: LayoutDashboard },
  { id: "ai-tutor", label: "AI Study Tutor", icon: Sparkles },
  { id: "timetable", label: "Timetable", icon: CalendarDays },
  { id: "homework", label: "Assignments", icon: FileText },
  { id: "notices", label: "Academic notices", icon: Bell },
  { id: "attendance", label: "Attendance", icon: ClipboardCheck },
  { id: "leave", label: "Apply leave", icon: CalendarOff },
  { id: "fees", label: "Fees & receipts", icon: FileText },
  { id: "materials", label: "Study materials", icon: BookOpen },
  { id: "exams", label: "Exams", icon: CalendarDays },
  { id: "results", label: "Results & report card", icon: GraduationCap },
  { id: "progress", label: "My progress", icon: TrendingUp },
  { id: "library", label: "Library & certificates", icon: Library },
  { id: "calendar", label: "School calendar", icon: CalendarDays },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "profile", label: "Profile & security", icon: UserCircle2 },
];

function printReportCard({ student, result, attendanceSummary }) {
  const esc = escapePdfHtml;
  const marks = result.marks ?? [];
  const totalObtained = marks.reduce((sum, m) => sum + (m.isAbsent ? 0 : Number(m.marksObtained ?? 0)), 0);
  const totalMax = marks.reduce((sum, m) => sum + Number(m.maximumMarks ?? 100), 0);
  const percentageNum = totalMax > 0 ? (totalObtained / totalMax) * 100 : 0;
  const percentage = percentageNum.toFixed(1);
  const overallGrade = !totalMax ? "—" : percentageNum >= 90 ? "A+" : percentageNum >= 80 ? "A" : percentageNum >= 70 ? "B+" : percentageNum >= 60 ? "B" : percentageNum >= 50 ? "C" : percentageNum >= 33 ? "D" : "F";
  const allPassed = marks.length > 0 && !marks.some((m) => m.passed === false || m.isAbsent);
  const statusLabel = !totalMax ? "Grade only" : allPassed ? "PASS" : "NEEDS IMPROVEMENT";

  const rows = marks.map((m) => {
    const tone = m.isAbsent || m.passed === false ? "badge-error" : m.maximumMarks === 0 ? "badge-info" : "badge-success";
    const rowStatus = m.isAbsent ? "Absent" : m.maximumMarks === 0 ? "Graded" : m.passed === false ? "Below Pass" : "Pass";
    return `
      <tr>
        <td><strong>${esc(m.subjectName || m.subjectId)}</strong>${(m.components ?? []).map((p) =>
          `<br><small style="color:#4c5e5e">${esc(p.name)} ${esc(p.score)} / ${esc(p.maximum)}</small>`).join("")}</td>
        <td class="num">${esc(m.maximumMarks === 0 ? "—" : m.maximumMarks ?? 100)}</td>
        <td class="num">${esc(m.maximumMarks === 0 ? "—" : m.passingMarks ?? Math.round((m.maximumMarks ?? 100) * 0.33))}</td>
        <td class="num">${m.isAbsent ? "Absent" : esc(m.marksObtained ?? "—")}</td>
        <td class="num"><strong>${esc(m.grade || "—")}</strong></td>
        <td><span class="badge ${tone}">${esc(rowStatus)}</span></td>
        <td>${esc(m.remarks || "—")}</td>
      </tr>
    `;
  }).join("");

  const meta = [
    { label: "Student Name", value: student.fullName },
    { label: "Admission No.", value: student.admissionNumber },
    { label: "Class & Section", value: `${student.class} · ${student.section}` },
    { label: "Academic Session", value: student.session },
  ];
  if (attendanceSummary?.total > 0) {
    meta.push({
      label: "Attendance",
      value: `${attendanceSummary.present} / ${attendanceSummary.total} days (${attendanceSummary.pct}%)`,
    });
  }

  const html = buildPdfDocumentHtml({
    schoolName: student.school || "School ERP",
    title: `${result.title || result.name} — Report Card`,
    subtitle: `Official Student Academic Progress Statement`,
    meta,
    stats: [
      { label: "Total Marks", value: totalMax ? `${totalObtained} / ${totalMax}` : "—" },
      { label: "Percentage", value: totalMax ? `${percentage}%` : "—", tone: "gold" },
      { label: "Overall Grade", value: overallGrade, tone: allPassed ? "green" : "rose" },
      { label: "Result", value: statusLabel, tone: allPassed ? "green" : "rose" },
    ],
    bodyHtml: `<table>
      <thead><tr><th>Subject</th><th class="num">Max</th><th class="num">Pass</th><th class="num">Obtained</th><th class="num">Grade</th><th>Status</th><th>Teacher Note</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${totalMax || "—"}</td><td class="num">—</td><td class="num">${totalMax ? totalObtained : "—"}</td><td class="num">${overallGrade}</td><td>${statusLabel}</td><td>${totalMax ? `${percentage}%` : "—"}</td></tr></tfoot>
    </table>`,
    signatures: ["Class Teacher", "Parent / Guardian", "Principal"],
  });

  openAndPrintPdf(html, `${student.fullName}_${result.title || result.name}_report_card`);
}

function StudentMaterialsTab({ token }) {
  const [syllabi, setSyllabi] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchStudentSyllabi(token, controller.signal),
      fetchStudentLessonMaterials(token, controller.signal),
    ])
      .then(([syl, mat]) => {
        if (controller.signal.aborted) return;
        setSyllabi(syl.syllabi ?? []);
        setMaterials(mat.materials ?? []);
        setError("");
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message || "Could not load study materials.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  const subjectNames = useMemo(() => {
    const set = new Set([...syllabi.map((s) => s.subjectName), ...materials.map((m) => m.subjectName)].filter(Boolean));
    return [...set].sort();
  }, [syllabi, materials]);

  const visibleSyllabi = subjectFilter === "all" ? syllabi : syllabi.filter((s) => s.subjectName === subjectFilter);
  const visibleMaterials = subjectFilter === "all" ? materials : materials.filter((m) => m.subjectName === subjectFilter);

  if (loading) return <DataState kind="loading">Loading syllabi and lesson materials…</DataState>;
  if (error) return <DataState kind="error" onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }}>{error}</DataState>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by subject">
          <button
            type="button"
            onClick={() => setSubjectFilter("all")}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${subjectFilter === "all" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted"}`}
          >
            All subjects
          </button>
          {subjectNames.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setSubjectFilter(name)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${subjectFilter === name ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted"}`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <Panel title="Subject syllabi" description="Course outlines uploaded for your class and section.">
        <WorkspaceTable
          caption="My syllabi"
          columns={[{ label: "Subject" }, { label: "Session" }, { label: "Document" }, { label: "Uploaded" }, { label: "Download" }]}
          empty="No syllabi are uploaded for your class yet."
        >
          {visibleSyllabi.map((item) => (
            <tr key={item.id}>
              <td className="font-semibold">{item.subjectName}</td>
              <td>{item.sessionName}</td>
              <td>{item.fileName}</td>
              <td>{new Date(item.uploadedAt).toLocaleDateString()}</td>
              <td>
                <Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "syllabus", item.id, item.fileName, true)}>
                  <Download size={14} aria-hidden="true" /> Download
                </Button>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>

      <Panel title="Lesson materials" description="Notes, worksheets, and attachments shared by your teachers.">
        <WorkspaceTable
          caption="Lesson materials"
          columns={[{ label: "Date" }, { label: "Subject" }, { label: "Lesson" }, { label: "Document" }, { label: "Download" }]}
          empty="No lesson materials have been shared yet."
        >
          {visibleMaterials.map((item) => (
            <tr key={item.id}>
              <td className="whitespace-nowrap">{item.lessonDate}</td>
              <td className="font-semibold">{item.subjectName}</td>
              <td>{item.lessonTitle}</td>
              <td>{item.fileName}</td>
              <td>
                <Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "material", item.id, item.fileName, true)}>
                  <Download size={14} aria-hidden="true" /> Download
                </Button>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    </div>
  );
}

function loadRazorpayCheckout() {
  if (globalThis.Razorpay) return Promise.resolve(globalThis.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => (globalThis.Razorpay ? resolve(globalThis.Razorpay) : reject(new Error("Razorpay checkout failed to initialize.")));
    script.onerror = () => reject(new Error("Could not load Razorpay checkout. Check your network connection."));
    document.head.appendChild(script);
  });
}

function StudentFeesTab({ token, student }) {
  const [data, setData] = useState(null);
  const [receiptPayment, setReceiptPayment] = useState(null);
  const [error, setError] = useState("");
  const [paymentMessage, setPaymentMessage] = useState("");
  const [payingObligationId, setPayingObligationId] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/fees", { token, signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) { setData(result.fees); setError(""); } })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message || "Could not load your fee records."); });
    return () => controller.abort();
  }, [token, attempt]);
  if (error) return <DataState kind="error" onRetry={() => setAttempt((value) => value + 1)}>{error}</DataState>;
  if (!data) return <DataState kind="loading">Loading your fee records…</DataState>;
  const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
  const scholarshipMoney = (rupees) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(rupees) || 0);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  async function startOnlinePayment(obligation) {
    setPayingObligationId(obligation.id);
    setPaymentMessage("");
    setError("");
    try {
      const [{ order, keyId }, RazorpayCheckout] = await Promise.all([
        createStudentPaymentOrder(token, obligation.id),
        loadRazorpayCheckout(),
      ]);
      const rzp = new RazorpayCheckout({
        key: keyId,
        amount: order.amount,
        currency: order.currency,
        name: student?.school || "School ERP",
        description: obligation.installmentName,
        order_id: order.id,
        prefill: { name: student?.fullName || "" },
        handler: async (response) => {
          try {
            const verified = await verifyStudentPayment(token, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (verified?.payment) setReceiptPayment(verified.payment);
            setPaymentMessage("Payment verified and receipt generated.");
            setAttempt((value) => value + 1);
          } catch (verifyError) {
            setPaymentMessage(`Payment verification pending: ${verifyError.message}. Refresh before retrying.`);
          } finally {
            setPayingObligationId("");
          }
        },
        modal: {
          ondismiss: async () => {
            await updateStudentPaymentOrderStatus(token, { orderId: order.id, status: "cancelled" }).catch(() => {});
            setPaymentMessage("Payment checkout was closed. Your installment remains unpaid and you can retry safely.");
            setPayingObligationId("");
            setAttempt((value) => value + 1);
          },
        },
      });
      rzp.on("payment.failed", async (failure) => {
        await updateStudentPaymentOrderStatus(token, {
          orderId: order.id,
          status: "failed",
          reason: failure?.error?.description || "Gateway payment failed",
        }).catch(() => {});
        setPaymentMessage(failure?.error?.description || "Payment failed. Your installment remains unpaid and you can retry safely.");
        setPayingObligationId("");
        setAttempt((value) => value + 1);
      });
      rzp.open();
    } catch (failure) {
      setPaymentMessage(failure.message || "Unable to start online payment.");
      setPayingObligationId("");
    }
  }
  const assignedByHead = new Map();
  for (const obligation of data.obligations) {
    const components = obligation.components?.length ? obligation.components : [{ feeHeadId: obligation.feeHeadId, feeHeadName: obligation.feeHeadName, amount: obligation.amount }];
    for (const component of components) {
      const key = component.feeHeadId || component.feeHeadName;
      const row = assignedByHead.get(key) || { name: component.feeHeadName, assigned: 0, paid: 0 };
      row.assigned += component.amount;
      if (obligation.status === "paid") row.paid += component.amount;
      assignedByHead.set(key, row);
    }
  }
  const overdue = data.obligations.filter((row) => row.status === "pending" && row.dueDate < today).reduce((sum, row) => sum + row.amount, 0);
  const receiptPreviousPaid = receiptPayment ? data.payments.filter((payment) => payment.status === "confirmed" && payment.createdAt < receiptPayment.createdAt).reduce((sum, payment) => sum + payment.amount, 0) : 0;
  return <div className="space-y-4">
    {paymentMessage && <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm font-medium">{paymentMessage}</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[["Total fees", data.total], ["Paid", data.paid], ["Outstanding", data.outstanding], ["Overdue", overdue], ["Cheque pending clearance", data.pendingCheque || 0]].map(([label, value]) => <Panel key={label} title={label}><p className="p-4 text-xl font-bold tabular-nums">{money(value)}</p></Panel>)}</div>
    {data.scholarships?.length > 0 && <Panel title="Your scholarships" description="Awards recorded for this academic session. Fee balances and installments are shown separately.">
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        {data.scholarships.map((award) => <article key={award.id} className="rounded-lg border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{award.tierName}</h3><p className="text-sm text-muted-foreground capitalize">{award.tierType?.replaceAll("_", " ") || "Scholarship"}</p></div><StatusPill tone={award.status === "renewed" ? "success" : "muted"}>{award.status === "renewed" ? "Renewed" : "Active"}</StatusPill></div>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm"><div><dt className="text-muted-foreground">Annual award</dt><dd className="font-semibold tabular-nums">{scholarshipMoney(award.annualAwardAmount)}</dd></div><div><dt className="text-muted-foreground">Discount</dt><dd className="font-medium">{award.discountType === "percentage" ? `${award.discountValue}%` : scholarshipMoney(award.discountValue)}</dd></div><div><dt className="text-muted-foreground">Valid from</dt><dd>{award.validFrom}</dd></div><div><dt className="text-muted-foreground">Valid to</dt><dd>{award.validTo}</dd></div></dl>
          {award.sponsorName && <p className="mt-2 text-xs text-muted-foreground">Sponsor: {award.sponsorName}</p>}
        </article>)}
      </div>
    </Panel>}
    <Panel title="Fee head breakdown" description="Each fee component is shown separately; installments are collected as consolidated payments.">
      <WorkspaceTable caption="My fee head summary" columns={[{ label: "Fee head" }, { label: "Assigned", numeric: true }, { label: "Paid", numeric: true }, { label: "Outstanding", numeric: true }]} empty="No fee heads have been assigned to your account.">
        {[...assignedByHead.values()].map((row) => <tr key={row.name}><td className="font-medium">{row.name}</td><td className="text-right">{money(row.assigned)}</td><td className="text-right">{money(row.paid)}</td><td className="text-right">{money(row.assigned - row.paid)}</td></tr>)}
      </WorkspaceTable>
    </Panel>
    <Panel title="Installments" description="Your school collects each installment as one full payment.">
      <WorkspaceTable caption="My fee installments" columns={[{ label: "Installment and fee breakdown" }, { label: "Due date" }, { label: "Amount", numeric: true }, { label: "Status" }, ...(data.onlinePaymentsConfigured ? [{ label: "Online payment" }] : [])]} empty="No installments have been assigned to your account.">
        {data.obligations.map((row) => <tr key={row.id}><td><span className="font-medium">{row.installmentName}</span><ul className="mt-1 text-xs text-muted-foreground">{(row.components?.length ? row.components : [{ feeHeadName: row.feeHeadName, amount: row.amount }]).map((component, index) => <li key={`${component.feeHeadName}-${index}`}>{component.feeHeadName}: {money(component.amount)}</li>)}</ul></td><td>{row.dueDate}</td><td className="text-right">{money(row.amount)}</td><td><StatusPill tone={row.status === "paid" ? "success" : row.paymentStatus === "pending-clearance" ? "warning" : row.dueDate < today ? "warning" : "muted"}>{row.status === "paid" ? "Paid" : row.paymentStatus === "pending-clearance" ? "Pending Clearance" : row.dueDate < today ? "Overdue" : "Pending"}</StatusPill></td>{data.onlinePaymentsConfigured && <td>{row.status === "pending" && !row.paymentStatus ? <Button type="button" size="sm" disabled={payingObligationId === row.id} onClick={() => startOnlinePayment(row)}>{payingObligationId === row.id ? "Opening…" : "Pay Online"}</Button> : "—"}</td>}</tr>)}
      </WorkspaceTable>
    </Panel>
    <Panel title="Payment and receipt history">
      <WorkspaceTable caption="My fee receipts and pending payments" columns={[{ label: "Receipt / reference" }, { label: "Payment date" }, { label: "Method" }, { label: "Amount", numeric: true }, { label: "Status" }, { label: "Receipt" }]} empty="No fee payments recorded yet.">
        {data.payments.map((payment) => <tr key={payment.id}><td className="font-medium">{payment.receiptNumber}</td><td>{payment.paymentDate}</td><td className="capitalize">{payment.method.replaceAll("-", " ")}</td><td className="text-right">{money(payment.amount)}</td><td><StatusPill tone={payment.status === "confirmed" ? "success" : payment.status === "pending-clearance" ? "warning" : "error"}>{payment.status === "confirmed" ? "Confirmed" : payment.status === "pending-clearance" ? "Pending Clearance" : payment.status === "bounced" ? "Bounced" : "Failed"}</StatusPill></td><td>{payment.status === "confirmed" ? <Button size="sm" variant="outline" onClick={() => setReceiptPayment(payment)}>View</Button> : "Available after confirmation"}</td></tr>)}
      </WorkspaceTable>
    </Panel>
    {receiptPayment && (() => {
      const obligation = data.obligations.find((row) => row.id === receiptPayment.obligationId);
      const components = obligation?.components?.length ? obligation.components : [{ feeHeadName: obligation?.feeHeadName || "School fees", amount: receiptPayment.amount }];
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5" role="dialog" aria-modal="true" aria-label="Student fee receipt preview">
          <section className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div><h2 className="font-bold">Fee receipt</h2><p className="text-xs text-muted-foreground">Confirmed payment · {receiptPayment.receiptNumber}</p></div>
              <div className="flex items-center gap-2 print:hidden">
                <Button type="button" size="sm" onClick={() => window.print()}><Printer size={14} /> Print / Save PDF</Button>
                <Button type="button" size="sm" variant="ghost" aria-label="Close fee receipt" onClick={() => setReceiptPayment(null)}>Close</Button>
              </div>
            </header>
            <div className="overflow-y-auto p-4 sm:p-6">
              <article data-print="student-fee-receipt" className="mx-auto max-w-xl space-y-5 rounded-xl border border-border bg-white p-5 text-sm text-foreground sm:p-7">
                <div className="flex items-start justify-between gap-4 border-b-2 border-primary pb-4">
                  <div><p className="text-xs font-semibold uppercase tracking-wider text-primary">Official fee receipt</p><h3 className="mt-1 text-xl font-bold">{student?.school || "School"}</h3><p className="text-xs text-muted-foreground">Student payment record</p></div>
                  <div className="text-right"><p className="text-xs text-muted-foreground">Receipt number</p><p className="font-bold tabular-nums">{receiptPayment.receiptNumber}</p><p className="mt-1 text-xs text-muted-foreground">Date: {receiptPayment.paymentDate}</p></div>
                </div>
                <div className="grid gap-x-6 gap-y-4 rounded-lg bg-muted/35 p-4 sm:grid-cols-2">
                  <div><p className="text-xs text-muted-foreground">Student name</p><p className="font-semibold">{student?.fullName}</p></div>
                  <div><p className="text-xs text-muted-foreground">Admission number</p><p className="font-semibold">{student?.admissionNumber || "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Class / section</p><p className="font-semibold">{data.className || "—"} / {data.sectionName || "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Academic session</p><p className="font-semibold">{data.session?.name || "—"}</p></div>
                </div>
                <div><div className="mb-2 flex items-center justify-between"><h4 className="font-bold">Payment allocation</h4><span className="text-xs text-muted-foreground">{obligation?.installmentName || "Installment"}</span></div>
                  <div className="divide-y rounded-lg border border-border px-3">
                    {components.map((component, index) => <div key={`${component.feeHeadId || component.feeHeadName}-${index}`} className="flex justify-between gap-3 py-2.5"><span>{component.feeHeadName || "Fee"}</span><span className="font-medium tabular-nums">{money(component.amount)}</span></div>)}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">Payment method</p><p className="font-semibold capitalize">{receiptPayment.method.replaceAll("-", " ")}</p></div>
                  <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">Payment status</p><p className="font-semibold">Confirmed</p></div>
                </div>
                <div className="rounded-xl border border-primary/30 bg-accent/25 p-4"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Amount received</p><p className="text-2xl font-bold tabular-nums">{money(receiptPayment.amount)}</p></div><div className="text-right text-xs text-muted-foreground"><p>Paid before: <b className="text-foreground">{money(receiptPreviousPaid)}</b></p><p>Balance after: <b className="text-foreground">{money(Math.max(0, data.total - receiptPreviousPaid - receiptPayment.amount))}</b></p></div></div></div>
                <p className="border-t border-dashed pt-4 text-center text-xs text-muted-foreground">Keep this receipt for your records.</p>
              </article>
            </div>
          </section>
        </div>
      );
    })()}
    {!data.onlinePaymentsConfigured && <p className="text-sm text-muted-foreground">Online payment is not configured. Contact the school accounts office to pay an installment.</p>}
  </div>;
}

export function StudentResultsTab({ token, student, attendanceSummary }) {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/results", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setResults(res.results ?? []);
          setError("");
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message || "Could not load exam results.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  if (loading) return <DataState kind="loading">Loading released exam results…</DataState>;
  if (error) return <DataState kind="error" onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }}>{error}</DataState>;
  if (!results.length) {
    return (
      <Panel title="Exam results & report cards" description="Released results for your active placement.">
        <DataState>No exam results have been released yet.</DataState>
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      {annualResults(results).map(item => <Panel key={item.key} title={[item.name, item.session].filter(Boolean).join(" · ")}>
        <p className="p-4 font-semibold">{item.score === null ? "Waiting for complete weighted results." : item.score + "%"}</p>
      </Panel>)}
      {results.map((result) => {
        const marks = result.marks ?? [];
        const totalObtained = marks.reduce((sum, m) => sum + (m.isAbsent ? 0 : Number(m.marksObtained ?? 0)), 0);
        const totalMax = marks.reduce((sum, m) => sum + Number(m.maximumMarks ?? 100), 0);
        const pct = totalMax > 0 ? ((totalObtained / totalMax) * 100).toFixed(1) : "0.0";
        return (
          <Panel
            key={result.id}
            title={result.title || result.name || "Examination Result"}
            description={totalMax ? `Total: ${totalObtained} / ${totalMax} (${pct}%)` : "Grade only"}
            action={
              student && (
                <Button type="button" size="sm" variant="outline" onClick={() => printReportCard({ student, result, attendanceSummary })}>
                  <Printer size={14} aria-hidden="true" /> Print report card
                </Button>
              )
            }
          >
            <WorkspaceTable
              caption={result.title || "Exam marks"}
              columns={[{ label: "Subject" }, { label: "Max" }, { label: "Pass" }, { label: "Obtained" }, { label: "Grade" }, { label: "Status" }, { label: "Note" }]}
              empty="No subject marks found."
            >
              {marks.map((m) => (
                <tr key={m.id}>
                  <td className="font-semibold">{m.subjectName || m.subjectId}
                    {m.components?.map(p => <p key={p.name} className="text-xs font-normal text-muted-foreground">{p.name} {p.score} / {p.maximum}</p>)}
                  </td>
                  <td className="tabular-nums">{m.maximumMarks === 0 ? "—" : m.maximumMarks ?? 100}</td>
                  <td className="tabular-nums text-muted-foreground">{m.maximumMarks === 0 ? "—" : m.passingMarks ?? 33}</td>
                  <td className="font-semibold tabular-nums">
                    {m.isAbsent || !m.maximumMarks ? "—" : m.marksObtained}
                  </td>
                  <td className="font-semibold">{m.grade || "—"}</td>
                  <td>
                    {m.isAbsent ? (
                      <StatusPill tone="error">Absent</StatusPill>
                    ) : m.maximumMarks === 0 ? <StatusPill tone="info">Graded</StatusPill> : m.passed === false ? (
                      <StatusPill tone="warning">Below pass</StatusPill>
                    ) : (
                      <StatusPill tone="success">Pass</StatusPill>
                    )}
                  </td>
                  <td className="text-xs text-muted-foreground">{m.remarks || "—"}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        );
      })}
    </div>
  );
}

function StudentLibraryTab({ token }) {
  const [services, setServices] = useState({ loans: [], certificates: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/services", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setServices({ loans: res.loans ?? [], certificates: res.certificates ?? [] });
          setError("");
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message || "Could not load library and certificate records.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  if (loading) return <DataState kind="loading">Loading library loans and certificates…</DataState>;
  if (error) return <DataState kind="error" onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }}>{error}</DataState>;

  return (
    <div className="space-y-4">
      <Panel title="Library books & loans" description="Books currently issued to you and past returns.">
        <WorkspaceTable
          caption="Library loans"
          columns={[{ label: "Book" }, { label: "Accession" }, { label: "Due date" }, { label: "Status" }]}
          empty="No library books have been issued to your account."
        >
          {services.loans.map((loan) => (
            <tr key={loan.id}>
              <td>
                <div className="font-semibold">{loan.title}</div>
                {loan.author && <div className="text-xs text-muted-foreground">{loan.author}</div>}
              </td>
              <td className="tabular-nums">{loan.accession || "—"}</td>
              <td className="whitespace-nowrap">{loan.dueOn}</td>
              <td>
                <StatusPill tone={loan.returnedAt ? "success" : "warning"}>
                  {loan.returnedAt ? "Returned" : "On loan"}
                </StatusPill>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>

      <Panel title="Issued certificates" description="Official school certificates issued for your record." action={<Award size={18} className="text-primary" aria-hidden="true" />}>
        <WorkspaceTable
          caption="Issued certificates"
          columns={[{ label: "Certificate" }, { label: "Issued on" }, { label: "Details" }]}
          empty="No certificates have been issued yet."
        >
          {services.certificates.map((cert) => (
            <tr key={cert.id}>
              <td className="font-semibold capitalize">{cert.kind} certificate</td>
              <td className="whitespace-nowrap">{new Date(cert.issuedAt).toLocaleDateString()}</td>
              <td className="text-xs text-muted-foreground">
                {cert.snapshot ? `${cert.snapshot.session ?? ""} · ${cert.snapshot.class ?? ""} ${cert.snapshot.section ?? ""}`.trim() : `Record #${cert.id}`}
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    </div>
  );
}

export default function StudentDashboard({
  user,
  token,
  initialSchool,
  onSignOut,
  parentControls = null,
  onNotificationsRead = null,
}) {
  const routerLocation = useLocation();
  const routerNavigate = useNavigate();
  const pathSegment = routerLocation.pathname.replace(/^\/+|\/+$/g, "").split("/").pop();
  const activeTab = STUDENT_TABS.some((t) => t.id === pathSegment) ? pathSegment : "dashboard";

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  function reload() {
    setData(null);
    setError("");
    setRefresh((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/dashboard", { token, signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setData(response);
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    function onVisible() {
      if (document.visibilityState === "visible") reload();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, refresh]);

  const activeTabMeta = STUDENT_TABS.find((t) => t.id === activeTab) ?? STUDENT_TABS[0];
  const attendanceRows = data?.attendance ?? [];
  const presentDays = attendanceRows.filter((d) => d.mark === "present").length;
  const absentDays = attendanceRows.filter((d) => d.mark === "absent").length;
  const totalAttendanceDays = presentDays + absentDays;
  const attendanceSummary = {
    present: presentDays,
    absent: absentDays,
    total: totalAttendanceDays,
    pct: totalAttendanceDays > 0 ? Math.round((presentDays / totalAttendanceDays) * 100) : null,
  };

  const schoolName = data?.student?.school || initialSchool?.name || "School ERP";
  const shellUser = user ?? { fullName: data?.student?.fullName || "Student", email: "", roles: ["student"] };
  const tabById = new Map(STUDENT_TABS.map((t) => [t.id, t]));
  const toChild = (id) => {
    const tab = tabById.get(id);
    return tab ? { id: tab.id, label: tab.label, icon: tab.icon, destination: { page: tab.id } } : null;
  };
  const navItems = [
    toChild("dashboard"),
    toChild("ai-tutor"),
    {
      id: "grp-student-academics",
      label: "Academics",
      icon: BookOpen,
      children: ["timetable", "homework", "materials", "notices"].map(toChild).filter(Boolean),
    },
    {
      id: "grp-student-attendance",
      label: "Attendance",
      icon: ClipboardCheck,
      children: ["attendance", "leave"].map(toChild).filter(Boolean),
    },
    {
      id: "grp-student-exams",
      label: "Exams & Results",
      icon: GraduationCap,
      children: ["exams", "results", "progress"].map(toChild).filter(Boolean),
    },
    {
      id: "grp-student-services",
      label: "Fees & Campus",
      icon: Library,
      children: ["fees", "library", "calendar", "notifications"].map(toChild).filter(Boolean),
    },
    toChild("profile"),
  ].filter(Boolean);
  const searchEntries = STUDENT_TABS.map(({ id, label }) => ({
    id,
    title: label,
    context: "Student portal",
    destination: { page: id },
  }));
  const handleNavigate = ({ page }) => {
    const tab = { "academic-content": "homework", "portal-attendance": "attendance" }[page] ?? page;
    routerNavigate(`/student/${tab}`);
  };

  return (
    <AppShell
      schoolName={schoolName}
      user={shellUser}
      items={navItems}
      group={activeTab}
      title={activeTabMeta.label}
      searchEntries={searchEntries}
      quickActions={[]}
      onNavigate={handleNavigate}
      onSignOut={onSignOut}
    >
      <div className="grid gap-5">
        {parentControls}
        {activeTab !== "dashboard" && !["homework", "attendance", "timetable", "exams"].includes(activeTab) && (
          <h1 className="text-2xl font-bold">{activeTabMeta.label}</h1>
        )}
        {activeTab === "timetable" && <TimetablePage token={token} role="student" />}
        {activeTab === "homework" && <AcademicPublicationsPage token={token} teacher={false} contentType="assignment" />}
        {activeTab === "notices" && <AcademicPublicationsPage token={token} teacher={false} contentType="notice" />}
        {activeTab === "attendance" && <AttendancePortalPage token={token} role="student" />}
        {activeTab === "leave" && <StudentApplyLeavePage token={token} />}
        {activeTab === "fees" && <StudentFeesTab token={token} student={data?.student} />}
        {activeTab === "materials" && <StudentMaterialsTab token={token} />}
        {activeTab === "exams" && <ExamsPage token={token} role="student" />}
        {activeTab === "results" && <StudentResultsTab token={token} student={data?.student} attendanceSummary={attendanceSummary} />}
        {activeTab === "progress" && <StudentProgressPage token={token} onNavigate={handleNavigate} />}
        {activeTab === "library" && <StudentLibraryTab token={token} />}
        {activeTab === "calendar" && <StudentCalendarTab token={token} />}
        {activeTab === "notifications" && <StudentNotificationsTab token={token} onNavigate={handleNavigate} onNotificationsRead={onNotificationsRead} />}
        {activeTab === "profile" && <StudentProfileTab token={token} />}
        {activeTab === "ai-tutor" && <AIIntelligencePage token={token} roles={["student"]} defaultTab="student" />}

        {activeTab === "dashboard" && (
          error ? <DataState kind="error" onRetry={reload}>{error}</DataState> :
            !data ? <DataState kind="loading">Loading your school records…</DataState> :
              <StudentOverview token={token} user={data.student} dashboard={data} onRefresh={reload}
                onNavigate={handleNavigate} />
        )}
      </div>
    </AppShell>
  );
}
