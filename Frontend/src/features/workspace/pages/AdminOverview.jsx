import { useQuery } from "@tanstack/react-query";
import { fetchFeeSummary } from "@/api/fees.api.js";
import { useRecords } from "@/features/students/records.js";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  History,
  Landmark,
  LayoutDashboard,
  ListChecks,
  Shield,
  UserCheck,
  UsersRound,
} from "lucide-react";
import { fetchAdminResults } from "@/api/assessment.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { cn } from "@/lib/utils.js";
import { getOverviewData, schoolDateLabel } from "../overviewData.js";

const overviewTabs = [
  { id: "overview", label: "Executive overview", icon: LayoutDashboard },
  { id: "operations", label: "Operations queue", icon: ListChecks },
];

const feeColumns = [
  { label: "Receipt" },
  { label: "Student" },
  { label: "Method" },
  { label: "Amount", numeric: true },
];

const quickDestinations = [
  { id: "classes", label: "Classes & sections", description: "Grades, sections & seats", icon: BookOpen, destination: { page: "setup", tab: "classes" } },
  { id: "attendance-reports", label: "Attendance reports", description: "Daily & monthly registers", icon: BarChart3, destination: { page: "attendance-reports" } },
  { id: "staff", label: "Staff directory", description: "Profiles & assignments", icon: UsersRound, destination: { page: "staff" } },
  { id: "users", label: "Users & access", description: "Role grants & status", icon: Shield, destination: { page: "users" } },
  { id: "audit", label: "Audit history", description: "Tracked admin changes", icon: History, destination: { page: "audit" } },
];

function KpiCard({ title, value, status, footer, prominent, variant = "orange", progress, onAction, actionLabel }) {
  const palette = {
    orange: {
      card: "border-transparent bg-gradient-to-br from-[#0B63F6] to-[#1E88E5] text-white shadow-[0_8px_20px_rgba(11,99,246,0.2)]",
      title: "text-white/90",
      badge: "bg-white/20 text-white",
      track: "bg-white/25",
      bar: "bg-white",
      muted: "text-white/90",
      link: "text-white",
    },
    green: {
      card: "border-transparent bg-gradient-to-br from-[#0FA968] to-[#16B978] text-white shadow-[0_8px_20px_rgba(15,169,104,0.2)]",
      title: "text-white/90",
      badge: "bg-white/20 text-white",
      track: "bg-white/25",
      bar: "bg-white",
      muted: "text-white/90",
      link: "text-white",
    },
    yellow: {
      card: "border-transparent bg-gradient-to-br from-[#6C3CE9] to-[#9333EA] text-white shadow-[0_8px_20px_rgba(108,60,233,0.2)]",
      title: "text-white/90",
      badge: "bg-white/20 text-white",
      track: "bg-white/25",
      bar: "bg-white",
      muted: "text-white/90",
      link: "text-white",
    },
    pink: {
      card: "border-transparent bg-gradient-to-br from-[#F57C00] to-[#FFA726] text-white shadow-[0_8px_20px_rgba(245,124,0,0.2)]",
      title: "text-white/90",
      badge: "bg-white/20 text-white",
      track: "bg-white/25",
      bar: "bg-white",
      muted: "text-white/90",
      link: "text-white",
    },
  };
  const s = palette[variant] ?? palette.orange;
  return (
    <section
      className={cn(
        "flex min-h-32 min-w-0 flex-col rounded-xl border p-4 shadow-xs transition-transform duration-150 hover:-translate-y-0.5",
        prominent ? "border-[#173D35] bg-[#173D35] text-white" : s.card,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className={cn("text-xs font-bold tracking-wide uppercase", prominent ? "text-white/90" : s.title)}>
          {title}
        </h2>
        {status && (
          <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap", prominent ? "bg-white/20 text-white" : s.badge)}>
            {status}
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums">{value}</p>
      {progress && (
        <div className="mt-2 space-y-1">
          <div className={cn("h-1.5 w-full overflow-hidden rounded-full", prominent ? "bg-white/25" : s.track)}>
            <div
              className={cn("h-full rounded-full transition-all", prominent ? "bg-white" : s.bar)}
              style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
            />
          </div>
          <p className={cn("text-xs tabular-nums", prominent ? "text-white/90" : s.muted)}>
            {progress.label}
          </p>
        </div>
      )}
      <div className={cn("mt-auto flex items-center justify-between gap-2 pt-3 text-xs", prominent ? "text-white/90" : s.muted)}>
        <span>{footer}</span>
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            className={cn(
              "inline-flex shrink-0 items-center gap-1 font-bold hover:underline focus-visible:outline-2 focus-visible:outline-ring",
              prominent ? "text-[#DCE7AF]" : s.link,
            )}
          >
            {actionLabel} <ArrowRight size={13} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}

function QueueSummary({ actions, onNavigate, canNavigate }) {
  const showQueue = canNavigate("operations");
  return (
    <section className="flex min-h-36 flex-col rounded-xl border border-border bg-warm p-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold tracking-wide uppercase text-[#192722]">Pending actions</h2>
          {actions.length > 0 && (
            <span className="rounded-full bg-[#F1EFE6] px-2 py-0.5 text-[0.6875rem] font-bold text-[#192722] tabular-nums">
              {actions.length}
            </span>
          )}
        </div>
        {showQueue && (
          <Button variant="ghost" size="xs" onClick={() => onNavigate({ page: "operations" })}>
            Open queue <ArrowRight aria-hidden="true" />
          </Button>
        )}
      </div>
      {actions.length ? (
        <ul className="space-y-1.5">
          {actions.slice(0, 4).map((item) => {
            const clickable = canNavigate(item.destination?.page);
            return (
              <li key={item.id}>
                {clickable ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.destination)}
                    className="flex min-h-7 w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-sm transition-colors hover:bg-card hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="truncate">{item.title}</span>
                    <ArrowRight size={14} className="shrink-0 text-primary" aria-hidden="true" />
                  </button>
                ) : (
                  <div className="flex min-h-7 w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-sm text-foreground">
                    <span className="truncate">{item.title}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="my-auto text-sm text-muted-foreground">All academic setup checks are complete.</p>
      )}
    </section>
  );
}

function ActionQueue({ actions, onNavigate }) {
  const [filter, setFilter] = useState("all");
  const filtered =
    filter === "all"
      ? actions
      : actions.filter(({ id }) =>
        filter === "staff"
          ? id === "staff" || id === "assignments"
          : filter === "admissions"
            ? id === "admissions"
            : id === "sessions" || id === "classes" || id === "sections",
      );

  return (
    <section aria-labelledby="action-queue-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="action-queue-heading" className="text-lg font-bold">Action queue</h2>
        {!!actions.length && (
          <span className="rounded-full bg-rail px-2.5 py-0.5 text-xs font-semibold text-rail-foreground tabular-nums">
            {actions.length} open
          </span>
        )}
      </div>
      <div role="group" aria-label="Filter action queue" className="my-3 flex flex-wrap gap-1.5">
        {[
          { id: "all", label: "All" },
          { id: "academic", label: "Academic" },
          { id: "staff", label: "Staff" },
          { id: "admissions", label: "Admissions" },
        ].map(({ id, label }) => (
          <Button
            key={id}
            size="sm"
            variant={filter === id ? "default" : "outline"}
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </Button>
        ))}
      </div>
      {filtered.length ? (
        <ul className="space-y-2">
          {filtered.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-[0_1px_2px_rgba(25,39,34,0.04)] transition-colors hover:border-primary/35"
            >
              <div className="min-w-0">
                <p className="font-semibold">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.detail}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => onNavigate(item.destination)}>
                {item.action}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3.5 text-sm text-muted-foreground">
          <span>No pending actions in this category.</span>
          {filter !== "all" && (
            <Button size="xs" variant="ghost" onClick={() => setFilter("all")}>
              Show all
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function ScheduleTimeline({ schoolDate, token, session }) {
  const calendar = useRecords(session && "/api/v1/academics/calendar?sessionId=" + session.id, token);
  const entries = calendar.data?.events.filter(e => e.event_date === schoolDate) || [];
  return <Panel title="School-day timeline and notices"><div className="p-4">
    {calendar.error || (!entries.length ? "No events scheduled today." : entries.map(e => <p key={e.id}><CalendarDays size={16} className="inline" /> {e.starts_at} {e.section} · {e.title}</p>))}
  </div></Panel>;
}

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

function FeeCollections({ fees, session, onNavigate, canNavigate }) {
  return (
    <Panel title="Recent fee collections"
      action={canNavigate("finance/reports") ? <Button size="sm" variant="outline" onClick={() => onNavigate({ page: "finance/reports" })}>Collection reports</Button> : undefined}>
      {!session ? <DataState>Select an academic session to see collections.</DataState>
        : fees.isError ? <DataState kind="error" onRetry={() => fees.refetch()}>Could not load fee collections.</DataState>
          : !fees.data ? <DataState kind="loading">Loading collections…</DataState>
            : <WorkspaceTable caption="Recent fee collections" columns={feeColumns} empty="No confirmed payments this session.">
              {fees.data.payments.map((payment) => (
                <tr key={payment.id}>
                  <td>{payment.receiptNumber}</td>
                  <td>{payment.studentName ?? "—"}</td>
                  <td className="capitalize">{payment.method.replaceAll("-", " ")}</td>
                  <td className="text-right tabular-nums">{currency.format(payment.amount / 100)}</td>
                </tr>
              ))}
            </WorkspaceTable>}
    </Panel>
  );
}

function UpcomingEvents({ events }) {
  return (
    <Panel title="Academic calendar boundaries">
      {events.length ? (
        <ul className="divide-y divide-border px-4">
          {events.map((event) => (
            <li key={`${event.title}-${event.date}`} className="flex items-center gap-3 py-3">
              <time dateTime={event.date} className="w-8 shrink-0 text-center text-2xl/6 font-bold tabular-nums text-rail">
                {event.day}
              </time>
              <div>
                <p className="text-sm font-semibold">{event.title}</p>
                <p className="text-xs text-muted-foreground">{event.month} · Academic session</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <DataState>No upcoming academic session dates.</DataState>
      )}
    </Panel>
  );
}

function WholeSchoolAnalytics({ report, resultsState, session }) {
  const reportSections = report.data?.sections ?? [];
  const totalPresent = reportSections.reduce((sum, item) => sum + Number(item.present || 0), 0);
  const totalAbsent = reportSections.reduce((sum, item) => sum + Number(item.absent || 0), 0);
  const totalUnmarked = reportSections.reduce((sum, item) => sum + Number(item.unmarked || 0), 0);
  const totalStudents = totalPresent + totalAbsent + totalUnmarked;
  const markedStudents = totalPresent + totalAbsent;
  const attendancePct = markedStudents ? Math.round((totalPresent / markedStudents) * 100) : 0;

  const results = resultsState.results ?? [];
  const releasedCount = results.filter((item) => item.status === "released").length;
  const pendingResultsCount = results.length - releasedCount;
  const releasePct = results.length ? Math.round((releasedCount / results.length) * 100) : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel
        title="Whole-school attendance graph"
        subtitle={
          totalStudents
            ? `${attendancePct}% present across ${reportSections.length} sections (${totalPresent} present · ${totalAbsent} absent · ${totalUnmarked} unmarked)`
            : "Section-by-section daily attendance distribution"
        }
      >
        {report.error ? (
          <DataState kind="error">{report.error}</DataState>
        ) : !report.data ? (
          <DataState kind="loading">Loading attendance graph…</DataState>
        ) : reportSections.length === 0 ? (
          <DataState>No section attendance records for {session?.name || "this session"} yet.</DataState>
        ) : (
          <div className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-primary" /> Present ({totalPresent})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-destructive" /> Absent ({totalAbsent})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-muted-foreground/30" /> Unmarked ({totalUnmarked})
              </span>
            </div>
            <div className="space-y-2.5">
              {reportSections.slice(0, 8).map((row, index) => {
                const count = Number(row.present || 0) + Number(row.absent || 0) + Number(row.unmarked || 0);
                const pPct = count ? (Number(row.present || 0) / count) * 100 : 0;
                const aPct = count ? (Number(row.absent || 0) / count) * 100 : 0;
                const uPct = count ? Math.max(0, 100 - pPct - aPct) : 0;
                const sectionKey = row.sectionId ?? row.section_id ?? row.id ?? index;
                const label =
                  [row.className ?? row.class, row.sectionName ?? row.section]
                    .filter(Boolean)
                    .join(" · ") || `Section ${sectionKey}`;
                return (
                  <div key={sectionKey} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">{label}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {row.present}/{count || 0} present
                      </span>
                    </div>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${label}: ${row.present} present, ${row.absent} absent, ${row.unmarked} unmarked`}>
                      {pPct > 0 && <div className="bg-primary transition-all" style={{ width: `${pPct}%` }} />}
                      {aPct > 0 && <div className="bg-destructive transition-all" style={{ width: `${aPct}%` }} />}
                      {uPct > 0 && <div className="bg-muted-foreground/25 transition-all" style={{ width: `${uPct}%` }} />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Panel>

      <Panel
        title="Whole-school results graph"
        subtitle={
          results.length
            ? `${releasePct}% released across ${results.length} ${results.length === 1 ? "exam" : "exams"} (${releasedCount} released · ${pendingResultsCount} pending)`
            : "School-wide assessment & result publication progress"
        }
      >
        {resultsState.error ? (
          <DataState kind="error">{resultsState.error}</DataState>
        ) : resultsState.loading ? (
          <DataState kind="loading">Loading results graph…</DataState>
        ) : results.length === 0 ? (
          <DataState>No exam results created for {session?.name || "this session"} yet.</DataState>
        ) : (
          <div className="space-y-3 p-4">
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/30 p-3 text-center">
              <div>
                <p className="text-lg font-bold text-foreground">{results.length}</p>
                <p className="text-[11px] text-muted-foreground">Total exams</p>
              </div>
              <div>
                <p className="text-lg font-bold text-primary">{releasedCount}</p>
                <p className="text-[11px] text-muted-foreground">Released</p>
              </div>
              <div>
                <p className="text-lg font-bold text-foreground">{pendingResultsCount}</p>
                <p className="text-[11px] text-muted-foreground">In progress</p>
              </div>
            </div>
            <div className="space-y-2.5">
              {results.slice(0, 6).map((item) => {
                const subjects = item.subjects ?? [];
                const submitted = subjects.filter((subject) => subject.status === "submitted" || item.status === "released").length;
                const pct = item.status === "released" ? 100 : subjects.length ? Math.round((submitted / subjects.length) * 100) : 0;
                const title = [item.title || item.examName, item.className, item.sectionName].filter(Boolean).join(" · ");
                return (
                  <div key={item.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">{title || `Exam ${item.id}`}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {item.status === "released" ? "Released" : `${submitted}/${subjects.length || 0} subjects`}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${title}: ${pct}% complete`}>
                      <div
                        className={cn("h-full transition-all", item.status === "released" ? "bg-primary" : "bg-primary/60")}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

export function AdminOverview({ token, data, schoolName, session, operations, onNavigate, canNavigate = () => true }) {
  const { today, staff, sections, actions, events } = getOverviewData(data, session);
  const fees = useQuery({
    queryKey: ["fee-summary", token, session?.id],
    queryFn: ({ signal }) => fetchFeeSummary(token, session.id, signal),
    enabled: Boolean(token && session?.id),
    staleTime: 0,
  });
  const report = useRecords(session && "/api/v1/academics/reports?sessionId=" + session.id + "&date=" + today, token);
  const [resultsState, setResultsState] = useState({
    loading: Boolean(token),
    error: "",
    results: [],
  });

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetchAdminResults(token, session?.id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setResultsState({
            loading: false,
            error: "",
            results: result.results ?? [],
          });
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setResultsState({
            loading: false,
            error: failure.message || "Unavailable",
            results: [],
          });
        }
      });
    return () => controller.abort();
  }, [token, session?.id]);

  const totalSeats = sections.reduce((sum, item) => sum + (item.capacity ?? 0), 0);
  const sessionSectionIds = new Set(sections.map((item) => item.id));
  const staffedSectionIds = new Set(
    data.assignments
      .filter((item) => sessionSectionIds.has(item.sectionId) && !item.subjectId)
      .map((item) => item.sectionId),
  );
  const staffedCount = sections.filter((item) => staffedSectionIds.has(item.id)).length;
  const staffCoveragePct = sections.length ? Math.round((staffedCount / sections.length) * 100) : 0;

  const teacherCount = staff.filter((person) => person.roles.includes("teacher")).length;
  const reportSections = report.data?.sections ?? [];
  const presentToday = reportSections.reduce((sum, item) => sum + Number(item.present || 0), 0);
  const absentToday = reportSections.reduce((sum, item) => sum + Number(item.absent || 0), 0);
  const unmarkedToday = reportSections.reduce((sum, item) => sum + Number(item.unmarked || 0), 0);
  const markedToday = presentToday + absentToday;
  const attendancePctToday = markedToday ? Math.round((presentToday / markedToday) * 100) : 0;

  const combinedActions = [...actions];

  const liveMetrics = (
    <>
      <KpiCard
        variant="orange"
        title={session ? `Session · ${session.name}` : "Academic setup"}
        value={sections.length}
        status={`${data.classes.length} ${data.classes.length === 1 ? "class" : "classes"}`}
        progress={
          sections.length
            ? {
              percent: staffCoveragePct,
              label: `${staffedCount} of ${sections.length} sections have a section teacher`,
            }
            : null
        }
        footer={`${totalSeats.toLocaleString()} planned seats`}
        actionLabel={canNavigate("setup") ? "Manage" : undefined}
        onAction={canNavigate("setup") ? () => onNavigate({ page: "setup", tab: session ? "classes" : "sessions" }) : undefined}
      />
      <KpiCard
        variant="green"
        title="School attendance today"
        value={report.data ? `${attendancePctToday}%` : "—"}
        status={report.data ? `${presentToday} present · ${absentToday} absent` : undefined}
        footer={
          report.error
            ? report.error
            : report.data
              ? `${unmarkedToday} unmarked across ${reportSections.length} sections`
              : "Awaiting register data"
        }
        actionLabel={canNavigate("attendance-reports") ? "Reports" : undefined}
        onAction={canNavigate("attendance-reports") ? () => onNavigate({ page: "attendance-reports" }) : undefined}
      />
      <KpiCard
        variant="yellow"
        title="Active staff & rooms"
        value={staff.length}
        status={`${teacherCount} ${teacherCount === 1 ? "teacher" : "teachers"}`}
        footer={`${data.rooms.length} ${data.rooms.length === 1 ? "room" : "rooms"} configured`}
        actionLabel={canNavigate("staff") ? "Directory" : undefined}
        onAction={canNavigate("staff") ? () => onNavigate({ page: "staff" }) : undefined}
      />
    </>
  );

  const reservedStatusCards = (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#0B63F6]/20 bg-[#E8F1FF] px-4 py-3.5 text-sm shadow-xs">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#0B63F6] text-white"><Landmark size={16} aria-hidden="true" /></span>
          <div className="min-w-0">
            <p className="font-bold text-[#08254F]">Session fee collections</p>
            <p className="text-xs text-[#334866] tabular-nums">
              {!session ? "No session selected" : fees.isError ? "Collections unavailable" : !fees.data ? "Loading collections…"
                : currency.format(fees.data.collected / 100) + " collected · " + currency.format(fees.data.outstanding / 100) + " outstanding"}
            </p>
          </div>
        </div>
        {canNavigate("finance") && (
          <Button size="sm" className="rounded-full border-0 bg-[#0B63F6] font-bold text-white hover:bg-[#0850CA]" onClick={() => onNavigate({ page: "finance" })}>Finance</Button>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#F59E0B]/25 bg-[#FFF7E6] px-4 py-3.5 text-sm shadow-xs">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#F57C00] text-white"><UserCheck size={16} aria-hidden="true" /></span>
          <div className="min-w-0">
            <p className="font-bold text-[#08254F]">Student attendance today</p>
            <p className="text-xs text-[#334866]">{report.error || (report.data ? report.data.sections.reduce((n, s) => n + s.present, 0) + " present · " + report.data.sections.reduce((n, s) => n + s.unmarked, 0) + " unmarked" : "Awaiting register data")}</p>
          </div>
        </div>
        <StatusPill tone="error">{report.data ? `${report.data.sections.reduce((n, s) => n + s.absent, 0)} absent` : "—"}</StatusPill>
      </div>
    </div>
  );

  const visibleOverviewTabs = overviewTabs.filter((tab) => canNavigate(tab.id));
  const visibleQuickDestinations = quickDestinations.filter((item) => canNavigate(item.destination.page));
  const header = (
    <>
      <PageHeader
        variant="banner"
        title={operations ? "School operations" : "School overview"}
        context={[
          schoolName,
          schoolDateLabel(today),
          session?.name,
          session ? `${sections.length} sections` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            {canNavigate("users") && (
              <Button variant="outline" onClick={() => onNavigate({ page: "users" })}>
                Users & access
              </Button>
            )}
            {canNavigate("setup") && (
              <Button onClick={() => onNavigate({ page: "setup", tab: session ? "classes" : "sessions" })}>
                School setup
              </Button>
            )}
          </>
        }
      />
      {visibleOverviewTabs.length > 1 && (
        <ModuleNavigation
          label="Overview modes"
          items={visibleOverviewTabs}
          current={operations ? "operations" : "overview"}
          onSelect={(page) => onNavigate({ page })}
        />
      )}
    </>
  );

  return (
    <div className="space-y-4">
      {header}
      {operations ? (
        <WorkspaceColumns
          label="Action queue and upcoming events"
          detail={
            <>
              <ActionQueue actions={combinedActions} onNavigate={onNavigate} />
              <UpcomingEvents events={events} />
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">{liveMetrics}</div>
          {reservedStatusCards}
          <WholeSchoolAnalytics report={report} resultsState={resultsState} session={session} />
          <ScheduleTimeline schoolDate={today} token={token} session={session} />
          <FeeCollections fees={fees} session={session} onNavigate={onNavigate} canNavigate={canNavigate} />
        </WorkspaceColumns>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.95fr)]">
            {liveMetrics}
            <QueueSummary actions={combinedActions} onNavigate={onNavigate} canNavigate={canNavigate} />
          </div>

          {visibleQuickDestinations.length > 0 && (
            <section aria-label="Quick admin shortcuts" className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {visibleQuickDestinations.map((item, idx) => {
                const Icon = item.icon;
                const chipPalette = [
                  "bg-[#0B63F6] text-white",
                  "bg-[#0FA968] text-white",
                  "bg-[#6C3CE9] text-white",
                  "bg-[#F57C00] text-white",
                  "bg-[#0891B2] text-white",
                ];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.destination)}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-[#0B63F6]/40 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl shadow-xs", chipPalette[idx % chipPalette.length])}>
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-[#08254F]">{item.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{item.description}</span>
                    </span>
                  </button>
                );
              })}
            </section>
          )}

          {reservedStatusCards}
          <WholeSchoolAnalytics report={report} resultsState={resultsState} session={session} />
          <ScheduleTimeline schoolDate={today} token={token} session={session} />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <FeeCollections fees={fees} session={session} onNavigate={onNavigate} canNavigate={canNavigate} />
            <UpcomingEvents events={events} />
          </div>
        </>
      )}
    </div>
  );
}
