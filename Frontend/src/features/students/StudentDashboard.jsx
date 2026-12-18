import { useEffect, useState } from "react";
import { Bell, BookOpen, CalendarDays, ClipboardCheck, LogOut, RefreshCw } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import {
  downloadAcademicDocument,
  fetchStudentLessonMaterials,
  fetchStudentSyllabi,
} from "@/api/timetable.api.js";
import { AcademicPublicationsPage } from "@/features/academics/AcademicPublicationsPage.jsx";
import { AttendancePortalPage } from "@/features/attendance/AttendancePortalPage.jsx";
import ExamsPage from "@/features/assessment/ExamsPage.jsx";
import { TimetablePage } from "@/features/timetable/TimetablePage.jsx";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata",
});
const formatDay = (date) => dateFormat.format(new Date(date + "T12:00:00+05:30"));

function DashboardPanel({ title, icon: Icon, detail, children }) {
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

export default function StudentDashboard({ token, onSignOut }) {
  const routerLocation = useLocation();
  const routerNavigate = useNavigate();
  const pathSegment = routerLocation.pathname.replace(/^\/+|\/+$/g, "").split("/").pop();
  const activeTab = STUDENT_TABS.some((t) => t.id === pathSegment) ? pathSegment : "dashboard";

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [showTimetable, setShowTimetable] = useState(false);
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

  return (
    <div className="min-h-svh bg-background text-foreground">
      <a href="#student-main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">Skip to content</a>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <SchoolBrandMark />
          <div className="flex items-center gap-2">
            {data?.student && (
              <span className="hidden text-xs font-semibold text-muted-foreground sm:inline">
                {data.student.fullName} · {data.student.class} {data.student.section}
              </span>
            )}
            <Button type="button" variant="outline" size="sm" onClick={onSignOut}>
              <LogOut size={15} /> Sign out
            </Button>
          </div>
        </div>
        <nav aria-label="Student portal navigation" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 sm:px-8">
          {STUDENT_TABS.map(({ id, label, icon: Icon }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => routerNavigate(`/student/${id}`)}
                aria-current={selected ? "page" : undefined}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </nav>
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
