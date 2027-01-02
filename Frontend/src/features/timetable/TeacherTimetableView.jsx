import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Download,
  FileText,
  History,
  LayoutGrid,
  ListChecks,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  downloadAcademicDocument,
  fetchTeacherLessonMaterials,
  fetchTeacherLessonPlanHistory,
  fetchTeacherLessonPlans,
  fetchTeacherSyllabi,
  fetchTeacherSyllabusHistory,
  fetchTeacherTimetable,
  fetchTeacherWeeklyTimetableContext,
  saveTeacherLessonPlan,
  uploadLessonMaterial,
  uploadTeacherSyllabus,
} from "@/api/timetable.api.js";
import { TeacherClassTimetableView } from "@/features/timetable/TeacherClassTimetableView.jsx";
import { DataState } from "@/components/ui/workspace.jsx";
import { cn } from "@/lib/utils.js";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const SECTION_TONES = [
  { bg: "bg-[#ECFDF5]", border: "border-[#A7F3D0]", rail: "border-l-[#0FA968]", text: "text-[#065F46]", badge: "bg-[#D1FAE5] text-[#065F46]", dot: "#0FA968" },
  { bg: "bg-[#EFF6FF]", border: "border-[#BFDBFE]", rail: "border-l-[#0B63F6]", text: "text-[#1E40AF]", badge: "bg-[#DBEAFE] text-[#1E40AF]", dot: "#0B63F6" },
  { bg: "bg-[#F5F3FF]", border: "border-[#DDD6FE]", rail: "border-l-[#6C3CE9]", text: "text-[#5B21B6]", badge: "bg-[#EDE9FE] text-[#5B21B6]", dot: "#6C3CE9" },
  { bg: "bg-[#FFF7ED]", border: "border-[#FED7AA]", rail: "border-l-[#EA580C]", text: "text-[#9A3412]", badge: "bg-[#FFEDD5] text-[#9A3412]", dot: "#EA580C" },
  { bg: "bg-[#ECFEFF]", border: "border-[#A5F3FC]", rail: "border-l-[#0891B2]", text: "text-[#155E75]", badge: "bg-[#CFFAFE] text-[#155E75]", dot: "#0891B2" },
];

const LESSON_TEMPLATES = {
  "Reading comprehension": "Objective: Identify main ideas, key details, and infer vocabulary meaning from the passage.\n\nActivity: Guided reading in pairs followed by 5 short comprehension questions.",
  "Grammar practice": "Objective: Apply target grammar rules accurately in affirmative, negative, and interrogative sentences.\n\nActivity: Board examples + 15-minute worksheet drill and peer check.",
  "Poetry & vocabulary": "Objective: Recite the poem with rhythm, identify rhyming pairs, and use new words in sentences.\n\nActivity: Choral reading, glossary notebook entry, and quick oral quiz.",
  "Chapter revision": "Objective: Recall key plot events, characters, and spellings from the completed chapter.\n\nActivity: Concept map recap and 10-mark quick check.",
};

function schoolToday() {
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

function toIso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getMondayOf(d) {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function getWeekDates(d) {
  const mon = getMondayOf(d);
  return Array.from({ length: 6 }, (_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
}

function fmtWeekRange(dates) {
  const a = dates[0];
  const b = dates[5];
  const mA = new Intl.DateTimeFormat("en-IN", { month: "short" }).format(a);
  const mB = new Intl.DateTimeFormat("en-IN", { month: "short" }).format(b);
  return mA === mB
    ? `${a.getDate()} – ${b.getDate()} ${mB} ${b.getFullYear()}`
    : `${a.getDate()} ${mA} – ${b.getDate()} ${mB} ${b.getFullYear()}`;
}

function fmtNiceDate(iso) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(parseIso(iso));
}

function isBreakPeriod(period) {
  const lower = String(period?.name ?? "").trim().toLowerCase();
  return lower.includes("lunch") || lower.includes("break") || lower.includes("recess");
}

function classifyWing(className) {
  const s = String(className || "").toLowerCase();
  if (/(nursery|lkg|ukg|kg|pre)/.test(s)) return "Pre-Primary";
  const match = s.match(/(\d+)/);
  if (match) {
    const n = Number(match[1]);
    if (n >= 1 && n <= 5) return "Primary";
    if (n >= 6 && n <= 8) return "Middle";
    if (n >= 9 && n <= 12) return "Senior";
  }
  return "Other";
}

function toneForSection(label) {
  const str = String(label || "");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  return SECTION_TONES[hash % SECTION_TONES.length];
}

function readSyllabusUnits(storageKey) {
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object") return {};
    const cleaned = {};
    for (const [k, val] of Object.entries(parsed)) {
      if (Array.isArray(val) && val.every((u) => u && typeof u === "object" && typeof u.title === "string")) {
        cleaned[k] = val;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function readPrepNotes(storageKey) {
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function TeacherTimetableView({ token, session, initialSectionId = "" }) {
  const todayIso = useMemo(() => schoolToday(), []);
  const prepKey = `school_erp_prep_notes_${session?.id || "default"}`;
  const syllabusUnitsKey = `school_erp_syllabus_units_${session?.id || "default"}`;

  const [classTimetableLoad, setClassTimetableLoad] = useState({ sessionId: "", data: null, error: "" });
  const [classTimetableAttempt, setClassTimetableAttempt] = useState(0);
  const [date, setDate] = useState(todayIso);
  const [schedule, setSchedule] = useState(null);
  const [plans, setPlans] = useState([]);
  const [allSyllabi, setAllSyllabi] = useState([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [schedView, setSchedView] = useState("week");
  const [classFilter, setClassFilter] = useState("ALL");
  const [dimFree, setDimFree] = useState(false);
  const [miniCalOpen, setMiniCalOpen] = useState(false);
  const [calYear, setCalYear] = useState(() => parseIso(todayIso).getFullYear());
  const [calMonth, setCalMonth] = useState(() => parseIso(todayIso).getMonth());
  const miniCalRef = useRef(null);

  const [prepNotes, setPrepNotes] = useState(() => readPrepNotes(prepKey));
  const [activePeriod, setActivePeriod] = useState(null);
  const [prepDraft, setPrepDraft] = useState("");

  // Syllabi filters & history
  const [sylSearch, setSylSearch] = useState("");
  const [sylWing, setSylWing] = useState("ALL");
  const [sylStatus, setSylStatus] = useState("ALL");
  const [sylPage, setSylPage] = useState(1);
  const [sylShowAll, setSylShowAll] = useState(false);
  const [syllabusHistoryDrawer, setSyllabusHistoryDrawer] = useState(null);
  const [syllabusUnitsMap, setSyllabusUnitsMap] = useState(() => readSyllabusUnits(syllabusUnitsKey));
  const [activeSyllabusDrawer, setActiveSyllabusDrawer] = useState(null);
  const [newUnitTitle, setNewUnitTitle] = useState("");

  // Lesson plans modal & drawers
  const [lpModalOpen, setLpModalOpen] = useState(false);
  const [planId, setPlanId] = useState("");
  const [form, setForm] = useState({ teacherAssignmentId: "", lessonDate: date, title: "", content: "", expectedVersion: 0 });
  const [historyDrawer, setHistoryDrawer] = useState(null);
  const [materialsDrawer, setMaterialsDrawer] = useState(null);

  const key = `${token}:${session?.id ?? ""}:${date}:${attempt}`;

  useEffect(() => {
    try {
      window.localStorage.setItem(prepKey, JSON.stringify(prepNotes));
    } catch {
      // Ignore storage quota issues
    }
  }, [prepKey, prepNotes]);

  useEffect(() => {
    try {
      window.localStorage.setItem(syllabusUnitsKey, JSON.stringify(syllabusUnitsMap));
    } catch {
      // Ignore storage quota issues
    }
  }, [syllabusUnitsKey, syllabusUnitsMap]);

  function getSyllabusUnits(assignmentId) {
    const list = syllabusUnitsMap[assignmentId];
    return Array.isArray(list) ? list : [];
  }

  function addSyllabusUnit(assignmentId, event) {
    event?.preventDefault();
    const title = newUnitTitle.trim();
    if (!title) return;
    const unit = {
      id: globalThis.crypto.randomUUID(),
      title,
      completed: false,
    };
    setSyllabusUnitsMap((prev) => {
      const current = Array.isArray(prev[assignmentId]) ? prev[assignmentId] : [];
      return { ...prev, [assignmentId]: [...current, unit] };
    });
    setNewUnitTitle("");
  }

  function toggleSyllabusUnit(assignmentId, unitId) {
    setSyllabusUnitsMap((prev) => {
      const current = Array.isArray(prev[assignmentId]) ? prev[assignmentId] : [];
      return {
        ...prev,
        [assignmentId]: current.map((u) => (u.id === unitId ? { ...u, completed: !u.completed } : u)),
      };
    });
  }

  function deleteSyllabusUnit(assignmentId, unitId) {
    setSyllabusUnitsMap((prev) => {
      const current = Array.isArray(prev[assignmentId]) ? prev[assignmentId] : [];
      return {
        ...prev,
        [assignmentId]: current.filter((u) => u.id !== unitId),
      };
    });
  }

  useEffect(() => {
    if (!miniCalOpen) return undefined;
    const onOutside = (e) => {
      if (miniCalRef.current && !miniCalRef.current.contains(e.target)) setMiniCalOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setMiniCalOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [miniCalOpen]);

  useEffect(() => {
    if (!session?.id) return undefined;
    const controller = new AbortController();
    fetchTeacherWeeklyTimetableContext(token, session.id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setClassTimetableLoad({ sessionId: session.id, data: result, error: "" });
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setClassTimetableLoad({ sessionId: session.id, data: null, error: failure.message });
      });
    return () => controller.abort();
  }, [token, session?.id, classTimetableAttempt]);

  useEffect(() => {
    if (!session?.id) return undefined;
    const controller = new AbortController();
    Promise.all([
      fetchTeacherTimetable(token, session.id, date, controller.signal),
      fetchTeacherLessonPlans(token, date, controller.signal),
      fetchTeacherSyllabi(token, controller.signal),
    ])
      .then(([result, saved, syllabusData]) => {
        if (!controller.signal.aborted) {
          setSchedule(result);
          setPlans(saved.plans ?? []);
          setAllSyllabi(syllabusData.syllabi ?? []);
          setLoadedKey(key);
          setError("");
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setLoadedKey(key);
          setError(failure.message);
        }
      });
    return () => controller.abort();
  }, [token, session?.id, date, key]);

  const entries = useMemo(() => (loadedKey === key ? schedule?.entries ?? [] : []), [loadedKey, key, schedule?.entries]);
  const substitutionsForDate = useMemo(() => {
    const subs = loadedKey === key ? schedule?.substitutions ?? [] : [];
    return new Map(
      subs
        .filter((item) => item.substitutionDate === date && item.status === "approved")
        .map((item) => [item.timetableEntryId, item]),
    );
  }, [loadedKey, key, schedule?.substitutions, date]);

  const displayedEntries = useMemo(() => {
    const mapped = entries.map((entry) => {
      const substitution = substitutionsForDate.get(entry.id);
      return substitution ? { ...entry, teacherName: substitution.substituteTeacherName, isSubstitution: true } : entry;
    });
    const assignedIds = new Set(entries.map((e) => e.id));
    for (const substitution of substitutionsForDate.values()) {
      if (assignedIds.has(substitution.timetableEntryId)) continue;
      const subDay = new Date(`${substitution.substitutionDate}T12:00:00+05:30`).getDay() || 7;
      mapped.push({
        id: `substitution:${substitution.id}`,
        dayOfWeek: subDay,
        startsAt: substitution.startsAt,
        endsAt: substitution.endsAt,
        className: substitution.className,
        sectionName: substitution.sectionName,
        subjectName: substitution.subjectName,
        teacherName: substitution.substituteTeacherName,
        isSubstitution: true,
      });
    }
    return mapped;
  }, [entries, substitutionsForDate]);

  const eligibleEntries = useMemo(
    () => entries.filter((item) => !item.isSubstitution || item.substitutionDate === date),
    [entries, date],
  );

  // Only show syllabi for classes/subjects the teacher actually teaches (never class-teacher-only)
  const sessionId = session?.id ?? "";
  const isHoliday = Boolean(schedule?.holiday);
  const syllabi = useMemo(() => {
    const inSession = sessionId
      ? allSyllabi.filter((item) => !item.academicSessionId || item.academicSessionId === sessionId)
      : allSyllabi;
    const taughtAssignmentIds = new Set();
    const taughtKeys = new Set();
    for (const entry of eligibleEntries) {
      if (entry.teacherAssignmentId) taughtAssignmentIds.add(String(entry.teacherAssignmentId));
      const classSecSubj = `${entry.className ?? ""}|${entry.sectionName ?? ""}|${entry.subjectName ?? ""}`.toLowerCase();
      if (classSecSubj !== "||") taughtKeys.add(classSecSubj);
      if (entry.sectionId && entry.subjectId) taughtKeys.add(`id:${entry.sectionId}|${entry.subjectId}`);
    }
    if (taughtAssignmentIds.size === 0 && taughtKeys.size === 0) {
      return loadedKey === key && isHoliday ? inSession : [];
    }
    return inSession.filter((item) => {
      if (item.teacherAssignmentId && taughtAssignmentIds.has(String(item.teacherAssignmentId))) {
        return true;
      }
      const keyByName = `${item.className ?? ""}|${item.sectionName ?? ""}|${item.subjectName ?? ""}`.toLowerCase();
      if (taughtKeys.has(keyByName)) return true;
      if (item.sectionId && item.subjectId && taughtKeys.has(`id:${item.sectionId}|${item.subjectId}`)) {
        return true;
      }
      return false;
    });
  }, [allSyllabi, eligibleEntries, sessionId, loadedKey, key, isHoliday]);

  const classTimetable = classTimetableLoad.sessionId === session?.id ? classTimetableLoad.data : null;
  const classTimetableError = classTimetableLoad.sessionId === session?.id ? classTimetableLoad.error : "";

  const [searchParams, setSearchParams] = useSearchParams();
  const hasClassTeacherSections = Boolean(classTimetable?.classTeacherSections?.length);
  const teacherTabs = [
    { id: "schedule", label: "My teaching schedule", icon: CalendarDays },
    ...(hasClassTeacherSections || initialSectionId
      ? [{ id: "class-timetable", label: "My class timetable", icon: LayoutGrid }]
      : []),
    { id: "syllabi", label: "My syllabi", count: syllabi.length, icon: BookOpen },
    { id: "lessons", label: "Lesson plans", count: plans.length, icon: FileText },
  ];
  const requestedTab = searchParams.get("tab") || (initialSectionId ? "class-timetable" : "schedule");
  const activeTab = teacherTabs.some((t) => t.id === requestedTab) ? requestedTab : "schedule";

  function selectTab(tabId) {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tabId);
    setSearchParams(next);
  }

  // Build ordered slots from periods + entries
  const slots = useMemo(() => {
    const slotMap = new Map();
    for (const period of classTimetable?.periods ?? []) {
      const k = `${period.startsAt}-${period.endsAt}`;
      slotMap.set(k, {
        id: period.id ?? k,
        name: period.name,
        startsAt: period.startsAt,
        endsAt: period.endsAt,
        isBreak: isBreakPeriod(period),
      });
    }
    for (const entry of displayedEntries) {
      const k = `${entry.startsAt}-${entry.endsAt}`;
      if (!slotMap.has(k)) {
        slotMap.set(k, {
          id: entry.periodId ?? k,
          name: entry.periodName || `${entry.startsAt}–${entry.endsAt}`,
          startsAt: entry.startsAt,
          endsAt: entry.endsAt,
          isBreak: false,
        });
      }
    }
    return [...slotMap.values()].sort(
      (a, b) => a.startsAt.localeCompare(b.startsAt) || a.endsAt.localeCompare(b.endsAt),
    );
  }, [classTimetable?.periods, displayedEntries]);

  const teachingSlots = useMemo(() => slots.filter((s) => !s.isBreak), [slots]);
  const totalWeeklySlots = teachingSlots.length * 6;
  const totalAssigned = displayedEntries.length;
  const freeSlotsCount = Math.max(0, totalWeeklySlots - totalAssigned);

  const selectedDateObj = useMemo(() => parseIso(date), [date]);
  const weekDates = useMemo(() => getWeekDates(selectedDateObj), [selectedDateObj]);
  const todayDayNum = new Date(`${todayIso}T12:00:00+05:30`).getDay() || 7;
  const todayWeekdayName = DAY_NAMES[Math.min(5, Math.max(0, todayDayNum - 1))];
  const todayEntries = useMemo(
    () =>
      displayedEntries
        .filter((e) => Number(e.dayOfWeek) === todayDayNum)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [displayedEntries, todayDayNum],
  );

  const classFilterOptions = useMemo(() => {
    const map = new Map();
    for (const e of displayedEntries) {
      const label = [e.className, e.sectionName].filter(Boolean).join(" · ");
      if (!label) continue;
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([label, count]) => ({ label, count, tone: toneForSection(label) }));
  }, [displayedEntries]);

  const miniMonthLabel = useMemo(
    () => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(new Date(calYear, calMonth, 1)),
    [calYear, calMonth],
  );
  const miniCells = useMemo(() => {
    const first = new Date(calYear, calMonth, 1).getDay();
    const dim = new Date(calYear, calMonth + 1, 0).getDate();
    const prev = new Date(calYear, calMonth, 0).getDate();
    const cells = [];
    for (let i = first - 1; i >= 0; i--) cells.push({ key: `p-${i}`, day: prev - i, out: true });
    for (let d = 1; d <= dim; d++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ key: iso, day: d, out: false, iso });
    }
    while (cells.length % 7 !== 0) {
      const n = cells.length - (first + dim) + 1;
      cells.push({ key: `n-${n}`, day: n, out: true });
    }
    return cells;
  }, [calYear, calMonth]);

  // Syllabi filtering & pagination
  const filteredSyllabi = useMemo(() => {
    const q = sylSearch.trim().toLowerCase();
    return syllabi.filter((item) => {
      const wing = classifyWing(item.className);
      if (sylWing !== "ALL" && wing !== sylWing) return false;
      if (sylStatus === "uploaded" && !item.fileName) return false;
      if (sylStatus === "missing" && item.fileName) return false;
      if (q && !`${item.className} ${item.sectionName} ${item.subjectName} ${item.fileName || ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [syllabi, sylWing, sylStatus, sylSearch]);

  const sylTotalPages = Math.max(1, Math.ceil(filteredSyllabi.length / 9));
  const safeSylPage = Math.min(sylPage, sylTotalPages);
  const sylStart = sylShowAll ? 0 : (safeSylPage - 1) * 9;
  const visibleSyllabi = sylShowAll ? filteredSyllabi : filteredSyllabi.slice(sylStart, sylStart + 9);

  function openNewPlan(defaults = {}) {
    setPlanId("");
    setForm({
      teacherAssignmentId: defaults.teacherAssignmentId || eligibleEntries[0]?.teacherAssignmentId || "",
      lessonDate: defaults.lessonDate || date,
      title: defaults.title || "",
      content: defaults.content || "",
      expectedVersion: 0,
    });
    setActivePeriod(null);
    setLpModalOpen(true);
  }

  function editPlan(plan) {
    setPlanId(plan.id);
    setForm({
      teacherAssignmentId: plan.teacherAssignmentId,
      lessonDate: plan.lessonDate,
      title: plan.title,
      content: plan.summary ?? plan.content ?? "",
      expectedVersion: plan.version,
    });
    setLpModalOpen(true);
  }

  async function savePlan(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const assignmentEntry = eligibleEntries.find((item) => item.teacherAssignmentId === form.teacherAssignmentId);
    if (!assignmentEntry) {
      setBusy(false);
      setError("Choose one of your assigned class and subject entries.");
      return;
    }
    const payload = {
      sessionId: assignmentEntry.sessionId ?? assignmentEntry.academicSessionId ?? session?.id,
      classId: assignmentEntry.classId,
      sectionId: assignmentEntry.sectionId,
      subjectId: assignmentEntry.subjectId,
      lessonDate: form.lessonDate,
      title: form.title,
      summary: form.content,
      expectedVersion: form.expectedVersion,
    };
    try {
      await saveTeacherLessonPlan(token, payload, planId || undefined);
      setNotice(planId ? "Lesson plan updated." : "Lesson plan saved.");
      setLpModalOpen(false);
      setPlanId("");
      setForm({ teacherAssignmentId: "", lessonDate: date, title: "", content: "", expectedVersion: 0 });
      setAttempt((n) => n + 1);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadSyllabus(assignmentId, file) {
    if (!file) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await uploadTeacherSyllabus(token, assignmentId, file);
      setNotice("Syllabus uploaded.");
      setAttempt((n) => n + 1);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadMaterial(savedPlanId, file) {
    if (!file) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await uploadLessonMaterial(token, savedPlanId, file);
      setNotice("Lesson material uploaded.");
      setAttempt((n) => n + 1);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function openPlanHistory(plan) {
    setError("");
    try {
      const result = await fetchTeacherLessonPlanHistory(token, plan.id);
      setHistoryDrawer({ title: plan.title, items: result.history ?? [] });
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function openPlanMaterials(plan) {
    setError("");
    try {
      const result = await fetchTeacherLessonMaterials(token, plan.id);
      setMaterialsDrawer({ title: plan.title, items: result.materials ?? [] });
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function openSyllabusHistory(item) {
    setError("");
    try {
      const result = await fetchTeacherSyllabusHistory(token, item.teacherAssignmentId);
      setSyllabusHistoryDrawer({
        title: `${item.className} · ${item.sectionName} (${item.subjectName})`,
        items: result.history ?? [],
      });
    } catch (failure) {
      setError(failure.message);
    }
  }

  function openPeriodDrawer(slotInfo) {
    setActivePeriod(slotInfo);
    setPrepDraft(prepNotes[slotInfo.noteKey] || "");
  }

  function savePrepNote() {
    if (!activePeriod) return;
    const val = prepDraft.trim();
    setPrepNotes((prev) => {
      const next = { ...prev };
      if (val) next[activePeriod.noteKey] = val;
      else delete next[activePeriod.noteKey];
      return next;
    });
    setActivePeriod(null);
    setNotice(val ? "Prep note saved." : "Prep note cleared.");
  }

  const activeDayIndex = Math.max(0, Math.min(5, weekDates.findIndex((d) => toIso(d) === date)));
  const activeDayObj = weekDates[activeDayIndex] ?? selectedDateObj;
  const activeDayNum = activeDayIndex + 1;
  const dayTaughtEntries = displayedEntries.filter((e) => Number(e.dayOfWeek) === activeDayNum);
  const dayClassNames = Array.from(
    new Set(dayTaughtEntries.map((e) => [e.className, e.sectionName].filter(Boolean).join(" · "))),
  );

  return (
    <div className="space-y-3.5">
      {/* A. Page Header Card */}
      <section className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white px-5.5 py-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-[#0B63F6]" />
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[1.45rem] leading-tight font-extrabold tracking-[-0.025em] text-[#08254F]">
              Timetable &amp; lessons
            </h1>
            {session?.name && (
              <span className="inline-flex items-center rounded-full bg-[#0B63F6] px-2.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                {session.name}
              </span>
            )}
          </div>
          <p className="mt-1 text-[13px] text-[#334866]">
            View your assigned schedule, manage your class timetable, and prepare syllabi and lesson plans.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 text-[12.5px] font-bold whitespace-nowrap text-[#08254F] hover:bg-[#F8FAFC]"
          >
            <Printer size={14} aria-hidden="true" />
            Print
          </button>
          <button
            type="button"
            onClick={() => openNewPlan()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#0B63F6] px-4 text-[12.5px] font-bold whitespace-nowrap text-white shadow-[0_3px_10px_rgba(11,99,246,0.25)] transition-all hover:-translate-y-px hover:bg-[#0850CA]"
          >
            <Plus size={14} aria-hidden="true" />
            New lesson plan
          </button>
        </div>
      </section>

      {/* B. Compact 4-Stat Strip */}
      <section aria-label="Schedule summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex min-h-[68px] items-center gap-3 rounded-[14px] border border-[#DCE8F8] bg-white px-4 py-3 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
          <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[#EEF4FF] text-[#0B63F6]">
            <CalendarDays size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#64748B]">Weekly teaching load</p>
            <p className="text-[1.15rem] leading-tight font-extrabold text-[#08254F] tabular-nums">
              {totalAssigned} period{totalAssigned === 1 ? "" : "s"}
            </p>
            <p className="text-[11.5px] text-[#334866] tabular-nums">
              {totalWeeklySlots > 0 ? `of ${totalWeeklySlots} weekly slots` : "Live schedule"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            selectTab("schedule");
            setSchedView("day");
            setDate(todayIso);
          }}
          className="flex min-h-[68px] w-full items-center gap-3 rounded-[14px] border border-[#DCE8F8] bg-white px-4 py-3 text-left shadow-[0_4px_18px_rgba(15,35,66,0.045)] transition-all hover:-translate-y-px hover:border-[#C7DDFD] hover:shadow-[0_6px_16px_rgba(11,99,246,0.08)]"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[#ECFDF5] text-[#0FA968]">
            <Clock size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#64748B]">Today · {todayWeekdayName}</p>
            <p className="text-[1.15rem] leading-tight font-extrabold text-[#08254F] tabular-nums">
              {todayEntries.length} period{todayEntries.length === 1 ? "" : "s"}
            </p>
            <p className="truncate text-[11.5px] text-[#334866] tabular-nums">
              {todayEntries[0]
                ? `First at ${todayEntries[0].startsAt}`
                : "No classes today"}
            </p>
          </div>
        </button>

        <div className="flex min-h-[68px] items-center gap-3 rounded-[14px] border border-[#DCE8F8] bg-white px-4 py-3 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
          <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[#EEF2FF] text-[#4F46E5]">
            <Pencil size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#64748B]">Free periods</p>
            <p className="text-[1.15rem] leading-tight font-extrabold text-[#08254F] tabular-nums">
              {freeSlotsCount} free
            </p>
            <p className="text-[11.5px] text-[#334866]">Available for prep</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => selectTab("lessons")}
          className="flex min-h-[68px] w-full items-center gap-3 rounded-[14px] border border-[#DCE8F8] bg-white px-4 py-3 text-left shadow-[0_4px_18px_rgba(15,35,66,0.045)] transition-all hover:-translate-y-px hover:border-[#C7DDFD] hover:shadow-[0_6px_16px_rgba(11,99,246,0.08)]"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[#F5F3FF] text-[#6C3CE9]">
            <BookOpen size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#64748B]">Syllabi &amp; plans</p>
            <p className="text-[1.15rem] leading-tight font-extrabold text-[#08254F] tabular-nums">
              {syllabi.length} syllabi
            </p>
            <p className="text-[11.5px] text-[#334866] tabular-nums">
              {plans.length} lesson plan{plans.length === 1 ? "" : "s"}
            </p>
          </div>
        </button>
      </section>

      {/* C. Navigation Tabs Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div role="tablist" aria-label="Teacher timetable sections" className="flex flex-wrap items-center gap-2">
          {teacherTabs.map(({ id, label, count, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(id)}
                className={cn(
                  "inline-flex h-9.5 items-center gap-1.5 rounded-full border px-4 text-[13px] font-semibold whitespace-nowrap transition-all",
                  active
                    ? "border-[#0B63F6] bg-[#0B63F6] text-white shadow-[0_4px_12px_rgba(11,99,246,0.28)]"
                    : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1] hover:text-[#08254F]",
                )}
              >
                <Icon size={15} aria-hidden="true" />
                {label}
                {typeof count === "number" && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[11px] leading-none font-bold tabular-nums",
                      active ? "bg-white/22 text-white" : "bg-[#F1F5F9] text-[#334866]",
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === "schedule" && (
          <div role="tablist" aria-label="Schedule view mode" className="inline-flex rounded-full border border-[#DCE5F0] bg-[#E8EEF6] p-[3px]">
            {[
              { id: "week", label: "Week" },
              { id: "day", label: "Day" },
            ].map(({ id, label }) => {
              const active = schedView === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSchedView(id)}
                  className={cn(
                    "h-7.5 rounded-full px-3.5 text-xs font-semibold transition-all",
                    active ? "bg-white text-[#08254F] shadow-[0_1px_3px_rgba(15,35,66,0.1)]" : "text-[#334866] hover:text-[#08254F]",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && (
        <DataState kind="error" onRetry={() => setAttempt((n) => n + 1)}>
          {error}
        </DataState>
      )}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#065F46]"
        >
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss" className="text-[#065F46]/70 hover:text-[#065F46]">
            <X size={14} />
          </button>
        </div>
      )}

      {/* ==================== TAB 1: MY TEACHING SCHEDULE ==================== */}
      {activeTab === "schedule" && (
        <section className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
          <header className="flex flex-wrap items-center justify-between gap-3.5 border-b border-[#EEF2F6] px-5 py-4">
            <div className="flex items-stretch gap-3">
              <span aria-hidden="true" className="w-[3.5px] shrink-0 rounded-full bg-[#08254F]" />
              <div>
                <h2 className="text-[1.02rem] leading-tight font-extrabold text-[#08254F]">
                  My teaching schedule
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Your own subject assignments and substitutions, separate from the class timetable you manage.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <div ref={miniCalRef} className="relative">
                <div className="inline-flex h-9 items-center overflow-hidden rounded-full border border-[#E2E8F0] bg-white">
                  <button
                    type="button"
                    aria-label="Previous week"
                    onClick={() => {
                      const prev = new Date(selectedDateObj);
                      prev.setDate(prev.getDate() - 7);
                      setDate(toIso(prev));
                    }}
                    className="grid h-full w-8 place-items-center text-[#334866] hover:bg-[#F8FAFC] hover:text-[#08254F]"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    aria-expanded={miniCalOpen}
                    onClick={() => {
                      setCalYear(selectedDateObj.getFullYear());
                      setCalMonth(selectedDateObj.getMonth());
                      setMiniCalOpen((o) => !o);
                    }}
                    className="inline-flex h-full items-center gap-1.5 border-x border-[#EEF2F6] px-3 text-xs font-semibold whitespace-nowrap text-[#08254F] tabular-nums hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                  >
                    <CalendarDays size={14} aria-hidden="true" />
                    {fmtWeekRange(weekDates)}
                  </button>
                  <button
                    type="button"
                    aria-label="Next week"
                    onClick={() => {
                      const next = new Date(selectedDateObj);
                      next.setDate(next.getDate() + 7);
                      setDate(toIso(next));
                    }}
                    className="grid h-full w-8 place-items-center text-[#334866] hover:bg-[#F8FAFC] hover:text-[#08254F]"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>

                {miniCalOpen && (
                  <div className="absolute top-[calc(100%+8px)] right-0 z-50 w-[268px] rounded-[14px] border border-[#DCE8F8] bg-white p-3.5 shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]">
                    <div className="mb-2.5 flex items-center justify-between">
                      <button
                        type="button"
                        aria-label="Previous month"
                        onClick={() => {
                          if (calMonth === 0) {
                            setCalMonth(11);
                            setCalYear((y) => y - 1);
                          } else setCalMonth((m) => m - 1);
                        }}
                        className="grid size-6.5 place-items-center rounded-[7px] border border-[#E2E8F0] text-[#334866] hover:bg-[#F8FAFC]"
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <span className="text-[13px] font-extrabold text-[#08254F]">{miniMonthLabel}</span>
                      <button
                        type="button"
                        aria-label="Next month"
                        onClick={() => {
                          if (calMonth === 11) {
                            setCalMonth(0);
                            setCalYear((y) => y + 1);
                          } else setCalMonth((m) => m + 1);
                        }}
                        className="grid size-6.5 place-items-center rounded-[7px] border border-[#E2E8F0] text-[#334866] hover:bg-[#F8FAFC]"
                      >
                        <ChevronRight size={13} />
                      </button>
                    </div>
                    <div className="grid grid-cols-7 gap-0.5 text-center">
                      {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                        <span key={d} className="py-1 text-[10.5px] font-bold text-[#64748B]">
                          {d}
                        </span>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-0.5 text-center tabular-nums">
                      {miniCells.map((c) =>
                        c.out ? (
                          <span key={c.key} className="flex h-8 items-center justify-center text-xs text-[#CBD5E1]">
                            {c.day}
                          </span>
                        ) : (
                          <button
                            key={c.key}
                            type="button"
                            onClick={() => {
                              setDate(c.iso);
                              setMiniCalOpen(false);
                            }}
                            className={cn(
                              "flex h-8 items-center justify-center rounded-[8px] text-xs transition-colors",
                              c.iso === date
                                ? "bg-[#0B63F6] font-extrabold text-white"
                                : c.iso === todayIso
                                  ? "bg-[#EEF4FF] font-extrabold text-[#0B63F6]"
                                  : "font-medium text-[#08254F] hover:bg-[#EEF4FF]",
                            )}
                          >
                            {c.day}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setDate(todayIso)}
                className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
              >
                Today
              </button>
            </div>
          </header>

          {schedView === "week" && classFilterOptions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-2.5 print:hidden">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-xs font-semibold text-[#64748B]">Filter by class:</span>
                <button
                  type="button"
                  onClick={() => setClassFilter("ALL")}
                  className={cn(
                    "inline-flex h-7.5 items-center rounded-full border px-3 text-xs font-semibold transition-colors",
                    classFilter === "ALL"
                      ? "border-[#08254F] bg-[#08254F] text-white"
                      : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1]",
                  )}
                >
                  All ({classFilterOptions.length})
                </button>
                {classFilterOptions.map((opt) => {
                  const active = classFilter === opt.label;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setClassFilter(active ? "ALL" : opt.label)}
                      className={cn(
                        "inline-flex h-7.5 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold tabular-nums transition-colors",
                        active
                          ? "border-[#08254F] bg-[#08254F] text-white"
                          : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1]",
                      )}
                    >
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: active ? "#FFFFFF" : opt.tone.dot }}
                        aria-hidden="true"
                      />
                      {opt.label} ({opt.count})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3.5 text-[11.5px] text-[#64748B]">
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[#334866] select-none">
                  <input
                    type="checkbox"
                    checked={dimFree}
                    onChange={(e) => setDimFree(e.target.checked)}
                    className="accent-[#0B63F6]"
                  />
                  Dim free slots
                </label>
                <span className="inline-flex items-center gap-1.5">
                  <span className="rounded-[5px] bg-[#0FA968] px-1.5 py-0.5 text-[9.5px] font-bold text-white">Plan</span>
                  Linked
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#D97706]" aria-hidden="true" />
                  Prep note
                </span>
              </div>
            </div>
          )}

          {!session?.id ? (
            <DataState>No academic session is available.</DataState>
          ) : loadedKey !== key ? (
            <DataState kind="loading">Loading your schedule…</DataState>
          ) : slots.length === 0 ? (
            <DataState>No assigned timetable entries for this session.</DataState>
          ) : schedView === "day" ? (
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap gap-1.5">
                {weekDates.map((dt, idx) => {
                  const iso = toIso(dt);
                  const active = idx === activeDayIndex;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setDate(iso)}
                      className={cn(
                        "inline-flex h-8.5 items-center rounded-full border px-3.5 text-xs font-semibold tabular-nums transition-colors",
                        active
                          ? "border-[#0B63F6] bg-[#0B63F6] text-white"
                          : "border-[#E2E8F0] bg-[#F8FAFC] text-[#334866] hover:border-[#CBD5E1]",
                      )}
                    >
                      {DAY_SHORT[idx]} {dt.getDate()}
                      {iso === todayIso ? " · Today" : ""}
                    </button>
                  );
                })}
              </div>

              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
                <div className="space-y-2.5">
                  {slots.map((slot) => {
                    if (slot.isBreak) {
                      return (
                        <div key={slot.id} className="grid items-center gap-3 sm:grid-cols-[110px_minmax(0,1fr)]">
                          <div className="text-xs font-bold text-[#08254F] tabular-nums sm:text-right">
                            {slot.startsAt}–{slot.endsAt}
                          </div>
                          <div className="flex items-center justify-between rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-xs font-bold text-[#92400E]">
                            <span className="inline-flex items-center gap-2">
                              <Coffee size={14} aria-hidden="true" /> {slot.name}
                            </span>
                            <span>Break</span>
                          </div>
                        </div>
                      );
                    }
                    const matched = displayedEntries.filter(
                      (e) => Number(e.dayOfWeek) === activeDayNum && e.startsAt === slot.startsAt && e.endsAt === slot.endsAt,
                    );
                    const noteKey = `${toIso(activeDayObj)}-P${slot.startsAt}`;
                    const note = prepNotes[noteKey];
                    return (
                      <div key={slot.id} className="grid items-center gap-3 sm:grid-cols-[110px_minmax(0,1fr)]">
                        <div className="tabular-nums sm:text-right">
                          <p className="text-xs font-bold text-[#08254F]">{slot.startsAt}–{slot.endsAt}</p>
                          <p className="text-[11px] text-[#64748B]">{slot.name}</p>
                        </div>
                        {matched.length > 0 ? (
                          <div className="space-y-2">
                            {matched.map((entry) => {
                              const secLabel = [entry.className, entry.sectionName].filter(Boolean).join(" · ");
                              const tone = toneForSection(secLabel);
                              return (
                                <div
                                  key={entry.id}
                                  className={cn(
                                    "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-l-4 px-4 py-3",
                                    tone.bg,
                                    tone.border,
                                    tone.rail,
                                  )}
                                >
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <strong className="text-sm font-extrabold text-[#08254F]">
                                        {entry.subjectName} · {secLabel}
                                      </strong>
                                      {entry.roomName && (
                                        <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-bold", tone.badge)}>
                                          {entry.roomName}
                                        </span>
                                      )}
                                      {entry.isSubstitution && (
                                        <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                                          Substitution
                                        </span>
                                      )}
                                    </div>
                                    {note && (
                                      <p className="mt-1 text-[11.5px] font-semibold text-[#92400E]">Note: {note}</p>
                                    )}
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openPeriodDrawer({ entry, slot, dayLabel: DAY_NAMES[activeDayIndex], iso: toIso(activeDayObj), noteKey })}
                                      className="h-7 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11px] font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                                    >
                                      Details
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openNewPlan({ teacherAssignmentId: entry.teacherAssignmentId, lessonDate: toIso(activeDayObj) })}
                                      className="h-7 rounded-full bg-[#0B63F6] px-2.5 text-[11px] font-bold text-white hover:bg-[#0850CA]"
                                    >
                                      + Lesson plan
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 rounded-[10px] border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#64748B]">
                            <span>{note ? `Prep: ${note}` : "Free period"}</span>
                            <button
                              type="button"
                              onClick={() => openPeriodDrawer({ entry: null, slot, dayLabel: DAY_NAMES[activeDayIndex], iso: toIso(activeDayObj), noteKey })}
                              className="h-6.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11px] font-bold text-[#08254F] hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                            >
                              {note ? "Edit note" : "+ Add prep note"}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <aside className="space-y-3 rounded-[14px] border border-[#DCE8F8] bg-[#F8FAFC] p-4">
                  <h3 className="text-sm font-extrabold text-[#08254F]">
                    {DAY_NAMES[activeDayIndex]}, {fmtNiceDate(toIso(activeDayObj))}
                  </h3>
                  <div className="space-y-2 text-[12.5px]">
                    <div className="flex justify-between border-b border-[#EEF2F6] pb-2">
                      <span className="text-[#64748B]">Periods taught</span>
                      <strong className="tabular-nums text-[#08254F]">{dayTaughtEntries.length}</strong>
                    </div>
                    <div className="flex justify-between border-b border-[#EEF2F6] pb-2">
                      <span className="text-[#64748B]">Free slots</span>
                      <strong className="tabular-nums text-[#08254F]">
                        {Math.max(0, teachingSlots.length - dayTaughtEntries.length)}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-[#64748B]">Classes</span>
                      <strong className="text-right text-xs text-[#08254F]">
                        {dayClassNames.length ? dayClassNames.join(", ") : "None"}
                      </strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSchedView("week")}
                    className="inline-flex h-8 w-full items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-xs font-bold text-[#08254F] hover:bg-[#EFF6FF] hover:text-[#0B63F6]"
                  >
                    Open full week
                  </button>
                </aside>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto px-4.5 pt-3.5 pb-4.5">
              <div className="grid min-w-[980px] grid-cols-[108px_repeat(6,minmax(142px,1fr))] gap-2">
                <div className="sticky left-0 z-10 flex items-center rounded-[10px] bg-[#F8FAFC] px-3 py-2.5 text-[11px] font-extrabold tracking-[0.05em] uppercase text-[#64748B]">
                  Period
                </div>
                {weekDates.map((dt, idx) => {
                  const iso = toIso(dt);
                  const isToday = iso === todayIso;
                  const count = displayedEntries.filter((e) => Number(e.dayOfWeek) === idx + 1).length;
                  return (
                    <div
                      key={iso}
                      className={cn(
                        "flex items-center justify-between gap-1.5 rounded-[10px] border px-3 py-2",
                        isToday ? "border-[#C7DDFD] bg-[#EEF4FF]" : "border-[#EEF2F6] bg-[#F8FAFC]",
                      )}
                    >
                      <span className={cn("text-[13px] font-extrabold tabular-nums", isToday ? "text-[#0B63F6]" : "text-[#08254F]")}>
                        {DAY_SHORT[idx]} {dt.getDate()}
                      </span>
                      <span className="flex items-center gap-1">
                        {isToday && (
                          <span className="rounded-full bg-[#0B63F6] px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                            Today
                          </span>
                        )}
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums",
                            isToday ? "bg-white text-[#0B63F6]" : "bg-[#E2E8F0] text-[#334866]",
                          )}
                        >
                          {count}
                        </span>
                      </span>
                    </div>
                  );
                })}

                {slots.map((slot) =>
                  slot.isBreak ? (
                    <div key={slot.id} className="contents">
                      <div className="sticky left-0 z-10 flex items-center rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] font-extrabold text-[#92400E] tabular-nums">
                        {slot.startsAt}–{slot.endsAt}
                      </div>
                      <div className="col-span-6 flex items-center justify-between rounded-[10px] border border-[#FDE68A] bg-[repeating-linear-gradient(-45deg,#FFFBEB,#FFFBEB_10px,#FEF6D8_10px,#FEF6D8_20px)] px-4 py-2 text-xs font-bold text-[#92400E]">
                        <span className="inline-flex items-center gap-2">
                          <Coffee size={14} aria-hidden="true" /> {slot.name} · Break across all days
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div key={slot.id} className="contents">
                      <div className="sticky left-0 z-10 flex min-h-[84px] flex-col justify-center rounded-xl border border-[#EEF2F6] bg-[#F8FAFC] px-3 py-2.5">
                        <span className="text-[12.5px] font-extrabold text-[#08254F]">{slot.name}</span>
                        <span className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                          {slot.startsAt}–{slot.endsAt}
                        </span>
                      </div>

                      {weekDates.map((dt, idx) => {
                        const iso = toIso(dt);
                        const isToday = iso === todayIso;
                        const dayId = idx + 1;
                        const noteKey = `${iso}-P${slot.startsAt}`;
                        const note = prepNotes[noteKey];
                        const matched = displayedEntries.filter(
                          (e) => Number(e.dayOfWeek) === dayId && e.startsAt === slot.startsAt && e.endsAt === slot.endsAt,
                        );

                        return (
                          <div
                            key={`${slot.id}:${iso}`}
                            className={cn(
                              "flex min-h-[84px] flex-col gap-1.5 rounded-xl",
                              isToday && "-m-[3px] bg-[#F5F9FF] p-[3px]",
                            )}
                          >
                            {matched.length > 0 ? (
                              matched.map((entry) => {
                                const secLabel = [entry.className, entry.sectionName].filter(Boolean).join(" · ");
                                const tone = toneForSection(secLabel);
                                const dimmed = classFilter !== "ALL" && classFilter !== secLabel;
                                const linkedPlan = plans.find(
                                  (p) => p.lessonDate === iso && p.className === entry.className && p.sectionName === entry.sectionName,
                                );
                                return (
                                  <button
                                    key={entry.id}
                                    type="button"
                                    onClick={() => openPeriodDrawer({ entry, slot, dayLabel: DAY_NAMES[idx], iso, noteKey })}
                                    className={cn(
                                      "flex min-h-[84px] w-full flex-1 flex-col justify-between rounded-xl border border-l-[3.5px] px-2.5 py-2 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_14px_rgba(15,35,66,0.08)]",
                                      entry.isSubstitution
                                        ? "border-[#FDE68A] border-l-[#D97706] bg-[#FFFBEB]"
                                        : cn(tone.bg, tone.border, tone.rail),
                                      dimmed && "opacity-25",
                                    )}
                                  >
                                    <div className="flex w-full items-center justify-between gap-1">
                                      <span className="truncate text-[12.5px] font-extrabold text-[#08254F]">
                                        {entry.subjectName}
                                      </span>
                                      {entry.roomName && (
                                        <span className={cn("shrink-0 rounded-[6px] px-1.5 py-0.5 text-[10px] font-bold", entry.isSubstitution ? "bg-[#FEF3C7] text-[#92400E]" : tone.badge)}>
                                          {entry.roomName}
                                        </span>
                                      )}
                                    </div>
                                    <p className={cn("text-[11.5px] font-bold leading-snug", entry.isSubstitution ? "text-[#92400E]" : tone.text)}>
                                      {secLabel}
                                    </p>
                                    <div className="flex min-h-4 w-full items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold opacity-70">
                                        {entry.isSubstitution ? "SUB" : ""}
                                      </span>
                                      <span className="flex items-center gap-1">
                                        {note && <span className="size-1.5 rounded-full bg-[#D97706]" title="Prep note saved" />}
                                        {linkedPlan && (
                                          <span className="rounded-[5px] bg-[#0FA968] px-1 py-0.5 text-[9.5px] leading-none font-bold text-white">
                                            Plan
                                          </span>
                                        )}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })
                            ) : note ? (
                              <button
                                type="button"
                                onClick={() => openPeriodDrawer({ entry: null, slot, dayLabel: DAY_NAMES[idx], iso, noteKey })}
                                className="flex min-h-[84px] w-full flex-col justify-between rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-2 text-left text-[#92400E] transition-colors hover:border-[#F59E0B]"
                              >
                                <span className="line-clamp-2 text-[11.5px] font-semibold leading-snug">{note}</span>
                                <span className="text-[10px] font-bold opacity-80">Prep note</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openPeriodDrawer({ entry: null, slot, dayLabel: DAY_NAMES[idx], iso, noteKey })}
                                className={cn(
                                  "group flex min-h-[84px] w-full items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC]/60 text-[11.5px] font-medium text-[#94A3B8] transition-colors hover:border-[#C7DDFD] hover:bg-[#EEF4FF] hover:text-[#0B63F6]",
                                  dimFree && "opacity-40 hover:opacity-100",
                                )}
                              >
                                <span className={cn("group-hover:hidden", dimFree && "invisible")}>Free</span>
                                <span className="hidden text-[11px] font-semibold group-hover:inline">+ Add prep note</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ),
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 2: MY CLASS TIMETABLE ==================== */}
      {activeTab === "class-timetable" && (
        <section aria-label="My class timetable" className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
            <div className="flex items-stretch gap-3">
              <span aria-hidden="true" className="w-[3.5px] shrink-0 rounded-full bg-[#08254F]" />
              <div>
                <h2 className="text-[1.02rem] font-extrabold text-[#08254F]">My class timetable</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">Full weekly timetable for the sections you manage as Class Teacher.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC] print:hidden"
            >
              Print class timetable
            </button>
          </header>
          <div>
            {!session?.id ? (
              <div className="p-4">
                <DataState kind="error">Choose an academic session to view your class timetable.</DataState>
              </div>
            ) : classTimetableError ? (
              <div className="p-4">
                <DataState kind="error" onRetry={() => setClassTimetableAttempt((v) => v + 1)}>
                  {classTimetableError}
                </DataState>
              </div>
            ) : !classTimetable ? (
              <div className="p-4">
                <DataState kind="loading">Loading Class Teacher assignments…</DataState>
              </div>
            ) : !classTimetable.classTeacherSections?.length ? (
              <div className="p-4">
                <DataState>No Class Teacher assignments are available for this session.</DataState>
              </div>
            ) : (
              <TeacherClassTimetableView
                key={`teacher-${session?.id ?? ""}-${initialSectionId}`}
                token={token}
                data={classTimetable}
                session={session}
                myEntries={displayedEntries}
                initialSectionId={initialSectionId}
                onUpdated={() => {
                  setClassTimetableAttempt((v) => v + 1);
                  setAttempt((n) => n + 1);
                }}
              />
            )}
          </div>
        </section>
      )}

      {/* ==================== TAB 3: MY SYLLABI ==================== */}
      {activeTab === "syllabi" && (
        <section className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
            <div className="flex items-stretch gap-3">
              <span aria-hidden="true" className="w-[3.5px] shrink-0 rounded-full bg-[#08254F]" />
              <div>
                <h2 className="text-[1.02rem] font-extrabold text-[#08254F]">My syllabi</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Upload or replace a private PDF for each active subject assignment.
                </p>
              </div>
            </div>
          </header>

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] max-w-[260px] flex-1">
                <Search size={13} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="search"
                  value={sylSearch}
                  onChange={(e) => {
                    setSylSearch(e.target.value);
                    setSylPage(1);
                  }}
                  placeholder="Search class or section…"
                  className="h-8.5 w-full rounded-full border border-[#E2E8F0] bg-white pr-3 pl-8 text-xs text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                />
              </div>
              {["ALL", "Pre-Primary", "Primary", "Middle", "Senior"].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    setSylWing(w);
                    setSylPage(1);
                  }}
                  className={cn(
                    "h-7.5 rounded-full border px-3 text-xs font-semibold transition-colors",
                    sylWing === w
                      ? "border-[#08254F] bg-[#08254F] text-white"
                      : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1]",
                  )}
                >
                  {w === "ALL" ? `All (${syllabi.length})` : w}
                </button>
              ))}
            </div>
            <select
              value={sylStatus}
              onChange={(e) => {
                setSylStatus(e.target.value);
                setSylPage(1);
              }}
              aria-label="Filter syllabus status"
              className="h-8.5 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#08254F]"
            >
              <option value="ALL">All statuses</option>
              <option value="uploaded">Uploaded</option>
              <option value="missing">Not uploaded</option>
            </select>
          </div>

          {visibleSyllabi.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-[#64748B]">No syllabi match your filters.</div>
          ) : (
            <div className="grid gap-3.5 p-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleSyllabi.map((item) => {
                const units = getSyllabusUnits(item.teacherAssignmentId);
                const totalUnits = units.length;
                const doneCount = units.filter((u) => u.completed).length;
                const pct = totalUnits > 0 ? Math.round((doneCount / totalUnits) * 100) : 0;
                return (
                <article
                  key={item.teacherAssignmentId}
                  className="flex flex-col justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-[#C7DDFD] hover:shadow-[0_6px_16px_rgba(15,35,66,0.06)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNewUnitTitle("");
                          setActiveSyllabusDrawer(item);
                        }}
                        className="text-left text-sm font-extrabold text-[#08254F] hover:text-[#0B63F6]"
                      >
                        {item.className} · {item.sectionName}
                      </button>
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold",
                          item.fileName
                            ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                            : "border-[#E2E8F0] bg-[#F1F5F9] text-[#334866]",
                        )}
                      >
                        {item.fileName ? `v${item.version}` : "Missing"}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span className="rounded-full border border-[#C7DDFD] bg-[#EEF4FF] px-2 py-0.5 text-[11px] font-bold text-[#0B63F6]">
                        {item.subjectName}
                      </span>
                      <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#334866]">
                        {classifyWing(item.className)}
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[#64748B] tabular-nums">
                        <span>Unit progress</span>
                        <span className="text-[#08254F]">
                          {totalUnits > 0 ? `${doneCount}/${totalUnits} units` : "0 units"}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2F6]">
                        <div
                          className="h-full rounded-full bg-[#0FA968] transition-all duration-200"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                    <p className="mt-2 truncate text-xs text-[#64748B]">
                      {item.fileName ? `${item.fileName} · ${new Date(item.uploadedAt).toLocaleDateString()}` : "No PDF uploaded yet"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EEF2F6] pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewUnitTitle("");
                        setActiveSyllabusDrawer(item);
                      }}
                      className="inline-flex h-7.5 items-center gap-1 rounded-full border border-[#C7DDFD] bg-[#EEF4FF] px-2.5 text-[11.5px] font-bold text-[#0B63F6] hover:bg-[#DBEAFE]"
                    >
                      <ListChecks size={12} aria-hidden="true" />
                      Units
                    </button>
                    <label className="inline-flex h-7.5 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-bold text-[#08254F] hover:bg-[#EEF4FF] hover:text-[#0B63F6]">
                      <Upload size={12} aria-hidden="true" />
                      {item.fileName ? "Replace PDF" : "Upload PDF"}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        disabled={busy}
                        className="sr-only"
                        onChange={(e) => {
                          handleUploadSyllabus(item.teacherAssignmentId, e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {item.syllabusId && (
                      <button
                        type="button"
                        onClick={() => openSyllabusHistory(item)}
                        className="inline-flex h-7.5 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-bold text-[#334866] hover:bg-[#F8FAFC]"
                      >
                        <History size={12} aria-hidden="true" />
                        History
                      </button>
                    )}
                  </div>
                </article>
                );
              })}
            </div>
          )}

          {filteredSyllabi.length > 9 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3 text-xs text-[#64748B] tabular-nums">
              <span>
                Showing {sylStart + 1}–{sylStart + visibleSyllabi.length} of {filteredSyllabi.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSylShowAll((v) => !v);
                    setSylPage(1);
                  }}
                  className="inline-flex h-7 items-center rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold text-[#334866]"
                >
                  {sylShowAll ? "Show paginated" : `Show all ${filteredSyllabi.length}`}
                </button>
                {!sylShowAll && (
                  <>
                    <button
                      type="button"
                      disabled={safeSylPage <= 1}
                      onClick={() => setSylPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-7 items-center rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold disabled:opacity-45"
                    >
                      ‹ Prev
                    </button>
                    <span className="inline-flex h-7 items-center rounded-full bg-[#0B63F6] px-2.5 text-[11.5px] font-bold text-white">
                      {safeSylPage} / {sylTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeSylPage >= sylTotalPages}
                      onClick={() => setSylPage((p) => Math.min(sylTotalPages, p + 1))}
                      className="inline-flex h-7 items-center rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-semibold disabled:opacity-45"
                    >
                      Next ›
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 4: LESSON PLANS ==================== */}
      {activeTab === "lessons" && (
        <section className="overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
            <div className="flex items-stretch gap-3">
              <span aria-hidden="true" className="w-[3.5px] shrink-0 rounded-full bg-[#08254F]" />
              <div>
                <h2 className="text-[1.02rem] font-extrabold text-[#08254F]">Lesson plans</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Prepare structured daily lesson plans and link them directly to your teaching periods.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openNewPlan()}
              className="inline-flex h-8.5 items-center gap-1 rounded-full bg-[#0B63F6] px-3.5 text-xs font-bold text-white hover:bg-[#0850CA]"
            >
              <Plus size={13} /> New lesson plan
            </button>
          </header>

          {plans.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-5 py-12 text-center">
              <span className="grid size-13 place-items-center rounded-[14px] bg-[#EEF4FF] text-[#0B63F6]">
                <FileText size={24} aria-hidden="true" />
              </span>
              <h3 className="text-base font-extrabold text-[#08254F]">No lesson plans created yet</h3>
              <p className="max-w-[380px] text-[13px] text-[#64748B]">
                Build structured daily lesson plans and link them directly to your timetable periods.
              </p>
              <button
                type="button"
                onClick={() => openNewPlan()}
                className="mt-1.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]"
              >
                <Plus size={14} /> Create your first lesson plan
              </button>
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {Object.keys(LESSON_TEMPLATES).map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => openNewPlan({ title: tpl, content: LESSON_TEMPLATES[tpl] })}
                    className="h-7.5 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#334866] hover:border-[#C7DDFD] hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                  >
                    {tpl}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 p-5">
              {plans.map((plan) => (
                <article
                  key={plan.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white px-4 py-3.5"
                >
                  <div className="min-w-[220px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[14.5px] font-extrabold text-[#08254F]">{plan.title}</strong>
                      <span className="rounded-full border border-[#DDD6FE] bg-[#F5F3FF] px-2.5 py-0.5 text-[11px] font-bold text-[#5B21B6]">
                        {plan.className} · {plan.sectionName}
                      </span>
                      <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-bold text-[#334866]">
                        v{plan.version}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                      {plan.subjectName} · {fmtNiceDate(plan.lessonDate)}
                    </p>
                    {(plan.summary || plan.content) && (
                      <p className="mt-1.5 line-clamp-2 text-[12.5px] text-[#334866]">
                        {plan.summary ?? plan.content}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {plan.canEdit && (
                      <button
                        type="button"
                        onClick={() => editPlan(plan)}
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                      >
                        <Pencil size={11} /> Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openPlanHistory(plan)}
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-bold text-[#334866] hover:bg-[#F8FAFC]"
                    >
                      <History size={11} /> History
                    </button>
                    <button
                      type="button"
                      onClick={() => openPlanMaterials(plan)}
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-bold text-[#334866] hover:bg-[#F8FAFC]"
                    >
                      <Paperclip size={11} /> Materials
                    </button>
                    {plan.canEdit && (
                      <label className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11.5px] font-bold text-[#0B63F6] hover:bg-[#EEF4FF]">
                        <Upload size={11} /> PDF
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          disabled={busy}
                          className="sr-only"
                          onChange={(e) => {
                            handleUploadMaterial(plan.id, e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== PERIOD DETAIL & PREP DRAWER ==================== */}
      {activePeriod && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-[#091B36]/40 backdrop-blur-[2px]" onClick={() => setActivePeriod(null)} aria-hidden="true" />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Period details"
            className="relative z-10 flex h-full w-full max-w-[400px] flex-col bg-white shadow-[-12px_0_36px_rgba(9,27,54,0.18)]"
          >
            <header className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-4">
              <div>
                <h2 className="text-[15.5px] font-extrabold text-[#08254F]">
                  {activePeriod.entry
                    ? `${activePeriod.entry.subjectName} · ${[activePeriod.entry.className, activePeriod.entry.sectionName].filter(Boolean).join(" · ")}`
                    : "Free period"}
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                  {activePeriod.dayLabel}, {fmtNiceDate(activePeriod.iso)} · {activePeriod.slot.name} ({activePeriod.slot.startsAt}–{activePeriod.slot.endsAt})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setActivePeriod(null)}
                className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#E2E8F0]/60"
              >
                <X size={16} />
              </button>
            </header>
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
              {activePeriod.entry && (
                <button
                  type="button"
                  onClick={() =>
                    openNewPlan({
                      teacherAssignmentId: activePeriod.entry.teacherAssignmentId,
                      lessonDate: activePeriod.iso,
                    })
                  }
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#0B63F6] text-xs font-bold text-white hover:bg-[#0850CA]"
                >
                  <Plus size={14} /> New lesson plan for this period
                </button>
              )}
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#334866]">
                {activePeriod.entry ? "Personal prep note" : "Schedule a prep task"}
                <textarea
                  value={prepDraft}
                  onChange={(e) => setPrepDraft(e.target.value)}
                  placeholder="e.g. Grade worksheets, bring flashcards, follow up with parent…"
                  className="min-h-[110px] rounded-[10px] border border-[#E2E8F0] p-3 text-[13px] text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                />
              </label>
            </div>
            <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              {prepNotes[activePeriod.noteKey] && (
                <button
                  type="button"
                  onClick={() => {
                    setPrepNotes((prev) => {
                      const next = { ...prev };
                      delete next[activePeriod.noteKey];
                      return next;
                    });
                    setActivePeriod(null);
                  }}
                  className="inline-flex h-8 items-center rounded-full border border-[#FECACA] bg-[#FEF2F2] px-3 text-xs font-bold text-[#DC2626]"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={savePrepNote}
                className="inline-flex h-8 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]"
              >
                Save note
              </button>
            </footer>
          </aside>
        </div>
      )}

      {/* ==================== HISTORY & MATERIALS DRAWERS ==================== */}
      {(historyDrawer || materialsDrawer || syllabusHistoryDrawer) && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-[#091B36]/40 backdrop-blur-[2px]"
            onClick={() => {
              setHistoryDrawer(null);
              setMaterialsDrawer(null);
              setSyllabusHistoryDrawer(null);
            }}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-full max-w-[400px] flex-col bg-white shadow-[-12px_0_36px_rgba(9,27,54,0.18)]">
            <header className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-[15.5px] font-extrabold text-[#08254F]">
                  {historyDrawer ? "Version history" : materialsDrawer ? "Lesson materials" : "Syllabus history"}
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  {historyDrawer?.title || materialsDrawer?.title || syllabusHistoryDrawer?.title}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => {
                  setHistoryDrawer(null);
                  setMaterialsDrawer(null);
                  setSyllabusHistoryDrawer(null);
                }}
                className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X size={16} />
              </button>
            </header>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {historyDrawer &&
                (historyDrawer.items.length ? (
                  historyDrawer.items.map((item) => (
                    <div key={item.version ?? item.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                      <p className="font-bold text-[#08254F]">
                        Version {item.version ?? 1} · {item.actorName || "Teacher"}
                      </p>
                      <p className="mt-0.5 text-[#64748B]">{new Date(item.createdAt ?? item.updatedAt).toLocaleString()}</p>
                      <p className="mt-1.5 font-medium text-[#334866]">{item.snapshot?.title ?? item.title ?? "Untitled"}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-[#64748B]">No version history available.</p>
                ))}
              {materialsDrawer &&
                (materialsDrawer.items.length ? (
                  materialsDrawer.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] p-3 text-xs">
                      <span className="truncate font-semibold text-[#08254F]">{item.fileName}</span>
                      <button
                        type="button"
                        onClick={() => downloadAcademicDocument(token, "material", item.id, item.fileName)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-[#E2E8F0] px-2.5 font-bold text-[#0B63F6] hover:bg-[#EEF4FF]"
                      >
                        <Download size={12} /> Download
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-[#64748B]">No materials uploaded for this lesson plan.</p>
                ))}
              {syllabusHistoryDrawer &&
                (syllabusHistoryDrawer.items.length ? (
                  syllabusHistoryDrawer.items.map((v) => (
                    <div key={v.versionId} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                      <p className="font-bold text-[#08254F]">Version {v.version}: {v.fileName}</p>
                      <p className="mt-0.5 text-[#64748B]">{new Date(v.uploadedAt).toLocaleString()}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-[#64748B]">No previous syllabus versions.</p>
                ))}
            </div>
          </aside>
        </div>
      )}

      {/* ==================== SYLLABUS UNITS CHECKLIST DRAWER ==================== */}
      {activeSyllabusDrawer && (() => {
        const assignmentId = activeSyllabusDrawer.teacherAssignmentId;
        const units = getSyllabusUnits(assignmentId);
        const totalUnits = units.length;
        const doneCount = units.filter((u) => u.completed).length;
        return (
          <div className="fixed inset-0 z-[100] flex justify-end" role="dialog" aria-modal="true" aria-label={`${activeSyllabusDrawer.className} · ${activeSyllabusDrawer.sectionName} syllabus units`}>
            <div
              className="fixed inset-0 bg-[#091B36]/40 backdrop-blur-[2px]"
              onClick={() => setActiveSyllabusDrawer(null)}
              aria-hidden="true"
            />
            <aside className="relative z-10 flex h-full w-full max-w-[440px] flex-col bg-white shadow-[-12px_0_36px_rgba(9,27,54,0.18)]">
              <header className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] px-6 py-5">
                <div>
                  <h2 className="text-[17px] font-extrabold text-[#08254F]">
                    {activeSyllabusDrawer.className} · {activeSyllabusDrawer.sectionName}
                  </h2>
                  <p className="mt-0.5 text-[13px] font-medium text-[#64748B] tabular-nums">
                    {activeSyllabusDrawer.subjectName} Syllabus ·{" "}
                    {totalUnits > 0 ? `${doneCount}/${totalUnits} units completed` : "No units yet"}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setActiveSyllabusDrawer(null)}
                  className="grid size-8 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#08254F]"
                >
                  <X size={18} />
                </button>
              </header>

              <form
                onSubmit={(e) => addSyllabusUnit(assignmentId, e)}
                className="flex items-center gap-2 border-b border-[#EEF2F6] bg-[#F8FAFC] px-6 py-3.5"
              >
                <input
                  type="text"
                  value={newUnitTitle}
                  onChange={(e) => setNewUnitTitle(e.target.value)}
                  maxLength={140}
                  placeholder="Add unit (e.g. Unit 1: Reading & Comprehension)"
                  aria-label="New unit title"
                  className="h-9.5 min-w-0 flex-1 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[13px] text-[#08254F] placeholder:text-[#94A3B8] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                />
                <button
                  type="submit"
                  disabled={!newUnitTitle.trim()}
                  className="inline-flex h-9.5 shrink-0 items-center gap-1 rounded-[10px] bg-[#0B63F6] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#0850CA] disabled:opacity-45"
                >
                  <Plus size={14} aria-hidden="true" />
                  Add
                </button>
              </form>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-6">
                {units.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#DCE8F8] bg-[#F8FAFC] px-4 py-10 text-center">
                    <ListChecks size={22} className="mb-2 text-[#94A3B8]" aria-hidden="true" />
                    <p className="text-[13px] font-semibold text-[#334866]">No units added yet</p>
                    <p className="mt-1 text-xs text-[#64748B]">Add your first syllabus unit above to start tracking progress.</p>
                  </div>
                ) : (
                  units.map((unit) => (
                    <div
                      key={unit.id}
                      className="flex w-full items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={Boolean(unit.completed)}
                        onClick={() => toggleSyllabusUnit(assignmentId, unit.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={cn(
                            "grid size-[18px] shrink-0 place-items-center rounded-[5px] border transition-colors",
                            unit.completed
                              ? "border-[#0FA968] bg-[#0FA968] text-white"
                              : "border-[#94A3B8] bg-white",
                          )}
                          aria-hidden="true"
                        >
                          {unit.completed && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span
                          className={cn(
                            "min-w-0 break-words text-[13.5px] font-semibold leading-snug",
                            unit.completed ? "text-[#64748B] line-through" : "text-[#08254F]",
                          )}
                        >
                          {unit.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${unit.title}`}
                        onClick={() => deleteSyllabusUnit(assignmentId, unit.id)}
                        className="grid size-7 shrink-0 place-items-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </aside>
          </div>
        );
      })()}

      {/* ==================== CREATE / EDIT LESSON PLAN MODAL ==================== */}
      {lpModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={planId ? "Edit lesson plan" : "New lesson plan"}
          onClick={() => setLpModalOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#091B36]/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]"
          >
            <header className="flex items-center justify-between border-b border-[#EEF2F6] px-5 py-3.5">
              <h2 className="text-[15.5px] font-extrabold text-[#08254F]">
                {planId ? "Edit lesson plan" : "New lesson plan"}
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setLpModalOpen(false)}
                className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X size={16} />
              </button>
            </header>

            <form onSubmit={savePlan}>
              <div className="space-y-3.5 overflow-y-auto p-5">
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#334866]">
                  Lesson title *
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Unit 4: Reading comprehension"
                    className="h-9.5 rounded-[10px] border border-[#E2E8F0] px-3 text-[13px] text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#334866]">
                    Class &amp; subject *
                    <select
                      required
                      value={form.teacherAssignmentId}
                      onChange={(e) => setForm({ ...form, teacherAssignmentId: e.target.value })}
                      className="h-9.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[13px] text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                    >
                      <option value="">Choose a schedule entry</option>
                      {eligibleEntries.map((item) => (
                        <option key={`${item.id}:${item.isSubstitution}`} value={item.teacherAssignmentId}>
                          {item.className} · {item.sectionName} · {item.subjectName}
                          {item.isSubstitution ? " · Substitution" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#334866]">
                    Target date *
                    <input
                      type="date"
                      required
                      value={form.lessonDate}
                      onChange={(e) => setForm({ ...form, lessonDate: e.target.value })}
                      className="h-9.5 rounded-[10px] border border-[#E2E8F0] px-3 text-[13px] text-[#08254F] tabular-nums focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#334866]">
                  Lesson notes &amp; objectives *
                  <textarea
                    required
                    maxLength={10000}
                    value={form.content}
                    onChange={(e) => setForm({ ...form, content: e.target.value })}
                    placeholder="What should students learn? Include activities or homework…"
                    className="min-h-[120px] rounded-[10px] border border-[#E2E8F0] p-3 text-[13px] text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  />
                </label>
              </div>

              <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
                <button
                  type="button"
                  onClick={() => setLpModalOpen(false)}
                  className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !eligibleEntries.length}
                  className="inline-flex h-8.5 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA] disabled:opacity-48"
                >
                  {busy ? "Saving…" : planId ? "Update plan" : "Save lesson plan"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
