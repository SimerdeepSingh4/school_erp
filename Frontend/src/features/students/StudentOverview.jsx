import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Bell, BookOpen, CalendarDays, CalendarOff, ClipboardList, RefreshCw } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { fetchStudentTimetable } from "@/api/timetable.api.js";
import { fetchStudentPublications } from "@/api/academics.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";
import { AnnouncementMarquee } from "@/features/operations/AnnouncementMarquee.jsx";

const schoolDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
const schoolTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const displayDate = (date, options = { day: "numeric", month: "short" }) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

function Feed({ query, label, children }) {
  if (query.isError) return <DataState kind="error" onRetry={() => query.refetch()}>Couldn’t load {label}.</DataState>;
  if (query.isPending) return <DataState kind="loading">Loading {label}…</DataState>;
  return children;
}

function Schedule({ query, today, time, open }) {
  const [selection, setSelection] = useState(null);
  const first = new Date(today + "T12:00:00Z");
  const current = (first.getUTCDay() + 6) % 7;
  const selected = selection ?? current;
  const dates = Array.from({ length: 7 }, (_, index) =>
    new Date(first.getTime() + (index - current) * 86400000).toISOString().slice(0, 10));
  const { periods = [], entries = [], holidayRanges = [] } = query.data ?? {};
  const isHoliday = (date) => holidayRanges.some((holiday) => holiday.eventDate <= date && (holiday.endDate ? holiday.endDate >= date : holiday.eventDate === date));
  const rows = [...periods].sort((a, b) => a.sortOrder - b.sortOrder).map(period => ({
    ...period,
    entry: isHoliday(dates[selected]) ? null : entries.find(item => item.periodId === period.id && Number(item.dayOfWeek) === selected + 1),
    pause: /break|lunch|recess/i.test(period.name),
  }));
  const hasClasses = rows.some(row => row.entry);
  const next = selected === current && rows.find(row => row.entry && row.startsAt.slice(0, 5) > time);
  const selectedIsHoliday = isHoliday(dates[selected]);
  const scheduleTitle = selected === current
    ? `Today’s schedule · ${displayDate(dates[selected], { weekday: "long" })}`
    : `Class schedule · ${displayDate(dates[selected], { weekday: "long" })}`;

  return <Panel title={scheduleTitle} description="Your published periods and substitutions for today" action={open("timetable", "View week")}>
    <div className="grid grid-cols-7 gap-1 border-b border-border p-3" role="group" aria-label="This week">
      {dates.map((date, index) => <button key={date} type="button" aria-pressed={selected === index}
        aria-current={date === today ? "date" : undefined} onClick={() => setSelection(index)}
        className={`rounded-lg py-2 text-xs focus-visible:outline-2 focus-visible:outline-ring ${selected === index ? "bg-[#057878] text-white shadow-2xs" : index === current ? "bg-accent text-primary" : "hover:bg-muted"}`}>
        {displayDate(date, { weekday: "short" })}
        <span className="block text-lg font-bold tabular-nums">{Number(date.slice(-2))}</span>
      </button>)}
    </div>
    <Feed query={query} label="your timetable">
      {selectedIsHoliday ? (
        <div className="mx-5 my-5 rounded-xl border border-warning/50 bg-warning-surface px-5 py-7 text-center">
          <CalendarOff size={30} className="mx-auto text-warning" aria-hidden="true" />
          <p className="mt-3 text-lg font-bold text-warning">School holiday</p>
          <p className="mt-1 text-sm text-muted-foreground">No timetable or teaching periods are scheduled today.</p>
        </div>
      ) : !hasClasses ? <DataState>No classes scheduled for {displayDate(dates[selected], { weekday: "long" })}.</DataState> :
        <ol className="divide-y divide-border">
          {rows.map(row => {
            const live = selected === current && row.startsAt.slice(0, 5) <= time && time < row.endsAt.slice(0, 5);
            return <li key={row.id} className={`flex items-center gap-3 px-4 py-3 sm:px-5 ${live ? "bg-accent" : row.pause ? "bg-warm" : ""}`}>
              <div className="grid shrink-0 text-sm font-semibold tabular-nums">{row.startsAt.slice(0, 5)}
                <span className="text-xs font-normal text-muted-foreground">{row.endsAt.slice(0, 5)}</span>
              </div>
              <div className={`min-w-0 flex-1 border-l-[3px] pl-3 ${row.entry ? "border-primary" : "border-border"}`}>
                <p className="font-semibold">{row.entry?.subjectName || (row.pause ? row.name : "Free period")}</p>
                <p className="text-xs text-muted-foreground">{[!row.pause && row.name, row.entry?.teacherName, row.entry?.roomName].filter(Boolean).join(" · ")}</p>
              </div>
              {live ? <StatusPill tone="success">Now</StatusPill> : next === row && <StatusPill tone="info">Up next</StatusPill>}
            </li>;
          })}
        </ol>}
    </Feed>
  </Panel>;
}

function Updates({ query, today, open, notices = false }) {
  const items = query.data?.items ?? [];
  const visible = notices
    ? items.filter(item => item.type === "notice").sort((a, b) => b.publicationDate.localeCompare(a.publicationDate))
    : items.filter(item => ["assignment", "homework"].includes(item.type) && item.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const Icon = notices ? Bell : ClipboardList;
  return <Panel title={<span className="flex items-center gap-2"><Icon size={17} aria-hidden="true" />{notices ? "Latest notices" : "Due soon"}</span>}
    action={open(notices ? "notices" : "academic-content", "View all")}>
    <Feed query={query} label={notices ? "notices" : "homework"}>
      {!visible.length ? <DataState>{notices ? "No notices published yet." : "No upcoming homework deadlines."}</DataState> :
        <div className="divide-y divide-border">{visible.slice(0, 4).map(item =>
          <details key={item.id} className="px-5 py-3">
            <summary className="cursor-pointer text-primary">
              <span className="font-semibold text-foreground">{item.title}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {notices ? displayDate(item.publicationDate) : item.dueDate === today ? <StatusPill tone="warning">Due today</StatusPill> : "Due " + displayDate(item.dueDate)}
                {item.audienceLabel && " · " + item.audienceLabel}
              </span>
            </summary>
            <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{item.body}</p>
          </details>)}</div>}
    </Feed>
  </Panel>;
}

function LatestReleasedResult({ query, open }) {
  const result = query.data?.results?.[0];
  const marks = result?.marks ?? [];
  const totalObtained = marks.reduce((sum, mark) => sum + (mark.isAbsent ? 0 : Number(mark.marksObtained ?? 0)), 0);
  const totalMaximum = marks.reduce((sum, mark) => sum + Number(mark.maximumMarks ?? 100), 0);
  const grades = marks.filter((mark) => mark.grade).slice(0, 3);

  return <Panel title="Latest released result" action={open("results", "View all results")}>
    {query.isError ? (
      <DataState kind="error" onRetry={() => query.refetch()}>Couldn’t load your latest result.</DataState>
    ) : query.isPending ? (
      <DataState kind="loading">Loading your latest result…</DataState>
    ) : !result ? (
      <DataState>No released results yet.</DataState>
    ) : (
      <div className="space-y-2 px-5 py-3">
        <div>
          <p className="font-semibold">{result.title || result.name || "Examination result"}</p>
          <p className="text-xs text-muted-foreground">
            {[result.sessionName, result.resultDate && displayDate(result.resultDate)].filter(Boolean).join(" · ")}
          </p>
        </div>
        {totalMaximum > 0 ? (
          <p className="text-sm font-semibold tabular-nums">
            {((totalObtained / totalMaximum) * 100).toFixed(1)}%
            <span className="ml-2 text-xs font-normal text-muted-foreground">{totalObtained} / {totalMaximum}</span>
          </p>
        ) : grades.length > 0 ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Latest subject grades">
            {grades.map((mark) => <StatusPill key={mark.id} tone="info">{mark.subjectName}: {mark.grade}</StatusPill>)}
            {marks.filter((mark) => mark.grade).length > grades.length && (
              <span className="self-center text-xs text-muted-foreground">and {marks.filter((mark) => mark.grade).length - grades.length} more</span>
            )}
          </div>
        ) : <p className="text-xs text-muted-foreground">Released</p>}
      </div>
    )}
  </Panel>;
}

export function StudentOverview({ token, user, dashboard, onRefresh, onNavigate }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const today = schoolDate.format(now);
  const options = { gcTime: 0, retry: false, refetchOnWindowFocus: "always" };
  const profile = useQuery({
    ...options, queryKey: ["student-dashboard", token, today], enabled: !dashboard,
    queryFn: ({ signal }) => apiRequest("/api/v1/student/dashboard", { token, signal }),
  });
  const schedule = useQuery({
    ...options, queryKey: ["student-week", token, today],
    queryFn: ({ signal }) => fetchStudentTimetable(token, signal),
  });
  const publications = useQuery({
    ...options, queryKey: ["student-updates", token, today],
    queryFn: ({ signal }) => fetchStudentPublications(token, undefined, signal),
  });
  const results = useQuery({
    ...options, queryKey: ["student-latest-released-result", token],
    queryFn: ({ signal }) => apiRequest("/api/v1/student/results", { token, signal }),
  });
  const records = dashboard ?? (profile.isSuccess ? profile.data : null);
  const student = records?.student ?? user;
  const marks = records?.attendance ?? [];
  const present = marks.filter(day => day.mark === "present").length;
  const absent = marks.filter(day => day.mark === "absent").length;
  const total = present + absent;
  const percentage = total ? Math.round(present * 100 / total) : null;
  const context = [student.school, [student.class, student.section].filter(Boolean).join(" "), student.session,
    student.admissionNumber && "Admission no. " + student.admissionNumber].filter(Boolean);
  const open = (page, label) => <Button variant="ghost" size="sm" className="min-h-11 text-primary sm:min-h-8"
    onClick={() => onNavigate({ page })}>{label}<ArrowUpRight size={15} aria-hidden="true" /></Button>;

  return <div className="mx-auto max-w-7xl space-y-4 text-sm [overflow-wrap:anywhere]">
    <AnnouncementMarquee token={token} onNavigate={onNavigate} />
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="mb-1 flex items-center gap-2 font-semibold text-primary"><CalendarDays size={16} aria-hidden="true" />
          {displayDate(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        <h1 className="text-[1.75rem]/8 font-bold tracking-tight">Hello, {student.fullName}</h1>
        {context.length > 0 && <p className="mt-1 text-muted-foreground">{context.join(" · ")}</p>}
      </div>
      <Button variant="outline" disabled={profile.isFetching || schedule.isFetching || publications.isFetching || results.isFetching}
        onClick={() => {
          if (onRefresh) onRefresh();
          else { profile.refetch(); schedule.refetch(); publications.refetch(); }
          results.refetch();
        }}>
        <RefreshCw size={15} aria-hidden="true" /> Refresh
      </Button>
    </header>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.45fr_1fr_1fr]">
      <section className="rounded-xl bg-rail p-5 text-rail-foreground">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">Recent attendance</h2>
          <Button size="sm" variant="ghost" className="text-lime hover:bg-rail-active hover:text-lime" onClick={() => onNavigate({ page: "portal-attendance" })}>
            History <ArrowUpRight size={15} aria-hidden="true" />
          </Button>
        </div>
        {!records ? <div className="mt-2 rounded-lg bg-card"><Feed query={profile} label="attendance" /></div> :
          <div className="mt-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <strong className="text-[2rem]/9 tabular-nums">{total ? percentage + "%" : "—"}</strong>
              <span>{total ? present + " present · " + absent + " absent" : "No marked days yet"}</span>
            </div>
            <div className="my-2 flex gap-1" aria-hidden="true">{[...marks].reverse().map((day, index) =>
              <span key={index} className={`h-2 flex-1 rounded-sm ${day.mark === "present" ? "bg-lime" : day.mark === "absent" ? "bg-destructive" : "border border-white/50"}`} />)}</div>
            {marks.length > 0 && <p className="text-xs">Last {marks.length} records · {marks.length - total} unmarked</p>}
          </div>}
      </section>
      {[
        { page: "academic-content", label: "Homework & notices", detail: "All class posts and assignments", icon: BookOpen },
        ...(dashboard ? [{ page: "materials", label: "Study materials", detail: "Syllabi and lesson notes", icon: BookOpen }] : []),
      ].map(({ page, label, detail, icon: Icon }) =>
        <button type="button" key={page} onClick={() => onNavigate({ page })}
          className="flex items-center gap-3 rounded-xl border border-border bg-muted p-4 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-ring lg:flex-col lg:items-start lg:justify-center">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-primary"><Icon size={20} aria-hidden="true" /></span>
          <span className="w-full"><span className="flex items-center justify-between gap-2 text-base font-bold">{label}<ArrowUpRight size={16} aria-hidden="true" /></span>
            <span className="text-muted-foreground">{detail}</span></span>
        </button>)}
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
      <Schedule key={today} query={schedule} today={today} time={schoolTime.format(now)} open={open} />
      <div className="grid min-w-0 gap-4">
        <Updates query={publications} today={today} open={open} />
        <Updates query={publications} today={today} open={open} notices />
        <LatestReleasedResult query={results} open={open} />
      </div>
    </div>
  </div>;
}

