import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  GraduationCap,
  LayoutGrid,
  List,
  Search,
  Shield,
  UsersRound,
  X,
} from "lucide-react";
import { useRecords } from "@/features/students/records.js";
import { TeacherRoster } from "./TeacherRoster.jsx";
import { QuickAttendanceModal } from "./QuickAttendanceModal.jsx";
import { DataState } from "@/components/ui/workspace.jsx";
import { cn } from "@/lib/utils.js";

const PAGE_SIZE = 12;

const WING_META = [
  { id: "Pre-Primary", label: "Pre-Primary", range: "Nursery–UKG", color: "#06B6D4" },
  { id: "Primary", label: "Primary", range: "Classes 1–5", color: "#0B63F6" },
  { id: "Middle", label: "Middle", range: "Classes 6–8", color: "#0FA968" },
  { id: "Secondary", label: "Secondary", range: "Classes 9–12", color: "#F57C00" },
  { id: "Other", label: "Other", range: "General", color: "#6C3CE9" },
];

function classifyWing(className) {
  const s = String(className || "").toLowerCase();
  if (/(nursery|lkg|ukg|kg|pre)/.test(s)) return "Pre-Primary";
  const match = s.match(/(\d+)/);
  if (match) {
    const n = Number(match[1]);
    if (n >= 1 && n <= 5) return "Primary";
    if (n >= 6 && n <= 8) return "Middle";
    if (n >= 9 && n <= 12) return "Secondary";
  }
  return "Other";
}

function gradeRank(className, sectionName) {
  const s = String(className || "").toLowerCase();
  let base = 50;
  if (/nursery/.test(s)) base = -3;
  else if (/lkg/.test(s)) base = -2;
  else if (/ukg/.test(s)) base = -1;
  else {
    const m = s.match(/(\d+)/);
    if (m) base = Number(m[1]);
  }
  return base * 100 + String(sectionName || "").charCodeAt(0);
}

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function parseIso(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function formatShortDate(iso) {
  const d = parseIso(iso);
  if (!d || Number.isNaN(d.getTime())) return iso || "";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(d);
}

function daysAwayLabel(iso, todayIso) {
  const d = parseIso(iso);
  const t = parseIso(todayIso);
  if (!d || !t) return "";
  const diff = Math.round((d - t) / 86400000);
  const dow = new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(d);
  if (diff === 0) return `${dow} · today`;
  if (diff === 1) return `${dow} · tomorrow`;
  if (diff > 1) return `${dow} · in ${diff} days`;
  return `${dow} · past`;
}

function inferEventCategory(ev) {
  const raw = String(ev.category || ev.type || ev.title || "").toLowerCase();
  if (/(holiday|break|vacation|jayanti|diwali|christmas|pongal|lohri|sankranti|republic|independence|gandhi|new year|may day|labour)/.test(raw)) {
    return "Holiday";
  }
  if (/(exam|test|board|assessment|practical)/.test(raw)) {
    return "Exam";
  }
  return "Academic";
}

function eventDotColor(cat) {
  if (cat === "Holiday") return "#F59E0B";
  if (cat === "Exam") return "#6C3CE9";
  return "#0B63F6";
}

function eventBadgeClasses(cat) {
  if (cat === "Holiday") return "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]";
  if (cat === "Exam") return "border-[#DDD6FE] bg-[#F3E8FF] text-[#6D28D9]";
  return "border-[#BFDBFE] bg-[#EFF6FF] text-[#0B63F6]";
}

function monthHeading(iso) {
  const d = parseIso(iso);
  if (!d || Number.isNaN(d.getTime())) return "Other";
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(d);
}

export function TeacherClassesPage({ token, assignments, staffLinked, session, onOpenTimetable }) {
  const calendar = useRecords(session && `/api/v1/academics/calendar?sessionId=${encodeURIComponent(session.id)}`, token);
  const todayIso = useMemo(() => todayIsoIST(), []);

  const [viewMode, setViewMode] = useState("grid");
  const [roleFilter, setRoleFilter] = useState("all");
  const [wingFilter, setWingFilter] = useState(null);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("grade-asc");
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);

  const [calMode, setCalMode] = useState("upcoming");
  const initialDate = useMemo(() => parseIso(todayIso) || new Date(), [todayIso]);
  const [miniYear, setMiniYear] = useState(initialDate.getFullYear());
  const [miniMonth, setMiniMonth] = useState(initialDate.getMonth());
  const [selectedIso, setSelectedIso] = useState(todayIso);
  const [fullCalOpen, setFullCalOpen] = useState(false);
  const [quickAttSectionId, setQuickAttSectionId] = useState(null);
  const [fcalScope, setFcalScope] = useState("upcoming");
  const [fcalSearch, setFcalSearch] = useState("");

  useEffect(() => {
    if (!fullCalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setFullCalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullCalOpen]);

  const records = useMemo(() => {
    const map = new Map();
    for (const assignment of assignments) {
      if (assignment.academicSessionId !== session?.id) continue;
      if (!map.has(assignment.sectionId)) map.set(assignment.sectionId, []);
      map.get(assignment.sectionId).push(assignment);
    }
    return Array.from(map, ([id, entries]) => {
      const { className, sectionName, sectionCapacity } = entries[0];
      const subjectList = Array.from(
        new Set(entries.map((entry) => entry.subjectName).filter(Boolean)),
      );
      const isClassTeacher = entries.some((entry) => !entry.subjectId);
      const wing = classifyWing(className);
      return {
        id,
        className: className || "",
        sectionName: sectionName || "",
        name: `${className} · ${sectionName}`,
        subjects: subjectList.length ? subjectList.join(", ") : "Section teacher",
        subjectList,
        capacity: sectionCapacity,
        isClassTeacher,
        wing,
        gradeOrder: gradeRank(className, sectionName),
      };
    });
  }, [assignments, session?.id]);

  const homeroomRecords = useMemo(() => records.filter((r) => r.isClassTeacher), [records]);
  const classTeacherCount = homeroomRecords.length;
  const subjectOnlyCount = Math.max(0, records.length - classTeacherCount);

  const uniqueSubjects = useMemo(() => {
    const names = new Set();
    for (const item of assignments) {
      if (item.academicSessionId === session?.id && item.subjectId && item.subjectName) {
        names.add(item.subjectName);
      }
    }
    return Array.from(names);
  }, [assignments, session?.id]);
  const subjectCount = uniqueSubjects.length;

  const wingStats = useMemo(() => {
    const counts = new Map();
    const hrCounts = new Map();
    for (const r of records) {
      counts.set(r.wing, (counts.get(r.wing) ?? 0) + 1);
      if (r.isClassTeacher) hrCounts.set(r.wing, (hrCounts.get(r.wing) ?? 0) + 1);
    }
    return WING_META.filter((w) => (counts.get(w.id) ?? 0) > 0).map((w) => ({
      ...w,
      count: counts.get(w.id) ?? 0,
      homerooms: hrCounts.get(w.id) ?? 0,
      pct: records.length > 0 ? Math.round(((counts.get(w.id) ?? 0) / records.length) * 100) : 0,
    }));
  }, [records]);

  const hideHomeroomSpotlight =
    homeroomRecords.length === 0 || Boolean(search.trim()) || roleFilter === "sub";
  const isDefaultGrid =
    viewMode === "grid" && roleFilter === "all" && !wingFilter && !search.trim() && homeroomRecords.length > 0;

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = records.filter((r) => {
      if (isDefaultGrid && r.isClassTeacher) return false;
      if (roleFilter === "ct" && !r.isClassTeacher) return false;
      if (roleFilter === "sub" && r.isClassTeacher) return false;
      if (wingFilter && r.wing !== wingFilter) return false;
      if (q && !`${r.name} ${r.wing} ${r.subjects}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return list.sort((a, b) => {
      if (sortBy === "grade-desc") return b.gradeOrder - a.gradeOrder;
      if (sortBy === "ct-first") return Number(b.isClassTeacher) - Number(a.isClassTeacher) || a.gradeOrder - b.gradeOrder;
      if (sortBy === "name-asc") return a.name.localeCompare(b.name);
      return a.gradeOrder - b.gradeOrder;
    });
  }, [records, isDefaultGrid, roleFilter, wingFilter, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = showAll ? 0 : (safePage - 1) * PAGE_SIZE;
  const pagedRecords = showAll ? filteredRecords : filteredRecords.slice(startIdx, startIdx + PAGE_SIZE);

  const calendarEvents = useMemo(
    () => (calendar.data?.events ?? []).slice().sort((a, b) => String(a.event_date || "").localeCompare(String(b.event_date || ""))),
    [calendar.data?.events],
  );
  const upcomingEvents = useMemo(
    () => calendarEvents.filter((e) => !e.event_date || e.event_date >= todayIso),
    [calendarEvents, todayIso],
  );
  const selectedDayEvents = useMemo(
    () => calendarEvents.filter((e) => e.event_date === selectedIso),
    [calendarEvents, selectedIso],
  );
  const miniMonthLabel = useMemo(
    () => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(new Date(miniYear, miniMonth, 1)),
    [miniYear, miniMonth],
  );
  const miniTabLabel = useMemo(
    () => new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric" }).format(new Date(miniYear, miniMonth, 1)),
    [miniYear, miniMonth],
  );
  const miniCalendarCells = useMemo(() => {
    const firstDay = new Date(miniYear, miniMonth, 1).getDay();
    const daysInMonth = new Date(miniYear, miniMonth + 1, 0).getDate();
    const prevDays = new Date(miniYear, miniMonth, 0).getDate();
    const cells = [];
    for (let i = firstDay - 1; i >= 0; i--) {
      cells.push({ key: `p-${i}`, day: prevDays - i, out: true });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${miniYear}-${String(miniMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const evs = calendarEvents.filter((e) => e.event_date === iso);
      cells.push({ key: iso, day: d, out: false, iso, evs });
    }
    while (cells.length % 7 !== 0) {
      const n = cells.length - (firstDay + daysInMonth) + 1;
      cells.push({ key: `n-${n}`, day: n, out: true });
    }
    return cells;
  }, [miniYear, miniMonth, calendarEvents]);

  const modalEvents = useMemo(() => {
    const q = fcalSearch.trim().toLowerCase();
    return calendarEvents.filter((e) => {
      if (fcalScope === "upcoming" && e.event_date && e.event_date < todayIso) return false;
      if (q && !`${e.title || ""} ${e.section || ""} ${e.room || ""} ${e.event_date || ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [calendarEvents, fcalScope, fcalSearch, todayIso]);

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const firstHomeroomId = homeroomRecords[0]?.id ?? records[0]?.id ?? null;
  const subjectSubtitle = uniqueSubjects.length
    ? uniqueSubjects.slice(0, 3).join(", ") + (uniqueSubjects.length > 3 ? ` +${uniqueSubjects.length - 3}` : "")
    : "No subject tags";

  return (
    <div className="space-y-5">
      {/* 1. Compact Page Header Card */}
      <section
        aria-label="Page header"
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE8F8] bg-white px-5.5 py-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[1.45rem] leading-tight font-extrabold tracking-[-0.025em] text-[#08254F]">
              My classes
            </h1>
            {session?.name && (
              <span className="inline-flex items-center rounded-full bg-[#0B63F6] px-2.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                {session.name}
              </span>
            )}
          </div>
          <p className="mt-1 text-[13px] text-[#475569] tabular-nums">
            {records.length} assigned section{records.length === 1 ? "" : "s"} · {classTeacherCount} homeroom{" "}
            {classTeacherCount === 1 ? "responsibility" : "responsibilities"} · {subjectSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {firstHomeroomId && (
            <button
              type="button"
              onClick={() => setQuickAttSectionId(firstHomeroomId)}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#0B63F6] px-4 text-[12.5px] font-bold whitespace-nowrap text-white shadow-[0_4px_12px_rgba(11,99,246,0.24)] transition-all hover:-translate-y-px hover:bg-[#0850CA]"
            >
              <ClipboardCheck size={14} aria-hidden="true" />
              Mark attendance
            </button>
          )}
        </div>
      </section>

      {calendar.error && (
        <p role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-destructive">
          {calendar.error}
        </p>
      )}

      {/* 2. 3 Interactive Gradient KPI Cards */}
      <section aria-label="Summary metrics" className="grid gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            setRoleFilter("all");
            setWingFilter(null);
            setSearch("");
            setPage(1);
            scrollTo("sectionsPanel");
          }}
          className={cn(
            "group relative grid min-h-[122px] w-full grid-rows-[auto_auto_1fr] content-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B63F6] via-[#1372F2] to-[#2594F5] px-5.5 py-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]",
            roleFilter === "all" && !wingFilter && !search.trim() && "ring-2 ring-[#0B63F6] ring-offset-2 ring-offset-[#F4F7FB]",
          )}
        >
          <UsersRound
            size={88}
            aria-hidden="true"
            className="pointer-events-none absolute -right-3 -bottom-3.5 opacity-16 transition-transform duration-200 group-hover:scale-105"
          />
          <div className="relative z-10 flex h-7 items-center gap-3">
            <span className="grid size-7.5 shrink-0 place-items-center rounded-[9px] bg-white/20">
              <UsersRound size={16} aria-hidden="true" />
            </span>
            <span className="text-[11px] font-bold tracking-[0.06em] uppercase text-white/92">Assigned Sections</span>
          </div>
          <p className="relative z-10 mt-2.5 text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] tabular-nums">
            {records.length}
          </p>
          <p className="relative z-10 mt-1.5 self-end text-[12.5px] font-medium text-white/90">
            Across {subjectCount} subject{subjectCount === 1 ? "" : "s"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => scrollTo("workloadCard")}
          className={cn(
            "group relative grid min-h-[122px] w-full grid-rows-[auto_auto_1fr] content-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#F57C00] via-[#FB8C00] to-[#FFB300] px-5.5 py-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]",
            Boolean(wingFilter) && "ring-2 ring-[#F57C00] ring-offset-2 ring-offset-[#F4F7FB]",
          )}
        >
          <BookOpen
            size={88}
            aria-hidden="true"
            className="pointer-events-none absolute -right-3 -bottom-3.5 opacity-16 transition-transform duration-200 group-hover:scale-105"
          />
          <div className="relative z-10 flex h-7 items-center gap-3">
            <span className="grid size-7.5 shrink-0 place-items-center rounded-[9px] bg-white/20">
              <BookOpen size={16} aria-hidden="true" />
            </span>
            <span className="text-[11px] font-bold tracking-[0.06em] uppercase text-white/92">Subjects</span>
          </div>
          <p className="relative z-10 mt-2.5 text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] tabular-nums">
            {subjectCount}
          </p>
          <p className="relative z-10 mt-1.5 truncate self-end text-[12.5px] font-medium text-white/90">
            {subjectSubtitle}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setRoleFilter((prev) => (prev === "ct" ? "all" : "ct"));
            setPage(1);
            scrollTo(homeroomRecords.length ? "homeroomPanel" : "sectionsPanel");
          }}
          className={cn(
            "group relative grid min-h-[122px] w-full grid-rows-[auto_auto_1fr] content-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#08254F] via-[#0E2A56] to-[#123A78] px-5.5 py-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]",
            roleFilter === "ct" && "ring-2 ring-[#0B63F6] ring-offset-2 ring-offset-[#F4F7FB]",
          )}
        >
          <Shield
            size={88}
            aria-hidden="true"
            className="pointer-events-none absolute -right-3 -bottom-3.5 opacity-16 transition-transform duration-200 group-hover:scale-105"
          />
          <div className="relative z-10 flex h-7 items-center gap-3">
            <span className="grid size-7.5 shrink-0 place-items-center rounded-[9px] bg-white/20">
              <GraduationCap size={16} aria-hidden="true" />
            </span>
            <span className="text-[11px] font-bold tracking-[0.06em] uppercase text-white/92">Class Teacher Roles</span>
          </div>
          <p className="relative z-10 mt-2.5 text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] tabular-nums">
            {classTeacherCount}
          </p>
          <p className="relative z-10 mt-1.5 truncate self-end text-[12.5px] font-medium text-white/90">
            {homeroomRecords.length
              ? homeroomRecords
                  .slice(0, 3)
                  .map((r) => r.name)
                  .join(", ")
              : "No homeroom assigned"}
          </p>
        </button>
      </section>

      {/* 3. Asymmetric 2-Column Workspace Grid */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_360px]">
        {/* LEFT COLUMN */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* A. Homeroom classes Spotlight */}
          {!hideHomeroomSpotlight && (
            <section
              id="homeroomPanel"
              aria-label="Homeroom classes"
              className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]"
            >
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D1FAE5] bg-gradient-to-r from-[#ECFDF5] via-[#F0FDF4] to-white px-5 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-[#08254F]">Homeroom classes</h2>
                    <span className="inline-flex items-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#047857] tabular-nums">
                      {classTeacherCount} Class Teacher
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Your primary sections with daily attendance and timetable access.
                  </p>
                </div>
              </header>
              <div className="grid gap-3.5 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
                {homeroomRecords.map((sec) => (
                  <article
                    key={sec.id}
                    className="flex flex-col justify-between gap-3 rounded-[14px] border border-[#E2E8F0] border-t-[3px] border-t-[#0FA968] bg-white p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#A7F3D0] hover:border-t-[#0FA968] hover:shadow-[0_8px_20px_rgba(15,169,104,0.1)]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1.5">
                        <h3 className="text-[14.5px] font-extrabold text-[#0F2342]">{sec.name}</h3>
                        <span className="inline-flex shrink-0 items-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#047857]">
                          Class Teacher
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#475569] tabular-nums">
                        {sec.capacity != null ? `${sec.capacity} seats` : "Capacity not set"} · {sec.subjects}
                      </p>
                    </div>
                    <div className="flex gap-2 border-t border-[#EEF2F6] pt-2.5">
                      <button
                        type="button"
                        onClick={() => setQuickAttSectionId(sec.id)}
                          className="inline-flex h-8 flex-1 items-center justify-center rounded-full bg-[#0B63F6] px-2.5 text-xs font-bold text-white shadow-[0_4px_12px_rgba(11,99,246,0.2)] transition-colors hover:bg-[#0850CA]"
                      >
                        Attendance
                      </button>
                      {onOpenTimetable && (
                        <button
                          type="button"
                          onClick={() => onOpenTimetable(sec.id)}
                          className="inline-flex h-8 flex-1 items-center justify-center rounded-full bg-[#F57C00] px-2.5 text-xs font-bold text-white shadow-[0_4px_12px_rgba(245,124,0,0.2)] transition-colors hover:bg-[#D96A00]"
                        >
                          Timetable
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* B. Assigned sections Directory */}
          <section
            id="sectionsPanel"
            aria-label="Assigned sections directory"
            className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]"
          >
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-[#08254F]">Assigned sections</h2>
                <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-bold text-[#475569] tabular-nums">
                  {isDefaultGrid
                    ? `${filteredRecords.length} subject sections`
                    : `${filteredRecords.length} ${filteredRecords.length === records.length ? "sections" : "matching"}`}
                </span>
              </div>

              <div role="tablist" aria-label="View mode" className="inline-flex rounded-full border border-[#EEF2F6] bg-[#F1F5F9] p-[3px]">
                {[
                  { id: "grid", label: "Grid", Icon: LayoutGrid },
                  { id: "table", label: "Table", Icon: List },
                ].map(({ id, label, Icon }) => {
                  const active = viewMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setViewMode(id)}
                      className={cn(
                        "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-all",
                        active ? "bg-white text-[#08254F] shadow-[0_1px_3px_rgba(15,35,66,0.1)]" : "text-[#64748B] hover:text-[#08254F]",
                      )}
                    >
                      <Icon size={13} aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </header>

            <div className="p-4 sm:p-5">
              {!staffLinked ? (
                <DataState>Ask an administrator to link your account to a staff record.</DataState>
              ) : !records.length ? (
                <DataState>You have no class assignments for this session.</DataState>
              ) : (
                <>
                  <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      <div className="relative min-w-[190px] max-w-[260px] flex-1">
                        <Search
                          size={14}
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]"
                        />
                        <input
                          type="search"
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                          }}
                          placeholder="Search class, section, or wing…"
                          aria-label="Search assigned sections"
                          className="h-9 w-full rounded-full border border-[#E2E8F0] bg-white pr-3 pl-8.5 text-[12.5px] text-[#0F2342] placeholder:text-[#94A3B8] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                        />
                      </div>

                      <div role="tablist" aria-label="Filter by role" className="inline-flex flex-wrap items-center gap-1.5">
                        {[
                          { id: "all", label: `All (${records.length})` },
                          { id: "ct", label: `Class Teacher (${classTeacherCount})` },
                          { id: "sub", label: `Subject (${subjectOnlyCount})` },
                        ].map(({ id, label }) => {
                          const active = roleFilter === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => {
                                setRoleFilter(id);
                                setPage(1);
                              }}
                              className={cn(
                                "h-9 rounded-full border px-3 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors",
                                active
                                  ? "border-[#0B63F6] bg-[#0B63F6] text-white"
                                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#CBD5E1] hover:text-[#08254F]",
                              )}
                            >
                              {label}
                            </button>
                          );
                        })}

                        {wingFilter && (
                          <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 text-xs font-bold text-[#0B63F6]">
                            {wingFilter}
                            <button
                              type="button"
                              aria-label="Remove wing filter"
                              onClick={() => {
                                setWingFilter(null);
                                setPage(1);
                              }}
                              className="grid size-4 place-items-center rounded-full bg-[#0B63F6]/15 hover:bg-[#0B63F6] hover:text-white"
                            >
                              <X size={10} />
                            </button>
                          </span>
                        )}
                      </div>
                    </div>

                    <select
                      value={sortBy}
                      onChange={(e) => {
                        setSortBy(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Sort sections"
                      className="h-9 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                    >
                      <option value="grade-asc">Grade order (LKG–12)</option>
                      <option value="grade-desc">Highest first (12–LKG)</option>
                      <option value="ct-first">Class Teacher first</option>
                      <option value="name-asc">Name A–Z</option>
                    </select>
                  </div>

                  {filteredRecords.length === 0 ? (
                    <div className="flex flex-col items-center gap-2.5 px-4 py-8 text-center">
                      <p className="text-sm font-bold text-[#0F2342]">No sections match your current filters.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setRoleFilter("all");
                          setWingFilter(null);
                          setSearch("");
                          setPage(1);
                        }}
                        className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                      >
                        Clear filters
                      </button>
                    </div>
                  ) : viewMode === "table" ? (
                    <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                      <table className="w-full border-collapse text-left text-[12.5px]">
                        <thead>
                          <tr className="bg-[#F4F7FB] text-[11px] font-bold tracking-[0.04em] uppercase text-[#64748B]">
                            <th className="border-b border-[#E2E8F0] px-3 py-2.5 whitespace-nowrap">Class &amp; section</th>
                            <th className="border-b border-[#E2E8F0] px-3 py-2.5 whitespace-nowrap">Role</th>
                            <th className="border-b border-[#E2E8F0] px-3 py-2.5 whitespace-nowrap">Subjects</th>
                            <th className="border-b border-[#E2E8F0] px-3 py-2.5 whitespace-nowrap">Seats</th>
                            <th className="border-b border-[#E2E8F0] px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EEF2F6]">
                          {filteredRecords.map((sec) => (
                            <tr key={sec.id} className="hover:bg-[#F8FAFD]">
                              <td className="px-3 py-2.5">
                                <strong className="text-[#0F2342]">{sec.name}</strong>
                                <span className="block text-[11px] text-[#64748B]">{sec.wing}</span>
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={cn(
                                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                                    sec.isClassTeacher
                                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                      : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
                                  )}
                                >
                                  {sec.isClassTeacher ? "Class Teacher" : "Subject"}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-[#475569]">{sec.subjects}</td>
                              <td className="px-3 py-2.5 text-[#475569] tabular-nums">
                                {sec.capacity != null ? sec.capacity : "—"}
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                {sec.isClassTeacher && (
                                  <button
                                    type="button"
                                    onClick={() => setQuickAttSectionId(sec.id)}
                                    className="rounded-md px-1.5 py-0.5 text-xs font-semibold text-[#0B63F6] hover:bg-[#EFF6FF]"
                                  >
                                    Attendance
                                  </button>
                                )}
                                {onOpenTimetable && sec.isClassTeacher && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenTimetable(sec.id)}
                                    className="ml-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-[#0B63F6] hover:bg-[#EFF6FF]"
                                  >
                                    Timetable
                                  </button>
                                )}
                                {!sec.isClassTeacher && (
                                  <span className="text-xs text-[#94A3B8]">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {pagedRecords.map((sec) => (
                          <article
                            key={sec.id}
                            className={cn(
                              "flex flex-col justify-between gap-2.5 rounded-[13px] border border-[#E2E8F0] border-t-[3px] bg-white p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#CBD5E1] hover:shadow-[0_6px_16px_rgba(15,35,66,0.06)]",
                              sec.isClassTeacher
                                ? "border-t-[#0FA968] hover:border-t-[#0FA968]"
                                : "border-t-[#F59E0B] hover:border-t-[#F59E0B]",
                            )}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-1.5">
                                <h3 className="text-[13.5px] font-extrabold text-[#0F2342]">{sec.name}</h3>
                                <span
                                  className={cn(
                                    "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-bold",
                                    sec.isClassTeacher
                                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                      : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
                                  )}
                                >
                                  {sec.isClassTeacher ? "Class Teacher" : "Subject"}
                                </span>
                              </div>
                              <p className="mt-1 text-[11.5px] text-[#64748B] tabular-nums">
                                {sec.subjects}
                                {sec.capacity != null ? ` · ${sec.capacity} seats` : ""}
                              </p>
                            </div>
                            {sec.isClassTeacher && (
                              <div className="flex gap-1.5 border-t border-[#EEF2F6] pt-2">
                                <button
                                  type="button"
                                  onClick={() => setQuickAttSectionId(sec.id)}
                                  className="inline-flex h-7 flex-1 items-center justify-center rounded-full border border-[#E2E8F0] bg-white px-2 text-[11.5px] font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                                >
                                  Attendance
                                </button>
                                {onOpenTimetable && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenTimetable(sec.id)}
                                    className="inline-flex h-7 flex-1 items-center justify-center rounded-full border border-[#E2E8F0] bg-white px-2 text-[11.5px] font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                                  >
                                    Timetable
                                  </button>
                                )}
                              </div>
                            )}
                          </article>
                        ))}
                      </div>

                      {filteredRecords.length > PAGE_SIZE && (
                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#64748B] tabular-nums">
                          <span>
                            {showAll
                              ? `Showing all ${filteredRecords.length} sections`
                              : `Showing ${startIdx + 1}–${startIdx + pagedRecords.length} of ${filteredRecords.length}${isDefaultGrid ? " (homerooms pinned above)" : ""}`}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setShowAll((prev) => !prev);
                                setPage(1);
                              }}
                              className="inline-flex h-7 items-center rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#475569] hover:bg-[#F8FAFC]"
                            >
                              {showAll ? "Show paginated" : "Show all"}
                            </button>
                            {!showAll && (
                              <>
                                <button
                                  type="button"
                                  disabled={safePage <= 1}
                                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                                  className="inline-flex h-7 items-center gap-0.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#475569] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  <ChevronLeft size={13} /> Prev
                                </button>
                                <span className="inline-flex h-7 items-center rounded-full bg-[#0B63F6] px-3 text-[11.5px] font-bold text-white">
                                  {safePage} / {totalPages}
                                </span>
                                <button
                                  type="button"
                                  disabled={safePage >= totalPages}
                                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                  className="inline-flex h-7 items-center gap-0.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#475569] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  Next <ChevronRight size={13} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </section>

          {/* C. Section notes & roster (existing live component) */}
          {session && !!records.length && (
            <div id="notesRosterPanel">
              <TeacherRoster
                key={session.id}
                token={token}
                records={records}
                session={session}
                onOpenQuickAttendance={(secId) => setQuickAttSectionId(secId)}
              />
            </div>
          )}
        </div>

        {/* RIGHT STICKY COMPANION RAIL */}
        <aside aria-label="Calendar and workload" className="flex min-w-0 flex-col gap-5 xl:sticky xl:top-[4.5rem]">
          {/* A. Compact School calendar Card */}
          <section className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex items-center justify-between gap-2 border-b border-[#EEF2F6] px-5 py-4">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-[#08254F]">School calendar</h2>
                <span className="inline-flex items-center rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold text-[#0B63F6] tabular-nums">
                  {calendarEvents.length}
                </span>
              </div>
              {calendarEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFcalScope("all");
                    setFullCalOpen(true);
                  }}
                  className="rounded-md px-1.5 py-0.5 text-xs font-semibold text-[#0B63F6] hover:bg-[#EFF6FF]"
                >
                  View all →
                </button>
              )}
            </header>

            <div className="px-4 pt-3">
              <div role="tablist" aria-label="Calendar mode" className="inline-flex w-full rounded-full border border-[#EEF2F6] bg-[#F1F5F9] p-[3px]">
                {[
                  { id: "upcoming", label: "Upcoming" },
                  { id: "month", label: miniTabLabel },
                ].map(({ id, label }) => {
                  const active = calMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCalMode(id)}
                      className={cn(
                        "h-7 flex-1 rounded-full text-xs font-semibold transition-all",
                        active ? "bg-white text-[#08254F] shadow-[0_1px_3px_rgba(15,35,66,0.1)]" : "text-[#64748B] hover:text-[#08254F]",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4">
              {calMode === "upcoming" ? (
                upcomingEvents.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#64748B]">No upcoming events scheduled.</p>
                ) : (
                  <div className="divide-y divide-[#EEF2F6]">
                    {upcomingEvents.slice(0, 6).map((ev) => {
                      const d = parseIso(ev.event_date);
                      const mon = d ? new Intl.DateTimeFormat("en-IN", { month: "short" }).format(d) : "";
                      const day = d ? String(d.getDate()).padStart(2, "0") : "—";
                      return (
                        <button
                          key={ev.id ?? `${ev.title}-${ev.event_date}`}
                          type="button"
                          onClick={() => {
                            setFcalScope("all");
                            setFullCalOpen(true);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg py-2.5 text-left transition-colors first:pt-1 last:pb-1 hover:bg-[#F8FAFC]"
                        >
                          <span className="flex h-11 w-10.5 shrink-0 flex-col items-center justify-center rounded-[10px] border border-[#BFDBFE] bg-[#EFF6FF] leading-none text-[#0B63F6] tabular-nums">
                            <span className="text-[9.5px] font-extrabold uppercase">{mon}</span>
                            <span className="mt-0.5 text-[15px] font-extrabold">{day}</span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-bold text-[#0F2342]">{ev.title}</span>
                            <span className="mt-0.5 block truncate text-[11px] text-[#64748B] tabular-nums">
                              {daysAwayLabel(ev.event_date, todayIso)}
                              {ev.section ? ` · ${ev.section}` : ""}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : (
                <div>
                  <div className="mb-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => {
                        if (miniMonth === 0) {
                          setMiniMonth(11);
                          setMiniYear((y) => y - 1);
                        } else {
                          setMiniMonth((m) => m - 1);
                        }
                      }}
                      className="grid size-6.5 place-items-center rounded-[7px] border border-[#E2E8F0] text-[#475569] transition-colors hover:bg-[#F8FAFC]"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <span className="text-[13px] font-extrabold text-[#08254F] tabular-nums">{miniMonthLabel}</span>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => {
                        if (miniMonth === 11) {
                          setMiniMonth(0);
                          setMiniYear((y) => y + 1);
                        } else {
                          setMiniMonth((m) => m + 1);
                        }
                      }}
                      className="grid size-6.5 place-items-center rounded-[7px] border border-[#E2E8F0] text-[#475569] transition-colors hover:bg-[#F8FAFC]"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-0.5 text-center">
                    {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((dow) => (
                      <span key={dow} className="py-1 text-[10.5px] font-bold text-[#64748B]">
                        {dow}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-0.5 text-center tabular-nums">
                    {miniCalendarCells.map((cell) => {
                      if (cell.out) {
                        return (
                          <span key={cell.key} className="flex h-[34px] items-center justify-center text-xs font-medium text-[#CBD5E1]">
                            {cell.day}
                          </span>
                        );
                      }
                      const isToday = cell.iso === todayIso;
                      const isSelected = cell.iso === selectedIso;
                      return (
                        <button
                          key={cell.key}
                          type="button"
                          onClick={() => setSelectedIso(cell.iso)}
                          className={cn(
                            "flex h-[34px] flex-col items-center justify-center gap-0.5 rounded-[8px] text-xs transition-colors",
                            isToday
                              ? "bg-[#0B63F6] font-extrabold text-white"
                              : isSelected
                                ? "border border-[#BFDBFE] bg-[#E8F1FF] font-bold text-[#0B63F6]"
                                : "font-medium text-[#0F2342] hover:bg-[#EFF6FF]",
                          )}
                        >
                          <span className="leading-none">{cell.day}</span>
                          <span className="flex h-1 items-center gap-0.5">
                            {cell.evs.slice(0, 3).map((ev, i) => (
                              <span
                                key={ev.id ?? i}
                                className="size-1 rounded-full"
                                style={{ backgroundColor: isToday ? "#FFFFFF" : eventDotColor(inferEventCategory(ev)) }}
                              />
                            ))}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex flex-col gap-1.5 border-t border-[#EEF2F6] pt-2.5 text-xs">
                    <p className="text-[11px] font-bold uppercase text-[#64748B] tabular-nums">
                      {formatShortDate(selectedIso)}
                    </p>
                    {selectedDayEvents.length ? (
                      selectedDayEvents.map((ev) => {
                        const cat = inferEventCategory(ev);
                        return (
                          <div key={ev.id ?? ev.title} className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-[#0F2342]">{ev.title}</span>
                            <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold", eventBadgeClasses(cat))}>
                              {cat}
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-[#64748B]">No events scheduled on this date.</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {calendarEvents.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFcalScope("all");
                  setFullCalOpen(true);
                }}
                className="block w-full border-t border-[#EEF2F6] bg-[#F8FAFC] px-4 py-2.5 text-center text-xs font-bold text-[#0B63F6] tabular-nums transition-colors hover:bg-[#EFF6FF]"
              >
                Browse all {calendarEvents.length} dates →
              </button>
            )}
          </section>

          {/* B. Workload by wing Card */}
          <section
            id="workloadCard"
            aria-label="Workload by wing"
            className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]"
          >
            <header className="flex items-start justify-between gap-2 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#08254F]">Workload by wing</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">Click a wing to filter assigned sections</p>
              </div>
              {wingFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setWingFilter(null);
                    setPage(1);
                  }}
                  className="rounded-md px-1.5 py-0.5 text-xs font-semibold text-[#0B63F6] hover:bg-[#EFF6FF]"
                >
                  Reset
                </button>
              )}
            </header>

            <div className="flex flex-col gap-2.5 p-4">
              {wingStats.length === 0 ? (
                <p className="py-2 text-center text-xs text-[#64748B]">No sections assigned yet.</p>
              ) : (
                wingStats.map((w) => {
                  const active = wingFilter === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setWingFilter((prev) => (prev === w.id ? null : w.id));
                        setPage(1);
                        scrollTo("sectionsPanel");
                      }}
                      className={cn(
                        "w-full rounded-xl border px-3 py-2.5 text-left transition-all",
                        active
                          ? "border-[#0B63F6] bg-[#EFF6FF] shadow-[0_0_0_2px_rgba(11,99,246,0.1)]"
                          : "border-[#EEF2F6] bg-[#F8FAFC] hover:border-[#CBD5E1] hover:bg-white",
                      )}
                    >
                      <div className="mb-1.5 flex items-baseline justify-between gap-2">
                        <div>
                          <p className="text-[12.5px] font-bold text-[#0F2342]">{w.label}</p>
                          <p className="text-[11px] text-[#64748B]">
                            {w.range}
                            {w.homerooms > 0 ? ` · ${w.homerooms} homeroom${w.homerooms > 1 ? "s" : ""}` : ""}
                          </p>
                        </div>
                        <span className="text-[11.5px] font-bold text-[#08254F] tabular-nums">
                          {w.count} section{w.count === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#E2E8F0]">
                        <div className="h-full rounded-full" style={{ width: `${w.pct}%`, backgroundColor: w.color }} />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* Full School Calendar Modal */}
      {fullCalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full school calendar"
          onClick={() => setFullCalOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#08254F]/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]"
          >
            <header className="flex items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-3.5">
              <div>
                <h2 className="text-[15.5px] font-extrabold text-[#08254F]">
                  School calendar{session?.name ? ` · ${session.name}` : ""}
                </h2>
                <p className="text-xs text-[#64748B] tabular-nums">
                  {calendarEvents.length} academic dates, holidays, and events
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setFullCalOpen(false)}
                className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F2342]"
              >
                <X size={16} />
              </button>
            </header>

            <div className="flex flex-wrap items-center gap-2.5 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <div className="relative flex-1 min-w-[180px]">
                <Search
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]"
                />
                <input
                  type="search"
                  value={fcalSearch}
                  onChange={(e) => setFcalSearch(e.target.value)}
                  placeholder="Search event or date…"
                  aria-label="Search calendar events"
                  className="h-9 w-full rounded-full border border-[#E2E8F0] bg-white pr-3 pl-8.5 text-xs text-[#0F2342] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                />
              </div>
              <div role="tablist" aria-label="Calendar scope" className="inline-flex rounded-full border border-[#EEF2F6] bg-[#F1F5F9] p-[3px]">
                {[
                  { id: "upcoming", label: "Upcoming" },
                  { id: "all", label: "Full session" },
                ].map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={fcalScope === id}
                    onClick={() => setFcalScope(id)}
                    className={cn(
                      "h-7 rounded-full px-3 text-xs font-semibold transition-all",
                      fcalScope === id ? "bg-white text-[#08254F] shadow-2xs" : "text-[#64748B]",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3.5">
              {modalEvents.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#64748B]">No calendar events match your filter.</p>
              ) : (
                modalEvents.map((ev, idx) => {
                  const heading = monthHeading(ev.event_date);
                  const prevHeading = idx > 0 ? monthHeading(modalEvents[idx - 1].event_date) : null;
                  const showHeading = heading !== prevHeading;
                  const isPast = Boolean(ev.event_date && ev.event_date < todayIso);
                  return (
                    <div key={ev.id ?? `${ev.title}-${idx}`}>
                      {showHeading && (
                        <p className="mt-2 border-b border-[#E2E8F0] pb-1.5 text-xs font-extrabold tracking-[0.05em] uppercase text-[#08254F] first:mt-0">
                          {heading}
                        </p>
                      )}
                      <div
                        className={cn(
                          "flex items-center justify-between gap-3 border-b border-[#EEF2F6] px-2 py-2.5",
                          isPast && "opacity-55",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="inline-flex min-w-[92px] justify-center rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-bold text-[#475569] tabular-nums">
                            {formatShortDate(ev.event_date)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-[#0F2342]">{ev.title}</p>
                            {(ev.section || ev.room || ev.starts_at) && (
                              <p className="text-[11px] text-[#64748B]">
                                {[ev.starts_at, ev.section, ev.room].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </div>
                        </div>
                        <CalendarDays size={14} className="shrink-0 text-[#0B63F6]" aria-hidden="true" />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <footer className="flex justify-end border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <button
                type="button"
                onClick={() => setFullCalOpen(false)}
                className="inline-flex h-8 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]"
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}
      {/* Quick Attendance Modal */}
      {session && quickAttSectionId && (
        <QuickAttendanceModal
          key={quickAttSectionId}
          open
          token={token}
          session={session}
          records={records}
          initialSectionId={quickAttSectionId}
          onClose={() => setQuickAttSectionId(null)}
        />
      )}
    </div>
  );
}
