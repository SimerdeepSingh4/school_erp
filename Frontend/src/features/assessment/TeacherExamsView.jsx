import { useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Printer,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getSheets } from "@/api/exams.api.js";
import { DataState } from "@/components/ui/workspace.jsx";
import { cn } from "@/lib/utils.js";

const CHECKLIST_ITEMS = [
  "Collect sealed question paper packet",
  "Verify admit cards & seating plan",
  "Record absent roll numbers",
  "Submit sealed answer scripts",
];

const WINGS = [
  { id: "pre", label: "Pre-Primary (Nur–UKG)" },
  { id: "pri", label: "Primary (1–5)" },
  { id: "mid", label: "Middle (6–8)" },
  { id: "sec", label: "Secondary (9–10)" },
  { id: "sr", label: "Sr. Secondary (11–12)" },
];

const SUBJ_ABBR = {
  English: "Eng",
  Mathematics: "Math",
  Maths: "Math",
  "Computer Science": "CS",
  Hindi: "Hindi",
  "Environmental Studies": "EVS",
  EVS: "EVS",
  "General Knowledge": "GK",
  "Art & Craft": "Art",
  Science: "Sci",
  "Social Studies": "SST",
  "Social Science": "SST",
  Sanskrit: "Skt",
  "Information Technology": "IT",
  Physics: "Phy",
  Chemistry: "Chem",
  Biology: "Bio",
  Accountancy: "Acc",
  "Business Studies": "BST",
  Economics: "Eco",
  "Physical Education": "PE",
  History: "Hist",
  Geography: "Geo",
  Punjabi: "Pbi",
};

function istTodayIso() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function parseIso(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function diffDays(iso, todayIso) {
  const a = Date.parse(`${iso}T00:00:00Z`);
  const b = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((a - b) / 86400000);
}

function fmtDayHeader(iso) {
  if (!iso) return "Date unset";
  const d = parseIso(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

function fmtShort(iso) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(parseIso(iso));
}

function isLeaveRow(r) {
  return r.subject === "Holiday" || r.subject === "Preparation leave";
}

function baseGrade(label) {
  const s = String(label || "").trim();
  if (!s) return "Other";
  if (s.includes("·")) return s.split("·")[0].trim();
  if (s.includes(" - ")) return s.split(" - ")[0].trim();
  return s;
}

function wingOfGrade(grade) {
  const s = String(grade || "").toLowerCase();
  if (/(nursery|lkg|ukg|kg|pre)/.test(s)) return "pre";
  const m = s.match(/(\d+)/);
  if (m) {
    const n = Number(m[1]);
    if (n <= 5) return "pri";
    if (n <= 8) return "mid";
    if (n <= 10) return "sec";
    return "sr";
  }
  return null;
}

function shiftOfTime(start) {
  const h = Number(String(start || "09:00").split(":")[0]);
  return Number.isFinite(h) && h >= 12 ? "PM" : "AM";
}

function reportTime(start) {
  if (!start) return "30m prior";
  const [h, m] = String(start).split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "30m prior";
  const total = Math.max(0, h * 60 + m - 30);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function subjAbbr(subject) {
  if (SUBJ_ABBR[subject]) return SUBJ_ABBR[subject];
  const s = String(subject || "");
  return s.length > 5 ? s.slice(0, 4) : s;
}

function readLocalState(key) {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function downloadCsv(rows, filename) {
  const header = ["Date", "Start", "End", "Subject", "Classes", "Room", "Invigilation Duty", "Status"];
  const lines = [header.join(",")].concat(
    rows.map((p) =>
      [
        p.date,
        p.start || "",
        p.end || "",
        p.subject,
        (p.sections || []).join("; "),
        p.room || "Multiple rooms",
        p.duty ? "Yes" : "No",
        p.isPast ? "Completed" : p.local?.swapRequested ? "Swap requested" : p.local?.acknowledged ? "Acknowledged" : "Scheduled",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    ),
  );
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function TeacherExamsView({ token, session, renderAllClasses }) {
  const todayIso = useMemo(() => istTodayIso(), []);
  const storageKey = `school_erp_teacher_exams_${session?.id || "default"}`;

  const [mode, setMode] = useState("sheet"); // "sheet" | "duties" | "all"
  const [view, setView] = useState("timeline"); // "timeline" | "matrix" | "calendar"
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [shiftFilter, setShiftFilter] = useState("ALL");
  const [wingFilter, setWingFilter] = useState(null);
  const [dutyOnly, setDutyOnly] = useState(false);
  const [showHolidays, setShowHolidays] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);
  const [collapsedDays, setCollapsedDays] = useState({});
  const [expandedChips, setExpandedChips] = useState({});
  const [matrixUpcomingOnly, setMatrixUpcomingOnly] = useState(true);
  const [dutyFilter, setDutyFilter] = useState("upcoming");

  const todayDateObj = useMemo(() => parseIso(todayIso), [todayIso]);
  const [calYear, setCalYear] = useState(todayDateObj.getFullYear());
  const [calMonth, setCalMonth] = useState(todayDateObj.getMonth());
  const [calSelected, setCalSelected] = useState(todayIso);
  const [mcYear, setMcYear] = useState(todayDateObj.getFullYear());
  const [mcMonth, setMcMonth] = useState(todayDateObj.getMonth());

  const [localMap, setLocalMap] = useState(() => readLocalState(storageKey));
  const [activeDrawerId, setActiveDrawerId] = useState(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [swapPaperId, setSwapPaperId] = useState(null);
  const [swapTeacher, setSwapTeacher] = useState("Any available teacher");
  const [swapReason, setSwapReason] = useState("Schedule clash");
  const [swapNote, setSwapNote] = useState("");
  const [pulsingDate, setPulsingDate] = useState("");
  const [toast, setToast] = useState(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(localMap));
    } catch {
      // Ignore storage quota issues
    }
  }, [storageKey, localMap]);

  function showToast(msg, color = "#0B63F6", undoFn = null) {
    setToast({ msg, color, undoFn, id: globalThis.crypto.randomUUID() });
  }

  useEffect(() => {
    if (!toast) return undefined;
    const t = window.setTimeout(() => setToast(null), toast.undoFn ? 4500 : 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const query = useQuery({
    queryKey: ["sheets", token, "teacher", session?.id],
    gcTime: 0,
    queryFn: ({ signal }) => getSheets(token, "teacher", session?.id, signal),
  });

  const exams = useMemo(() => query.data?.exams ?? [], [query.data?.exams]);

  // Merge duplicate papers across sections into clean slots
  const { papers, nonExamDays, allGrades, examRangeLabel } = useMemo(() => {
    const slotMap = new Map();
    const leaves = new Map();
    const gradesSet = new Set();

    for (const exam of exams) {
      for (const r of exam.rows ?? []) {
        if (!r.date) continue;
        if (isLeaveRow(r)) {
          if (!leaves.has(r.date)) {
            leaves.set(r.date, {
              type: r.subject === "Preparation leave" ? "prep" : "holiday",
              label: r.subject,
            });
          }
          continue;
        }
        const key = `${exam.id}::${r.date}::${r.start || ""}::${r.end || ""}::${r.subject}::${r.room || ""}::${r.duty ? "1" : "0"}`;
        if (!slotMap.has(key)) {
          slotMap.set(key, {
            id: key,
            examId: exam.id,
            examName: exam.name,
            notice: exam.notice || "",
            date: r.date,
            start: r.start || "",
            end: r.end || "",
            subject: r.subject || "Exam",
            room: r.room || "",
            duty: Boolean(r.duty),
            shift: shiftOfTime(r.start),
            sections: r.section ? [r.section] : [],
            isPast: r.date < todayIso,
            local: localMap[key] || {},
          });
        } else {
          const entry = slotMap.get(key);
          if (r.section && !entry.sections.includes(r.section)) entry.sections.push(r.section);
        }
        if (r.section) gradesSet.add(baseGrade(r.section));
      }
    }

    const list = Array.from(slotMap.values()).sort(
      (a, b) =>
        (a.date + a.start).localeCompare(b.date + b.start) ||
        (b.duty ? 1 : 0) - (a.duty ? 1 : 0) ||
        a.subject.localeCompare(b.subject),
    );
    const dates = list.map((p) => p.date).sort();
    const range =
      dates.length > 0
        ? dates[0] === dates[dates.length - 1]
          ? fmtShort(dates[0])
          : `${fmtShort(dates[0])} – ${fmtShort(dates[dates.length - 1])}`
        : "Schedule pending";
    const sortedGrades = Array.from(gradesSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    return {
      papers: list,
      nonExamDays: leaves,
      allGrades: sortedGrades,
      examRangeLabel: range,
    };
  }, [exams, todayIso, localMap]);

  const allExamDates = useMemo(() => Array.from(new Set(papers.map((p) => p.date))).sort(), [papers]);
  const completedExamDates = useMemo(() => allExamDates.filter((d) => d < todayIso), [allExamDates, todayIso]);
  const upcomingExamDates = useMemo(() => allExamDates.filter((d) => d >= todayIso), [allExamDates, todayIso]);

  const duties = useMemo(() => papers.filter((p) => p.duty), [papers]);
  const upcomingDuties = useMemo(() => duties.filter((p) => !p.isPast), [duties]);
  const completedDuties = useMemo(() => duties.filter((p) => p.isPast), [duties]);
  const ackCount = useMemo(
    () => upcomingDuties.filter((p) => p.local?.acknowledged).length,
    [upcomingDuties],
  );
  const nextDuty = upcomingDuties[0] ?? papers.find((p) => !p.isPast) ?? null;

  const hasFilters = Boolean(
    search.trim() || classFilter !== "ALL" || shiftFilter !== "ALL" || wingFilter || dutyOnly || showHolidays,
  );

  function resetFilters() {
    setSearch("");
    setClassFilter("ALL");
    setShiftFilter("ALL");
    setWingFilter(null);
    setDutyOnly(false);
    setShowHolidays(false);
  }

  const filteredPapers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return papers.filter((p) => {
      if (dutyOnly && !p.duty) return false;
      if (shiftFilter !== "ALL" && p.shift !== shiftFilter) return false;
      if (classFilter !== "ALL" && !p.sections.some((s) => baseGrade(s) === classFilter)) return false;
      if (wingFilter && !p.sections.some((s) => wingOfGrade(baseGrade(s)) === wingFilter)) return false;
      if (q) {
        const hay = `${p.subject} ${p.sections.join(" ")} ${p.room} ${p.date} ${p.examName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [papers, dutyOnly, shiftFilter, classFilter, wingFilter, search]);

  function updateLocal(id, patch) {
    setLocalMap((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), ...patch } }));
  }

  function toggleAcknowledge(paper, e) {
    e?.stopPropagation();
    const prev = Boolean(paper.local?.acknowledged);
    updateLocal(paper.id, { acknowledged: !prev });
    showToast(
      !prev ? `Acknowledged ${paper.subject} duty` : `Unacknowledged ${paper.subject} duty`,
      "#0FA968",
      () => updateLocal(paper.id, { acknowledged: prev }),
    );
  }

  function acknowledgeAllUpcoming() {
    const prev = upcomingDuties.map((d) => ({ id: d.id, ack: Boolean(d.local?.acknowledged) }));
    setLocalMap((current) => {
      const next = { ...current };
      for (const d of upcomingDuties) {
        next[d.id] = { ...(next[d.id] || {}), acknowledged: true };
      }
      return next;
    });
    showToast(`Acknowledged all ${upcomingDuties.length} upcoming duties`, "#0FA968", () => {
      setLocalMap((current) => {
        const next = { ...current };
        for (const item of prev) {
          next[item.id] = { ...(next[item.id] || {}), acknowledged: item.ack };
        }
        return next;
      });
    });
  }

  function openPaperDrawer(paper) {
    setActiveDrawerId(paper.id);
    setNoteDraft(paper.local?.note || "");
  }

  function openSwapModal(paper, e) {
    e?.stopPropagation();
    setSwapPaperId(paper.id);
    setSwapNote("");
  }

  function submitSwap(e) {
    e.preventDefault();
    const target = papers.find((p) => p.id === swapPaperId);
    if (!target) return;
    const prev = Boolean(target.local?.swapRequested);
    updateLocal(target.id, {
      swapRequested: true,
      swapInfo: { teacher: swapTeacher, reason: swapReason, note: swapNote.trim() },
    });
    setSwapPaperId(null);
    showToast(`Swap requested for ${target.subject} (${fmtShort(target.date)})`, "#F59E0B", () => {
      updateLocal(target.id, { swapRequested: prev });
    });
  }

  function jumpToDate(iso) {
    setMode("sheet");
    if (view === "calendar") {
      setCalSelected(iso);
      const dt = parseIso(iso);
      setCalYear(dt.getFullYear());
      setCalMonth(dt.getMonth());
      return;
    }
    setView("timeline");
    if (iso < todayIso) setPastOpen(true);
    if (nonExamDays.has(iso)) setShowHolidays(true);
    setCollapsedDays((prev) => ({ ...prev, [iso]: false }));
    setTimeout(() => {
      const el = document.getElementById(`exam-day-${iso}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setPulsingDate(iso);
        setTimeout(() => setPulsingDate(""), 1200);
      }
    }, 60);
  }

  function handlePrint() {
    const prev = globalThis.document.title;
    globalThis.document.title = "Exam_Schedule_And_Duties";
    window.print();
    setTimeout(() => {
      globalThis.document.title = prev;
    }, 500);
  }

  const activePaper = activeDrawerId ? papers.find((p) => p.id === activeDrawerId) ?? null : null;
  const swapPaper = swapPaperId ? papers.find((p) => p.id === swapPaperId) ?? null : null;

  // Mini calendar cells
  const mcTitle = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(
    new Date(mcYear, mcMonth, 1),
  );
  const mcCells = useMemo(() => {
    const first = new Date(mcYear, mcMonth, 1).getDay();
    const off = first === 0 ? 6 : first - 1;
    const dim = new Date(mcYear, mcMonth + 1, 0).getDate();
    const list = [];
    for (let i = 0; i < off; i += 1) list.push({ key: `e-${i}`, empty: true });
    for (let d = 1; d <= dim; d += 1) {
      const iso = `${mcYear}-${String(mcMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      list.push({ key: iso, day: d, iso });
    }
    return list;
  }, [mcYear, mcMonth]);

  // Full calendar view cells
  const calTitle = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(
    new Date(calYear, calMonth, 1),
  );
  const calCells = useMemo(() => {
    const first = new Date(calYear, calMonth, 1).getDay();
    const off = first === 0 ? 6 : first - 1;
    const dim = new Date(calYear, calMonth + 1, 0).getDate();
    const prevDim = new Date(calYear, calMonth, 0).getDate();
    const list = [];
    for (let i = off - 1; i >= 0; i -= 1) {
      list.push({ key: `p-${i}`, day: prevDim - i, out: true });
    }
    for (let d = 1; d <= dim; d += 1) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      list.push({ key: iso, day: d, iso, out: false });
    }
    return list;
  }, [calYear, calMonth]);

  // Timeline groupings
  const { pastDates, upcomingDates, byDate } = useMemo(() => {
    const map = new Map();
    for (const p of filteredPapers) {
      if (!map.has(p.date)) map.set(p.date, []);
      map.get(p.date).push(p);
    }
    const dates = new Set(map.keys());
    if (showHolidays) {
      for (const d of nonExamDays.keys()) dates.add(d);
    }
    const sorted = Array.from(dates).sort();
    return {
      pastDates: sorted.filter((d) => d < todayIso),
      upcomingDates: sorted.filter((d) => d > todayIso),
      byDate: map,
    };
  }, [filteredPapers, showHolidays, nonExamDays, todayIso]);

  const dutyPct = duties.length ? Math.round((completedDuties.length / duties.length) * 100) : 0;
  const dayPct = allExamDates.length ? Math.round((completedExamDates.length / allExamDates.length) * 100) : 0;

  function renderPaperRow(p) {
    const expanded = Boolean(expandedChips[p.id]);
    const visibleSections = expanded ? p.sections : p.sections.slice(0, 5);
    const extra = p.sections.length - 5;

    return (
      <div
        key={p.id}
        role="button"
        tabIndex={0}
        onClick={() => openPaperDrawer(p)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPaperDrawer(p);
          }
        }}
        className={cn(
          "flex cursor-pointer flex-col gap-2 border-b border-[#EEF2F6] border-l-[3px] px-4 py-3 transition-colors last:border-b-0 sm:flex-row sm:items-center sm:gap-4",
          p.duty
            ? "border-l-[#0FA968] bg-[#ECFDF5]/35 hover:bg-[#ECFDF5]/60"
            : "border-l-transparent hover:bg-[#F8FAFC]",
        )}
      >
        <div className="w-[110px] shrink-0 tabular-nums">
          <div className="text-[12.5px] font-bold text-[#08254F]">
            {p.start && p.end ? `${p.start}–${p.end}` : "Time TBA"}
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-[#64748B]">{p.shift} shift</div>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <strong className="text-[14px] font-extrabold text-[#08254F]">{p.subject}</strong>
            {p.duty && (
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold",
                  p.local?.swapRequested
                    ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]"
                    : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
                )}
              >
                {p.local?.swapRequested
                  ? "Swap requested"
                  : p.local?.acknowledged
                    ? "✓ Invigilation duty"
                    : "Invigilation duty"}
              </span>
            )}
            {p.local?.note && (
              <span className="size-2 rounded-full bg-[#F59E0B]" title="Personal note saved" />
            )}
          </div>
          {p.sections.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleSections.map((sec) => (
                <span
                  key={sec}
                  className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#334866]"
                >
                  {sec}
                </span>
              ))}
              {extra > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedChips((prev) => ({ ...prev, [p.id]: !prev[p.id] }));
                  }}
                  className="rounded-md border border-[#BFDBFE] bg-white px-2 py-0.5 text-[11px] font-bold text-[#0B63F6] hover:bg-[#EEF4FF]"
                >
                  {expanded ? "Show less" : `+${extra} more`}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-dashed border-[#EEF2F6] pt-2 text-right sm:border-t-0 sm:pt-0">
          <div>
            <div className="text-[12px] font-bold text-[#08254F]">{p.room || "Room TBA"}</div>
            <div className="text-[11px] text-[#64748B]">{p.examName}</div>
          </div>
          <span className="hidden text-base text-[#94A3B8] sm:inline" aria-hidden="true">›</span>
        </div>
      </div>
    );
  }

  function renderDayCard(iso, list, isPast) {
    const dd = diffDays(iso, todayIso);
    const dutyCnt = list.filter((p) => p.duty).length;
    const collapsed = Boolean(collapsedDays[iso]);
    return (
      <div
        key={iso}
        id={`exam-day-${iso}`}
        className={cn(
          "overflow-hidden rounded-[14px] border bg-white transition-shadow",
          isPast ? "border-[#E2E8F0] bg-[#FAFBFD] opacity-80" : "border-[#E2E8F0]",
          pulsingDate === iso && "ring-4 ring-[#0B63F6]/25 border-[#0B63F6]",
        )}
      >
        <button
          type="button"
          onClick={() => setCollapsedDays((prev) => ({ ...prev, [iso]: !prev[iso] }))}
          aria-expanded={!collapsed}
          className={cn(
            "flex w-full flex-wrap items-center justify-between gap-2 bg-[#F8FAFC] px-4 py-2.5 text-left",
            !collapsed && "border-b border-[#EEF2F6]",
          )}
        >
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[13.5px] font-extrabold text-[#08254F] tabular-nums">{fmtDayHeader(iso)}</span>
            {isPast ? (
              <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[10.5px] font-bold text-[#334866]">
                Completed
              </span>
            ) : dd === 0 ? (
              <span className="rounded-full bg-[#0B63F6] px-2 py-0.5 text-[10.5px] font-bold text-white">Today</span>
            ) : dd <= 7 ? (
              <span className="rounded-full border border-[#FDE68A] bg-[#FFF7E6] px-2 py-0.5 text-[10.5px] font-bold text-[#B45309] tabular-nums">
                In {dd} day{dd === 1 ? "" : "s"}
              </span>
            ) : (
              <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[10.5px] font-bold text-[#334866] tabular-nums">
                In {dd} days
              </span>
            )}
          </span>
          <span className="flex items-center gap-1.5 tabular-nums">
            <span className="rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10.5px] font-bold text-[#334866]">
              {list.length} slot{list.length === 1 ? "" : "s"}
            </span>
            {dutyCnt > 0 && (
              <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10.5px] font-bold text-[#047857]">
                {dutyCnt} duty
              </span>
            )}
            <ChevronDown
              size={15}
              className={cn("text-[#64748B] transition-transform", collapsed && "-rotate-90")}
              aria-hidden="true"
            />
          </span>
        </button>
        {!collapsed && <div>{list.map(renderPaperRow)}</div>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. Compact Header Card */}
      <section className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white px-5.5 py-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-[#0B63F6]" />
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[1.45rem] leading-tight font-extrabold tracking-[-0.025em] text-[#08254F]">
              Exam date sheets
            </h1>
            {session?.name && (
              <span className="inline-flex items-center rounded-full bg-[#0B63F6] px-2.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                {session.name}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
              <span className="size-1.5 rounded-full bg-[#0FA968]" aria-hidden="true" />
              Published
            </span>
          </div>
          <p className="mt-1 text-[13px] font-medium text-[#334866] tabular-nums">
            {exams.length > 0
              ? `${exams.map((e) => e.name).join(" · ")} · ${examRangeLabel} · ${allGrades.length} classes`
              : query.data?.school || "View published exam schedules and invigilation duties."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {papers.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  downloadCsv(mode === "duties" ? duties : filteredPapers, "exam_date_sheet.csv");
                  showToast("Exported exam_date_sheet.csv", "#0FA968");
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3.5 text-[12.5px] font-bold text-[#08254F] hover:bg-[#F8FAFC]"
              >
                <Download size={14} aria-hidden="true" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0B63F6] px-4 text-[12.5px] font-bold text-white shadow-[0_3px_10px_rgba(11,99,246,0.25)] hover:bg-[#0850CA]"
              >
                <Printer size={14} aria-hidden="true" />
                Print date sheet
              </button>
            </>
          )}
        </div>
      </section>

      {/* 2. Mode Tabs & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Exam views">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sheet"}
            onClick={() => setMode("sheet")}
            className={cn(
              "inline-flex h-9.5 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition-all",
              mode === "sheet"
                ? "border-[#0B63F6] bg-[#0B63F6] text-white shadow-[0_4px_12px_rgba(11,99,246,0.28)]"
                : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1] hover:text-[#08254F]",
            )}
          >
            <CalendarDays size={15} aria-hidden="true" />
            Full date sheet
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "duties"}
            onClick={() => setMode("duties")}
            className={cn(
              "inline-flex h-9.5 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition-all",
              mode === "duties"
                ? "border-[#0B63F6] bg-[#0B63F6] text-white shadow-[0_4px_12px_rgba(11,99,246,0.28)]"
                : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1] hover:text-[#08254F]",
            )}
          >
            <ShieldCheck size={15} aria-hidden="true" />
            My duties
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                mode === "duties" ? "bg-white/22 text-white" : "bg-[#F1F5F9] text-[#334866]",
              )}
            >
              {duties.length}
            </span>
            {upcomingDuties.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums",
                  mode === "duties"
                    ? "bg-[#10B981] text-white"
                    : "border border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
                )}
              >
                {upcomingDuties.length} left
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "all"}
            onClick={() => setMode("all")}
            className={cn(
              "inline-flex h-9.5 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition-all",
              mode === "all"
                ? "border-[#0B63F6] bg-[#0B63F6] text-white shadow-[0_4px_12px_rgba(11,99,246,0.28)]"
                : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1] hover:text-[#08254F]",
            )}
          >
            <FileText size={15} aria-hidden="true" />
            All classes (PDF)
          </button>
        </div>

        {mode === "sheet" && (
          <div className="inline-flex rounded-full border border-[#DCE5F0] bg-[#E8EEF6] p-[3px]" role="tablist" aria-label="Date sheet view">
            {[
              { id: "timeline", label: "Timeline" },
              { id: "matrix", label: "Matrix" },
              { id: "calendar", label: "Calendar" },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={view === v.id}
                onClick={() => setView(v.id)}
                className={cn(
                  "h-7.5 rounded-full px-3.5 text-xs font-semibold transition-all",
                  view === v.id ? "bg-white text-[#08254F] shadow-[0_1px_3px_rgba(15,35,66,0.1)]" : "text-[#334866]",
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === "all" ? (
        renderAllClasses?.()
      ) : query.isError ? (
        <DataState kind="error" onRetry={query.refetch}>Could not load exam date sheets.</DataState>
      ) : query.isPending ? (
        <DataState kind="loading">Loading exam date sheets…</DataState>
      ) : !exams.length ? (
        <DataState>No date sheets published yet for this session.</DataState>
      ) : (
        <>
          {/* 3. Three Vibrant Gradient KPI Cards */}
          <section className="grid gap-4 md:grid-cols-3" aria-label="Exam metrics">
            <button
              type="button"
              onClick={() => setMode("duties")}
              className="group relative flex min-h-[120px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B63F6] via-[#1372F2] to-[#2594F5] p-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
            >
              <ShieldCheck size={82} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
              <div className="relative z-10">
                <p className="text-[11px] font-bold tracking-[0.06em] text-white/90 uppercase">My invigilation duties</p>
                <p className="mt-1.5 text-[2rem] leading-none font-extrabold tabular-nums">{duties.length}</p>
              </div>
              <p className="relative z-10 mt-3 text-xs font-medium text-white/92 tabular-nums">
                {upcomingDuties.length} upcoming · {completedDuties.length} completed
                {ackCount > 0 ? ` · ${ackCount} ack` : ""}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode("sheet");
                resetFilters();
              }}
              className="group relative flex min-h-[120px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#0FA968] via-[#11B36F] to-[#22C581] p-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
            >
              <FileText size={82} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
              <div className="relative z-10">
                <p className="text-[11px] font-bold tracking-[0.06em] text-white/90 uppercase">Scheduled papers</p>
                <p className="mt-1.5 text-[2rem] leading-none font-extrabold tabular-nums">{papers.length}</p>
              </div>
              <p className="relative z-10 mt-3 text-xs font-medium text-white/92 tabular-nums">
                {allExamDates.length} exam days · {allGrades.length} classes
              </p>
            </button>

            <button
              type="button"
              onClick={() => nextDuty && openPaperDrawer(nextDuty)}
              className="group relative flex min-h-[120px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#F57C00] via-[#FB8C00] to-[#FFB300] p-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
            >
              <CalendarClock size={82} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
              <div className="relative z-10">
                <p className="text-[11px] font-bold tracking-[0.06em] text-white/90 uppercase">
                  {nextDuty?.duty ? "Next duty" : "Next upcoming"}
                </p>
                <p className="mt-1.5 text-[2rem] leading-none font-extrabold tabular-nums">
                  {nextDuty ? fmtShort(nextDuty.date) : "—"}
                </p>
              </div>
              <div className="relative z-10 mt-3 flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-white/92 tabular-nums">
                  {nextDuty ? `${nextDuty.start ? `${nextDuty.start} · ` : ""}${nextDuty.subject}` : "No upcoming dates"}
                </span>
                {nextDuty && (
                  <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#D96A00]">
                    View ›
                  </span>
                )}
              </div>
            </button>
          </section>

          {/* 4. Asymmetric 2-Column Workspace */}
          <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            {/* Left Main Panel */}
            <div className="min-w-0 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
              {mode === "duties" ? (
                <>
                  <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
                    <div className="flex items-stretch gap-3">
                      <span aria-hidden="true" className="w-[3.5px] shrink-0 rounded-full bg-[#0FA968]" />
                      <div>
                        <h2 className="text-[1.05rem] font-extrabold text-[#08254F]">My invigilation duties</h2>
                        <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                          {upcomingDuties.length} upcoming · {completedDuties.length} completed
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-full border border-[#DCE5F0] bg-[#E8EEF6] p-[3px]">
                        {[
                          { id: "upcoming", label: `Upcoming (${upcomingDuties.length})` },
                          { id: "completed", label: `Completed (${completedDuties.length})` },
                          { id: "all", label: `All (${duties.length})` },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setDutyFilter(f.id)}
                            className={cn(
                              "h-7 rounded-full px-3 text-[11.5px] font-semibold transition-all",
                              dutyFilter === f.id ? "bg-white text-[#08254F] shadow-2xs" : "text-[#334866]",
                            )}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      {upcomingDuties.length > 0 && (
                        <button
                          type="button"
                          onClick={acknowledgeAllUpcoming}
                          className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                        >
                          Acknowledge all
                        </button>
                      )}
                    </div>
                  </header>

                  <div className="space-y-3 p-5">
                    {(dutyFilter === "upcoming" ? upcomingDuties : dutyFilter === "completed" ? completedDuties : duties).length === 0 ? (
                      <div className="py-12 text-center text-xs text-[#64748B]">No invigilation duties in this view.</div>
                    ) : (
                      (dutyFilter === "upcoming" ? upcomingDuties : dutyFilter === "completed" ? completedDuties : duties).map((p) => {
                        const dt = parseIso(p.date);
                        const dow = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][dt.getDay()];
                        const mon = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][dt.getMonth()];
                        return (
                          <div
                            key={p.id}
                            className={cn(
                              "flex flex-wrap items-center justify-between gap-4 rounded-[14px] border p-4 transition-all",
                              p.isPast
                                ? "border-[#E2E8F0] bg-[#F8FAFC] opacity-75"
                                : "border-[#E2E8F0] bg-white hover:border-[#A7F3D0] hover:shadow-[0_4px_14px_rgba(15,169,104,0.08)]",
                            )}
                          >
                            <div className="flex min-w-[220px] flex-1 items-center gap-3.5">
                              <div
                                className={cn(
                                  "flex h-[58px] w-[54px] shrink-0 flex-col items-center justify-center rounded-xl border leading-tight tabular-nums",
                                  p.isPast
                                    ? "border-[#E2E8F0] bg-[#F1F5F9] text-[#64748B]"
                                    : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
                                )}
                              >
                                <span className="text-[9.5px] font-bold uppercase">{dow}</span>
                                <span className="text-[19px] font-extrabold">{String(dt.getDate()).padStart(2, "0")}</span>
                                <span className="text-[9.5px] font-bold uppercase">{mon}</span>
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <strong className="text-[14.5px] font-extrabold text-[#08254F]">{p.subject}</strong>
                                  <span
                                    className={cn(
                                      "rounded-full border px-2 py-0.5 text-[10.5px] font-bold",
                                      p.isPast
                                        ? "border-[#E2E8F0] bg-[#F1F5F9] text-[#334866]"
                                        : p.local?.swapRequested
                                          ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]"
                                          : p.local?.acknowledged
                                            ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                            : "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]",
                                    )}
                                  >
                                    {p.isPast
                                      ? "Completed"
                                      : p.local?.swapRequested
                                        ? "Swap requested"
                                        : p.local?.acknowledged
                                          ? "Acknowledged"
                                          : "Pending ack"}
                                  </span>
                                </div>
                                <p className="mt-0.5 truncate text-[12.5px] font-semibold text-[#334866]">
                                  {p.sections.join(", ") || p.examName}
                                </p>
                                <p className="mt-0.5 text-[11.5px] text-[#64748B] tabular-nums">
                                  {p.start && p.end ? `${p.start}–${p.end}` : "Time TBA"} · Report {reportTime(p.start)} · {p.room || "Room TBA"}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {!p.isPast && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => toggleAcknowledge(p, e)}
                                    className={cn(
                                      "inline-flex h-8 items-center rounded-full px-3 text-xs font-bold transition-colors",
                                      p.local?.acknowledged
                                        ? "border border-[#E2E8F0] bg-white text-[#08254F] hover:bg-[#F8FAFC]"
                                        : "bg-[#0FA968] text-white hover:bg-[#0B8753]",
                                    )}
                                  >
                                    {p.local?.acknowledged ? "Acknowledged ✓" : "Acknowledge"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => openSwapModal(p, e)}
                                    className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                                  >
                                    Request swap
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => openPaperDrawer(p)}
                                className="inline-flex h-8 items-center rounded-full px-3 text-xs font-bold text-[#334866] hover:bg-[#F1F5F9] hover:text-[#08254F]"
                              >
                                Details ›
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                <>
                  <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
                    <div className="flex items-stretch gap-3">
                      <span aria-hidden="true" className="w-[3.5px] shrink-0 rounded-full bg-[#0FA968]" />
                      <div>
                        <h2 className="text-[1.05rem] font-extrabold text-[#08254F]">
                          {exams.map((e) => e.name).join(" · ")}
                        </h2>
                        <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">{examRangeLabel}</p>
                      </div>
                    </div>
                    <span className="inline-flex items-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#047857] tabular-nums">
                      {upcomingExamDates.length} upcoming days · {upcomingDuties.length} duties
                    </span>
                  </header>

                  {/* Unified 36px Filter Bar */}
                  <div className="flex flex-wrap items-center gap-2 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3 print:hidden">
                    <div className="relative min-w-[180px] max-w-[240px] flex-1">
                      <Search size={13} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]" />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search subject, class, or room…"
                        className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-white pr-3 pl-8 text-[12.5px] text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                      />
                    </div>
                    <select
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                      aria-label="Filter by class"
                      className="h-9 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[12.5px] font-medium text-[#08254F]"
                    >
                      <option value="ALL">All classes</option>
                      {allGrades.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                    <select
                      value={shiftFilter}
                      onChange={(e) => setShiftFilter(e.target.value)}
                      aria-label="Filter by shift"
                      className="h-9 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[12.5px] font-medium text-[#08254F]"
                    >
                      <option value="ALL">All shifts</option>
                      <option value="AM">Morning</option>
                      <option value="PM">Afternoon</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setDutyOnly((v) => !v)}
                      className={cn(
                        "inline-flex h-9 items-center rounded-[10px] border px-3 text-xs font-semibold transition-colors",
                        dutyOnly
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                          : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1]",
                      )}
                    >
                      Invigilation only
                    </button>
                    {nonExamDays.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowHolidays((v) => !v)}
                        className={cn(
                          "inline-flex h-9 items-center rounded-[10px] border px-3 text-xs font-semibold transition-colors",
                          showHolidays
                            ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]"
                            : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1]",
                        )}
                      >
                        Show holidays &amp; prep
                      </button>
                    )}
                    {hasFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="ml-auto rounded-md px-2 py-1 text-xs font-bold text-[#0B63F6] hover:bg-[#EEF4FF]"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  {/* VIEW A: TIMELINE */}
                  {view === "timeline" && (
                    <div className="space-y-3.5 p-5">
                      {pastDates.length > 0 && (
                        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                          <button
                            type="button"
                            onClick={() => setPastOpen((v) => !v)}
                            aria-expanded={pastOpen}
                            className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-[12.5px] font-bold text-[#334866] hover:bg-[#F1F5F9]"
                          >
                            <span className="tabular-nums">
                              Completed &amp; past days ({pastDates.filter((d) => byDate.has(d)).length} exam days)
                            </span>
                            <ChevronDown
                              size={15}
                              className={cn("text-[#64748B] transition-transform", pastOpen && "rotate-180")}
                              aria-hidden="true"
                            />
                          </button>
                          {pastOpen && (
                            <div className="space-y-2.5 px-3 pb-3">
                              {pastDates.map((d) =>
                                byDate.has(d) ? (
                                  renderDayCard(d, byDate.get(d), true)
                                ) : (
                                  <div
                                    key={d}
                                    id={`exam-day-${d}`}
                                    className="flex h-10 items-center justify-between rounded-[10px] border border-dashed border-[#CBD5E1] bg-white px-3.5 text-xs text-[#64748B]"
                                  >
                                    <span><strong>{fmtDayHeader(d)}</strong> · {nonExamDays.get(d)?.label}</span>
                                    <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10.5px] font-bold">Holiday</span>
                                  </div>
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#BFDBFE] bg-[#EEF4FF] px-3.5 py-2 text-[12.5px] font-bold text-[#0B63F6]">
                        <span className="inline-flex items-center gap-2">
                          <span className="size-2 rounded-full bg-[#0B63F6] shadow-[0_0_0_3px_rgba(11,99,246,0.2)]" aria-hidden="true" />
                          Today · {fmtDayHeader(todayIso)}
                        </span>
                        {byDate.has(todayIso) && (
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-bold text-[#0B63F6]">
                            {byDate.get(todayIso).length} exam slot{byDate.get(todayIso).length === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>

                      {byDate.has(todayIso) && renderDayCard(todayIso, byDate.get(todayIso), false)}

                      {filteredPapers.length === 0 ? (
                        <div className="flex flex-col items-center gap-2.5 py-12 text-center text-[13px] text-[#64748B]">
                          <strong>No exam slots match your active filters.</strong>
                          <button
                            type="button"
                            onClick={resetFilters}
                            className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                          >
                            Reset filters
                          </button>
                        </div>
                      ) : upcomingDates.length === 0 && !byDate.has(todayIso) ? (
                        <div className="py-10 text-center text-xs text-[#64748B]">
                          No upcoming exam slots match your filters.
                        </div>
                      ) : (
                        upcomingDates.map((d) =>
                          byDate.has(d) ? (
                            renderDayCard(d, byDate.get(d), false)
                          ) : (
                            <div
                              key={d}
                              id={`exam-day-${d}`}
                              className={cn(
                                "flex h-10 items-center justify-between rounded-[10px] border border-dashed px-3.5 text-xs",
                                nonExamDays.get(d)?.type === "prep"
                                  ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]"
                                  : "border-[#CBD5E1] bg-[#F8FAFC] text-[#64748B]",
                              )}
                            >
                              <span><strong>{fmtDayHeader(d)}</strong> · {nonExamDays.get(d)?.label}</span>
                              <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10.5px] font-bold">
                                {nonExamDays.get(d)?.type === "prep" ? "Prep" : "Holiday"}
                              </span>
                            </div>
                          ),
                        )
                      )}
                    </div>
                  )}

                  {/* VIEW B: MATRIX (Class × Date) */}
                  {view === "matrix" && (() => {
                    const dates = matrixUpcomingOnly ? upcomingExamDates : allExamDates;
                    return (
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-[#334866] select-none">
                            <input
                              type="checkbox"
                              checked={matrixUpcomingOnly}
                              onChange={(e) => setMatrixUpcomingOnly(e.target.checked)}
                              className="accent-[#0B63F6]"
                            />
                            Upcoming dates only
                          </label>
                          <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-bold text-[#334866] tabular-nums">
                            {dates.length} exam dates
                          </span>
                        </div>
                        <div className="overflow-x-auto border-y border-[#EEF2F6]">
                          <table className="w-full border-collapse text-xs">
                            <thead>
                              <tr>
                                <th className="sticky left-0 z-10 min-w-[110px] border-r border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-left text-[11px] font-bold text-[#64748B]">
                                  Class
                                </th>
                                {dates.map((d) => (
                                  <th key={d} className="whitespace-nowrap border-r border-b border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2.5 text-center text-[11px] font-bold text-[#64748B] tabular-nums">
                                    {fmtShort(d)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {allGrades.map((g) => (
                                <tr key={g}>
                                  <td className="sticky left-0 z-10 border-r border-b border-[#EEF2F6] bg-white px-4 py-2 font-bold text-[#08254F]">
                                    {g}
                                  </td>
                                  {dates.map((d) => {
                                    const matches = filteredPapers.filter(
                                      (p) => p.date === d && p.sections.some((s) => baseGrade(s) === g),
                                    );
                                    if (!matches.length) {
                                      return (
                                        <td key={d} className="min-w-[76px] border-r border-b border-[#EEF2F6] p-1.5 text-center text-[#CBD5E1]">
                                          —
                                        </td>
                                      );
                                    }
                                    const pick = matches.find((p) => p.duty) || matches[0];
                                    return (
                                      <td key={d} className="min-w-[76px] border-r border-b border-[#EEF2F6] p-1.5 text-center">
                                        <button
                                          type="button"
                                          onClick={() => openPaperDrawer(pick)}
                                          title={`${pick.subject} (${pick.start}–${pick.end})`}
                                          className={cn(
                                            "inline-flex w-full items-center justify-center gap-1 rounded-[7px] border-[1.5px] px-1.5 py-1 text-[11px] font-bold transition-transform hover:scale-105",
                                            pick.duty
                                              ? "border-[#0FA968] bg-[#ECFDF5] text-[#047857]"
                                              : "border-transparent bg-[#F1F5F9] text-[#08254F]",
                                          )}
                                        >
                                          <span>{subjAbbr(pick.subject)}</span>
                                          <span className="text-[9px] font-semibold opacity-70">{pick.shift}</span>
                                        </button>
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 px-5 py-2.5 text-[11.5px] text-[#64748B]">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-full bg-[#0FA968]" aria-hidden="true" />
                            Emerald ring = Your invigilation duty
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-full bg-[#94A3B8]" aria-hidden="true" />
                            Click any cell for details
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* VIEW C: CALENDAR */}
                  {view === "calendar" && (
                    <div className="space-y-4 p-5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[15px] font-extrabold text-[#08254F] tabular-nums">{calTitle}</h3>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (calMonth === 0) {
                                setCalMonth(11);
                                setCalYear((y) => y - 1);
                              } else setCalMonth((m) => m - 1);
                            }}
                            aria-label="Previous month"
                            className="grid size-7.5 place-items-center rounded-lg border border-[#E2E8F0] text-[#334866] hover:bg-[#F8FAFC]"
                          >
                            <ChevronLeft size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (calMonth === 11) {
                                setCalMonth(0);
                                setCalYear((y) => y + 1);
                              } else setCalMonth((m) => m + 1);
                            }}
                            aria-label="Next month"
                            className="grid size-7.5 place-items-center rounded-lg border border-[#E2E8F0] text-[#334866] hover:bg-[#F8FAFC]"
                          >
                            <ChevronRight size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-7 overflow-hidden rounded-xl border-t border-l border-[#E2E8F0]">
                        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                          <div key={d} className="border-r border-b border-[#E2E8F0] bg-[#F8FAFC] py-2 text-center text-[11px] font-bold text-[#64748B]">
                            {d}
                          </div>
                        ))}
                        {calCells.map((cell) => {
                          if (cell.out) {
                            return (
                              <div key={cell.key} className="min-h-[88px] border-r border-b border-[#E2E8F0] bg-[#FAFBFD] p-1.5 text-xs text-[#CBD5E1]">
                                {cell.day}
                              </div>
                            );
                          }
                          const list = filteredPapers.filter((p) => p.date === cell.iso);
                          const ne = nonExamDays.get(cell.iso);
                          const isToday = cell.iso === todayIso;
                          const isSel = cell.iso === calSelected;
                          return (
                            <button
                              key={cell.key}
                              type="button"
                              onClick={() => setCalSelected(cell.iso)}
                              className={cn(
                                "flex min-h-[88px] flex-col gap-1 border-r border-b border-[#E2E8F0] bg-white p-1.5 text-left transition-colors hover:bg-[#F8FAFC]",
                                isSel && "bg-[#EFF6FF] shadow-[inset_0_0_0_2px_#0B63F6]",
                              )}
                            >
                              <span
                                className={cn(
                                  "grid size-6 place-items-center rounded-full text-[11.5px] font-bold tabular-nums",
                                  isToday ? "bg-[#0B63F6] text-white" : "text-[#08254F]",
                                )}
                              >
                                {cell.day}
                              </span>
                              {list.slice(0, 2).map((p) => (
                                <span
                                  key={p.id}
                                  className={cn(
                                    "w-full truncate rounded px-1.5 py-0.5 text-[10px] font-semibold",
                                    p.duty ? "bg-[#ECFDF5] text-[#047857]" : "bg-[#EEF4FF] text-[#0B63F6]",
                                  )}
                                >
                                  {p.subject}
                                </span>
                              ))}
                              {list.length > 2 && (
                                <span className="w-full rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B]">
                                  +{list.length - 2} more
                                </span>
                              )}
                              {list.length === 0 && ne && (
                                <span
                                  className={cn(
                                    "w-full truncate rounded px-1.5 py-0.5 text-[10px] font-semibold",
                                    ne.type === "prep" ? "bg-[#FFF7E6] text-[#B45309]" : "bg-[#F1F5F9] text-[#64748B]",
                                  )}
                                >
                                  {ne.type === "prep" ? "Prep leave" : "Holiday"}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div className="overflow-hidden rounded-xl border border-[#DCE8F8] bg-white">
                        <div className="flex items-center justify-between border-b border-[#EEF2F6] bg-[#F8FAFC] px-4 py-2.5">
                          <strong className="text-[13px] font-extrabold text-[#08254F] tabular-nums">
                            Selected day · {fmtDayHeader(calSelected)}
                          </strong>
                          <span className="rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10.5px] font-bold text-[#334866] tabular-nums">
                            {filteredPapers.filter((p) => p.date === calSelected).length} slots
                          </span>
                        </div>
                        {filteredPapers.filter((p) => p.date === calSelected).length > 0 ? (
                          <div>{filteredPapers.filter((p) => p.date === calSelected).map(renderPaperRow)}</div>
                        ) : (
                          <div className="p-5 text-center text-xs text-[#64748B]">
                            {nonExamDays.get(calSelected)?.label || "No exams scheduled on this date."}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Right Sticky Companion Rail */}
            <aside className="space-y-4 print:hidden xl:sticky xl:top-20">
              {/* Next Duty Spotlight */}
              {nextDuty && (
                <div className="flex flex-col gap-2.5 rounded-2xl border border-[#A7F3D0] bg-gradient-to-br from-[#ECFDF5] to-[#EFF6FF] p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
                      <span className="size-1.5 rounded-full bg-[#0FA968]" aria-hidden="true" />
                      {nextDuty.duty ? "Next duty" : "Next exam"}
                    </span>
                    <span className="rounded-full border border-[#FDE68A] bg-[#FFF7E6] px-2 py-0.5 text-[10.5px] font-bold text-[#B45309] tabular-nums">
                      {diffDays(nextDuty.date, todayIso) === 0
                        ? "Today"
                        : `In ${diffDays(nextDuty.date, todayIso)}d`}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-[15.5px] font-extrabold text-[#08254F]">{nextDuty.subject}</h3>
                    <p className="mt-0.5 text-[12.5px] font-semibold text-[#334866]">
                      {nextDuty.sections.slice(0, 2).join(", ") || nextDuty.examName}
                    </p>
                    <p className="mt-1 text-[11.5px] text-[#64748B] tabular-nums">
                      {fmtDayHeader(nextDuty.date)}
                      {nextDuty.start && nextDuty.end ? ` · ${nextDuty.start}–${nextDuty.end}` : ""}
                      {nextDuty.room ? ` · ${nextDuty.room}` : ""}
                    </p>
                  </div>
                  <div className="mt-1 flex gap-2">
                    {nextDuty.duty && (
                      <button
                        type="button"
                        onClick={(e) => toggleAcknowledge(nextDuty, e)}
                        className={cn(
                          "inline-flex h-8 flex-1 items-center justify-center rounded-full text-xs font-bold transition-colors",
                          nextDuty.local?.acknowledged
                            ? "border border-[#E2E8F0] bg-white text-[#08254F]"
                            : "bg-[#0FA968] text-white hover:bg-[#0B8753]",
                        )}
                      >
                        {nextDuty.local?.acknowledged ? "Acknowledged ✓" : "Acknowledge duty"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openPaperDrawer(nextDuty)}
                      className="inline-flex h-8 items-center justify-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                    >
                      Open details
                    </button>
                  </div>
                </div>
              )}

              {/* Mini Calendar */}
              <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-[13.5px] font-extrabold text-[#08254F] tabular-nums">{mcTitle}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => {
                        if (mcMonth === 0) {
                          setMcMonth(11);
                          setMcYear((y) => y - 1);
                        } else setMcMonth((m) => m - 1);
                      }}
                      className="grid size-7 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#08254F]"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => {
                        if (mcMonth === 11) {
                          setMcMonth(0);
                          setMcYear((y) => y + 1);
                        } else setMcMonth((m) => m + 1);
                      }}
                      className="grid size-7 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#08254F]"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-0.5 text-center">
                  {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                    <span key={`${d}-${i}`} className="py-1 text-[10px] font-bold text-[#64748B]">{d}</span>
                  ))}
                  {mcCells.map((c) => {
                    if (c.empty) return <span key={c.key} className="h-8" />;
                    const dayItems = papers.filter((p) => p.date === c.iso);
                    const ne = nonExamDays.get(c.iso);
                    let dot = "";
                    if (dayItems.some((p) => p.duty)) dot = "#0FA968";
                    else if (dayItems.length) dot = "#0B63F6";
                    else if (ne?.type === "prep") dot = "#F59E0B";
                    else if (ne) dot = "#94A3B8";
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => jumpToDate(c.iso)}
                        className={cn(
                          "relative inline-flex h-8 items-center justify-center rounded-lg text-[11.5px] tabular-nums transition-colors hover:bg-[#EEF4FF] hover:text-[#0B63F6]",
                          c.iso === todayIso ? "font-extrabold text-[#0B63F6] shadow-[inset_0_0_0_2px_#0B63F6]" : "font-medium text-[#0F172A]",
                        )}
                      >
                        {c.day}
                        {dot && (
                          <span
                            className="absolute bottom-0.5 size-1 rounded-full"
                            style={{ backgroundColor: dot }}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex flex-wrap justify-between gap-2 border-t border-[#EEF2F6] pt-2 text-[10.5px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1"><span className="size-1.5 rounded-full bg-[#0FA968]" />Duty</span>
                  <span className="inline-flex items-center gap-1"><span className="size-1.5 rounded-full bg-[#0B63F6]" />Exam</span>
                  <span className="inline-flex items-center gap-1"><span className="size-1.5 rounded-full bg-[#F59E0B]" />Prep</span>
                  <span className="inline-flex items-center gap-1"><span className="size-1.5 rounded-full bg-[#94A3B8]" />Holiday</span>
                </div>
              </article>

              {/* Exam Progress & Wing Breakdown */}
              <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
                <h3 className="text-[13.5px] font-extrabold text-[#08254F]">Exam progress</h3>
                <div className="mt-2.5 tabular-nums">
                  <div className="mb-1 flex justify-between text-[11.5px] font-semibold text-[#334866]">
                    <span>Invigilation duties</span>
                    <span>{completedDuties.length}/{duties.length} · {dutyPct}%</span>
                  </div>
                  <div className="h-[7px] overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div className="h-full rounded-full bg-[#0FA968] transition-all" style={{ width: `${dutyPct}%` }} />
                  </div>
                </div>
                <div className="mt-2.5 tabular-nums">
                  <div className="mb-1 flex justify-between text-[11.5px] font-semibold text-[#334866]">
                    <span>Exam days</span>
                    <span>{completedExamDates.length}/{allExamDates.length} · {dayPct}%</span>
                  </div>
                  <div className="h-[7px] overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div className="h-full rounded-full bg-[#0B63F6] transition-all" style={{ width: `${dayPct}%` }} />
                  </div>
                </div>

                <div className="mt-3 space-y-1 border-t border-[#EEF2F6] pt-2.5">
                  {WINGS.map((w) => {
                    const cnt = papers.filter((p) => p.sections.some((s) => wingOfGrade(baseGrade(s)) === w.id)).length;
                    if (cnt === 0) return null;
                    const active = wingFilter === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          setWingFilter(active ? null : w.id);
                          setMode("sheet");
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                          active
                            ? "bg-[#EEF4FF] font-bold text-[#0B63F6]"
                            : "font-medium text-[#334866] hover:bg-[#F8FAFC] hover:text-[#08254F]",
                        )}
                      >
                        <span>{w.label}</span>
                        <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[10.5px] font-bold text-[#334866] tabular-nums">
                          {cnt}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </article>

              {/* Quick Downloads */}
              <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
                <h3 className="text-[13.5px] font-extrabold text-[#08254F]">Quick downloads</h3>
                <div className="mt-2.5 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      downloadCsv(duties, "my_invigilation_duties.csv");
                      showToast("Downloaded duty roster CSV", "#0FA968");
                    }}
                    className="flex w-full items-center justify-between rounded-[9px] border border-[#EEF2F6] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#334866] hover:border-[#BFDBFE] hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                  >
                    <span>My duty roster ({duties.length})</span>
                    <span>↓ CSV</span>
                  </button>
                  {allGrades.slice(0, 3).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        downloadCsv(
                          papers.filter((p) => p.sections.some((s) => baseGrade(s) === g)),
                          `${g.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_datesheet.csv`,
                        );
                        showToast(`Downloaded ${g} date sheet CSV`, "#0FA968");
                      }}
                      className="flex w-full items-center justify-between rounded-[9px] border border-[#EEF2F6] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#334866] hover:border-[#BFDBFE] hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                    >
                      <span>{g} date sheet</span>
                      <span>↓ CSV</span>
                    </button>
                  ))}
                </div>
              </article>
            </aside>
          </section>
        </>
      )}

      {/* ==================== PAPER / DUTY DETAIL DRAWER ==================== */}
      {activePaper && (
        <div className="fixed inset-0 z-[90] flex justify-end" role="dialog" aria-modal="true" aria-label={activePaper.subject}>
          <div
            className="fixed inset-0 bg-[#0B1F3A]/42 backdrop-blur-[2px]"
            onClick={() => setActiveDrawerId(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-full max-w-[440px] flex-col bg-white shadow-[-12px_0_36px_rgba(11,31,58,0.18)]">
            <header className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4.5">
              <div>
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10.5px] font-bold",
                      activePaper.isPast
                        ? "border-[#E2E8F0] bg-[#F1F5F9] text-[#334866]"
                        : activePaper.local?.swapRequested
                          ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]"
                          : activePaper.local?.acknowledged
                            ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                            : "border-[#BFDBFE] bg-[#EEF4FF] text-[#0B63F6]",
                    )}
                  >
                    {activePaper.isPast
                      ? "Completed"
                      : activePaper.local?.swapRequested
                        ? "Swap requested"
                        : activePaper.local?.acknowledged
                          ? "Acknowledged"
                          : "Scheduled"}
                  </span>
                  {activePaper.duty && (
                    <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10.5px] font-bold text-[#047857]">
                      Invigilation duty
                    </span>
                  )}
                </div>
                <h2 className="text-[1.1rem] font-extrabold text-[#08254F]">{activePaper.subject}</h2>
                <p className="text-xs text-[#64748B]">{activePaper.examName}</p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setActiveDrawerId(null)}
                className="grid size-8 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#08254F]"
              >
                <X size={17} />
              </button>
            </header>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs tabular-nums">
                <div>
                  <p className="text-[10.5px] font-bold tracking-wide text-[#64748B] uppercase">Date</p>
                  <p className="mt-0.5 font-bold text-[#08254F]">{fmtDayHeader(activePaper.date)}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-bold tracking-wide text-[#64748B] uppercase">Time</p>
                  <p className="mt-0.5 font-bold text-[#08254F]">
                    {activePaper.start && activePaper.end ? `${activePaper.start}–${activePaper.end}` : "TBA"}
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] font-bold tracking-wide text-[#64748B] uppercase">Room</p>
                  <p className="mt-0.5 font-bold text-[#08254F]">{activePaper.room || "TBA"}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-bold tracking-wide text-[#64748B] uppercase">Reporting</p>
                  <p className="mt-0.5 font-bold text-[#08254F]">{reportTime(activePaper.start)}</p>
                </div>
              </div>

              {activePaper.duty && (
                <>
                  {!activePaper.isPast && (
                    <div className="flex gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3">
                      <button
                        type="button"
                        onClick={(e) => toggleAcknowledge(activePaper, e)}
                        className={cn(
                          "inline-flex h-8.5 flex-1 items-center justify-center rounded-full text-xs font-bold",
                          activePaper.local?.acknowledged
                            ? "border border-[#E2E8F0] bg-white text-[#08254F]"
                            : "bg-[#0FA968] text-white hover:bg-[#0B8753]",
                        )}
                      >
                        {activePaper.local?.acknowledged ? "Acknowledged ✓" : "Acknowledge duty"}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => openSwapModal(activePaper, e)}
                        className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F]"
                      >
                        Request swap
                      </button>
                    </div>
                  )}

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <strong className="text-[13px] font-extrabold text-[#08254F]">Pre-exam checklist</strong>
                      <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10.5px] font-bold text-[#047857] tabular-nums">
                        {(activePaper.local?.checklist || []).filter(Boolean).length}/{CHECKLIST_ITEMS.length} done
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {CHECKLIST_ITEMS.map((txt, idx) => {
                        const list = activePaper.local?.checklist || [];
                        const done = Boolean(list[idx]);
                        return (
                          <label
                            key={txt}
                            className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#EEF2F6] px-3 py-2 text-[12.5px] hover:bg-[#F8FAFC]"
                          >
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={(e) => {
                                const next = CHECKLIST_ITEMS.map((_, i) => (i === idx ? e.target.checked : Boolean(list[i])));
                                updateLocal(activePaper.id, { checklist: next });
                              }}
                              className="size-3.5 accent-[#0FA968]"
                            />
                            <span className={cn(done && "text-[#64748B] line-through")}>{txt}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {activePaper.sections.length > 0 && (
                <div>
                  <strong className="mb-2 block text-[13px] font-extrabold text-[#08254F]">
                    Participating classes &amp; sections
                  </strong>
                  <div className="flex flex-wrap gap-1.5">
                    {activePaper.sections.map((s) => (
                      <span key={s} className="rounded-md bg-[#F1F5F9] px-2.5 py-1 text-[11.5px] font-semibold text-[#334866]">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex flex-col gap-1.5 text-xs font-bold text-[#334866]">
                Personal prep / duty note
                <textarea
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Add a quick reminder for this exam…"
                  className="min-h-[84px] rounded-[10px] border border-[#E2E8F0] p-3 text-[13px] font-normal text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                />
              </label>
            </div>

            <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <button
                type="button"
                onClick={() => setActiveDrawerId(null)}
                className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  updateLocal(activePaper.id, { note: noteDraft.trim() });
                  setActiveDrawerId(null);
                  showToast(noteDraft.trim() ? "Note saved" : "Note cleared", "#0FA968");
                }}
                className="inline-flex h-8.5 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]"
              >
                Save note
              </button>
            </footer>
          </aside>
        </div>
      )}

      {/* ==================== REQUEST SWAP MODAL ==================== */}
      {swapPaper && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Request duty swap"
          onClick={() => setSwapPaperId(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1F3A]/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]"
          >
            <header className="flex items-center justify-between border-b border-[#EEF2F6] px-5 py-4">
              <h2 className="text-[16px] font-extrabold text-[#08254F]">Request duty swap</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSwapPaperId(null)}
                className="grid size-8 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X size={17} />
              </button>
            </header>
            <form onSubmit={submitSwap}>
              <div className="space-y-3.5 p-5">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                  <strong className="text-[#08254F]">{swapPaper.subject}</strong> · {swapPaper.sections[0] || swapPaper.examName}
                  <p className="mt-0.5 text-[#64748B] tabular-nums">
                    {fmtDayHeader(swapPaper.date)} · {swapPaper.start}–{swapPaper.end} · {swapPaper.room || "Room TBA"}
                  </p>
                </div>
                <label className="flex flex-col gap-1.5 text-xs font-bold text-[#334866]">
                  Preferred replacement
                  <input
                    type="text"
                    value={swapTeacher}
                    onChange={(e) => setSwapTeacher(e.target.value)}
                    className="h-9.5 rounded-[10px] border border-[#E2E8F0] px-3 text-[13px] font-medium text-[#08254F]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-bold text-[#334866]">
                  Reason
                  <select
                    value={swapReason}
                    onChange={(e) => setSwapReason(e.target.value)}
                    className="h-9.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[13px] font-medium text-[#08254F]"
                  >
                    <option value="Schedule clash">Schedule clash</option>
                    <option value="Medical / personal appointment">Medical / personal appointment</option>
                    <option value="Homeroom duty conflict">Homeroom duty conflict</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-bold text-[#334866]">
                  Optional note
                  <textarea
                    value={swapNote}
                    onChange={(e) => setSwapNote(e.target.value)}
                    placeholder="Add context for the exam coordinator…"
                    className="min-h-[76px] rounded-[10px] border border-[#E2E8F0] p-3 text-[13px] font-normal text-[#08254F]"
                  />
                </label>
                <p className="text-[11px] text-[#64748B]">
                  Saved locally in this browser until backend swap requests are enabled.
                </p>
              </div>
              <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
                <button
                  type="button"
                  onClick={() => setSwapPaperId(null)}
                  className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex h-8.5 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]"
                >
                  Submit request
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* ==================== TOAST ==================== */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-[200] print:hidden" role="status" aria-live="polite">
          <div className="inline-flex items-center gap-2.5 rounded-full bg-[#0F172A] px-4 py-2.5 text-xs font-medium text-white shadow-[0_12px_28px_rgba(15,23,42,0.24)]">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: toast.color }} />
            <span>{toast.msg}</span>
            {toast.undoFn && (
              <button
                type="button"
                onClick={() => {
                  toast.undoFn();
                  setToast(null);
                }}
                className="rounded-md px-1.5 py-0.5 font-bold text-[#60A5FA] hover:bg-white/10"
              >
                Undo
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
