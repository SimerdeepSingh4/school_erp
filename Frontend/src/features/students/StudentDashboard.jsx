import { useEffect, useState } from "react";
import { Bell, BookOpen, CalendarDays, ClipboardCheck, CreditCard, LogOut, RefreshCw } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { TimetablePage } from "@/features/timetable/TimetablePage.jsx";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata",
});
const formatDay = (date) => dateFormat.format(new Date(date + "T12:00:00+05:30"));
const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Unable to load the secure payment form. Please try again."));
    document.body.appendChild(script);
  });
}

function DashboardPanel({ title, icon: Icon, detail, children }) {
  return (
    <Panel title={title} description={detail} action={<Icon size={19} className="text-primary" aria-hidden="true" />}>
      {children}
    </Panel>
  );
}

export default function StudentDashboard({ token, onSignOut }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [showTimetable, setShowTimetable] = useState(false);
  const [payingId, setPayingId] = useState("");
  const [paymentError, setPaymentError] = useState("");
  function reload() {
    setData(null);
    setError("");
    setRefresh((value) => value + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/dashboard", { token, signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted) setData(response); })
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

  async function payInstallment(obligation) {
    setPayingId(obligation.id);
    setPaymentError("");
    try {
      await loadRazorpay();
      const { order, keyId } = await apiRequest("/api/v1/student/fees/payments/order", { method: "POST", token, body: JSON.stringify({ obligationId: obligation.id }) });
      await new Promise((resolve, reject) => {
        const checkout = new window.Razorpay({ key: keyId, order_id: order.id, amount: order.amount, currency: order.currency, name: data.student.school || "School", description: `${obligation.frequency === "combined" ? obligation.installmentName : obligation.feeHeadName} · ${obligation.installmentName}`, method: { upi: true, card: false, netbanking: false, wallet: false, emi: false, paylater: false }, handler: async (response) => {
          try { await apiRequest("/api/v1/student/fees/payments/verify", { method: "POST", token, body: JSON.stringify(response) }); reload(); resolve(); }
          catch (error) { reject(error); }
        }, modal: { ondismiss: resolve }, theme: { color: "#176b4d" } });
        checkout.on("payment.failed", (response) => reject(new Error(response.error?.description || "Payment did not complete. You can retry.")));
        checkout.open();
      });
    } catch (failure) { setPaymentError(failure.message || "Unable to start payment."); }
    finally { setPayingId(""); }
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <SchoolBrandMark />
          <Button type="button" variant="outline" onClick={onSignOut}><LogOut size={16} /> Sign out</Button>
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-8 sm:py-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{showTimetable ? "My timetable" : "Student dashboard"}</h1>
          {showTimetable && <Button type="button" variant="outline" onClick={() => setShowTimetable(false)}>Back to dashboard</Button>}
          <Button type="button" variant="outline" onClick={reload} disabled={!data && !error}>
            <RefreshCw size={16} /> Refresh
          </Button>
        </div>
        {showTimetable && <TimetablePage token={token} role="student" />}
        {error ? <DataState kind="error" onRetry={reload}>{error}</DataState> :
          showTimetable ? null : !data ? <DataState kind="loading">Loading your school records…</DataState> : (
          <>
            <section aria-label="Current enrolment" className="flex flex-wrap items-end justify-between gap-4 rounded-xl bg-rail px-5 py-6 text-rail-foreground sm:px-7">
              <div>
                <p className="text-sm">{data.student.school} · {data.student.session}</p>
                <h2 className="mt-2 text-3xl font-bold">{data.student.fullName}</h2>
                <p className="mt-2 text-sm">{data.student.class} · Section {data.student.section} · Admission no. {data.student.admissionNumber}</p>
              </div>
              <time dateTime={data.today} className="text-sm font-semibold">{formatDay(data.today)}</time>
            </section>
            <div className="grid items-start gap-5 md:grid-cols-2">
              <DashboardPanel title="My fees" icon={CreditCard} detail="Fee heads, dues, payment status and receipts">
                <div className="grid grid-cols-3 gap-2 border-b p-4 text-center"><div><p className="text-xs text-muted-foreground">Total</p><p className="font-bold">{money(data.fees?.total)}</p></div><div><p className="text-xs text-muted-foreground">Paid</p><p className="font-bold text-success">{money(data.fees?.paid)}</p></div><div><p className="text-xs text-muted-foreground">Due</p><p className="font-bold">{money(data.fees?.outstanding)}</p></div></div>
                {data.fees?.obligations?.length > 0 && <div className="grid grid-cols-[1fr_auto] gap-2 border-b bg-muted/30 px-4 py-2 text-xs font-semibold"><span>Fee Head</span><span>Amount</span></div>}
                {paymentError && <p role="alert" className="px-4 pt-3 text-sm text-destructive">{paymentError}</p>}
                {data.fees?.obligations?.length ? <ul className="divide-y divide-border">{data.fees.obligations.map((fee) => <li key={fee.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="font-semibold">{fee.frequency === "combined" ? fee.installmentName : fee.feeHeadName}</p><p className="text-xs text-muted-foreground">{fee.installmentName} · Due {formatDay(fee.dueDate)}</p>{fee.components?.length > 0 && <ul className="mt-1 text-xs text-muted-foreground">{fee.components.map((item, index) => <li key={`${item.feeHeadId}-${index}`}>{item.feeHeadName}: {money(item.amount)}</li>)}</ul>}</div><div className="flex items-center gap-2"><div className="text-right"><p className="font-semibold">{money(fee.amount)}</p><StatusPill tone={fee.status === "paid" ? "success" : fee.dueDate < data.today ? "error" : "warning"}>{fee.status === "paid" ? "Paid" : fee.dueDate < data.today ? "Overdue" : "Due"}</StatusPill></div>{fee.status === "pending" && data.fees.onlinePaymentsConfigured && <Button size="sm" disabled={Boolean(payingId)} onClick={() => payInstallment(fee)}>{payingId === fee.id ? "Opening…" : "Pay by UPI"}</Button>}</div></li>)}</ul> : <DataState>No fees have been assigned to your student account yet.</DataState>}
                {data.fees?.payments?.length > 0 && <div className="border-t px-4 py-3"><h3 className="mb-2 text-sm font-semibold">Payment receipts</h3><ul className="space-y-1">{data.fees.payments.map((payment) => <li key={payment.id} className="flex justify-between gap-2 text-sm"><span>{payment.receiptNumber} · {payment.paymentDate}</span><span>{money(payment.amount)}</span></li>)}</ul></div>}
                {!data.fees?.onlinePaymentsConfigured && data.fees?.outstanding > 0 && <p className="px-4 pb-3 text-xs text-muted-foreground">Online payment is not available yet. Please contact your school accounts office.</p>}
              </DashboardPanel>
              <DashboardPanel title="Timetable" icon={CalendarDays} detail="Today and the next six days">
                <div className="px-5 pt-4"><Button type="button" variant="outline" onClick={() => setShowTimetable(true)}>View full timetable</Button></div>
                {data.timetable.length ? <ul className="divide-y divide-border">
                  {data.timetable.map((period) => <li key={period.id} className="px-5 py-3">
                    <p className="text-xs font-semibold text-muted-foreground">{formatDay(period.date)} · {period.startsAt}–{period.endsAt}</p>
                    <p className="mt-1 font-semibold">{period.title}</p>
                    {period.room && <p className="text-sm text-muted-foreground">{period.room}</p>}
                  </li>)}
                </ul> : <DataState>No periods scheduled for your section this week.</DataState>}
              </DashboardPanel>
              <DashboardPanel title="Attendance" icon={ClipboardCheck} detail="Last ten saved register days">
                {data.attendance.length ? <ul className="divide-y divide-border">
                  {data.attendance.map((day) => <li key={day.date} className="flex items-center justify-between gap-2 px-5 py-3">
                    <time dateTime={day.date} className="text-sm font-medium">{formatDay(day.date)}</time>
                    <StatusPill tone={day.mark === "present" ? "success" : day.mark === "absent" ? "error" : "muted"}>
                      {day.mark === "present" ? "Present" : day.mark === "absent" ? "Absent" : "Unmarked"}
                    </StatusPill>
                  </li>)}
                </ul> : <DataState>No saved register days for your placement yet.</DataState>}
              </DashboardPanel>
              <DashboardPanel title="Notices" icon={Bell} detail="Latest notices from your school">
                {data.notices.length ? <ul className="divide-y divide-border">
                  {data.notices.map((notice) => <li key={notice.id} className="px-5 py-3">
                    <time dateTime={notice.date} className="text-xs text-muted-foreground">{formatDay(notice.date)}</time>
                    <p className="mt-1 font-semibold">{notice.title}</p>
                  </li>)}
                </ul> : <DataState>No notices published for your session yet.</DataState>}
              </DashboardPanel>
              <DashboardPanel title="Results" icon={BookOpen} detail="Published exam results">
                {data.results === null ? <DataState>Exam results are not available in the student portal yet.</DataState> :
                  data.results.length ? <ul className="divide-y divide-border">
                    {data.results.map((result) => <li key={result.id} className="px-5 py-3">
                      <p className="font-semibold">{result.title}</p>
                      <p className="mt-1 text-sm">{result.summary}</p>
                    </li>)}
                  </ul> : <DataState>No results published yet.</DataState>}
              </DashboardPanel>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
