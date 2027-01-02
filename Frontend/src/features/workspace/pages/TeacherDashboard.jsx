import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  MapPin,
  MessageSquare,
  Search,
  Shield,
  Sparkles,
  UsersRound,
  X,
} from "lucide-react";
import campusBanner from "@/assets/campus-banner.jpg";
import aiBotImage from "@/assets/ai-assistant-bot.jpg";
import { AIChatPanel } from "@/components/ai/AIChatPanel.jsx";
import { Button } from "@/components/ui/button.jsx";
import { Calendar } from "@/components/ui/calendar.jsx";
import { DataState } from "@/components/ui/workspace.jsx";
import { AnnouncementMarquee } from "@/features/operations/AnnouncementMarquee.jsx";
import { fetchTeacherSubstitutions, fetchTeacherTimetable } from "@/api/timetable.api.js";
import { fetchClassTeacherFollowUps } from "@/api/classTeacher.api.js";
import { fetchTeacherResultTasks } from "@/api/assessment.api.js";
import { getSheets } from "@/api/exams.api.js";
import { cn } from "@/lib/utils.js";

const CLS_PAGE_SIZE = 9;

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
  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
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
  return d.toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function GradientKpiCard({ title, value, subtitle, icon: Icon, watermark: WatermarkIcon, gradient, cta, ctaColor, onClick }) {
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
        <span className="min-w-0 flex-1 truncate text-[0.74rem] font-medium text-white/92 tabular-nums">{subtitle}</span>
        {cta && (
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold shadow-xs transition-transform group-hover:translate-x-0.5"
            style={{ color: ctaColor || "#0B63F6" }}
          >
            {cta} <ArrowRight size={11} aria-hidden="true" />
          </span>
        )}
      </div>
    </Tag>
  );
}

export function TeacherDashboard({ token, user, assignments = [], session, onNavigate }) {
  const now = useMemo(() => istNow(), []);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [classSearch, setClassSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [classPage, setClassPage] = useState(1);
  const [showAllClasses, setShowAllClasses] = useState(false);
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
    if (!aiDrawerOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setAiDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aiDrawerOpen]);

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
  const subjectOnlyCount = Math.max(0, sections.length - classTeacherCount);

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
        sectionId: e.sectionId,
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
      sectionId: s.sectionId,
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

  const allMarksTasks = useMemo(() => tasksQuery.data?.tasks ?? [], [tasksQuery.data?.tasks]);
  const openMarksTasks = useMemo(() => allMarksTasks.filter((t) => t.status !== "submitted"), [allMarksTasks]);
  const submittedMarksCount = Math.max(0, allMarksTasks.length - openMarksTasks.length);
  const marksPct = allMarksTasks.length > 0 ? Math.round((submittedMarksCount / allMarksTasks.length) * 100) : 0;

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

  const invigilationDuties = useMemo(() => upcomingDuties.filter((d) => d.duty), [upcomingDuties]);
  const invigilationCount = invigilationDuties.length;
  const nextDutyLabel = invigilationDuties[0]?.date
    ? `Next: ${formatShortDate(invigilationDuties[0].date)}`
    : upcomingDuties.length
      ? `${upcomingDuties.length} upcoming exam items`
      : "No published duties";

  const filteredSections = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    return sections.filter((s) => {
      if (classFilter === "ct" && !s.isClassTeacher) return false;
      if (classFilter === "sub" && s.isClassTeacher) return false;
      if (q && !`${s.className} ${s.sectionName} ${s.subjects.join(" ")}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sections, classFilter, classSearch]);

  const totalClassPages = Math.max(1, Math.ceil(filteredSections.length / CLS_PAGE_SIZE));
  const safeClassPage = Math.min(classPage, totalClassPages);
  const classStart = showAllClasses ? 0 : (safeClassPage - 1) * CLS_PAGE_SIZE;
  const visibleSections = showAllClasses
    ? filteredSections
    : filteredSections.slice(classStart, classStart + CLS_PAGE_SIZE);

  const classTeacherIdSet = useMemo(
    () => new Set(sections.filter((s) => s.isClassTeacher).map((s) => s.sectionId)),
    [sections],
  );

  const activeDate = selectedDate ?? new Date(`${now.iso}T00:00:00`);
  const formattedToday = Number.isNaN(activeDate.getTime())
    ? now.dateLabel
    : new Intl.DateTimeFormat("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(activeDate);

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const quickTiles = [
    {
      label: "Mark attendance",
      icon: ClipboardCheck,
      page: "attendance",
      bg: "bg-[#E2EEFF] hover:bg-[#D1E4FF]",
      badge: "bg-[#0B63F6] text-white",
    },
    ...(classTeacherCount > 0
      ? [
          {
            label: "My class students",
            icon: UsersRound,
            page: "class-students",
            bg: "bg-[#DCFCE7] hover:bg-[#C6F6D5]",
            badge: "bg-[#0FA968] text-white",
          },
        ]
      : [
          {
            label: "Assignments",
            icon: BookOpen,
            page: "academic-content",
            bg: "bg-[#DCFCE7] hover:bg-[#C6F6D5]",
            badge: "bg-[#0FA968] text-white",
          },
        ]),
    {
      label: "Results & marks",
      icon: FileSpreadsheet,
      page: "results",
      bg: "bg-[#F0E8FF] hover:bg-[#E4D5FF]",
      badge: "bg-[#6C3CE9] text-white",
    },
    {
      label: "Exam duties",
      icon: CalendarClock,
      page: "exams",
      bg: "bg-[#FFF1D6] hover:bg-[#FFE3B0]",
      badge: "bg-[#F57C00] text-white",
    },
    classTeacherCount > 0
      ? {
          label: "Parent chat",
          icon: MessageSquare,
          page: "parent-communication",
          bg: "bg-[#D9F4F7] hover:bg-[#C0ECF2]",
          badge: "bg-[#0891B2] text-white",
        }
      : {
          label: "My timetable",
          icon: CalendarDays,
          page: "timetable",
          bg: "bg-[#D9F4F7] hover:bg-[#C0ECF2]",
          badge: "bg-[#0891B2] text-white",
        },
  ];

  const quickPills = [
    ...(classTeacherCount > 0
      ? [{ label: "Student leave requests", page: "student-leaves" }]
      : []),
    { label: "My Substitution Schedule", page: "teacher-substitutions" },
    { label: "My Salary Slips", page: "my-salary-slips" },
    { label: "Assignments & homework", page: "academic-content" },
    { label: "Leave requests", page: "leaves" },
    { label: "My attendance", page: "my-attendance" },
  ];

  const summary = followUpsQuery.data?.summary ?? {};
  const parentMsgCount = summary.parentMessageCount ?? 0;
  const pendingFollowUps = (summary.pendingFollowUpCount ?? 0) + (summary.overdueFollowUpCount ?? 0);
  const upcomingPtms = summary.upcomingPtmCount ?? 0;
  const pendingLeaves = summary.pendingStudentLeaveCount ?? 0;

  return (
    <div className="space-y-4">
      <AnnouncementMarquee token={token} onNavigate={onNavigate} />

      {/* ==================== ROW 1: HERO ROW ==================== */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_268px]">
        <section
          aria-label="Teacher welcome banner"
          className="relative flex min-h-[168px] items-center justify-end overflow-hidden rounded-2xl border border-[#DCE8F8] bg-gradient-to-r from-[#EBF3FE] via-[#E2EEFD] to-[#D6EAFF] text-[#08254F] shadow-[0_6px_20px_rgba(11,99,246,0.08)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 hidden w-[58%] overflow-hidden sm:block"
          >
            <img src={campusBanner} alt="" className="h-full w-full object-cover object-left opacity-95" />
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#E2EEFD]/40 via-55% to-[#E2EEFD]" />
          </div>

          <GraduationCap
            size={128}
            strokeWidth={1.2}
            aria-hidden="true"
            className="pointer-events-none absolute -right-5 -bottom-6 text-[#0B63F6]/[0.06]"
          />

          <div className="relative z-10 flex max-w-[600px] flex-col items-start gap-3 px-6 py-6 text-left sm:items-end sm:pr-8 sm:text-right">
            <div>
              <h1 className="text-[1.55rem] leading-[1.14] font-extrabold tracking-[-0.025em] text-[#08254F] sm:text-[2rem]">
                {now.greeting}, <span className="text-[#0B63F6]">{user?.fullName || "Teacher"}!</span>
              </h1>
            </div>

            <span className="h-1 w-20 rounded-full bg-gradient-to-r from-[#F59E0B] to-[#FCD34D]" aria-hidden="true" />

            <div className="flex flex-wrap items-center justify-start gap-2.5 pt-0.5 sm:justify-end">
              <button
                type="button"
                onClick={() => onNavigate({ page: "attendance" })}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#0FA968] px-4 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-px hover:bg-[#0B8753]"
              >
                <ClipboardCheck size={14} aria-hidden="true" />
                Mark attendance
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: "timetable" })}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#123A78] px-4 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-px hover:bg-[#0B2959]"
              >
                <CalendarDays size={14} aria-hidden="true" />
                Full schedule
              </button>
            </div>
          </div>
        </section>

        {/* Right Companion Card */}
        <div ref={calendarRef} className="relative">
          <aside className="relative flex h-full flex-col justify-between gap-3.5 overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white p-5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -bottom-8 size-28 rounded-full bg-gradient-to-br from-[#0B63F6]/14 via-[#F59E0B]/10 to-transparent blur-xl"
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
                <span className="block text-[10.5px] font-bold tracking-[0.06em] uppercase text-[#64748B]">Today</span>
                <span className="block truncate text-[0.875rem] font-extrabold text-[#08254F] tabular-nums">
                  {formattedToday}
                </span>
              </span>
            </button>

            <div className="relative z-10 border-t border-[#EEF2F6] pt-3">
              <p className="text-[0.82rem] leading-[1.44] font-semibold text-[#08254F] italic">
                “A great teacher takes a hand, opens a mind, and touches a heart.”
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

      {/* ==================== ROW 2: 4 VIBRANT GRADIENT KPI CARDS ==================== */}
      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <GradientKpiCard
          title="Today's Periods"
          value={timetableQuery.isPending ? "…" : todayPeriods.length}
          subtitle={
            todaySubstitutions.length
              ? `${now.weekday} · ${todaySubstitutions.length} substitution(s)`
              : `${now.weekday} · ${todayPeriods.length} scheduled`
          }
          icon={CalendarDays}
          watermark={Clock}
          gradient="bg-gradient-to-br from-[#0B63F6] via-[#1372F2] to-[#2594F5]"
          cta="View Details"
          ctaColor="#0B63F6"
          onClick={() => scrollToSection("secSchedule")}
        />
        <GradientKpiCard
          title="Assigned Sections"
          value={sections.length}
          subtitle={`Class Teacher (${classTeacherCount}) · Subject (${subjectOnlyCount})`}
          icon={BookOpen}
          watermark={UsersRound}
          gradient="bg-gradient-to-br from-[#0FA968] via-[#11B36F] to-[#22C581]"
          cta="View Details"
          ctaColor="#0B8753"
          onClick={() => scrollToSection("secClasses")}
        />
        <GradientKpiCard
          title="Pending Marks"
          value={tasksQuery.isPending ? "…" : openMarksTasks.length}
          subtitle={openMarksTasks.length ? "Marks entry tasks open" : "All caught up"}
          icon={FileSpreadsheet}
          watermark={FileSpreadsheet}
          gradient="bg-gradient-to-br from-[#F57C00] via-[#FB8C00] to-[#FFB300]"
          cta="View Details"
          ctaColor="#D96A00"
          onClick={() => onNavigate({ page: "results" })}
        />
        <GradientKpiCard
          title="Invigilation Duties"
          value={examsQuery.isPending ? "…" : invigilationCount}
          subtitle={nextDutyLabel}
          icon={CalendarCheck}
          watermark={Shield}
          gradient="bg-gradient-to-br from-[#6C3CE9] via-[#7E43EE] to-[#9F5AF9]"
          cta="View Details"
          ctaColor="#6C3CE9"
          onClick={() => onNavigate({ page: "exams" })}
        />
      </section>

      {/* ==================== ROW 3: QUICK ACCESS + AI INTELLIGENCE ==================== */}
      <section aria-label="Quick access and AI intelligence" className="grid items-stretch gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-3.5 rounded-2xl border border-[#CBD5E1]/75 bg-white p-5 shadow-[0_4px_18px_rgba(15,35,66,0.045)] lg:col-span-7">
          <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
            <Sparkles size={17} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
            Quick Access
          </h2>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {quickTiles.map(({ label, icon: TileIcon, page, bg, badge }) => (
              <button
                key={label}
                type="button"
                onClick={() => onNavigate({ page })}
                className={cn(
                  "group flex flex-col items-center justify-center gap-2.5 rounded-2xl px-2 py-3.5 text-center transition-all duration-150 hover:-translate-y-0.5",
                  bg,
                )}
              >
                <span className={cn("grid size-10 place-items-center rounded-xl shadow-[0_2px_6px_rgba(15,35,66,0.1)]", badge)}>
                  <TileIcon size={19} aria-hidden="true" />
                </span>
                <span className="text-[11.5px] leading-tight font-bold text-[#0F2342]">{label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-[#EEF2F6] pt-3">
            {quickPills.map((pill) => (
              <button
                key={pill.page}
                type="button"
                onClick={() => onNavigate({ page: pill.page })}
                className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[11.5px] font-semibold text-[#355073] transition-colors hover:border-[#0B63F6]/25 hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <section className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E0E7FF] bg-gradient-to-br from-[#F3F5FF] via-[#EEF2FF] to-[#E6ECFF] p-5 shadow-[0_4px_18px_rgba(108,60,233,0.08)] lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
              <Sparkles size={17} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
              AI Intelligence
            </h2>
            <button
              type="button"
              onClick={() => setAiDrawerOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-[#CBD5F5] bg-white/92 px-3 py-1 text-[11.5px] font-bold whitespace-nowrap text-[#0B63F6] hover:bg-white"
            >
              Explore All <ArrowRight size={12} aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-1 flex-col items-start gap-4 sm:flex-row sm:items-center">
            <img
              src={aiBotImage}
              alt="AI Assistant"
              className="size-22 shrink-0 rounded-2xl object-cover shadow-sm"
            />
            <div className="min-w-0">
              <p className="text-[0.98rem] font-extrabold text-[#08254F]">Your AI Assistant is Ready!</p>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                Get instant help with lesson plans, pending marks, attendance summaries, and parent replies.
              </p>
              <button
                type="button"
                onClick={() => setAiDrawerOpen(true)}
                className="mt-3 inline-flex h-8.5 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#6C3CE9] to-[#8B5CF6] px-4 text-xs font-bold text-white shadow-[0_4px_12px_rgba(108,60,233,0.3)] transition-all hover:-translate-y-px hover:brightness-105"
              >
                Open AI Assistant <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </section>

      {/* ==================== ROW 4: BALANCED ASYMMETRIC OPERATIONS GRID ==================== */}
      <section aria-label="Operations workspace" className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.38fr)_minmax(0,1fr)]">
        {/* LEFT COLUMN */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* 1. Today's schedule */}
          <article id="secSchedule" className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-[0.98rem] font-extrabold text-[#08254F]">Today&apos;s schedule · {now.weekday}</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">Your scheduled periods and active lesson slots today</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ page: "timetable" })}
                className="inline-flex h-8 items-center justify-center rounded-full bg-[#0B63F6] px-3.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-colors hover:bg-[#0850CA]"
              >
                View week
              </button>
            </header>

            <div className="p-4 sm:px-5">
              {timetableQuery.isError ? (
                <DataState kind="error" onRetry={timetableQuery.refetch}>
                  Could not load today&apos;s timetable.
                </DataState>
              ) : timetableQuery.isPending ? (
                <DataState kind="loading">Loading today&apos;s periods…</DataState>
              ) : timetableQuery.data?.holiday ? (
                <div className="rounded-xl border border-[#F59E0B]/30 bg-[#FFF7E6] p-5 text-center">
                  <CalendarOff size={24} className="mx-auto text-[#D97706]" />
                  <p className="mt-2 font-bold text-[#D97706]">School holiday</p>
                  <p className="mt-1 text-xs text-[#526682]">No timetable or teaching periods are scheduled today.</p>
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
                <div className="flex flex-col gap-2.5">
                  {todayPeriods.map((period) => {
                    const isNext = period.id === currentOrNextId;
                    const isLive = period.startsAt <= now.time && period.endsAt > now.time;
                    const isCT = classTeacherIdSet.has(period.sectionId);
                    return (
                      <div
                        key={period.id}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-colors",
                          isNext
                            ? "border-[#0B63F6]/30 bg-[#EEF4FF]/60"
                            : "border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#CBD5E1] hover:bg-white",
                        )}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-bold whitespace-nowrap text-[#08254F] tabular-nums">
                            <Clock size={13} className="text-[#0B63F6]" aria-hidden="true" />
                            {period.startsAt}–{period.endsAt}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-bold text-[#0F2342]">{period.subjectName}</p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
                              <span>
                                {[period.className, period.sectionName].filter(Boolean).join(" · ")}
                              </span>
                              {period.roomName && (
                                <span className="inline-flex items-center gap-0.5">
                                  <MapPin size={11} aria-hidden="true" /> {period.roomName}
                                </span>
                              )}
                              {isCT && (
                                <span className="inline-flex items-center rounded-full border border-[#0FA968]/25 bg-[#E6F8F0] px-2 py-0.5 text-[11px] font-bold text-[#0B8753]">
                                  Class Teacher
                                </span>
                              )}
                              {period.isSubstitution && (
                                <span className="inline-flex items-center rounded-full border border-[#F59E0B]/30 bg-[#FFF7E6] px-2 py-0.5 text-[11px] font-bold text-[#D97706]">
                                  Substitution
                                </span>
                              )}
                              {isLive ? (
                                <span className="inline-flex items-center rounded-full border border-[#0B63F6]/20 bg-[#E8F1FF] px-2 py-0.5 text-[11px] font-bold text-[#0B63F6]">
                                  Happening now
                                </span>
                              ) : isNext ? (
                                <span className="inline-flex items-center rounded-full border border-[#0B63F6]/20 bg-[#E8F1FF] px-2 py-0.5 text-[11px] font-bold text-[#0B63F6]">
                                  Up next
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate({ page: "attendance", sectionId: period.sectionId })}
                          className="h-7.5 shrink-0 rounded-full border border-[#E2E8F0] bg-white px-3 text-[11.5px] font-bold text-[#08254F] transition-colors hover:border-[#0B63F6]/25 hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                        >
                          Mark attendance
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </article>

          {/* 2. Today's substitution periods */}
          <article className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-[0.98rem] font-extrabold text-[#08254F]">Today&apos;s substitution periods</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">Your substitute periods and allotted covers today</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ page: "teacher-substitutions" })}
                className="inline-flex h-8 items-center justify-center rounded-full bg-[#F57C00] px-3.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-colors hover:bg-[#D96A00]"
              >
                My Substitution Schedule
              </button>
            </header>

            <div className="p-4 sm:px-5">
              {substitutionsQuery.isError ? (
                <DataState kind="error" onRetry={substitutionsQuery.refetch}>
                  Could not load today&apos;s substitutions.
                </DataState>
              ) : substitutionsQuery.isPending ? (
                <DataState kind="loading">Loading today&apos;s substitutions…</DataState>
              ) : !todaySubstitutions.length ? (
                <div className="flex flex-wrap items-center justify-between gap-3.5 rounded-xl border border-[#0FA968]/25 bg-[#E6F8F0] p-4">
                  <div className="flex min-w-[200px] flex-1 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#0FA968] text-white">
                      <Check size={19} strokeWidth={2.5} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[13.5px] font-bold text-[#0B8753]">
                        No substitution periods assigned to you for today.
                      </p>
                      <p className="mt-0.5 text-xs text-[#355073]">
                        All scheduled periods for absent staff are covered.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: "teacher-substitutions" })}
                    className="inline-flex h-7 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-[11.5px] font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                  >
                    View upcoming schedule
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#EEF2F6]">
                  {todaySubstitutions.map((sub) => (
                    <div key={sub.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13px] font-bold text-[#08254F] tabular-nums">
                            {sub.startsAt}–{sub.endsAt}
                          </span>
                          {(sub.periodNumber || sub.periodName) && (
                            <span className="text-xs font-medium text-[#64748B]">
                              {sub.periodNumber ? `Period ${sub.periodNumber}` : sub.periodName}
                            </span>
                          )}
                          <span className="text-[13px] font-semibold text-[#0F2342]">{sub.subjectName || "Substitution"}</span>
                        </div>
                        <p className="text-xs text-[#64748B]">
                          {[sub.className, sub.sectionName].filter(Boolean).join(" · ")}
                          {sub.originalTeacherName && ` · Covering for ${sub.originalTeacherName}`}
                          {sub.roomName && ` · Room ${sub.roomName}`}
                        </p>
                        {sub.instructions && (
                          <p className="text-xs text-[#0F2342]">Instructions: {sub.instructions}</p>
                        )}
                      </div>
                      <span className="inline-flex items-center rounded-full border border-[#0FA968]/25 bg-[#E6F8F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B8753]">
                        Assigned
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </article>

          {/* 3. Upcoming exam schedule & duties */}
          <article className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-[0.98rem] font-extrabold text-[#08254F]">Upcoming exam schedule &amp; duties</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">Invigilation schedule and room allotments</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ page: "exams" })}
                className="inline-flex h-8 items-center justify-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold whitespace-nowrap text-[#08254F] tabular-nums transition-colors hover:bg-[#F8FAFC]"
              >
                View all ({invigilationCount})
              </button>
            </header>

            <div className="p-4 sm:px-5">
              {examsQuery.isPending ? (
                <DataState kind="loading">Checking exam schedule…</DataState>
              ) : !upcomingDuties.length ? (
                <DataState>No upcoming exam papers or invigilation duties.</DataState>
              ) : (
                <div className="divide-y divide-[#EEF2F6]">
                  {upcomingDuties.slice(0, 4).map((item, idx) => (
                    <div key={idx} className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0.5 last:pb-0.5">
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-[#0F2342]">
                          {item.subject}{" "}
                          <span className="font-semibold text-[#355073]">· {item.section}</span>
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-[#64748B] tabular-nums">
                          {formatShortDate(item.date)}
                          {item.start ? ` · ${item.start}–${item.end}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {item.room && (
                          <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-bold text-[#355073] tabular-nums">
                            {item.room}
                          </span>
                        )}
                        {item.duty && (
                          <span className="inline-flex items-center rounded-full border border-[#0FA968]/25 bg-[#E6F8F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B8753]">
                            Duty
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </article>
        </div>

        {/* RIGHT COLUMN */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* 1. Class Teacher follow-ups & PTM reminders */}
          {classTeacherCount > 0 && (
            <article className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
              <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
                <div>
                  <h2 className="text-[0.98rem] font-extrabold text-[#08254F]">Class Teacher follow-ups &amp; PTM reminders</h2>
                  <p className="mt-0.5 text-xs text-[#64748B]">Pending follow-ups, parent messages, and upcoming PTMs</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: "parent-communication" })}
                  className="inline-flex h-8 items-center justify-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold whitespace-nowrap text-[#08254F] transition-colors hover:bg-[#F8FAFC]"
                >
                  Open communication
                </button>
              </header>

              <div className="p-4 sm:px-5">
                {followUpsQuery.isPending ? (
                  <DataState kind="loading">Loading reminders…</DataState>
                ) : followUpsQuery.isError ? (
                  <DataState>No reminders available.</DataState>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: "class-students" })}
                      className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-left transition-transform hover:-translate-y-px"
                    >
                      <p className="text-[11.5px] font-semibold text-[#526682]">My Class Students</p>
                      <p className="mt-1 flex items-center gap-1 text-[0.98rem] font-extrabold text-[#0B8753]">
                        Quick View <ArrowRight size={14} aria-hidden="true" />
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: "parent-communication", tab: "messages" })}
                      className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3.5 text-left transition-transform hover:-translate-y-px"
                    >
                      <p className="text-[11.5px] font-semibold text-[#526682]">Parent Messages</p>
                      <p className="mt-1 flex items-center gap-2 text-xl font-extrabold text-[#0F2342] tabular-nums">
                        {parentMsgCount}
                        {parentMsgCount > 0 && (
                          <span className="inline-flex items-center rounded-full border border-[#0B63F6]/20 bg-[#E8F1FF] px-2 py-0.5 text-[11px] font-bold text-[#0B63F6]">
                            Unread
                          </span>
                        )}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: "parent-communication", tab: "follow-ups" })}
                      className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-left transition-transform hover:-translate-y-px"
                    >
                      <p className="text-[11.5px] font-semibold text-[#526682]">Pending Follow-ups</p>
                      <p className="mt-1 text-xl font-extrabold text-[#0F2342] tabular-nums">{pendingFollowUps}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: "parent-communication", tab: "ptm" })}
                      className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-left transition-transform hover:-translate-y-px"
                    >
                      <p className="text-[11.5px] font-semibold text-[#526682]">Upcoming PTMs</p>
                      <p className="mt-1 text-xl font-extrabold text-[#0F2342] tabular-nums">{upcomingPtms}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: "student-leaves" })}
                      className="col-span-2 flex items-center justify-between rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-left transition-transform hover:-translate-y-px"
                    >
                      <span className="text-[11.5px] font-semibold text-[#526682]">Student Leave Requests (Pending)</span>
                      <span className="text-xl font-extrabold text-[#0F2342] tabular-nums">{pendingLeaves}</span>
                    </button>
                  </div>
                )}
              </div>
            </article>
          )}

          {/* 2. Pending marks entry */}
          <article className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-[0.98rem] font-extrabold text-[#08254F]">Pending marks entry</h2>
                <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                  {allMarksTasks.length > 0
                    ? `${openMarksTasks.length} of ${allMarksTasks.length} tasks awaiting marks submission`
                    : "No marks entry tasks open right now"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ page: "results" })}
                className="inline-flex h-8 items-center justify-center rounded-full bg-[#6C3CE9] px-3.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_6px_rgba(15,35,66,0.12)] transition-colors hover:bg-[#5B2ED6]"
              >
                View all
              </button>
            </header>

            <div className="p-4 sm:px-5">
              {tasksQuery.isPending ? (
                <DataState kind="loading">Loading marks tasks…</DataState>
              ) : tasksQuery.isError ? (
                <DataState kind="error" onRetry={tasksQuery.refetch}>
                  Could not load marks entry tasks.
                </DataState>
              ) : (
                <>
                  {allMarksTasks.length > 0 && (
                    <div className="mb-3.5">
                      <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#526682] tabular-nums">
                        <span>
                          {submittedMarksCount} / {allMarksTasks.length} submitted
                        </span>
                        <span className="rounded-full bg-[#E8F1FF] px-2.5 py-0.5 text-[11.5px] font-extrabold text-[#0B63F6]">
                          {marksPct}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#E8EFF8]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0B63F6] to-[#0FA968] transition-all duration-300"
                          style={{ width: `${marksPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {openMarksTasks.length === 0 ? (
                    <p className="py-3 text-[12.5px] font-semibold text-[#0B8753]">
                      All marks entry tasks are submitted and up to date!
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EEF2F6]">
                      {openMarksTasks.slice(0, 4).map((task, idx) => (
                        <div
                          key={task.id ?? idx}
                          className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-bold text-[#0F2342]">
                              {[task.className, task.sectionName].filter(Boolean).join(" · ") || task.title || "Section task"}
                            </p>
                            <p className="truncate text-[11.5px] text-[#64748B]">
                              {[task.examName || task.title, task.subjectName].filter(Boolean).join(" · ") || "Marks entry"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onNavigate({ page: "results" })}
                            className="inline-flex h-7 shrink-0 items-center rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-bold text-[#08254F] hover:border-[#6C3CE9]/30 hover:bg-[#F0E8FF] hover:text-[#6C3CE9]"
                          >
                            Enter marks
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </article>
        </div>
      </section>

      {/* ==================== ROW 5: MY CLASSES & SUBJECTS ==================== */}
      <section id="secClasses" aria-label="My classes and subjects" className="overflow-hidden rounded-2xl border border-[#CBD5E1]/75 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
          <div>
            <h2 className="text-[0.98rem] font-extrabold text-[#08254F]">My classes &amp; subjects</h2>
            <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
              {session?.name ? `Your active classes for ${session.name}` : "Choose an academic session to see your sections"}
            </p>
          </div>
          {sections.length > CLS_PAGE_SIZE && (
            <button
              type="button"
              onClick={() => {
                setShowAllClasses((prev) => !prev);
                setClassPage(1);
              }}
              className="inline-flex h-8 items-center justify-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold whitespace-nowrap text-[#08254F] transition-colors hover:bg-[#F8FAFC]"
            >
              {showAllClasses ? "Show paginated" : "Open all classes"}
            </button>
          )}
        </header>

        <div className="p-4 sm:px-5">
          {!sections.length ? (
            <DataState>No class assignments are available for this session.</DataState>
          ) : (
            <>
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-1 flex-wrap items-center gap-2.5">
                  <div className="relative min-w-[200px] max-w-[280px] flex-1">
                    <Search
                      size={14}
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]"
                    />
                    <input
                      type="search"
                      value={classSearch}
                      onChange={(e) => {
                        setClassSearch(e.target.value);
                        setClassPage(1);
                      }}
                      placeholder="Filter class or section…"
                      aria-label="Filter class or section"
                      className="h-9 w-full rounded-full border border-[#E2E8F0] bg-white pr-3 pl-8.5 text-xs text-[#0F2342] placeholder:text-[#94A3B8] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                    />
                  </div>
                  <div role="tablist" aria-label="Filter classes by role" className="inline-flex flex-wrap gap-1.5">
                    {[
                      { id: "all", label: `All (${sections.length})` },
                      { id: "ct", label: `Class Teacher (${classTeacherCount})` },
                      { id: "sub", label: `Subject Only (${subjectOnlyCount})` },
                    ].map(({ id, label }) => {
                      const active = classFilter === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            setClassFilter(id);
                            setClassPage(1);
                          }}
                          className={cn(
                            "h-8 rounded-full border px-3 text-xs font-semibold tabular-nums transition-colors",
                            active
                              ? "border-[#0B63F6] bg-[#0B63F6] text-white"
                              : "border-[#E2E8F0] bg-[#F8FAFC] text-[#355073] hover:border-[#CBD5E1] hover:text-[#08254F]",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <span className="text-xs text-[#64748B] tabular-nums">
                  {filteredSections.length > 0
                    ? `Showing ${classStart + 1}–${classStart + visibleSections.length} of ${filteredSections.length}`
                    : "Showing 0 of 0"}
                </span>
              </div>

              {visibleSections.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#64748B]">No matching classes found.</div>
              ) : (
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleSections.map((section) => (
                    <article
                      key={section.sectionId}
                      className="flex flex-col justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#93C5FD] hover:shadow-[0_8px_20px_rgba(11,99,246,0.08)]"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[14.5px] font-extrabold text-[#0F2342]">
                            {section.className} · {section.sectionName}
                          </h3>
                          {section.isClassTeacher && (
                            <span className="inline-flex shrink-0 items-center rounded-full border border-[#0FA968]/25 bg-[#E6F8F0] px-2 py-0.5 text-[11px] font-bold text-[#0B8753]">
                              Class Teacher
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {section.subjects.length ? (
                            section.subjects.map((sub) => (
                              <span
                                key={sub}
                                className="inline-flex items-center rounded-full border border-[#0B63F6]/20 bg-[#E8F1FF] px-2.5 py-0.5 text-[11px] font-bold text-[#0B63F6]"
                              >
                                {sub}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-[#64748B]">Homeroom / section teacher</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 border-t border-[#EEF2F6] pt-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigate({ page: "attendance", sectionId: section.sectionId })}
                          className="h-7.5 flex-1 rounded-full border border-[#E2E8F0] bg-white px-3 text-[11.5px] font-bold text-[#08254F] transition-colors hover:border-[#0B63F6]/25 hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                        >
                          Attendance
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate({ page: "teaching" })}
                          className="h-7.5 flex-1 rounded-full border border-[#E2E8F0] bg-white px-3 text-[11.5px] font-bold text-[#08254F] transition-colors hover:border-[#0B63F6]/25 hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                        >
                          Details
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {!showAllClasses && filteredSections.length > CLS_PAGE_SIZE && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#64748B] tabular-nums">
                  <span>
                    Showing {classStart + 1}–{classStart + visibleSections.length} of {filteredSections.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeClassPage <= 1}
                      onClick={() => setClassPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-7.5 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#355073] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ChevronLeft size={13} /> Prev
                    </button>
                    <span className="inline-flex h-7.5 items-center rounded-full bg-[#0B63F6] px-3 text-xs font-bold text-white">
                      {safeClassPage} / {totalClassPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeClassPage >= totalClassPages}
                      onClick={() => setClassPage((p) => Math.min(totalClassPages, p + 1))}
                      className="inline-flex h-7.5 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#355073] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Next <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* ==================== AI ASSISTANT SLIDE-OVER DRAWER ==================== */}
      <div
        className={cn(
          "fixed inset-0 z-50 flex justify-end transition-opacity duration-200",
          aiDrawerOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
        aria-hidden={!aiDrawerOpen}
      >
        <div
          className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px]"
          onClick={() => setAiDrawerOpen(false)}
          aria-hidden="true"
        />
        <aside
          role="dialog"
          aria-modal={aiDrawerOpen ? "true" : undefined}
          aria-label="AI Assistant"
          className={cn(
            "relative z-10 flex h-full w-full max-w-[400px] flex-col bg-white shadow-[-12px_0_32px_rgba(15,23,42,0.14)] transition-transform duration-[240ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]",
            aiDrawerOpen ? "translate-x-0" : "translate-x-full",
          )}
        >
          <header className="flex items-center justify-between border-b border-[#E1D6FA] bg-gradient-to-br from-[#F6F2FF] to-[#EEF2FF] px-5 py-4">
            <div>
              <h2 className="text-[0.98rem] font-extrabold text-[#1E1B4B]">AI Assistant</h2>
              <p className="text-xs font-medium text-[#6D28D9]">Teaching workspace · Live insights</p>
            </div>
            <button
              type="button"
              aria-label="Close AI Assistant"
              onClick={() => setAiDrawerOpen(false)}
              className="grid size-8 place-items-center rounded-lg text-[#6D28D9] transition-colors hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-[#6C3CE9]"
            >
              <X size={16} />
            </button>
          </header>
          <div className="flex min-h-0 flex-1 flex-col">
            {aiDrawerOpen && (
              <AIChatPanel
                compact
                token={token}
                assistantType="school"
                title="AI Assistant"
                description="Ask about your classes, pending marks, or daily schedule."
                suggestedQuestions={[
                  "Summarize my day",
                  "Check pending marks",
                  "Draft parent reply",
                ]}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
