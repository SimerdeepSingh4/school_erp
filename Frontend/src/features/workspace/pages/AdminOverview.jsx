import { useQuery } from "@tanstack/react-query";
import { fetchFeeSummary } from "@/api/fees.api.js";
import { useRecords } from "@/features/students/records.js";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileBarChart2,
  FileText,
  FlaskConical,
  GraduationCap,
  History,
  IdCard,
  IndianRupee,
  LayoutDashboard,
  ListChecks,
  Search,
  Shield,
  Sparkles,
  UserCheck,
  Users,
  X,
  Zap,
} from "lucide-react";
import campusBanner from "@/assets/campus-banner.jpg";
import { fetchAdminResults } from "@/api/assessment.api.js";
import { Button } from "@/components/ui/button.jsx";
import { Calendar } from "@/components/ui/calendar.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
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
  {
    id: "users",
    label: "Users & access",
    icon: Shield,
    destination: { page: "users" },
    bg: "bg-[#E2EEFF] hover:bg-[#D1E4FF]",
    badge: "bg-[#0B63F6] text-white",
  },
  {
    id: "audit",
    label: "Audit history",
    icon: History,
    destination: { page: "audit" },
    bg: "bg-[#DCFCE7] hover:bg-[#C6F6D5]",
    badge: "bg-[#0FA968] text-white",
  },
  {
    id: "rooms",
    label: "Labs & rooms",
    icon: FlaskConical,
    destination: { page: "rooms" },
    bg: "bg-[#F0E8FF] hover:bg-[#E4D5FF]",
    badge: "bg-[#6C3CE9] text-white",
  },
  {
    id: "document-designer",
    label: "Documents & IDs",
    icon: IdCard,
    destination: { page: "document-designer" },
    bg: "bg-[#FFF1D6] hover:bg-[#FFE3B0]",
    badge: "bg-[#F57C00] text-white",
  },
  {
    id: "fee-collections",
    label: "Fee collections",
    icon: IndianRupee,
    action: "all-receipts",
    bg: "bg-[#D9F4F7] hover:bg-[#C0ECF2]",
    badge: "bg-[#0891B2] text-white",
  },
];

const ATT_PAGE_SIZE = 8;

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const currencyWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function formatMethod(method) {
  return String(method || "—").replaceAll("-", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function GradientKpiCard({ title, value, subtitle, icon: Icon, watermark: WatermarkIcon, gradient, cta, onClick }) {
  const interactive = Boolean(onClick);
  const Tag = interactive ? "button" : "div";
  return (
    <Tag
      {...(interactive ? { type: "button", onClick } : {})}
      className={cn(
        "group relative flex min-h-[126px] w-full flex-col justify-between overflow-hidden rounded-2xl p-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all duration-150",
        interactive &&
          "hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B63F6]",
        gradient,
      )}
    >
      <div className="pointer-events-none absolute -right-3 -bottom-3 opacity-18 transition-transform duration-200 group-hover:scale-105">
        {WatermarkIcon && <WatermarkIcon size={88} aria-hidden="true" />}
      </div>

      <div className="relative z-10 flex items-start gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 backdrop-blur-[2px]">
          <Icon size={22} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.8125rem] font-semibold text-white/92">{title}</p>
          <p className="mt-1 truncate text-3xl leading-none font-extrabold tracking-tight tabular-nums">{value}</p>
        </div>
      </div>

      <div className="relative z-10 mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-white/90 tabular-nums">{subtitle}</span>
        {cta && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1 text-[11.5px] font-bold text-[#D96A00] shadow-xs transition-transform group-hover:translate-x-0.5">
            {cta} <ArrowRight size={12} aria-hidden="true" />
          </span>
        )}
      </div>
    </Tag>
  );
}

function AttendanceDonutCard({ report, present, absent, late, unmarked, onViewDetails }) {
  const total = present + absent + late + unmarked;
  const marked = present + absent + late;
  const overallPct = report.data && total > 0 ? Math.round((present / total) * 100) : 0;
  const overallLabel = report.data ? `${overallPct}%` : "—";
  const pctOfMarked = (v) => (marked > 0 ? Math.round((v / marked) * 100) : 0);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const pDash = total > 0 ? (present / total) * circumference : 0;
  const aDash = total > 0 ? (absent / total) * circumference : 0;
  const lDash = total > 0 ? (late / total) * circumference : 0;

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
      <header className="flex items-center justify-between gap-2 px-5 pt-4">
        <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
          <BarChart3 size={17} className="text-[#0B63F6]" aria-hidden="true" />
          Attendance Overview
        </h2>
        <button
          type="button"
          onClick={onViewDetails}
          className="inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap text-[#0B63F6] hover:underline"
        >
          View Details <ArrowRight size={12} aria-hidden="true" />
        </button>
      </header>
      <div className="flex flex-1 flex-col items-center justify-between gap-5 p-5 sm:flex-row">
        <div className="relative size-[152px] shrink-0">
          <svg
            viewBox="0 0 144 144"
            className="size-full -rotate-90"
            role="img"
            aria-label={`Overall attendance ${overallLabel}`}
          >
            <circle cx="72" cy="72" r={radius} fill="none" stroke="#E8EFF8" strokeWidth="18" />
            {pDash > 0 && (
              <circle
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke="#0FA968"
                strokeWidth="18"
                strokeDasharray={`${pDash} ${circumference}`}
                className="transition-all duration-300"
              />
            )}
            {aDash > 0 && (
              <circle
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke="#F59E0B"
                strokeWidth="18"
                strokeDasharray={`${aDash} ${circumference}`}
                strokeDashoffset={-pDash}
                className="transition-all duration-300"
              />
            )}
            {lDash > 0 && (
              <circle
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke="#0B63F6"
                strokeWidth="18"
                strokeDasharray={`${lDash} ${circumference}`}
                strokeDashoffset={-(pDash + aDash)}
                className="transition-all duration-300"
              />
            )}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl leading-none font-extrabold text-[#0F2342] tabular-nums">{overallLabel}</span>
            <span className="mt-1 text-[10px] leading-tight font-semibold text-[#526682]">
              Overall
              <br />
              Attendance
            </span>
          </div>
        </div>

        <div className="flex w-full min-w-0 flex-1 flex-col gap-2.5">
          {[
            { label: "Present", value: `${pctOfMarked(present)}%`, color: "#0FA968" },
            { label: "Absent", value: `${pctOfMarked(absent)}%`, color: "#F59E0B" },
            { label: "Late", value: `${pctOfMarked(late)}%`, color: "#0B63F6" },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-2 text-[13px]">
              <span className="flex items-center gap-2 font-medium text-[#334866]">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} aria-hidden="true" />
                {row.label}
              </span>
              <span className="font-bold text-[#0F2342] tabular-nums">{row.value}</span>
            </div>
          ))}
          <div className="border-t border-[#EEF2F6] pt-2 text-xs text-[#64748B] tabular-nums">
            {total > 0 ? `${unmarked} unmarked · ${total} enrolled` : "Awaiting register data"}
          </div>
        </div>
      </div>
    </article>
  );
}

function ResultsOverviewCard({ resultsState, onOpen, canOpen }) {
  const results = resultsState.results ?? [];
  const releasedCount = results.filter((item) => item.status === "released").length;
  const inProgressCount = Math.max(0, results.length - releasedCount);
  const featured = results.find((item) => item.status !== "released") ?? results[0] ?? null;
  const featuredSubjects = featured?.subjects ?? [];
  const featuredSubmitted = featuredSubjects.filter(
    (s) => s.status === "submitted" || featured?.status === "released",
  ).length;

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
      <header className="flex items-center justify-between gap-2 px-5 pt-4">
        <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
          <FileBarChart2 size={17} className="text-[#0B63F6]" aria-hidden="true" />
          Whole-school results
        </h2>
        {canOpen && (
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap text-[#0B63F6] hover:underline"
          >
            View Details <ArrowRight size={12} aria-hidden="true" />
          </button>
        )}
      </header>
      <div className="flex flex-1 flex-col gap-3.5 px-5 pt-3.5 pb-5">
        <div className="grid grid-cols-3 rounded-xl border border-[#DCE5F0] bg-[#F8FAFC] px-2 py-2.5 text-center tabular-nums">
          <div>
            <p className="text-[1.15rem] leading-tight font-extrabold text-[#0F2342]">
              {resultsState.loading ? "—" : results.length}
            </p>
            <p className="text-[11px] font-medium text-[#64748B]">Total exams</p>
          </div>
          <div>
            <p className="text-[1.15rem] leading-tight font-extrabold text-[#0B63F6]">
              {resultsState.loading ? "—" : releasedCount}
            </p>
            <p className="text-[11px] font-medium text-[#64748B]">Released</p>
          </div>
          <div>
            <p className="text-[1.15rem] leading-tight font-extrabold text-[#0F2342]">
              {resultsState.loading ? "—" : inProgressCount}
            </p>
            <p className="text-[11px] font-medium text-[#64748B]">In progress</p>
          </div>
        </div>

        <div className="relative flex min-h-[118px] flex-1 items-center justify-center border-b border-[#DCE5F0] p-3">
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            <div className="border-t border-dashed border-[#CBD5E1]/70" />
            <div className="border-t border-dashed border-[#CBD5E1]/70" />
            <div className="border-t border-dashed border-[#CBD5E1]/70" />
            <div className="border-t border-dashed border-[#CBD5E1]/70" />
          </div>

          <div className="relative z-10 max-w-[280px] rounded-xl border border-[#DCE5F0] bg-white/95 px-4 py-3 text-center shadow-[0_2px_10px_rgba(15,35,66,0.04)]">
            {resultsState.loading ? (
              <p className="text-xs font-medium text-[#64748B]">Loading exam progress…</p>
            ) : resultsState.error ? (
              <p className="text-xs font-medium text-destructive">{resultsState.error}</p>
            ) : featured ? (
              <>
                <p className="text-[13px] font-bold text-[#0F2342]">
                  {featured.title || featured.examName || "Active exam"}
                </p>
                <p className="mt-1 text-[11.5px] text-[#64748B] tabular-nums">
                  {[
                    featured.className,
                    featured.sectionName,
                    featured.status === "released"
                      ? "Released"
                      : `${featuredSubmitted}/${featuredSubjects.length || 0} subjects submitted`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </>
            ) : (
              <>
                <p className="text-[13px] font-bold text-[#0F2342]">No exam results yet</p>
                <p className="mt-1 text-[11.5px] text-[#64748B]">Publication progress will appear here.</p>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function TimelineNoticesCard({ entries, error, onOpenCalendar, canOpenCalendar }) {
  const dotColors = ["#0B63F6", "#0FA968", "#F59E0B", "#6C3CE9"];
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
      <header className="flex items-center justify-between gap-2 px-5 pt-4">
        <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
          <Zap size={17} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
          Timeline &amp; notices
        </h2>
        {canOpenCalendar && (
          <button
            type="button"
            onClick={onOpenCalendar}
            className="inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap text-[#0B63F6] hover:underline"
          >
            Open calendar
          </button>
        )}
      </header>
      <div className="flex flex-1 flex-col px-5 pt-2.5 pb-3.5">
        {error ? (
          <p className="py-6 text-center text-xs text-destructive">{error}</p>
        ) : !entries.length ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-3 py-6 text-center">
            <CalendarCheck size={24} className="text-[#0FA968]" aria-hidden="true" />
            <p className="text-[13.5px] font-bold text-[#0F2342]">All caught up!</p>
            <p className="text-xs text-[#64748B]">No events scheduled today.</p>
          </div>
        ) : (
          <ul className="divide-y divide-[#EEF2F6]">
            {entries.slice(0, 5).map((ev, idx) => (
              <li key={ev.id ?? `${ev.title}-${idx}`} className="flex items-start gap-2.5 py-2.5">
                <span
                  className="mt-1.5 size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: dotColors[idx % dotColors.length] }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-[#0F2342]">{ev.title}</p>
                  <p className="text-[11.5px] text-[#64748B] tabular-nums">
                    {[ev.starts_at, ev.section].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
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
  const entries = calendar.data?.events.filter((e) => e.event_date === schoolDate) || [];
  return (
    <Panel title="School-day timeline and notices">
      <div className="p-4">
        {calendar.error ? (
          <p className="text-sm text-destructive">{calendar.error}</p>
        ) : !entries.length ? (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-3.5 text-sm text-muted-foreground">
            <CalendarDays size={16} className="shrink-0 text-[#0B63F6]" aria-hidden="true" />
            <span>No events scheduled today.</span>
          </div>
        ) : (
          <ul className="space-y-2 text-sm">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2">
                <CalendarDays size={15} className="shrink-0 text-[#0B63F6]" aria-hidden="true" />
                <span className="font-semibold tabular-nums">{e.starts_at}</span>
                <span className="text-muted-foreground">{e.section} ·</span>
                <span className="font-medium text-foreground">{e.title}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

function FeeCollections({ fees, session, onNavigate, canNavigate }) {
  return (
    <Panel
      title="Recent fee collections"
      action={
        canNavigate("finance/reports") ? (
          <Button
            size="sm"
            className="rounded-full bg-[#6C3CE9] px-3.5 text-xs font-bold text-white hover:bg-[#5B2ED6]"
            onClick={() => onNavigate({ page: "finance/reports" })}
          >
            Collection reports
          </Button>
        ) : undefined
      }
    >
      {!session ? (
        <DataState>Select an academic session to see collections.</DataState>
      ) : fees.isError ? (
        <DataState kind="error" onRetry={() => fees.refetch()}>
          Could not load fee collections.
        </DataState>
      ) : !fees.data ? (
        <DataState kind="loading">Loading collections…</DataState>
      ) : (
        <div className="p-4">
          <div className="overflow-hidden rounded-xl border border-border">
            <WorkspaceTable caption="Recent fee collections" columns={feeColumns} empty="No confirmed payments this session.">
              {fees.data.payments.map((payment) => (
                <tr key={payment.id}>
                  <td className="font-mono text-xs font-semibold text-foreground">{payment.receiptNumber}</td>
                  <td className="font-medium text-foreground">{payment.studentName ?? "—"}</td>
                  <td className="capitalize text-muted-foreground">{formatMethod(payment.method)}</td>
                  <td className="text-right font-semibold tabular-nums text-[#0FA968]">{currency.format(payment.amount / 100)}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        </div>
      )}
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
              <time
                dateTime={event.date}
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#EEF4FF] text-base font-extrabold tabular-nums text-[#0B63F6]"
              >
                {event.day}
              </time>
              <div>
                <p className="text-sm font-semibold text-foreground">{event.title}</p>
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
  const reportSections = useMemo(() => report.data?.sections ?? [], [report.data?.sections]);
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
    <div className="space-y-5">
      <Panel
        title="Whole-school attendance graph"
        description={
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
                <span className="size-2.5 rounded-full bg-[#0FA968]" /> Present ({totalPresent})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-[#F59E0B]" /> Absent ({totalAbsent})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-[#0B63F6]/40" /> Unmarked ({totalUnmarked})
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
                  [row.className ?? row.class, row.sectionName ?? row.section].filter(Boolean).join(" · ") ||
                  `Section ${sectionKey}`;
                return (
                  <div key={sectionKey} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">{label}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {row.present}/{count || 0} present
                      </span>
                    </div>
                    <div
                      className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
                      role="img"
                      aria-label={`${label}: ${row.present} present, ${row.absent} absent, ${row.unmarked} unmarked`}
                    >
                      {pPct > 0 && <div className="bg-[#0FA968] transition-all" style={{ width: `${pPct}%` }} />}
                      {aPct > 0 && <div className="bg-[#F59E0B] transition-all" style={{ width: `${aPct}%` }} />}
                      {uPct > 0 && <div className="bg-[#0B63F6]/25 transition-all" style={{ width: `${uPct}%` }} />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Panel>

      <Panel
        title="Whole-school results breakdown"
        description={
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
          <div className="space-y-2.5 p-4">
            {results.slice(0, 6).map((item) => {
              const subjects = item.subjects ?? [];
              const submitted = subjects.filter((subject) => subject.status === "submitted" || item.status === "released").length;
              const pct = item.status === "released" ? 100 : subjects.length ? Math.round((submitted / subjects.length) * 100) : 0;
              const title = [item.title || item.examName, item.className, item.sectionName].filter(Boolean).join(" · ");
              return (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-foreground">{title || `Exam ${item.id}`}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {item.status === "released" ? "Released" : `${submitted}/${subjects.length || 0} subjects`}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${title}: ${pct}% complete`}>
                    <div
                      className={cn("h-full transition-all", item.status === "released" ? "bg-[#0FA968]" : "bg-[#0B63F6]/70")}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}

function ModalShell({ open, title, onClose, size = "md", children, footer }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1F3A]/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "flex max-h-[86vh] w-full flex-col overflow-hidden rounded-2xl border border-[#DCE5F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]",
          size === "lg" ? "max-w-[680px]" : "max-w-[480px]",
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-3.5">
          <h2 className="text-[15.5px] font-extrabold text-[#08254F]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-7.5 place-items-center rounded-lg text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F2342]"
          >
            <X size={16} />
          </button>
        </div>
        {children}
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
            {footer}
          </div>
        )}
      </div>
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
  const calendar = useRecords(session && "/api/v1/academics/calendar?sessionId=" + session.id, token);
  const [resultsState, setResultsState] = useState({
    loading: Boolean(token),
    error: "",
    results: [],
  });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(null);
  const [attSearch, setAttSearch] = useState("");
  const [attFilter, setAttFilter] = useState("all");
  const [attPage, setAttPage] = useState(1);
  const [allReceiptsOpen, setAllReceiptsOpen] = useState(false);
  const [allReceiptsSearch, setAllReceiptsSearch] = useState("");
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const calendarRef = useRef(null);

  useEffect(() => {
    if (!calendarOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setCalendarOpen(false);
    };
    const onOutside = (e) => {
      if (calendarRef.current && !calendarRef.current.contains(e.target)) setCalendarOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onOutside);
    };
  }, [calendarOpen]);

  useEffect(() => {
    if (!allReceiptsOpen && !selectedReceipt && !checklistOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (selectedReceipt) setSelectedReceipt(null);
        else if (allReceiptsOpen) setAllReceiptsOpen(false);
        else if (checklistOpen) setChecklistOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [allReceiptsOpen, selectedReceipt, checklistOpen]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetchAdminResults(token, session?.id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setResultsState({ loading: false, error: "", results: result.results ?? [] });
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setResultsState({ loading: false, error: failure.message || "Unavailable", results: [] });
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
  const teacherCount = staff.filter((person) => person.roles.includes("teacher")).length;

  const reportSections = useMemo(() => report.data?.sections ?? [], [report.data?.sections]);
  const presentToday = reportSections.reduce((sum, item) => sum + Number(item.present || 0), 0);
  const absentToday = reportSections.reduce((sum, item) => sum + Number(item.absent || 0), 0);
  const lateToday = reportSections.reduce((sum, item) => sum + Number(item.late || 0), 0);
  const unmarkedToday = reportSections.reduce((sum, item) => sum + Number(item.unmarked || 0), 0);
  const totalStudentsToday = presentToday + absentToday + lateToday + unmarkedToday;
  const attendancePctToday = totalStudentsToday ? Math.round((presentToday / totalStudentsToday) * 100) : 0;

  const attendanceRows = useMemo(() => {
    return reportSections.map((row, index) => {
      const p = Number(row.present || 0);
      const a = Number(row.absent || 0);
      const l = Number(row.late || 0);
      const u = Number(row.unmarked || 0);
      const enrolled = p + a + l + u;
      const marked = p + a + l;
      const isMarked = enrolled > 0 && u === 0;
      const label =
        [row.className ?? row.class, row.sectionName ?? row.section].filter(Boolean).join(" · ") ||
        `Section ${row.sectionId ?? index + 1}`;
      return {
        id: row.sectionId ?? row.section_id ?? row.id ?? `sec-${index}`,
        label,
        present: p,
        marked,
        enrolled,
        isMarked,
        progressPct: enrolled > 0 ? Math.round((marked / enrolled) * 100) : 0,
      };
    });
  }, [reportSections]);

  const pendingSectionCount = attendanceRows.filter((r) => !r.isMarked).length;

  const filteredAttendanceRows = useMemo(() => {
    const q = attSearch.trim().toLowerCase();
    return attendanceRows.filter((row) => {
      if (attFilter === "marked" && !row.isMarked) return false;
      if (attFilter === "unmarked" && row.isMarked) return false;
      if (q && !row.label.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [attendanceRows, attFilter, attSearch]);

  const attTotalPages = Math.max(1, Math.ceil(filteredAttendanceRows.length / ATT_PAGE_SIZE));
  const safeAttPage = Math.min(attPage, attTotalPages);
  const attStart = (safeAttPage - 1) * ATT_PAGE_SIZE;
  const pagedAttendanceRows = filteredAttendanceRows.slice(attStart, attStart + ATT_PAGE_SIZE);

  const feeCollected = fees.data?.collected ?? 0;
  const feeOutstanding = fees.data?.outstanding ?? 0;
  const feeTarget = feeCollected + feeOutstanding;
  const feePct = feeTarget > 0 ? Math.min(100, Math.round((feeCollected / feeTarget) * 100)) : 0;
  const allPayments = useMemo(() => fees.data?.payments ?? [], [fees.data?.payments]);
  const filteredPayments = useMemo(() => {
    const q = allReceiptsSearch.trim().toLowerCase();
    if (!q) return allPayments;
    return allPayments.filter((p) =>
      `${p.receiptNumber || ""} ${p.studentName || ""} ${p.method || ""}`.toLowerCase().includes(q),
    );
  }, [allPayments, allReceiptsSearch]);

  const todayEvents = useMemo(
    () => (calendar.data?.events ?? []).filter((e) => e.event_date === today),
    [calendar.data, today],
  );

  const combinedActions = [...actions];
  const visibleOverviewTabs = overviewTabs.filter((tab) => canNavigate(tab.id));
  const visibleQuickDestinations = quickDestinations.filter((item) =>
    item.action === "all-receipts" ? true : canNavigate(item.destination.page),
  );

  const activeDate = selectedDate ?? (today ? new Date(`${today}T00:00:00`) : new Date());
  const formattedToday = Number.isNaN(activeDate.getTime())
    ? schoolDateLabel(today)
    : new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(
        activeDate,
      );

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (operations) {
    return (
      <div className="space-y-4">
        <PageHeader
          variant="banner"
          title="School operations"
          context={[schoolName, schoolDateLabel(today), session?.name, session ? `${sections.length} sections` : ""]
            .filter(Boolean)
            .join(" · ")}
          actions={
            <>
              {canNavigate("users") && (
                <Button variant="outline" onClick={() => onNavigate({ page: "users" })}>
                  Users &amp; access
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
            current="operations"
            onSelect={(page) => onNavigate({ page })}
          />
        )}
        <WorkspaceColumns
          label="Action queue and upcoming events"
          detail={
            <>
              <ActionQueue actions={combinedActions} onNavigate={onNavigate} />
              <UpcomingEvents events={events} />
            </>
          }
        >
          <WholeSchoolAnalytics report={report} resultsState={resultsState} session={session} />
          <ScheduleTimeline schoolDate={today} token={token} session={session} />
          <FeeCollections fees={fees} session={session} onNavigate={onNavigate} canNavigate={canNavigate} />
        </WorkspaceColumns>
      </div>
    );
  }

  return (
    <div className="space-y-[18px]">
      {/* 1. TOP HERO ROW */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
        <section
          aria-label="School overview header"
          className="relative flex min-h-[164px] items-center justify-end overflow-hidden rounded-2xl border border-[#DCE8F8] bg-gradient-to-r from-[#EBF3FE] via-[#E2EEFD] to-[#D6EAFF] text-[#08254F] shadow-[0_6px_20px_rgba(11,99,246,0.08)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 hidden w-[56%] overflow-hidden sm:block"
          >
            <img
              src={campusBanner}
              alt=""
              className="h-full w-full object-cover object-left opacity-95"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#E2EEFD]/40 via-55% to-[#E2EEFD]" />
          </div>

          <GraduationCap
            size={128}
            strokeWidth={1.2}
            aria-hidden="true"
            className="pointer-events-none absolute -right-5 -bottom-6 text-[#0B63F6]/[0.06]"
          />

          <div className="relative z-10 flex max-w-[560px] flex-col items-start gap-3 px-6 py-6 text-left sm:items-end sm:pr-8 sm:text-right">
            <div>
              <h1 className="text-[1.65rem] leading-[1.14] font-extrabold tracking-[-0.025em] text-[#08254F] sm:text-[2.1rem]">
                School <span className="text-[#0B63F6]">overview</span>
              </h1>
              <p className="mt-1.5 text-[0.92rem] font-medium text-[#355073] tabular-nums">
                {[
                  schoolName,
                  `${sections.length} sections`,
                  `${data.classes.length} classes`,
                  `${totalSeats.toLocaleString("en-IN")} planned seats`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>

            <span className="h-1 w-20 rounded-full bg-gradient-to-r from-[#F59E0B] to-[#FCD34D]" aria-hidden="true" />

            <div className="flex flex-wrap items-center justify-start gap-2.5 pt-0.5 sm:justify-end">
              {canNavigate("users") && (
                <button
                  type="button"
                  onClick={() => onNavigate({ page: "users" })}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#123A78] px-4 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-px hover:bg-[#0B2959]"
                >
                  <Shield size={14} aria-hidden="true" />
                  Users &amp; access
                </button>
              )}
              {canNavigate("audit") && (
                <button
                  type="button"
                  onClick={() => onNavigate({ page: "audit" })}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#0FA968] px-4 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-px hover:bg-[#0B8753]"
                >
                  <FileText size={14} aria-hidden="true" />
                  Audit history
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right Companion Card */}
        <div ref={calendarRef} className="relative">
          <aside className="relative flex h-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white p-5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -bottom-8 size-28 rounded-full bg-gradient-to-br from-[#0B63F6]/12 via-[#F59E0B]/10 to-transparent blur-xl"
            />
            <button
              type="button"
              aria-expanded={calendarOpen}
              aria-label="Open calendar"
              onClick={() => setCalendarOpen((open) => !open)}
              className="relative z-10 -m-1.5 flex w-[calc(100%+0.75rem)] items-center gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-[#F4F8FF] focus-visible:outline-2 focus-visible:outline-[#0B63F6]"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#EEF4FF] text-[#0B63F6]">
                <Clock size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-bold tracking-[0.05em] uppercase text-[#64748B]">Today</span>
                <span className="block truncate text-[0.875rem] font-extrabold text-[#08254F] tabular-nums">
                  {formattedToday}
                </span>
              </span>
            </button>

            <div className="relative z-10 border-t border-[#EEF2F6] pt-3.5">
              <p className="text-[0.875rem] leading-[1.45] font-semibold text-[#08254F] italic">
                “Education is the key to a brighter future.”
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="h-1 w-16 rounded-full bg-gradient-to-r from-[#F59E0B] to-[#FCD34D]" aria-hidden="true" />
                {session?.name && (
                  <span className="rounded-full bg-[#EEF4FF] px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap text-[#0B63F6] tabular-nums">
                    {session.name}
                  </span>
                )}
              </div>
            </div>
          </aside>

          {calendarOpen && (
            <div className="absolute top-[calc(100%+0.5rem)] right-0 z-40 rounded-2xl border border-[#DCE8F8] bg-white p-2 shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]">
              <Calendar
                mode="single"
                selected={activeDate}
                defaultMonth={activeDate}
                onSelect={(day) => {
                  if (day) setSelectedDate(day);
                  setCalendarOpen(false);
                }}
                className="bg-white"
              />
            </div>
          )}
        </div>
      </div>

      {visibleOverviewTabs.length > 1 && (
        <ModuleNavigation
          label="Overview modes"
          items={visibleOverviewTabs}
          current="overview"
          onSelect={(page) => onNavigate({ page })}
        />
      )}

      {/* 2. FOUR VIBRANT GRADIENT KPI CARDS */}
      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <GradientKpiCard
          title={session?.name ? `Session · ${session.name}` : "Active Sections"}
          value={sections.length.toLocaleString("en-IN")}
          subtitle={`${data.classes.length} classes · ${totalSeats.toLocaleString("en-IN")} planned seats`}
          icon={GraduationCap}
          watermark={Users}
          gradient="bg-gradient-to-br from-[#0B63F6] via-[#1372F2] to-[#2594F5]"
          onClick={() => setChecklistOpen(true)}
        />
        <GradientKpiCard
          title="Attendance Today"
          value={report.data ? `${attendancePctToday}%` : "—"}
          subtitle={
            report.error
              ? report.error
              : report.data
                ? `${presentToday} present · ${unmarkedToday} unmarked across ${reportSections.length} sections`
                : "Awaiting register data"
          }
          icon={CalendarCheck}
          watermark={UserCheck}
          gradient="bg-gradient-to-br from-[#0FA968] via-[#11B36F] to-[#22C581]"
          onClick={() => scrollToSection("secAttendance")}
        />
        <GradientKpiCard
          title="Active Staff & Rooms"
          value={staff.length.toLocaleString("en-IN")}
          subtitle={`${teacherCount} teachers · ${data.rooms.length} rooms configured`}
          icon={Users}
          watermark={BookOpen}
          gradient="bg-gradient-to-br from-[#6C3CE9] via-[#7E43EE] to-[#9F5AF9]"
          onClick={canNavigate("rooms") ? () => onNavigate({ page: "rooms" }) : canNavigate("staff") ? () => onNavigate({ page: "staff" }) : undefined}
        />
        <GradientKpiCard
          title="Pending Actions"
          value={combinedActions.length.toLocaleString("en-IN")}
          subtitle={
            combinedActions.length === 0
              ? "All academic setup checks complete"
              : `${combinedActions.length} setup item(s) need attention`
          }
          icon={CalendarDays}
          watermark={Shield}
          gradient="bg-gradient-to-br from-[#F57C00] via-[#FB8C00] to-[#FFB300]"
          cta="View Details"
          onClick={() => setChecklistOpen(true)}
        />
      </section>

      {/* 3. MIDDLE 3-COLUMN ANALYTICS ROW */}
      <section aria-label="Analytics overview" className="grid items-stretch gap-4 lg:grid-cols-3">
        <AttendanceDonutCard
          report={report}
          present={presentToday}
          absent={absentToday}
          late={lateToday}
          unmarked={unmarkedToday}
          onViewDetails={() => scrollToSection("secAttendance")}
        />
        <ResultsOverviewCard
          resultsState={resultsState}
          canOpen={canNavigate("exams")}
          onOpen={() => onNavigate({ page: "exams" })}
        />
        <TimelineNoticesCard
          entries={todayEvents}
          error={calendar.error}
          canOpenCalendar={canNavigate("operations")}
          onOpenCalendar={() => onNavigate({ page: "operations" })}
        />
      </section>

      {/* 4. MIDDLE 2-CARD ROW (7 / 5) */}
      <section aria-label="Quick access and fee snapshot" className="grid items-stretch gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#CBD5E1]/75 bg-white p-5 shadow-[0_4px_18px_rgba(15,35,66,0.045)] lg:col-span-7">
          <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
            <Sparkles size={17} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
            Quick Access
          </h2>
          {visibleQuickDestinations.length > 0 ? (
            <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {visibleQuickDestinations.map(({ id, label, icon: TileIcon, destination, action, bg, badge }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => (action === "all-receipts" ? setAllReceiptsOpen(true) : onNavigate(destination))}
                  className={cn(
                    "group flex flex-col items-center justify-center gap-2.5 rounded-2xl px-2.5 py-4 text-center transition-all duration-150 hover:-translate-y-0.5",
                    bg,
                  )}
                >
                  <span className={cn("grid size-10 place-items-center rounded-xl shadow-[0_2px_6px_rgba(15,35,66,0.1)]", badge)}>
                    <TileIcon size={19} aria-hidden="true" />
                  </span>
                  <span className="text-xs leading-tight font-bold text-[#0F2342]">{label}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-[#64748B]">No shortcuts available for this account.</p>
          )}
        </div>

        <div className="flex flex-col justify-between gap-3.5 rounded-2xl border border-[#E0E7FF] bg-gradient-to-br from-[#F3F5FF] via-[#EEF2FF] to-[#E6ECFF] p-5 shadow-[0_4px_18px_rgba(108,60,233,0.08)] lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
              <IndianRupee size={17} className="text-[#6C3CE9]" aria-hidden="true" />
              Session fee collections
            </h2>
            <button
              type="button"
              onClick={() => setAllReceiptsOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-[#CBD5F5] bg-white/92 px-3 py-1 text-[11.5px] font-bold whitespace-nowrap text-[#0B63F6] hover:bg-white"
            >
              All receipts <ArrowRight size={12} aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl bg-[#E6F8F0] px-3 py-2.5">
              <p className="text-[10.5px] font-bold tracking-[0.04em] uppercase text-[#0B8753]">Collected</p>
              <p className="mt-0.5 text-[0.95rem] font-extrabold text-[#0F2342] tabular-nums">
                {fees.data ? currencyWhole.format(feeCollected / 100) : "—"}
              </p>
            </div>
            <div className="rounded-xl bg-[#E8F1FF] px-3 py-2.5">
              <p className="text-[10.5px] font-bold tracking-[0.04em] uppercase text-[#0B63F6]">Target</p>
              <p className="mt-0.5 text-[0.95rem] font-extrabold text-[#0F2342] tabular-nums">
                {fees.data ? currencyWhole.format(feeTarget / 100) : "—"}
              </p>
            </div>
            <div className="rounded-xl bg-[#FFF7E6] px-3 py-2.5">
              <p className="text-[10.5px] font-bold tracking-[0.04em] uppercase text-[#D97706]">Outstanding</p>
              <p className="mt-0.5 text-[0.95rem] font-extrabold text-[#0F2342] tabular-nums">
                {fees.data ? currencyWhole.format(feeOutstanding / 100) : "—"}
              </p>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#526682] tabular-nums">
              <span>Session collection progress</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11.5px] font-extrabold text-[#0B63F6]">
                {feePct}%
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-white/85" aria-label="Session collection progress">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0B63F6] to-[#0FA968] transition-all duration-300"
                style={{ width: `${feePct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#C7D2FE]/70 pt-2.5 text-[11.5px] tabular-nums">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-0.5 font-bold whitespace-nowrap text-[#355073]">
              {presentToday} present · {unmarkedToday} unmarked
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DC2626]/20 bg-[#FEF2F2] px-2.5 py-0.5 font-bold whitespace-nowrap text-[#DC2626]">
              {absentToday} absent
            </span>
          </div>
        </div>
      </section>

      {/* 5. BALANCED ASYMMETRIC OPERATIONS GRID */}
      <section aria-label="Operations workspace" className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.38fr)_minmax(0,1fr)]">
        {/* LEFT COLUMN */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* Whole-school attendance */}
          <article id="secAttendance" className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#08254F]">Whole-school attendance</h2>
                <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                  {pendingSectionCount > 0
                    ? `${pendingSectionCount} section(s) have not submitted attendance yet (${unmarkedToday} unmarked students).`
                    : report.data
                      ? "All active sections have submitted attendance today."
                      : "Section-by-section daily attendance submission status."}
                </p>
              </div>
              {canNavigate("attendance-reports") && (
                <button
                  type="button"
                  onClick={() => onNavigate({ page: "attendance-reports" })}
                  className="inline-flex h-8 items-center justify-center rounded-full bg-[#0B63F6] px-3.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-colors hover:bg-[#0850CA]"
                >
                  Open register
                </button>
              )}
            </header>

            <div className="p-4 sm:px-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <div className="relative min-w-[180px] max-w-[250px] flex-1">
                    <Search
                      size={13}
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]"
                    />
                    <input
                      type="search"
                      value={attSearch}
                      onChange={(e) => {
                        setAttSearch(e.target.value);
                        setAttPage(1);
                      }}
                      placeholder="Filter class or section…"
                      aria-label="Filter class or section"
                      className="h-8.5 w-full rounded-full border border-[#DCE5F0] bg-white pr-3 pl-8 text-xs text-[#0F2342] placeholder:text-[#94A3B8] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                    />
                  </div>
                  <div role="tablist" aria-label="Attendance status filter" className="inline-flex rounded-full border border-[#EEF2F6] bg-[#F1F5F9] p-[3px]">
                    {[
                      { id: "all", label: "All" },
                      { id: "unmarked", label: "Unmarked" },
                      { id: "marked", label: "Marked" },
                    ].map(({ id, label }) => {
                      const active = attFilter === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            setAttFilter(id);
                            setAttPage(1);
                          }}
                          className={cn(
                            "h-6.5 rounded-full px-2.5 text-[11.5px] font-semibold transition-all",
                            active ? "bg-white text-[#08254F] shadow-[0_1px_2px_rgba(15,35,66,0.08)]" : "text-[#64748B] hover:text-[#08254F]",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <span className="rounded-full bg-[#FFF7E6] px-3 py-1 text-[11.5px] font-bold whitespace-nowrap text-[#D97706] tabular-nums">
                  {pendingSectionCount} pending
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#DCE5F0]">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="bg-[#F4F7FB] text-[11px] font-bold tracking-[0.04em] uppercase text-[#64748B]">
                      <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 whitespace-nowrap">Class &amp; section</th>
                      <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 whitespace-nowrap">Progress</th>
                      <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 text-right whitespace-nowrap">Enrolled</th>
                      <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 whitespace-nowrap">Status</th>
                      <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {report.error ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-xs text-destructive">
                          {report.error}
                        </td>
                      </tr>
                    ) : !report.data ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-xs text-[#64748B]">
                          Loading section attendance…
                        </td>
                      </tr>
                    ) : pagedAttendanceRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-xs text-[#64748B]">
                          No matching sections found.
                        </td>
                      </tr>
                    ) : (
                      pagedAttendanceRows.map((row) => (
                        <tr key={row.id}>
                          <td className="px-3.5 py-2.5 font-semibold whitespace-nowrap text-[#0F2342]">{row.label}</td>
                          <td className="px-3.5 py-2.5">
                            <div className="h-1.5 w-[86px] overflow-hidden rounded-full bg-[#E2E8F0]">
                              <div
                                className="h-full rounded-full bg-[#0FA968] transition-all"
                                style={{ width: `${row.progressPct}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-bold text-[#0B63F6] tabular-nums">{row.enrolled}</td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-bold whitespace-nowrap",
                                row.isMarked ? "bg-[#E6F8F0] text-[#0B8753]" : "bg-[#FFF7E6] text-[#D97706]",
                              )}
                            >
                              {row.isMarked ? "Marked" : "Unmarked"}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            {canNavigate("attendance-reports") ? (
                              <button
                                type="button"
                                onClick={() => onNavigate({ page: "attendance-reports" })}
                                className={cn(
                                  "rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors",
                                  row.isMarked
                                    ? "border-[#DCE5F0] bg-white text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F2342]"
                                    : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:border-[#0FA968] hover:bg-[#0FA968] hover:text-white",
                                )}
                              >
                                {row.isMarked ? "View" : "Open"}
                              </button>
                            ) : (
                              <span className="text-[11px] text-[#94A3B8]">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#64748B] tabular-nums">
                <span>
                  {filteredAttendanceRows.length > 0
                    ? `Showing ${attStart + 1}–${Math.min(attStart + pagedAttendanceRows.length, filteredAttendanceRows.length)} of ${filteredAttendanceRows.length}`
                    : "0 results"}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeAttPage <= 1}
                    onClick={() => setAttPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-[#DCE5F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#355073] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ChevronLeft size={13} /> Prev
                  </button>
                  <span className="inline-flex h-7 items-center rounded-full bg-[#0B63F6] px-3 text-[11.5px] font-bold text-white">
                    {safeAttPage} / {attTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeAttPage >= attTotalPages}
                    onClick={() => setAttPage((p) => Math.min(attTotalPages, p + 1))}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-[#DCE5F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#355073] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Next <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            </div>
          </article>

          {/* Recent fee collections */}
          <article className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#08254F]">Recent fee collections</h2>
                <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                  {fees.data
                    ? `${currency.format(feeCollected / 100)} collected · ${currency.format(feeOutstanding / 100)} outstanding`
                    : "Confirmed payments recorded for this academic session."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllReceiptsOpen(true)}
                className="inline-flex h-8 items-center justify-center rounded-full bg-[#6C3CE9] px-3.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-colors hover:bg-[#5B2ED6]"
              >
                All receipts
              </button>
            </header>

            <div className="p-4 sm:px-5">
              {!session ? (
                <p className="py-6 text-center text-xs text-[#64748B]">Select an academic session to see collections.</p>
              ) : fees.isError ? (
                <div className="py-4">
                  <DataState kind="error" onRetry={() => fees.refetch()}>
                    Could not load fee collections.
                  </DataState>
                </div>
              ) : !fees.data ? (
                <p className="py-6 text-center text-xs text-[#64748B]">Loading collections…</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#DCE5F0]">
                  <table className="w-full border-collapse text-left text-[12.5px]">
                    <thead>
                      <tr className="bg-[#F4F7FB] text-[11px] font-bold tracking-[0.04em] uppercase text-[#64748B]">
                        <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 whitespace-nowrap">Receipt</th>
                        <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 whitespace-nowrap">Student</th>
                        <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 whitespace-nowrap">Method</th>
                        <th className="border-b border-[#DCE5F0] px-3.5 py-2.5 text-right whitespace-nowrap">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F6]">
                      {allPayments.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-xs text-[#64748B]">
                            No confirmed payments this session.
                          </td>
                        </tr>
                      ) : (
                        allPayments.slice(0, 5).map((payment) => (
                          <tr
                            key={payment.id}
                            onClick={() => setSelectedReceipt(payment)}
                            className="cursor-pointer transition-colors hover:bg-[#F8FAFD]"
                          >
                            <td className="px-3.5 py-2.5 font-mono text-xs font-semibold whitespace-nowrap text-[#0F2342]">
                              {payment.receiptNumber}
                            </td>
                            <td className="px-3.5 py-2.5 font-medium text-[#0F2342]">{payment.studentName ?? "—"}</td>
                            <td className="px-3.5 py-2.5">
                              <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[11.5px] font-bold whitespace-nowrap text-[#355073]">
                                {formatMethod(payment.method)}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-bold whitespace-nowrap text-[#0F2342] tabular-nums">
                              {currency.format(payment.amount / 100)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </article>
        </div>

        {/* RIGHT COLUMN */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* Academic setup checks */}
          <article id="secSetup" className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#08254F]">Academic setup checks</h2>
                <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                  {staffedCount} of {sections.length} sections have a section teacher assigned.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChecklistOpen(true)}
                className="inline-flex h-8 items-center justify-center rounded-full bg-[#F57C00] px-3.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-colors hover:bg-[#D96A00]"
              >
                Checklist
              </button>
            </header>

            <div className="p-4 sm:px-5">
              {combinedActions.length === 0 ? (
                <div className="flex items-center gap-3 rounded-xl border border-[#0FA968]/25 bg-[#E6F8F0] p-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#0FA968] text-white">
                    <CalendarCheck size={19} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-bold text-[#0B8753]">All setup checks complete</p>
                    <p className="mt-0.5 text-xs text-[#355073] tabular-nums">
                      Sections, teachers, and {data.rooms.length} rooms are configured{session?.name ? ` for ${session.name}` : ""}.
                    </p>
                  </div>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {combinedActions.slice(0, 4).map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#F59E0B]/30 bg-[#FFF7E6] p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold text-[#0F2342]">{item.title}</p>
                        <p className="truncate text-xs text-[#526682]">{item.detail}</p>
                      </div>
                      {canNavigate(item.destination?.page) && (
                        <button
                          type="button"
                          onClick={() => onNavigate(item.destination)}
                          className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#D97706] shadow-xs hover:bg-[#FFFBEB]"
                        >
                          {item.action}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>

          {/* Attendance & fee alerts */}
          <article className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#08254F]">Attendance &amp; fee alerts</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">Live daily attendance and session fee collection summary.</p>
              </div>
              <button
                type="button"
                onClick={() => scrollToSection("secAttendance")}
                className="inline-flex h-8 items-center justify-center rounded-full bg-[#08254F] px-3.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-colors hover:bg-[#123A78]"
              >
                View register
              </button>
            </header>

            <div className="flex flex-col gap-3 p-4 sm:px-5">
              <div className="flex items-start gap-3 rounded-xl border border-[#F59E0B]/30 bg-[#FFF7E6] p-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#F57C00] text-white">
                  <Users size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] font-bold text-[#0F2342]">Student attendance today</p>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap text-[#D97706] tabular-nums">
                      {unmarkedToday} unmarked · {absentToday} absent
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#526682] tabular-nums">
                    {presentToday} present · {pendingSectionCount} of {reportSections.length} sections awaiting attendance submission.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-[#0B63F6]/20 bg-[#E8F1FF] p-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#0B63F6] text-white">
                  <IndianRupee size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] font-bold text-[#0F2342]">Fee collection progress</p>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap text-[#0B63F6] tabular-nums">
                      {feePct}% collected
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#526682] tabular-nums">
                    {fees.data
                      ? `${currency.format(feeCollected / 100)} collected of ${currency.format(feeTarget / 100)} target · ${currency.format(feeOutstanding / 100)} outstanding.`
                      : "Fee summary will appear once session data loads."}
                  </p>
                </div>
              </div>
            </div>
          </article>

          {/* Academic calendar boundaries */}
          <article className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#08254F]">Academic calendar boundaries</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">Key term dates, holidays, and session milestones.</p>
              </div>
              {canNavigate("setup") && (
                <button
                  type="button"
                  onClick={() => onNavigate({ page: "setup", tab: "sessions" })}
                  className="inline-flex h-8 items-center justify-center rounded-full border border-[#DCE5F0] bg-white px-3.5 text-xs font-bold whitespace-nowrap text-[#08254F] transition-colors hover:bg-[#F8FAFC]"
                >
                  Manage dates
                </button>
              )}
            </header>

            <div className="p-4 sm:px-5">
              {events.length === 0 ? (
                <div className="flex items-center gap-3 rounded-xl border border-[#DCE5F0] bg-[#F8FAFC] p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#E8F1FF] text-[#0B63F6]">
                    <CalendarDays size={16} aria-hidden="true" />
                  </span>
                  <p className="text-[13px] font-semibold text-[#0F2342]">No upcoming academic session dates.</p>
                </div>
              ) : (
                <ul className="divide-y divide-[#EEF2F6]">
                  {events.map((event) => (
                    <li key={`${event.title}-${event.date}`} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="text-[13px] font-semibold text-[#0F2342]">{event.title}</p>
                        <p className="text-[11.5px] text-[#64748B] tabular-nums">
                          {event.day} {event.month} · Academic session
                        </p>
                      </div>
                      <span className="inline-flex items-center rounded-full bg-[#E8F1FF] px-2.5 py-0.5 text-[11.5px] font-bold text-[#0B63F6]">
                        Session
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        </div>
      </section>

      {/* MODALS */}
      <ModalShell
        open={allReceiptsOpen}
        title={`All fee collections (${filteredPayments.length})`}
        size="lg"
        onClose={() => setAllReceiptsOpen(false)}
      >
        <div className="border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
          <input
            type="search"
            value={allReceiptsSearch}
            onChange={(e) => setAllReceiptsSearch(e.target.value)}
            placeholder="Search by receipt number, student name, or method…"
            aria-label="Search receipts"
            className="h-9.5 w-full rounded-[10px] border border-[#DCE5F0] bg-white px-3 text-[13px] text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
          />
        </div>
        <div className="overflow-y-auto">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="bg-[#F4F7FB] text-[11px] font-bold tracking-[0.04em] uppercase text-[#64748B]">
                <th className="border-b border-[#DCE5F0] px-4 py-2.5 whitespace-nowrap">Receipt</th>
                <th className="border-b border-[#DCE5F0] px-4 py-2.5 whitespace-nowrap">Student</th>
                <th className="border-b border-[#DCE5F0] px-4 py-2.5 whitespace-nowrap">Method</th>
                <th className="border-b border-[#DCE5F0] px-4 py-2.5 text-right whitespace-nowrap">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-xs text-[#64748B]">
                    No matching receipts found.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((payment) => (
                  <tr
                    key={payment.id}
                    onClick={() => setSelectedReceipt(payment)}
                    className="cursor-pointer transition-colors hover:bg-[#F8FAFD]"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold whitespace-nowrap text-[#0F2342]">
                      {payment.receiptNumber}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#0F2342]">{payment.studentName ?? "—"}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[11.5px] font-bold text-[#355073]">
                        {formatMethod(payment.method)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold whitespace-nowrap text-[#0F2342] tabular-nums">
                      {currency.format(payment.amount / 100)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </ModalShell>

      <ModalShell
        open={Boolean(selectedReceipt)}
        title="Fee receipt"
        onClose={() => setSelectedReceipt(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setSelectedReceipt(null)}
              className="inline-flex h-8 items-center rounded-full border border-[#DCE5F0] bg-white px-3.5 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-8 items-center rounded-full bg-[#0B63F6] px-3.5 text-xs font-bold text-white hover:bg-[#0850CA]"
            >
              Print receipt
            </button>
          </>
        }
      >
        {selectedReceipt && (
          <div className="p-5">
            <div className="rounded-xl border border-[#DCE5F0] bg-white p-5">
              <div className="mb-3 flex items-start justify-between border-b border-[#DCE5F0] pb-3.5">
                <div>
                  <p className="text-base font-extrabold text-[#08254F]">{schoolName}</p>
                  <p className="text-xs text-[#64748B]">
                    Official Fee Receipt{session?.name ? ` · ${session.name}` : ""}
                  </p>
                </div>
                <span className="inline-flex items-center rounded-full bg-[#E6F8F0] px-2.5 py-0.5 text-[11.5px] font-bold text-[#0B8753]">
                  Paid
                </span>
              </div>
              <div className="divide-y divide-[#EEF2F6] text-[13px]">
                <div className="flex justify-between py-2.5">
                  <span className="text-[#64748B]">Receipt Number</span>
                  <strong className="font-mono text-[#0F2342]">{selectedReceipt.receiptNumber}</strong>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#64748B]">Student Name</span>
                  <strong className="text-[#0F2342]">{selectedReceipt.studentName ?? "—"}</strong>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#64748B]">Payment Method</span>
                  <strong className="text-[#0F2342]">{formatMethod(selectedReceipt.method)}</strong>
                </div>
                <div className="flex justify-between pt-3 text-[15px]">
                  <strong className="text-[#08254F]">Total Paid</strong>
                  <strong className="text-[#0B8753] tabular-nums">{currency.format(selectedReceipt.amount / 100)}</strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      <ModalShell
        open={checklistOpen}
        title="Academic setup checklist"
        onClose={() => setChecklistOpen(false)}
        footer={
          <button
            type="button"
            onClick={() => setChecklistOpen(false)}
            className="inline-flex h-8 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]"
          >
            Done
          </button>
        }
      >
        <div className="flex flex-col gap-2.5 p-5">
          {[
            {
              done: sections.length > 0 && staffedCount === sections.length,
              label: `${staffedCount}/${sections.length} section teachers assigned`,
            },
            {
              done: data.rooms.length > 0,
              label: `${data.rooms.length} rooms configured`,
            },
            {
              done: data.classes.length > 0,
              label: `${data.classes.length} classes mapped`,
            },
            {
              done: Boolean(session?.name),
              label: session?.name ? `Active session ${session.name}` : "No active session selected",
            },
          ].map((item) => (
            <div
              key={item.label}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-3.5 py-3",
                item.done ? "border-[#0FA968]/25 bg-[#E6F8F0]" : "border-[#F59E0B]/30 bg-[#FFF7E6]",
              )}
            >
              <span
                className={cn(
                  "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                  item.done ? "bg-white text-[#0B8753]" : "bg-white text-[#D97706]",
                )}
              >
                {item.done ? "Complete" : "Pending"}
              </span>
              <span className="text-[13px] font-semibold text-[#0F2342] tabular-nums">{item.label}</span>
            </div>
          ))}
        </div>
      </ModalShell>
    </div>
  );
}
