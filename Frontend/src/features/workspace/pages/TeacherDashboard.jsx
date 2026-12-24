import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  MapPin,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";
import { AnnouncementMarquee } from "@/features/operations/AnnouncementMarquee.jsx";
import { fetchTeacherSubstitutions, fetchTeacherTimetable } from "@/api/timetable.api.js";
import { fetchClassTeacherFollowUps } from "@/api/classTeacher.api.js";
import { fetchTeacherResultTasks } from "@/api/assessment.api.js";
import { getSheets } from "@/api/exams.api.js";

function istNow() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "long",
    hour12: false,
  }).formatToParts(new Date());
  const pick = (type) => parts.find((p) => p.type === type)?.value || "";
  const iso = `${pick("year")}-${pick("month")}-${pick("day")}`;
  const time = `${pick("hour")}:${pick("minute")}`;
  const weekday = pick("weekday");
  const dayMap = { Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6, Sunday: 7 };
  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());
  const hour = Number(pick("hour")) || 9;
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return { iso, time, weekday, dayOfWeek: dayMap[weekday] || 1, dateLabel, greeting };
}

function formatShortDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function KpiCard({ icon: Icon, label, value, detail, tone = "default", onClick }) {
  const accent =
    tone === "primary"
      ? "border-l-4 border-l-primary"
      : tone === "success"
        ? "border-l-4 border-l-success"
        : tone === "warning"
          ? "border-l-4 border-l-warning"
          : "";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex min-h-28 w-full items-start gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-[0_1px_2px_rgba(25,39,34,0.04)] transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring ${accent}`}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        <span className="mt-1 block text-2xl font-bold tabular-nums">{value}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
    </button>
  );
}

export function TeacherDashboard({ token, user, assignments = [], session, onNavigate }) {
  const now = useMemo(() => istNow(), []);

  // Group ALL assignments by section without dropping additional subjects
  const sections = useMemo(() => {
    const map = new Map();
    for (const a of assignments) {
      if (session?.id && a.academicSessionId !== session.id) continue;
      if (!map.has(a.sectionId)) {
        map.set(a.sectionId, {
          sectionId: a.sectionId,
          className: a.className || "",
          sectionName: a.sectionName || "",
          isClassTeacher: false,
          subjects: [],
        });
      }
      const entry = map.get(a.sectionId);
      if (!a.subjectId) {
        entry.isClassTeacher = true;
      } else if (a.subjectName && !entry.subjects.includes(a.subjectName)) {
        entry.subjects.push(a.subjectName);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.className.localeCompare(b.className) || a.sectionName.localeCompare(b.sectionName),
    );
  }, [assignments, session]);

  const classTeacherCount = sections.filter((s) => s.isClassTeacher).length;

  const timetableQuery = useQuery({
    queryKey: ["teacher-dashboard-timetable", token, session?.id, now.iso],
    enabled: Boolean(token && session?.id),
    queryFn: ({ signal }) => fetchTeacherTimetable(token, session.id, now.iso, signal),
  });

  const substitutionsQuery = useQuery({
    queryKey: ["teacher-dashboard-substitutions", token, session?.id ?? "all"],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchTeacherSubstitutions(token, session?.id, signal),
    refetchOnWindowFocus: true,
  });

  const tasksQuery = useQuery({
    queryKey: ["teacher-dashboard-marks", token, session?.id],
    enabled: Boolean(token && session?.id),
    queryFn: ({ signal }) => fetchTeacherResultTasks(token, session.id, signal),
  });

  const examsQuery = useQuery({
    queryKey: ["teacher-dashboard-exams", token, session?.id],
    enabled: Boolean(token && session?.id),
    queryFn: ({ signal }) => getSheets(token, "teacher", session.id, signal),
  });

  const followUpsQuery = useQuery({
    queryKey: ["teacher-dashboard-follow-ups", token],
    enabled: Boolean(token && classTeacherCount > 0),
    queryFn: ({ signal }) => fetchClassTeacherFollowUps(token, signal),
  });

  const todaySubstitutions = useMemo(
    () =>
      (substitutionsQuery.data?.substitutions ?? [])
        .filter((s) => s.substitutionDate === now.iso && s.status !== "cancelled")
        .sort((a, b) => (a.startsAt || "").localeCompare(b.startsAt || "")),
    [substitutionsQuery.data, now.iso],
  );

  const todayPeriods = useMemo(() => {
    const entries = (timetableQuery.data?.entries ?? [])
      .filter((e) => Number(e.dayOfWeek) === now.dayOfWeek)
      .map((e) => ({
        id: `entry-${e.id}`,
        startsAt: e.startsAt || "",
        endsAt: e.endsAt || "",
        subjectName: e.subjectName || "Class",
        className: e.className || "",
        sectionName: e.sectionName || "",
        roomName: e.roomName || "",
        isSubstitution: false,
      }));
    const subs = todaySubstitutions.map((s) => ({
      id: `sub-${s.id}`,
      startsAt: s.startsAt || "",
      endsAt: s.endsAt || "",
      subjectName: s.subjectName || "Substitution",
      className: s.className || "",
      sectionName: s.sectionName || "",
      roomName: s.roomName || "",
      originalTeacherName: s.originalTeacherName || "",
      isSubstitution: true,
    }));
    return [...entries, ...subs].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }, [timetableQuery.data, todaySubstitutions, now.dayOfWeek]);

  const currentOrNextId = useMemo(() => {
    const active = todayPeriods.find((p) => p.startsAt <= now.time && p.endsAt > now.time);
    if (active) return active.id;
    const upcoming = todayPeriods.find((p) => p.startsAt > now.time);
    return upcoming?.id || null;
  }, [todayPeriods, now.time]);

  const openMarksTasks = useMemo(
    () => (tasksQuery.data?.tasks ?? []).filter((t) => t.status !== "submitted"),
    [tasksQuery.data],
  );

  const upcomingDuties = useMemo(() => {
    const items = [];
    for (const exam of examsQuery.data?.exams ?? []) {
      for (const row of exam.rows ?? []) {
        if (!row.date || row.date < now.iso) continue;
        if (row.subject === "Holiday" || row.subject === "Preparation leave") continue;
        items.push({ ...row, examName: exam.name });
      }
    }
    return items.sort(
      (a, b) =>
        (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")) ||
        (b.duty ? 1 : 0) - (a.duty ? 1 : 0),
    );
  }, [examsQuery.data, now.iso]);

  const invigilationCount = upcomingDuties.filter((d) => d.duty).length;

  const quickActions = [
    { label: "Mark attendance", icon: ClipboardCheck, page: "attendance" },
    ...(classTeacherCount > 0
      ? [
          { label: "My Class Students", icon: UsersRound, page: "class-students" },
          { label: "Student leave requests", icon: CalendarOff, page: "student-leaves" },
          { label: "Parent Communication", icon: Sparkles, page: "parent-communication" },
        ]
      : []),
    { label: "My Substitution Schedule", icon: CalendarDays, page: "teacher-substitutions" },
    { label: "My Salary Slips", icon: FileSpreadsheet, page: "my-salary-slips" },
    { label: "Results & marks entry", icon: FileSpreadsheet, page: "results" },
    { label: "Exam schedule & duties", icon: CalendarClock, page: "exams" },
    { label: "Assignments & homework", icon: BookOpen, page: "academic-content" },
    { label: "Leave requests", icon: CalendarOff, page: "leaves" },
    { label: "My attendance", icon: ShieldCheck, page: "my-attendance" },
  ];

  return (
    <div className="space-y-5">
      <AnnouncementMarquee token={token} onNavigate={onNavigate} />

      <section className="flex flex-wrap items-end justify-between gap-5 rounded-xl bg-rail px-5 py-6 text-rail-foreground sm:px-7">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-lime">
            <span>{session?.name || "Teaching workspace"}</span>
            <span className="opacity-50">·</span>
            <span>{now.dateLabel}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {now.greeting}, {user?.fullName || "Teacher"}
          </h1>
          <p className="text-sm text-rail-foreground/80">
            {todayPeriods.length
              ? `You have ${todayPeriods.length} period${todayPeriods.length === 1 ? "" : "s"} scheduled today`
              : "No teaching periods scheduled today"}
            {invigilationCount
              ? ` · ${invigilationCount} upcoming invigilation dut${invigilationCount === 1 ? "y" : "ies"}`
              : ""}
            {openMarksTasks.length
              ? ` · ${openMarksTasks.length} marks entry task${openMarksTasks.length === 1 ? "" : "s"} open`
              : ""}
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => onNavigate({ page: "attendance" })}>
            <ClipboardCheck size={15} /> Mark attendance
          </Button>
          <Button
            type="button"
            variant="outline"
            className="border-rail-foreground/30 bg-transparent text-rail-foreground hover:bg-rail-active hover:text-rail-foreground"
            onClick={() => onNavigate({ page: "timetable" })}
          >
            <CalendarDays size={15} /> Full timetable
          </Button>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={CalendarDays}
          label="Today’s periods"
          value={timetableQuery.isPending ? "…" : todayPeriods.length}
          detail={
            todayPeriods.some((p) => p.isSubstitution)
              ? `${todayPeriods.filter((p) => p.isSubstitution).length} substitution class(es)`
              : now.weekday
          }
          tone="primary"
          onClick={() => onNavigate({ page: "timetable" })}
        />
        <KpiCard
          icon={UsersRound}
          label="Assigned sections"
          value={sections.length}
          detail={classTeacherCount ? `Class Teacher for ${classTeacherCount}` : "Subject teacher"}
          onClick={() => onNavigate({ page: "teaching" })}
        />
        <KpiCard
          icon={FileSpreadsheet}
          label="Pending marks"
          value={tasksQuery.isPending ? "…" : openMarksTasks.length}
          detail={openMarksTasks.length ? "Result window open" : "All caught up"}
          tone={openMarksTasks.length ? "warning" : "success"}
          onClick={() => onNavigate({ page: "results" })}
        />
        <KpiCard
          icon={CalendarClock}
          label="Invigilation duties"
          value={examsQuery.isPending ? "…" : invigilationCount}
          detail={upcomingDuties.length ? `${upcomingDuties.length} upcoming exam items` : "No published duties"}
          tone={invigilationCount ? "primary" : "default"}
          onClick={() => onNavigate({ page: "exams" })}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-4">
        <Panel
          title={`Today’s schedule · ${now.weekday}`}
          description="Your published periods and substitutions for today"
          action={
            <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "timetable" })}>
              View week
            </Button>
          }
        >
          {timetableQuery.isError ? (
            <DataState kind="error" onRetry={timetableQuery.refetch}>Could not load today’s timetable.</DataState>
          ) : timetableQuery.isPending ? (
            <DataState kind="loading">Loading today’s periods…</DataState>
          ) : timetableQuery.data?.holiday ? (
            <div className="mx-4 my-4 rounded-xl border border-warning/40 bg-warning-surface p-5 text-center">
              <CalendarOff size={24} className="mx-auto text-warning" />
              <p className="mt-2 font-bold text-warning">School holiday</p>
              <p className="mt-1 text-sm text-muted-foreground">No timetable or teaching periods are scheduled today.</p>
            </div>
          ) : !todayPeriods.length ? (
            <DataState
              action={
                <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "timetable" })}>
                  Open timetable
                </Button>
              }
            >
              No classes scheduled for {now.weekday}.
            </DataState>
          ) : (
            <ol className="divide-y divide-border">
              {todayPeriods.map((period) => {
                const isNext = period.id === currentOrNextId;
                const isLive = period.startsAt <= now.time && period.endsAt > now.time;
                return (
                  <li
                    key={period.id}
                    className={`flex flex-wrap items-center gap-3 px-4 py-3 ${
                      isNext ? "border-l-4 border-l-primary bg-accent/25" : ""
                    }`}
                  >
                    <div className="w-28 shrink-0">
                      <p className="flex items-center gap-1 text-sm font-bold tabular-nums">
                        <Clock size={13} className="text-primary" aria-hidden="true" />
                        {period.startsAt}–{period.endsAt}
                      </p>
                      {isLive && (
                        <span className="text-[11px] font-semibold text-primary">Happening now</span>
                      )}
                      {!isLive && isNext && (
                        <span className="text-[11px] font-semibold text-primary">Up next</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{period.subjectName}</p>
                      <p className="text-xs text-muted-foreground">
                        {period.className} · {period.sectionName}
                        {period.roomName && (
                          <span className="ml-2 inline-flex items-center gap-0.5">
                            <MapPin size={11} aria-hidden="true" /> {period.roomName}
                          </span>
                        )}
                      </p>
                    </div>
                    {period.isSubstitution && <StatusPill tone="warning">Substitution</StatusPill>}
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <Panel
          title="Today’s substitution periods"
          description="Cover classes assigned to you today"
          action={
            <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "teacher-substitutions" })}>
              My Substitution Schedule
            </Button>
          }
        >
          {substitutionsQuery.isError ? (
            <DataState kind="error" onRetry={substitutionsQuery.refetch}>Could not load today’s substitutions.</DataState>
          ) : substitutionsQuery.isPending ? (
            <DataState kind="loading">Loading today’s substitutions…</DataState>
          ) : !todaySubstitutions.length ? (
            <DataState
              action={
                <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "teacher-substitutions" })}>
                  View upcoming schedule
                </Button>
              }
            >
              No substitution periods assigned to you for today.
            </DataState>
          ) : (
            <ol className="divide-y divide-border">
              {todaySubstitutions.map((sub) => (
                <li key={sub.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold tabular-nums">{sub.startsAt}–{sub.endsAt}</span>
                      {sub.periodNumber ? (
                        <span className="text-xs font-medium text-muted-foreground">Period {sub.periodNumber}</span>
                      ) : sub.periodName ? (
                        <span className="text-xs font-medium text-muted-foreground">{sub.periodName}</span>
                      ) : null}
                      <span className="text-sm font-semibold">{sub.subjectName || "Substitution"}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[sub.className, sub.sectionName].filter(Boolean).join(" · ")}
                      {sub.originalTeacherName && ` · Covering for ${sub.originalTeacherName}`}
                      {sub.roomName && ` · Room ${sub.roomName}`}
                    </p>
                    {sub.instructions && (
                      <p className="text-xs text-foreground">Instructions: {sub.instructions}</p>
                    )}
                  </div>
                  <StatusPill tone="success">Assigned</StatusPill>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        </div>

        <div className="space-y-4">
          {classTeacherCount > 0 && (
            <Panel
              title="Class Teacher follow-ups & PTM reminders"
              description="Pending follow-ups, parent messages, and upcoming PTMs"
              action={
                <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "parent-communication" })}>
                  Open communication
                </Button>
              }
            >
              {followUpsQuery.isPending ? (
                <DataState kind="loading">Loading reminders…</DataState>
              ) : followUpsQuery.isError ? (
                <DataState>No reminders available.</DataState>
              ) : (
                <div className="grid grid-cols-2 gap-2 p-4">
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: "class-students" })}
                    className="rounded-lg border border-border p-3 text-left hover:bg-muted/50"
                  >
                    <p className="text-xs text-muted-foreground">My Class Students</p>
                    <p className="text-lg font-bold">Quick-View</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: "parent-communication", tab: "messages" })}
                    className="rounded-lg border border-border p-3 text-left hover:bg-muted/50"
                  >
                    <p className="text-xs text-muted-foreground">Parent Messages</p>
                    <p className="text-lg font-bold tabular-nums">
                      {followUpsQuery.data?.summary?.parentMessageCount ?? 0}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: "parent-communication", tab: "follow-ups" })}
                    className="rounded-lg border border-border p-3 text-left hover:bg-muted/50"
                  >
                    <p className="text-xs text-muted-foreground">Pending / Overdue</p>
                    <p className="text-lg font-bold tabular-nums">
                      {(followUpsQuery.data?.summary?.pendingFollowUpCount ?? 0) +
                        (followUpsQuery.data?.summary?.overdueFollowUpCount ?? 0)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: "parent-communication", tab: "ptm" })}
                    className="rounded-lg border border-border p-3 text-left hover:bg-muted/50"
                  >
                    <p className="text-xs text-muted-foreground">Upcoming PTMs</p>
                    <p className="text-lg font-bold tabular-nums">
                      {followUpsQuery.data?.summary?.upcomingPtmCount ?? 0}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: "student-leaves" })}
                    className="col-span-2 rounded-lg border border-border p-3 text-left hover:bg-muted/50"
                  >
                    <p className="text-xs text-muted-foreground">Student Leave Requests (Pending)</p>
                    <p className="text-lg font-bold tabular-nums">
                      {followUpsQuery.data?.summary?.pendingStudentLeaveCount ?? 0}
                    </p>
                  </button>
                </div>
              )}
            </Panel>
          )}
          <section className="rounded-xl border border-border bg-warm p-4 shadow-[0_1px_2px_rgba(25,39,34,0.04)]">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
              <Sparkles size={14} className="text-primary" aria-hidden="true" /> Quick actions
            </h2>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
              {quickActions.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.page}>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: item.page })}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-transparent bg-card/70 px-3 py-2 text-left text-sm font-medium transition-colors hover:border-border hover:bg-card hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="flex items-center gap-2">
                        <Icon size={15} className="text-primary" aria-hidden="true" />
                        {item.label}
                      </span>
                      <ArrowRight size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <Panel
            title="Upcoming exam schedule & duties"
            action={
              <Button type="button" size="sm" variant="ghost" onClick={() => onNavigate({ page: "exams" })}>
                View all
              </Button>
            }
          >
            {examsQuery.isPending ? (
              <DataState kind="loading">Checking exam schedule…</DataState>
            ) : !upcomingDuties.length ? (
              <DataState>No upcoming exam papers or invigilation duties.</DataState>
            ) : (
              <ul className="divide-y divide-border">
                {upcomingDuties.slice(0, 4).map((item, idx) => (
                  <li key={idx} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {item.subject} <span className="font-normal text-muted-foreground">· {item.section}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatShortDate(item.date)}
                        {item.start ? ` · ${item.start}–${item.end}` : ""}
                        {item.room ? ` · ${item.room}` : ""}
                      </p>
                    </div>
                    {item.duty && <StatusPill tone="success">Duty</StatusPill>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel
        title="My classes & subjects"
        description={session?.name ? `Your active sections for ${session.name}` : "Choose an academic session to see your sections"}
        action={
          sections.length > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "teaching" })}>
              Open all classes
            </Button>
          )
        }
      >
        {!sections.length ? (
          <DataState>No class assignments are available for this session.</DataState>
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {sections.map((section) => (
              <article
                key={section.sectionId}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold">
                      {section.className} · {section.sectionName}
                    </h3>
                    {section.isClassTeacher && <StatusPill tone="success">Class Teacher</StatusPill>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {section.subjects.length ? (
                      section.subjects.map((sub) => (
                        <span
                          key={sub}
                          className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground"
                        >
                          {sub}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">Homeroom / section teacher</span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onNavigate({ page: "attendance", sectionId: section.sectionId })}
                  >
                    Attendance
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onNavigate({ page: "teaching" })}
                  >
                    Details
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
