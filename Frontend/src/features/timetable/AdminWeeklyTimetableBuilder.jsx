import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock, Copy, Download, Eye, GripVertical, Lock, Plus, Printer, RotateCcw, Save, Search, Sparkles, Trash2, Unlock, X } from "lucide-react";
import {
  fetchAdminTimetable,
  fetchAdminTimetablePeriods,
  fetchAdminWeeklyTimetable,
  fetchTeacherWeeklyTimetable,
  fetchTeacherWeeklyTimetableContext,
  publishAdminWeeklyTimetable,
  publishTeacherWeeklyTimetable,
  saveAdminTimetablePeriods,
  saveAdminTeacherDailyLimit,
  saveAdminWeeklyDraft,
  saveTeacherWeeklyDraft,
} from "@/api/timetable.api.js";
import "./teacherTimetable.css";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import {
  autoGenerateTimetable,
  buildTimetableCsv,
  copyTimetableDay,
  copyTimetableWeek,
  swapTimetableEntries,
  timetableCompletion,
  timetableConflict,
  timetableWeekdays,
} from "./timetableBuilder.js";

const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
const dragType = "application/x-school-timetable";

const SUBJECT_TONES = [
  "border-l-emerald-600 bg-emerald-50/75 text-emerald-950",
  "border-l-sky-600 bg-sky-50/75 text-sky-950",
  "border-l-amber-600 bg-amber-50/75 text-amber-950",
  "border-l-violet-600 bg-violet-50/75 text-violet-950",
  "border-l-rose-600 bg-rose-50/75 text-rose-950",
  "border-l-indigo-600 bg-indigo-50/75 text-indigo-950",
  "border-l-teal-600 bg-teal-50/75 text-teal-950",
  "border-l-orange-600 bg-orange-50/75 text-orange-950",
];

function subjectTone(label) {
  const text = String(label ?? "Subject");
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_TONES[hash % SUBJECT_TONES.length];
}

function teacherInitials(name) {
  return String(name ?? "T")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "T";
}

function makeLocalId() {
  return `local-${crypto.randomUUID()}`;
}

function normalizeScheduleEntry(entry, periods, sectionId) {
  const matchedPeriod = entry.periodId
    ? periods.find((period) => period.id === entry.periodId)
    : periods.find((period) => period.startsAt === entry.startsAt && period.endsAt === entry.endsAt);
  return {
    ...entry,
    id: entry.id ?? makeLocalId(),
    sectionId: entry.sectionId ?? sectionId,
    periodId: entry.periodId ?? matchedPeriod?.id ?? "",
    status: entry.status ?? "published",
  };
}

function periodForEntry(entry, periods) {
  return periods.find((period) => period.id === entry.periodId) ?? periods.find((period) => period.startsAt === entry.startsAt && period.endsAt === entry.endsAt);
}

function moveErrorForTarget(entries, entryId, dayOfWeek, periodId, periods, sectionId) {
  const period = periods.find((item) => item.id === periodId);
  if (!period) return "Select a configured period.";
  const occupied = entries.find((entry) => entry.id !== entryId && entry.dayOfWeek === dayOfWeek && periodForEntry(entry, periods)?.id === periodId);
  if (occupied) return "This section already has an assignment in that period. Remove or move it first.";
  const moving = entries.find((entry) => entry.id === entryId);
  if (!moving) return "This timetable entry is no longer available.";
  return timetableConflict(entries, { ...moving, dayOfWeek, periodId, startsAt: period.startsAt, endsAt: period.endsAt }, { ignoreId: entryId, sectionId })?.message ?? "";
}

function weekDatesForOffset(weekOffset = 0) {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const jsDay = now.getDay();
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday + weekOffset * 7);
  const datesByDayId = new Map();
  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  for (let i = 0; i < 6; i += 1) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    datesByDayId.set(i + 1, { label: fmt.format(d), iso, isToday: iso === todayIso });
  }
  const sat = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 5);
  const rangeLabel = `${fmt.format(monday)} – ${fmt.format(sat)}, ${sat.getFullYear()}`;
  return { datesByDayId, rangeLabel };
}

function isBreakPeriod(period) {
  const lower = String(period?.name ?? "").trim().toLowerCase();
  return lower.includes("lunch") || lower.includes("break") || lower.includes("recess");
}

function parseTimeMinutes(hhmm) {
  const match = String(hhmm ?? "").match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function formatMinutesTime(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function setDocumentTitle(nextTitle) {
  globalThis.document.title = nextTitle;
}

export function AdminWeeklyTimetableBuilder({ token, data, session, publishedEntries = [], onPublished, workflow = "admin", initialSectionId = "" }) {
  const sessionId = session?.id ?? "";
  const availableSections = (workflow === "teacher" ? data.classTeacherSections ?? [] : data.sections ?? [])
    .filter((section) => (section.academicSessionId ?? section.sessionId) === sessionId);
  const teacherEditor = workflow === "teacher";
  const [showTools, setShowTools] = useState(false);
  const [showTeachers, setShowTeachers] = useState(false);
  const [dayId, setDayId] = useState(() => {
    const week = weekDatesForOffset();
    return timetableWeekdays.find(day => week.datesByDayId.get(day.id)?.isToday)?.id ?? 1;
  });
  const [classId, setClassId] = useState(availableSections.find(section => section.id === initialSectionId)?.classId ?? availableSections[0]?.classId ?? "");
  const [sectionId, setSectionId] = useState(initialSectionId && availableSections.some((section) => section.id === initialSectionId) ? initialSectionId : availableSections[0]?.id ?? "");
  const [periods, setPeriods] = useState([]);
  const [periodDrafts, setPeriodDrafts] = useState([]);
  const [schoolStart, setSchoolStart] = useState("");
  const [schoolEnd, setSchoolEnd] = useState("");
  const [periodCount, setPeriodCount] = useState("");
  const [periodMinutes, setPeriodMinutes] = useState("");
  const [lunchAfter, setLunchAfter] = useState("0");
  const [lunchMinutes, setLunchMinutes] = useState("");
  const [bellEditorOpen, setBellEditorOpen] = useState(false);
  const [bellScopeClassIds, setBellScopeClassIds] = useState([]);
  const [bellInherited, setBellInherited] = useState(false);
  const [bellPeriods, setBellPeriods] = useState([]);
  const [maxTeacherPeriodsPerDay, setMaxTeacherPeriodsPerDay] = useState(data.maxTeacherPeriodsPerDay ?? null);
  const [limitInput, setLimitInput] = useState(data.maxTeacherPeriodsPerDay != null ? String(data.maxTeacherPeriodsPerDay) : "");
  const [weekOffset, setWeekOffset] = useState(0);
  const primaryBellClassId = bellScopeClassIds[0] ?? "";
  const weekDates = useMemo(() => weekDatesForOffset(weekOffset), [weekOffset]);

  function syncSchoolEnd(nextStart, nextCount, nextDur, nextLunchAfter, nextLunchMin) {
    const start = parseTimeMinutes(nextStart);
    const count = Math.trunc(Number(nextCount));
    const dur = Math.trunc(Number(nextDur));
    const lunchPos = Math.trunc(Number(nextLunchAfter));
    const lunchDur = lunchPos > 0 && lunchPos < count ? Math.trunc(Number(nextLunchMin)) : 0;
    if (start == null || !Number.isFinite(count) || !Number.isFinite(dur) || count < 1 || dur < 1) return;
    const total = start + count * dur + lunchDur;
    if (total <= 23 * 60 + 59) setSchoolEnd(formatMinutesTime(total));
  }
  const [entries, setEntries] = useState([]);
  const [search, setSearch] = useState("");
  const [teacherScope, setTeacherScope] = useState("section");
  const [targetSlot, setTargetSlot] = useState({ dayOfWeek: teacherEditor ? dayId : 1, periodId: "" });
  const [inlineAssignKey, setInlineAssignKey] = useState("");
  const [hoveredTeacherId, setHoveredTeacherId] = useState("");
  const [undoStack, setUndoStack] = useState([]);
  const [viewMode, setViewMode] = useState("class");
  const [viewTeacherId, setViewTeacherId] = useState("");
  const [viewRoomId, setViewRoomId] = useState("");
  const [copySourceDay, setCopySourceDay] = useState(1);
  const [copyTargetDay, setCopyTargetDay] = useState(2);
  const [copySourceSection, setCopySourceSection] = useState("");
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  const sectionsForClass = availableSections.filter((section) => section.classId === classId);
  const selectedSection = availableSections.find((section) => section.id === sectionId);
  const classSubjectIds = (data.classSubjects ?? [])
    .filter((item) => (item.sessionId ?? item.academicSessionId) === sessionId && item.classId === classId)
    .flatMap((item) => item.subjectIds ?? []);
  const subjects =
    classSubjectIds.length > 0
      ? (data.subjects ?? []).filter((subject) => classSubjectIds.includes(subject.id))
      : (data.subjects ?? []);
  const classNameById = new Map((data.classes ?? []).map((item) => [item.id, item.name]));
  const sectionNameById = new Map((data.sections ?? []).map((item) => [item.id, item.name]));
  const selectedClassName = selectedSection?.className ?? classNameById.get(classId) ?? "";
  const selectedSectionName = selectedSection?.name ?? sectionNameById.get(sectionId) ?? "";
  const activeTeachers = (data.staff ?? []).filter((person) => person.isActive && person.isAccountActive !== false && person.roles?.includes("teacher"));
  const assignmentRows = (data.assignments ?? []).filter((assignment) => assignment.isActive && assignment.academicSessionId === sessionId);
  const rooms = data.rooms ?? [];
  const externalEntries = publishedEntries
    .filter((entry) => (entry.sessionId ?? entry.academicSessionId ?? sessionId) === sessionId && entry.sectionId !== sectionId && entry.isActive !== false)
    .map((entry) => ({ ...normalizeScheduleEntry(entry, periods, entry.sectionId),
      className: entry.className ?? classNameById.get(entry.classId) ?? "",
      sectionName: entry.sectionName ?? sectionNameById.get(entry.sectionId) ?? "",
    }));
  const teachingPeriods = periods.filter((period) => !isBreakPeriod(period));
  const completion = timetableCompletion(teachingPeriods, entries.filter((entry) => entry.isActive !== false));

  useEffect(() => {
    if (!sessionId || !sectionId) return undefined;
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return null;
      setLoading(true);
      setError("");
      const periodsRequest = workflow === "teacher"
        ? Promise.resolve({ periods: data.periods ?? [] })
        : fetchAdminTimetablePeriods(token, sessionId, controller.signal, classId);
      const weeklyRequest = workflow === "teacher"
        ? fetchTeacherWeeklyTimetable(token, sessionId, sectionId, controller.signal)
        : fetchAdminWeeklyTimetable(token, sessionId, sectionId, controller.signal);
      return Promise.all([periodsRequest, weeklyRequest]);
    }).then((result) => {
      if (!result) return;
      const [periodResult, weekly] = result;
      if (controller.signal.aborted) return;
      const rawPeriods = periodResult.periods ?? [];
      const classSpecificPeriods = rawPeriods.filter((period) => period.classId && period.classId === classId);
      const nextPeriods = classSpecificPeriods.length
        ? classSpecificPeriods
        : rawPeriods.filter((period) => !period.classId);
      setPeriods(nextPeriods);
      if (periodResult.maxTeacherPeriodsPerDay !== undefined) {
        setMaxTeacherPeriodsPerDay(periodResult.maxTeacherPeriodsPerDay);
        setLimitInput(periodResult.maxTeacherPeriodsPerDay != null ? String(periodResult.maxTeacherPeriodsPerDay) : "");
      }
      const initial = weekly.draft?.status === "draft" ? weekly.draft.entries : weekly.entries;
      setEntries((initial ?? []).map((entry) => ({ ...normalizeScheduleEntry(entry, nextPeriods, sectionId),
        className: selectedClassName, sectionName: selectedSectionName,
      })));
      setDraftSaved(weekly.draft?.status === "draft");
      setDirty(false);
      setTargetSlot((current) => ({ dayOfWeek: current.dayOfWeek, periodId: nextPeriods.some((period) => period.id === current.periodId) ? current.periodId : nextPeriods[0]?.id ?? "" }));
      setLoading(false);
    }).catch((failure) => {
      if (!controller.signal.aborted) { setError(failure.message); setLoading(false); }
    });
    return () => controller.abort();
  }, [token, sessionId, classId, sectionId, attempt, workflow, data.periods, selectedClassName, selectedSectionName]);

  const searchResults = useMemo(() => {
    const term = search.trim().toLowerCase();
    return activeTeachers.filter((teacher) => {
      const expertise = assignmentRows.filter((item) => item.staffIdentityId === teacher.id)
        .map((item) => data.subjects?.find((subject) => subject.id === item.subjectId)?.name ?? "")
        .join(" ");
      return !term || `${teacher.fullName} ${teacher.employeeCode} ${expertise}`.toLowerCase().includes(term);
    });
  }, [activeTeachers, assignmentRows, data.subjects, search]);

  function expertiseFor(teacher) {
    return [...new Set(assignmentRows.filter((item) => item.staffIdentityId === teacher.id && item.subjectId)
      .map((item) => data.subjects?.find((subject) => subject.id === item.subjectId)?.name).filter(Boolean))];
  }

  function isTeacherEligible(teacherId, subjectId) {
    return assignmentRows.some((assignment) => assignment.staffIdentityId === teacherId &&
      assignment.classId === classId && assignment.sectionId === sectionId &&
      (workflow === "teacher" ? assignment.subjectId === subjectId : (!assignment.subjectId || assignment.subjectId === subjectId)));
  }

  function isTeacherAssignedToSection(teacherId) {
    return assignmentRows.some((assignment) => assignment.staffIdentityId === teacherId &&
      assignment.classId === classId && assignment.sectionId === sectionId &&
      (workflow !== "teacher" || (assignment.subjectId && classSubjectIds.includes(assignment.subjectId))));
  }

  function dailyCountFor(teacherId, dayOfWeek, ignoreId = null) {
    if (!teacherId) return 0;
    return [...externalEntries, ...entries.filter((entry) => entry.isActive !== false)].filter(
      (entry) => entry.staffIdentityId === teacherId && entry.dayOfWeek === dayOfWeek && entry.id !== ignoreId,
    ).length;
  }

  function availabilityFor(teacherId, dayOfWeek, periodId) {
    const period = periods.find((item) => item.id === periodId);
    if (!period) return null;
    return [...externalEntries, ...entries.filter((entry) => entry.isActive !== false)].find((entry) =>
      entry.staffIdentityId === teacherId && entry.dayOfWeek === dayOfWeek &&
      entry.startsAt < period.endsAt && entry.endsAt > period.startsAt);
  }

  function assignTeacherToSlot({ teacherId, dayOfWeek, periodId, entryId = null }) {
    const period = periods.find((item) => item.id === periodId);
    if (!period) { setError("Configure school period timings before assigning teachers."); return; }
    const existing = entryId ? entries.find((entry) => entry.id === entryId) : null;
    const teacherSubjects = subjects.filter((subject) => isTeacherEligible(teacherId, subject.id));
    if (!teacherSubjects.length) {
      setError("This teacher has no active subject assignment for the selected class and section.");
      return;
    }
    const subjectId = teacherSubjects.some((subject) => subject.id === existing?.subjectId)
      ? existing.subjectId
      : teacherSubjects[0].id;
    const candidate = {
      id: entryId ?? makeLocalId(),
      sectionId,
      periodId,
      dayOfWeek: Number(dayOfWeek),
      startsAt: period.startsAt,
      endsAt: period.endsAt,
      staffIdentityId: teacherId,
      subjectId,
      roomId: existing?.roomId ?? null,
      isActive: true,
      isDraft: true,
      className: selectedClassName,
      sectionName: selectedSectionName,
    };
    const conflict = timetableConflict([...entries, ...externalEntries], candidate, { ignoreId: entryId, sectionId });
    if (conflict) { setError(conflict.message); return; }
    const dailyCount = dailyCountFor(teacherId, Number(dayOfWeek), entryId);
    if (maxTeacherPeriodsPerDay && dailyCount >= maxTeacherPeriodsPerDay) {
      setError(`This teacher has reached the daily limit of ${maxTeacherPeriodsPerDay} classes on ${timetableWeekdays[Number(dayOfWeek) - 1]?.name}.`);
      return;
    }
    pushUndo(entries);
    setEntries((current) => entryId
      ? current.map((entry) => entry.id === entryId ? candidate : entry)
      : [...current, candidate]);
    setDirty(true);
    setDraftSaved(false);
    setInlineAssignKey("");
    setError("");
    setNotice("Assignment added to the weekly draft.");
  }

  function pushUndo(snapshot) {
    setUndoStack((stack) => [...stack.slice(-14), snapshot]);
  }

  function handleUndo() {
    if (!undoStack.length) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    setEntries(previous);
    setDirty(true);
    setDraftSaved(false);
    setError("");
    setNotice("Reverted the last timetable change.");
  }

  function toggleLockEntry(entryId) {
    setEntries((current) => current.map((entry) => (
      entry.id === entryId ? { ...entry, locked: !entry.locked } : entry
    )));
  }

  async function handleAutoGenerate() {
    if (!teachingPeriods.length) {
      setError("Configure school bell periods before auto-generating.");
      return;
    }
    const candidates = [];
    for (const teacher of activeTeachers) {
      if (!isTeacherAssignedToSection(teacher.id)) continue;
      const eligibleSubjects = subjects.filter((subject) => isTeacherEligible(teacher.id, subject.id));
      for (const subject of eligibleSubjects) {
        candidates.push({
          teacherId: teacher.id,
          teacherName: teacher.fullName ?? teacher.name ?? "Teacher",
          subjectId: subject.id,
          subjectName: subject.name,
        });
      }
    }
    if (!candidates.length) {
      setError("Assign at least one subject teacher to this class & section before auto-generating.");
      return;
    }
    setSaving(true);
    setError("");
    let liveExternal = externalEntries;
    try {
      const latest = workflow === "teacher"
        ? (await fetchTeacherWeeklyTimetableContext(token, sessionId)).publishedEntries ?? []
        : (await fetchAdminTimetable(token, { academicSessionId: sessionId })).entries ?? [];
      liveExternal = latest
        .filter((entry) => (entry.sessionId ?? entry.academicSessionId ?? sessionId) === sessionId && entry.sectionId !== sectionId && entry.isActive !== false)
        .map((entry) => ({
          ...normalizeScheduleEntry(entry, periods, entry.sectionId),
          className: entry.className ?? classNameById.get(entry.classId) ?? "",
          sectionName: entry.sectionName ?? sectionNameById.get(entry.sectionId) ?? "",
        }));
    } catch {
      // Fallback to already-loaded externalEntries if refresh fails
    } finally {
      setSaving(false);
    }
    pushUndo(entries);
    const result = autoGenerateTimetable({
      periods: teachingPeriods,
      existingEntries: entries.filter((entry) => entry.isActive !== false),
      externalEntries: liveExternal,
      candidates,
      sectionId,
      maxTeacherPeriodsPerDay,
      makeId: makeLocalId,
    });
    setEntries(result.entries);
    setDirty(true);
    setDraftSaved(false);
    setError("");
    const lockedCount = entries.filter((e) => e.locked).length;
    setNotice(
      result.added > 0
        ? `Auto-generated ${result.added} lessons${lockedCount ? ` around ${lockedCount} locked slot(s)` : ""} with zero teacher/room conflicts. Review and click Save Draft or Publish.`
        : "No additional conflict-free slots could be filled with the current teacher assignments and daily limits.",
    );
  }

  function handleClearUnlocked() {
    const unlockedCount = entries.filter((e) => !e.locked).length;
    if (!unlockedCount) {
      setNotice("All scheduled lessons are currently locked.");
      return;
    }
    if (!window.confirm(`Clear ${unlockedCount} unlocked lesson(s) from this draft? Locked lessons will stay pinned.`)) return;
    pushUndo(entries);
    setEntries((current) => current.filter((entry) => entry.locked));
    setDirty(true);
    setDraftSaved(false);
    setError("");
    setNotice(`Cleared ${unlockedCount} unlocked lesson(s).`);
  }

  function handleExportCsv() {
    const title = viewMode === "teacher"
      ? `Teacher Timetable - ${data.staff?.find((t) => t.id === (viewTeacherId || activeTeachers[0]?.id))?.fullName ?? "Teacher"}`
      : viewMode === "room"
        ? `Room Schedule - ${rooms.find((r) => r.id === (viewRoomId || rooms[0]?.id))?.name ?? "Room"}`
        : `${selectedClassName} ${selectedSectionName} Timetable (${session?.name ?? ""})`;

    const csv = buildTimetableCsv({
      title,
      periods,
      getCellText: (day, period) => {
        if (isBreakPeriod(period)) return "Break";
        if (viewMode === "teacher") {
          const tid = viewTeacherId || activeTeachers[0]?.id;
          const item = [...externalEntries, ...entries].find((e) => e.isActive !== false && e.staffIdentityId === tid && e.dayOfWeek === day.id && (e.periodId === period.id || (e.startsAt === period.startsAt && e.endsAt === period.endsAt)));
          if (!item) return "FREE";
          const subj = data.subjects?.find((s) => s.id === item.subjectId)?.name ?? item.subjectName ?? "Subject";
          return `${subj} (${item.className ?? ""} ${item.sectionName ?? ""})`.trim();
        }
        if (viewMode === "room") {
          const rid = viewRoomId || rooms[0]?.id;
          const item = [...externalEntries, ...entries].find((e) => e.isActive !== false && e.roomId === rid && e.dayOfWeek === day.id && (e.periodId === period.id || (e.startsAt === period.startsAt && e.endsAt === period.endsAt)));
          if (!item) return "FREE";
          const subj = data.subjects?.find((s) => s.id === item.subjectId)?.name ?? item.subjectName ?? "Subject";
          return `${subj} (${item.className ?? ""} ${item.sectionName ?? ""})`.trim();
        }
        const item = entries.find((e) => e.isActive !== false && e.dayOfWeek === day.id && periodForEntry(e, periods)?.id === period.id);
        if (!item) return "FREE";
        const subj = data.subjects?.find((s) => s.id === item.subjectId)?.name ?? item.subjectName ?? "Subject";
        const teach = data.staff?.find((t) => t.id === item.staffIdentityId)?.fullName ?? item.teacherName ?? "";
        return teach ? `${subj} - ${teach}` : subj;
      },
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handlePrint() {
    const title = viewMode === "teacher"
      ? `Teacher Timetable — ${data.staff?.find((t) => t.id === (viewTeacherId || activeTeachers[0]?.id))?.fullName ?? "Teacher"}`
      : viewMode === "room"
        ? `Room Schedule — ${rooms.find((r) => r.id === (viewRoomId || rooms[0]?.id))?.name ?? "Room"}`
        : `${selectedClassName || selectedSection?.className || "Class"} · ${selectedSectionName || selectedSection?.name || "Section"} — Weekly Timetable`;
    const subtitle = `Academic Session: ${session?.name ?? "—"} · ${teachingPeriods.length} periods/day`;

    const esc = (val) => String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

    const bodyRows = periods.map((period) => {
      if (isBreakPeriod(period)) {
        return `<tr class="break-row">
          <td class="period-cell"><strong>${esc(period.name)}</strong><div class="time">${esc(period.startsAt)}–${esc(period.endsAt)}</div></td>
          <td colspan="${timetableWeekdays.length}" class="break-cell">${esc(period.name)} (${esc(period.startsAt)}–${esc(period.endsAt)})</td>
        </tr>`;
      }
      const cells = timetableWeekdays.map((day) => {
        let matched = null;
        if (viewMode === "teacher") {
          const tid = viewTeacherId || activeTeachers[0]?.id;
          matched = [...externalEntries, ...entries].find((e) => e.isActive !== false && e.staffIdentityId === tid && e.dayOfWeek === day.id && (e.periodId === period.id || (e.startsAt === period.startsAt && e.endsAt === period.endsAt)));
        } else if (viewMode === "room") {
          const rid = viewRoomId || rooms[0]?.id;
          matched = [...externalEntries, ...entries].find((e) => e.isActive !== false && e.roomId === rid && e.dayOfWeek === day.id && (e.periodId === period.id || (e.startsAt === period.startsAt && e.endsAt === period.endsAt)));
        } else {
          matched = entries.find((e) => e.isActive !== false && e.dayOfWeek === day.id && periodForEntry(e, periods)?.id === period.id);
        }
        if (!matched) return `<td class="empty-cell">—</td>`;
        const subj = data.subjects?.find((s) => s.id === matched.subjectId)?.name ?? matched.subjectName ?? "Subject";
        const subline = viewMode === "class"
          ? (data.staff?.find((t) => t.id === matched.staffIdentityId)?.fullName ?? matched.teacherName ?? "")
          : `${matched.className ?? classNameById.get(matched.classId) ?? "Class"} · ${matched.sectionName ?? sectionNameById.get(matched.sectionId) ?? ""}`.trim();
        const roomName = matched.roomId ? (rooms.find((r) => r.id === matched.roomId)?.name ?? "") : "";
        return `<td><div class="subj">${esc(subj)}</div>${subline ? `<div class="sub">${esc(subline)}</div>` : ""}${roomName ? `<div class="room">${esc(roomName)}</div>` : ""}</td>`;
      }).join("");
      return `<tr><td class="period-cell"><strong>${esc(period.name)}</strong><div class="time">${esc(period.startsAt)}–${esc(period.endsAt)}</div></td>${cells}</tr>`;
    }).join("");

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        * { box-sizing: border-box; }
        html, body { height: 100%; margin: 0; padding: 0; }
        body {
          font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
          color: #111;
          display: flex;
          flex-direction: column;
          min-height: 186mm;
        }
        header { border-bottom: 2px solid #222; padding-bottom: 8px; margin-bottom: 10px; flex-shrink: 0; }
        h1 { font-size: 20px; margin: 0 0 3px 0; }
        p { font-size: 12.5px; color: #555; margin: 0; }
        table {
          width: 100%;
          flex: 1;
          height: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          font-size: 12.5px;
        }
        th, td {
          border: 1px solid #999;
          padding: 9px 10px;
          vertical-align: middle;
          text-align: left;
          word-wrap: break-word;
        }
        th {
          background: #f2f2f2;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: .04em;
          font-size: 12px;
          height: 36px;
        }
        .period-cell { width: 108px; background: #f8f8f8; }
        .time { font-size: 11px; color: #555; margin-top: 2px; font-variant-numeric: tabular-nums; }
        .break-row { background: #f5f5f5; height: 34px; }
        .break-cell { text-align: center; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: #333; font-size: 12px; }
        .subj { font-weight: 700; font-size: 13px; line-height: 1.3; }
        .sub { font-size: 11.5px; color: #444; margin-top: 3px; }
        .room { font-size: 10.5px; color: #666; margin-top: 2px; }
        .empty-cell { color: #888; text-align: center; }
      </style></head><body>
      <header><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></header>
      <table><thead><tr><th class="period-cell">Period</th>${timetableWeekdays.map((d) => `<th>${esc(d.name)}</th>`).join("")}</tr></thead><tbody>${bodyRows}</tbody></table>
    </body></html>`;

    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    const pdfFileName = viewMode === "teacher"
      ? `${(data.staff?.find((t) => t.id === (viewTeacherId || activeTeachers[0]?.id))?.fullName ?? "Teacher").trim()}_timetable`
      : viewMode === "room"
        ? `${(rooms.find((r) => r.id === (viewRoomId || rooms[0]?.id))?.name ?? "Room").trim()}_timetable`
        : `${(selectedClassName || selectedSection?.className || "Class").trim()}_${(selectedSectionName || selectedSection?.name || "Section").trim()}_timetable`;

    const previousDocumentTitle = globalThis.document.title;
    setDocumentTitle(pdfFileName);
    iframe.contentWindow.focus();
    setTimeout(() => {
      iframe.contentWindow?.print();
      setTimeout(() => {
        setDocumentTitle(previousDocumentTitle);
        iframe.remove();
      }, 1000);
    }, 150);
  }

  function onDrop(event, dayOfWeek, periodId) {
    event.preventDefault();
    event.stopPropagation();
    setTargetSlot({ dayOfWeek, periodId });
    let payload;
    try {
      const raw = event.dataTransfer.getData(dragType) || event.dataTransfer.getData("text/plain");
      payload = JSON.parse(raw);
    }
    catch { setError("Could not read the dragged timetable item."); return; }
    if (payload.type === "teacher") {
      const occupied = entries.find((entry) => entry.dayOfWeek === dayOfWeek && periodForEntry(entry, periods)?.id === periodId && entry.isActive !== false);
      if (occupied?.locked) { setError("This slot is locked. Unlock it before replacing."); return; }
      if (occupied && !window.confirm("Replace the current period assignment? The change will remain a draft until saved and published.")) return;
      assignTeacherToSlot({ teacherId: payload.id, dayOfWeek, periodId, entryId: occupied?.id ?? null });
    } else if (payload.type === "entry") {
      const moving = entries.find((entry) => entry.id === payload.id);
      if (moving?.locked) { setError("Unlock this lesson before moving it."); return; }
      const occupied = entries.find((entry) => entry.id !== payload.id && entry.dayOfWeek === dayOfWeek && periodForEntry(entry, periods)?.id === periodId && entry.isActive !== false);
      if (occupied) {
        const swapped = swapTimetableEntries([...entries, ...externalEntries], payload.id, occupied.id, { sectionId });
        if (swapped.error) { setError(swapped.error.message); return; }
        pushUndo(entries);
        setEntries(swapped.entries.filter((entry) => entry.sectionId === sectionId));
        setDirty(true);
        setDraftSaved(false);
        setError("");
        setNotice("Swapped the two lessons in the weekly draft.");
        return;
      }
      const message = moveErrorForTarget([...entries, ...externalEntries], payload.id, dayOfWeek, periodId, periods, sectionId);
      if (message) { setError(message); return; }
      const targetPeriod = periods.find((item) => item.id === periodId);
      if (!targetPeriod) return;
      pushUndo(entries);
      setEntries((current) => current.map((entry) => entry.id === payload.id
        ? { ...entry, dayOfWeek: Number(dayOfWeek), periodId, startsAt: targetPeriod.startsAt, endsAt: targetPeriod.endsAt, isDraft: true }
        : entry));
      setDirty(true);
      setDraftSaved(false);
      setError("");
      setNotice("Lesson moved in the weekly draft.");
    }
  }

  useEffect(() => {
    if (workflow !== "admin" || !sessionId) return undefined;
    const controller = new AbortController();
    fetchAdminTimetablePeriods(token, sessionId, controller.signal, primaryBellClassId)
      .then((result) => {
        if (controller.signal.aborted) return;
        const next = result.periods ?? [];
        setBellPeriods(next);
        setBellInherited(Boolean(result.inherited));
        setPeriodDrafts(next.map((period) => ({ ...period, id: result.inherited ? undefined : period.id })));
        if (next.length > 0) {
          const teaching = next.filter((period) => !isBreakPeriod(period));
          const firstTeaching = teaching[0];
          const firstDur = firstTeaching
            ? (parseTimeMinutes(firstTeaching.endsAt) ?? 0) - (parseTimeMinutes(firstTeaching.startsAt) ?? 0)
            : 0;
          const breakIdx = next.findIndex((period) => isBreakPeriod(period));
          const breakSlot = breakIdx >= 0 ? next[breakIdx] : null;
          const breakDur = breakSlot
            ? (parseTimeMinutes(breakSlot.endsAt) ?? 0) - (parseTimeMinutes(breakSlot.startsAt) ?? 0)
            : 0;
          const teachingBeforeBreak = breakIdx > 0 ? next.slice(0, breakIdx).filter((period) => !isBreakPeriod(period)).length : 0;
          setSchoolStart(next[0].startsAt ?? "");
          setSchoolEnd(next[next.length - 1].endsAt ?? "");
          setPeriodCount(teaching.length ? String(teaching.length) : "");
          setPeriodMinutes(firstDur > 0 ? String(firstDur) : "");
          setLunchAfter(teachingBeforeBreak > 0 ? String(teachingBeforeBreak) : "0");
          setLunchMinutes(breakDur > 0 ? String(breakDur) : "");
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [workflow, token, sessionId, primaryBellClassId]);

  function savePeriodConfiguration(event) {
    event.preventDefault();
    if (dirty) { setError("Save or publish the timetable draft before changing period timings."); return; }
    setSaving(true); setError(""); setNotice("");
    const multiTarget = bellScopeClassIds.length > 1;
    saveAdminTimetablePeriods(
      token,
      sessionId,
      periodDrafts.map((period, index) => ({
        ...period,
        id: bellInherited || multiTarget ? undefined : period.id,
        sortOrder: index + 1,
      })),
      bellScopeClassIds.length ? bellScopeClassIds : "",
    ).then((result) => {
      setBellPeriods(result.periods);
      setBellInherited(false);
      setPeriodDrafts(result.periods.map((period) => ({ ...period })));
      if (!bellScopeClassIds.length || bellScopeClassIds.includes(classId)) {
        setPeriods(result.periods);
      }
      const targetName = bellScopeClassIds.length === 0
        ? "school-wide default"
        : bellScopeClassIds.length === 1
          ? classNameById.get(bellScopeClassIds[0]) ?? "selected class"
          : `${bellScopeClassIds.length} classes`;
      setNotice(`Period timings saved for ${targetName}.`);
      setAttempt((value) => value + 1);
    }).catch((failure) => setError(failure.message)).finally(() => setSaving(false));
  }

  function payloadForDraft() {
    return {
      academicSessionId: sessionId, classId, sectionId,
      entries: entries.filter((entry) => entry.isActive !== false).map(({ periodId, dayOfWeek, subjectId, staffIdentityId, roomId }) => ({
        periodId, dayOfWeek, subjectId, staffIdentityId, roomId: roomId || null,
      })),
    };
  }

  async function saveDraft() {
    setSaving(true); setError(""); setNotice("");
    try {
      const result = workflow === "teacher"
        ? await saveTeacherWeeklyDraft(token, payloadForDraft())
        : await saveAdminWeeklyDraft(token, payloadForDraft());
      const saved = (result.draft?.entries ?? []).map((entry) => normalizeScheduleEntry(entry, periods, sectionId));
      setEntries(saved); setDirty(false); setDraftSaved(true);
      setNotice("Timetable draft saved. Teachers and students still see the last published timetable.");
    } catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  }

  async function publishWeek() {
    setSaving(true); setError(""); setNotice("");
    try {
      if (dirty || !draftSaved) {
        if (workflow === "teacher") await saveTeacherWeeklyDraft(token, payloadForDraft());
        else await saveAdminWeeklyDraft(token, payloadForDraft());
      }
      const publish = workflow === "teacher" ? publishTeacherWeeklyTimetable : publishAdminWeeklyTimetable;
      const result = await publish(token, { academicSessionId: sessionId, classId, sectionId });
      setEntries((result.entries ?? []).map((entry) => normalizeScheduleEntry(entry, periods, sectionId)));
      setDirty(false); setDraftSaved(false);
      setNotice("Weekly timetable published.");
      onPublished?.();
      setAttempt((value) => value + 1);
    } catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  }

  function removeEntry(id) {
    const target = entries.find((e) => e.id === id);
    if (target?.locked) { setError("Unlock this lesson before removing it."); return; }
    if (!window.confirm("Remove this assignment from the timetable draft? Students will keep seeing the published timetable until you publish the change.")) return;
    pushUndo(entries);
    setEntries((current) => current.filter((entry) => entry.id !== id));
    setDirty(true); setDraftSaved(false); setNotice("Assignment removed from the draft. Save Draft to persist this change.");
  }

  function copyDay() {
    if (entries.some((entry) => entry.dayOfWeek === copyTargetDay) &&
        !window.confirm(`Replace the existing ${timetableWeekdays[copyTargetDay - 1].name} assignments in this draft?`)) return;
    pushUndo(entries);
    setEntries((current) => copyTimetableDay(current, copySourceDay, copyTargetDay, makeLocalId));
    setDirty(true); setDraftSaved(false); setNotice(`${timetableWeekdays[copySourceDay - 1].name} copied to ${timetableWeekdays[copyTargetDay - 1].name}. Save Draft to persist.`);
  }

  function copyMondayToWeek() {
    const mondayEntries = entries.filter((entry) => entry.dayOfWeek === 1 && entry.isActive !== false);
    if (!mondayEntries.length) {
      setError("Assign at least one period on Monday first.");
      return;
    }
    if (entries.some((entry) => entry.dayOfWeek > 1) &&
        !window.confirm("Replace Tuesday–Saturday in this draft with Monday's schedule?")) return;
    pushUndo(entries);
    let next = [...entries];
    for (let day = 2; day <= 6; day += 1) {
      next = copyTimetableDay(next, 1, day, makeLocalId);
    }
    setEntries(next); setDirty(true); setDraftSaved(false);
    setNotice("Monday copied across Tuesday–Saturday. Click Save Draft or Publish.");
  }

  function copyWeekToCurrentSection() {
    if (entries.length && !window.confirm("Replace the full current weekly draft with the selected section's published timetable?")) return;
    pushUndo(entries);
    const source = publishedEntries.filter((entry) => entry.sessionId === sessionId && entry.sectionId === copySourceSection && entry.isActive !== false)
      .map((entry) => normalizeScheduleEntry(entry, periods, copySourceSection));
    const copies = copyTimetableWeek(source, sectionId, makeLocalId).map((entry) => {
      const matching = periods.find((period) => period.id === entry.periodId || (period.startsAt === entry.startsAt && period.endsAt === entry.endsAt));
      return { ...entry, periodId: matching?.id ?? "" };
    });
    setEntries(copies); setDirty(true); setDraftSaved(false);
    setNotice(`Full week copied into ${selectedSection?.className ?? "this class"} ${selectedSection?.name ?? "section"}. Save Draft to validate and persist it.`);
  }

  const showBellEditor = bellEditorOpen || !periods.length;
  const completionText = `${completion.assigned}/${completion.total} periods filled · ${completion.free} FREE`;

  return <div className={teacherEditor ? "teacher-planner space-y-3" : "space-y-4"}>
    {workflow === "admin" && (
      <Panel
        title="School bell schedule"
        description={
          periods.length
            ? `${periods.length} slots configured (${periods[0]?.startsAt ?? ""}–${periods[periods.length - 1]?.endsAt ?? ""}) for ${session?.name ?? "this session"}. Shared automatically with every Class Teacher.`
            : `Set school start, end, period length, and lunch break for ${session?.name ?? "this session"}. Once saved, every Class Teacher receives this empty timetable to fill.`
        }
        action={
          periods.length > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={() => setBellEditorOpen((open) => !open)}>
              <Clock size={14} aria-hidden="true" /> {showBellEditor ? "Hide bell setup" : "Edit bell schedule"}
            </Button>
          )
        }
      >
        {showBellEditor && (
          <>
            <div className="border-b border-border bg-muted/35 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Clock size={15} className="text-primary" aria-hidden="true" /> Quick bell schedule generator</p>
                  <p className="text-xs text-muted-foreground">Keep School-wide default selected, or multi-select classes (e.g. LKG + UKG) to set their shared timings together.</p>
                </div>
                {bellScopeClassIds.length > 0 && (
                  <span className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground">
                    {bellScopeClassIds.length === 1
                      ? (bellInherited ? "Inheriting default · Save to customize" : `Custom for ${classNameById.get(bellScopeClassIds[0]) ?? "class"}`)
                      : `Applying to ${bellScopeClassIds.length} classes`}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Select classes for bell timings">
                <button
                  type="button"
                  onClick={() => setBellScopeClassIds([])}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    bellScopeClassIds.length === 0
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  School-wide default
                </button>
                {(data.classes ?? []).map((item) => {
                  const selected = bellScopeClassIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setBellScopeClassIds((current) =>
                          current.includes(item.id)
                            ? current.filter((id) => id !== item.id)
                            : [...current, item.id],
                        )
                      }
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      {item.name}
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-7 items-end">
                <label className="grid gap-1 text-xs font-semibold">School starts<input className={fieldClass} type="time" value={schoolStart} onChange={(event) => {
                  const next = event.target.value;
                  setSchoolStart(next);
                  syncSchoolEnd(next, periodCount, periodMinutes, lunchAfter, lunchMinutes);
                }} /></label>
                <label className="grid gap-1 text-xs font-semibold">School ends<input className={fieldClass} type="time" value={schoolEnd} onChange={(event) => {
                  const next = event.target.value;
                  setSchoolEnd(next);
                  const start = parseTimeMinutes(schoolStart);
                  const end = parseTimeMinutes(next);
                  const dur = Math.trunc(Number(periodMinutes));
                  const lunchDur = Number(lunchAfter) > 0 ? Math.trunc(Number(lunchMinutes)) : 0;
                  if (start != null && end != null && end > start && dur >= 5) {
                    const fit = Math.min(15, Math.max(1, Math.floor((end - start - lunchDur) / dur)));
                    setPeriodCount(String(fit));
                  }
                }} /></label>
                <label className="grid gap-1 text-xs font-semibold">Total periods<input className={fieldClass} type="number" min={1} max={15} placeholder="e.g. 8" value={periodCount} onChange={(event) => {
                  const next = event.target.value;
                  setPeriodCount(next);
                  syncSchoolEnd(schoolStart, next, periodMinutes, lunchAfter, lunchMinutes);
                }} /></label>
                <label className="grid gap-1 text-xs font-semibold">Period length (min)<input className={fieldClass} type="number" min={5} max={180} step={5} placeholder="e.g. 40" value={periodMinutes} onChange={(event) => {
                  const next = event.target.value;
                  setPeriodMinutes(next);
                  syncSchoolEnd(schoolStart, periodCount, next, lunchAfter, lunchMinutes);
                }} /></label>
                <label className="grid gap-1 text-xs font-semibold">Lunch after period<SelectField value={lunchAfter} onChange={(event) => {
                  const next = event.target.value;
                  setLunchAfter(next);
                  syncSchoolEnd(schoolStart, periodCount, periodMinutes, next, lunchMinutes);
                }}><option value="0">No lunch break</option>{Array.from({ length: Math.max(0, Number(periodCount || 0) - 1) }, (_, idx) => idx + 1).map((num) => <option key={num} value={String(num)}>After Period {num}</option>)}</SelectField></label>
                <label className="grid gap-1 text-xs font-semibold">Lunch (min)<input className={fieldClass} type="number" min={5} max={120} step={5} placeholder="e.g. 30" disabled={lunchAfter === "0"} value={lunchMinutes} onChange={(event) => {
                  const next = event.target.value;
                  setLunchMinutes(next);
                  syncSchoolEnd(schoolStart, periodCount, periodMinutes, lunchAfter, next);
                }} /></label>
                <Button type="button" variant="outline" onClick={() => {
                  setError("");
                  const start = parseTimeMinutes(schoolStart);
                  const count = Math.trunc(Number(periodCount));
                  const dur = Math.trunc(Number(periodMinutes));
                  const lunchPos = Math.trunc(Number(lunchAfter));
                  const lunchDur = lunchPos > 0 ? Math.trunc(Number(lunchMinutes)) : 0;
                  if (start == null) { setError("Choose a valid school start time."); return; }
                  if (!Number.isInteger(count) || count < 1 || count > 15) { setError("Enter between 1 and 15 periods."); return; }
                  if (!Number.isInteger(dur) || dur < 5 || dur > 180) { setError("Period length must be between 5 and 180 minutes."); return; }
                  if (lunchPos > 0 && (!Number.isInteger(lunchDur) || lunchDur < 5 || lunchDur > 120)) { setError("Lunch duration must be between 5 and 120 minutes."); return; }
                  const existingByName = new Map(bellPeriods.map((item) => [String(item.name ?? "").trim().toLowerCase(), bellInherited ? undefined : item.id]));
                  let cursor = start;
                  const generated = [];
                  for (let i = 1; i <= count; i += 1) {
                    const pName = `Period ${i}`;
                    const startsAt = formatMinutesTime(cursor);
                    cursor += dur;
                    const endsAt = formatMinutesTime(cursor);
                    if (cursor > 23 * 60 + 59) { setError("Schedule extends past 23:59. Reduce periods or duration."); return; }
                    generated.push({ clientId: makeLocalId(), id: existingByName.get(pName.toLowerCase()), name: pName, sortOrder: generated.length + 1, startsAt, endsAt });
                    if (lunchPos === i && i < count) {
                      const lName = "Lunch Break";
                      const lStart = formatMinutesTime(cursor);
                      cursor += lunchDur;
                      const lEnd = formatMinutesTime(cursor);
                      if (cursor > 23 * 60 + 59) { setError("Schedule extends past 23:59. Reduce periods or duration."); return; }
                      generated.push({ clientId: makeLocalId(), id: existingByName.get(lName.toLowerCase()), name: lName, sortOrder: generated.length + 1, startsAt: lStart, endsAt: lEnd });
                    }
                  }
                  setPeriodDrafts(generated);
                  setNotice(`Generated ${generated.length} schedule slots. Click Save period timings to apply.`);
                }}>Generate schedule</Button>
              </div>
            </div>
            <form className="space-y-3 p-4" onSubmit={savePeriodConfiguration}>
              {periodDrafts.length > 0 ? (
                <div className="flex flex-wrap gap-2" aria-label="Generated period schedule">
                  {periodDrafts.map((period, index) => (
                    <div
                      key={period.id ?? period.clientId}
                      className={`inline-flex items-center gap-1.5 rounded-lg border py-1 pr-1.5 pl-3 text-xs ${
                        isBreakPeriod(period)
                          ? "border-warning/40 bg-warning-surface text-foreground"
                          : "border-border bg-card text-foreground"
                      }`}
                    >
                      <span className="font-semibold">{period.name}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {period.startsAt || "--:--"}–{period.endsAt || "--:--"}
                      </span>
                      <button
                        type="button"
                        aria-label={`Delete ${period.name}`}
                        onClick={() => setPeriodDrafts((current) => current.filter((_, row) => row !== index))}
                        className="rounded p-0.5 text-muted-foreground hover:bg-destructive/15 hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Use the generator above to build your school’s daily bell schedule.
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" disabled={saving || dirty || (!periodDrafts.length && !periods.length)}>
                    {saving ? "Saving…" : "Save period timings"}
                  </Button>
                  {dirty && (
                    <span className="self-center text-xs text-muted-foreground">
                      Save or publish the timetable draft first.
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="grid gap-1 text-xs font-semibold">
                    Max classes / day per teacher
                    <input
                      className={`${fieldClass} w-36`}
                      type="number"
                      min={1}
                      max={16}
                      placeholder="No limit"
                      value={limitInput}
                      onChange={(event) => setLimitInput(event.target.value)}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={() => {
                      setSaving(true);
                      setError("");
                      setNotice("");
                      saveAdminTeacherDailyLimit(token, limitInput)
                        .then((res) => {
                          const nextLimit = res.maxTeacherPeriodsPerDay ?? null;
                          setMaxTeacherPeriodsPerDay(nextLimit);
                          setLimitInput(nextLimit != null ? String(nextLimit) : "");
                          setNotice(
                            nextLimit != null
                              ? `Daily teacher limit set to ${nextLimit} ${nextLimit === 1 ? "class" : "classes"} per day.`
                              : "Daily teacher class limit removed.",
                          );
                        })
                        .catch((failure) => setError(failure.message))
                        .finally(() => setSaving(false));
                    }}
                  >
                    Save limit
                  </Button>
                </div>
              </div>
            </form>
          </>
        )}
      </Panel>
    )}

    {teacherEditor && (
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-rail px-5 py-4 text-rail-foreground">
        <div className="min-w-0">
          <h2 className="text-xl font-bold">{selectedSection ? [selectedClassName, selectedSectionName].filter(Boolean).join(" · ") : "My class timetable"}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <Clock size={15} aria-hidden="true" />
            {loading ? "Loading schedule…" : periods.length
              ? [periods[0].startsAt + "–" + periods.at(-1).endsAt, teachingPeriods.length + " periods per day",
                  maxTeacherPeriodsPerDay && "Teacher limit: " + maxTeacherPeriodsPerDay + " per day"].filter(Boolean).join(" · ")
              : "No bell schedule available"}
          </p>
        </div>
        {viewMode === "class" && !loading && completion.total > 0 && (
          <div className="w-full max-w-xs">
            <div className="flex justify-between gap-2 text-sm font-semibold">
              <span>{completion.assigned} of {completion.total} periods filled</span>
              <span className="text-lime">{completion.percentage}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-rail-active">
              <div className="h-full bg-lime" style={{ width: completion.percentage + "%" }} />
            </div>
          </div>
        )}
      </header>
    )}

    <Panel title={teacherEditor ? undefined : "Weekly timetable builder"} description="Click any free slot, drag a teacher card, or use Auto-generate to fill conflict-free lessons around locked slots." action={
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold" aria-live="polite">{completion.percentage}% · {completionText}</span>
        {viewMode === "class" && (
          <>
            <Button type="button" variant="outline" size="sm" onClick={handleAutoGenerate} disabled={!teachingPeriods.length || !sectionId}>
              <Sparkles size={14} aria-hidden="true" /> Auto-generate
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={copyMondayToWeek} disabled={!periods.length || !entries.some((e) => e.dayOfWeek === 1)}>
              <Copy size={14} aria-hidden="true" /> Copy Mon
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleUndo} disabled={!undoStack.length} title="Undo last change">
              <RotateCcw size={14} aria-hidden="true" /> Undo
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleClearUnlocked} disabled={!entries.some((e) => !e.locked)}>
              Clear unlocked
            </Button>
          </>
        )}
        <Button type="button" variant="outline" size="sm" onClick={handleExportCsv} disabled={!periods.length}><Download size={14} aria-hidden="true" /> CSV</Button>
        <Button type="button" variant="outline" size="sm" onClick={handlePrint} disabled={!periods.length}><Printer size={14} aria-hidden="true" /> Print</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setPreview(true)} disabled={!periods.length}><Eye size={14} />Preview</Button>
        {viewMode === "class" && (
          <>
            <Button type="button" variant="outline" size="sm" disabled={saving || !dirty} onClick={saveDraft}><Save size={14} />Save Draft</Button>
            <Button type="button" size="sm" disabled={saving || (!dirty && !draftSaved)} onClick={publishWeek}><Check size={14} />Publish</Button>
          </>
        )}
      </div>
    }>
      {teacherEditor && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" aria-expanded={showTools} onClick={() => setShowTools(!showTools)}>
              <Sparkles size={15} /> Tools
            </Button>
            {viewMode === "class" && <>
              <Button variant="outline" size="sm" aria-expanded={showTeachers} onClick={() => setShowTeachers(!showTeachers)}>
                <Search size={15} /> Teachers
              </Button>
              <Button variant="ghost" size="sm" onClick={handleUndo} disabled={!undoStack.length}><RotateCcw size={15} /> Undo</Button>
            </>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPreview(true)} disabled={!periods.length}><Eye size={15} /> Preview</Button>
            {viewMode === "class" && <>
              <Button variant="outline" size="sm" disabled={saving || loading || !dirty} onClick={saveDraft}><Save size={15} /> Save draft</Button>
              <Button size="sm" disabled={saving || loading || (!dirty && !draftSaved)} onClick={publishWeek}><Check size={15} /> Publish</Button>
            </>}
          </div>
          {showTools && <div className="flex w-full flex-wrap gap-2 rounded-lg bg-warm p-2">
            {viewMode === "class" && <>
              <Button variant="outline" size="sm" onClick={handleAutoGenerate} disabled={!teachingPeriods.length || !sectionId}>Auto-generate</Button>
              <Button variant="outline" size="sm" onClick={copyMondayToWeek} disabled={!periods.length || !entries.some(e => e.dayOfWeek === 1)}>Copy Monday to week</Button>
              <Button variant="outline" size="sm" onClick={handleClearUnlocked} disabled={!entries.some(e => !e.locked)}>Clear unlocked</Button>
            </>}
            <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={!periods.length}><Download size={14} /> CSV</Button>
            <Button variant="outline" size="sm" onClick={handlePrint} disabled={!periods.length}><Printer size={14} /> Print</Button>
          </div>}
        </div>
      )}
      {error && <p role="alert" className="mx-4 mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mx-4 mt-4 rounded-md bg-success-surface p-3 text-sm text-success-foreground">{notice}</p>}
      <div className="flex flex-wrap items-end justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <span className="text-xs font-semibold text-muted-foreground">View</span>
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5" role="group" aria-label="Timetable perspective">
              {[
                { id: "class", label: "Class" },
                { id: "teacher", label: "Teacher" },
                ...(rooms.length ? [{ id: "room", label: "Room" }] : []),
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={viewMode === mode.id}
                  onClick={() => setViewMode(mode.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === mode.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
          {viewMode === "class" && (!teacherEditor || availableSections.length > 1) && (
            <>
              <label className="grid min-w-[10rem] gap-1 text-xs font-semibold text-muted-foreground">Class
                <SelectField size="compact" value={classId} onChange={(event) => {
                  if (dirty) { setError("Save or publish this timetable draft before switching classes."); return; }
                  const nextClassId = event.target.value;
                  const firstSection = availableSections.find((section) => section.classId === nextClassId);
                  setClassId(nextClassId); setSectionId(firstSection?.id ?? ""); setDirty(false); setDraftSaved(false);
                }}>
                  <option value="">Choose a class</option>
                  {(data.classes ?? []).filter(item => !teacherEditor || availableSections.some(section => section.classId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </SelectField>
              </label>
              <label className="grid min-w-[9rem] gap-1 text-xs font-semibold text-muted-foreground">Section
                <SelectField size="compact" value={sectionId} onChange={(event) => {
                  if (dirty) { setError("Save or publish this timetable draft before switching sections."); return; }
                  setSectionId(event.target.value); setDraftSaved(false);
                }}>
                  <option value="">Choose a section</option>
                  {sectionsForClass.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
                </SelectField>
              </label>
            </>
          )}
          {viewMode === "teacher" && (
            <label className="grid min-w-[15rem] gap-1 text-xs font-semibold text-muted-foreground">Teacher schedule
              <SelectField size="compact" value={viewTeacherId || activeTeachers[0]?.id || ""} onChange={(event) => setViewTeacherId(event.target.value)}>
                {activeTeachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>{teacher.fullName ?? teacher.name}</option>
                ))}
              </SelectField>
            </label>
          )}
          {viewMode === "room" && (
            <label className="grid min-w-[14rem] gap-1 text-xs font-semibold text-muted-foreground">Room / lab schedule
              <SelectField size="compact" value={viewRoomId || rooms[0]?.id || ""} onChange={(event) => setViewRoomId(event.target.value)}>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>{room.name}</option>
                ))}
              </SelectField>
            </label>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {viewMode === "class" && (!teacherEditor || showTeachers) && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs">
              <span className="text-muted-foreground">Active slot:</span>
              <span className="font-semibold text-foreground">
                {timetableWeekdays[targetSlot.dayOfWeek - 1]?.name ?? "Monday"} · {periods.find((item) => item.id === targetSlot.periodId)?.name ?? "Select a cell"}
              </span>
            </div>
          )}
          {teacherEditor ? <span className="text-sm font-semibold text-primary" role="status">
            {viewMode !== "class" ? "View only" : saving ? "Saving…" : dirty ? "Unsaved changes" : draftSaved ? "Draft saved" : ""}
          </span> : <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs">
            <div className="h-2 w-20 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${completion.percentage}%` }} />
            </div>
            <span className="font-semibold tabular-nums text-foreground">{completion.percentage}%</span>
          </div>}
        </div>
      </div>

      <div className={`grid gap-4 border-t border-border p-4 ${viewMode === "class" && (!teacherEditor || showTeachers) ? "xl:grid-cols-[17.5rem_minmax(0,1fr)] xl:items-stretch" : ""}`}>
        {viewMode === "class" && (!teacherEditor || showTeachers) && <aside aria-label="Active teachers" className="relative min-h-0">
          <div className="flex flex-col gap-2.5 xl:absolute xl:inset-0">
          <div className="flex items-center gap-2 rounded-lg border border-input bg-background px-2.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
            <Search size={15} aria-hidden="true" className="text-muted-foreground" />
            <input className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search teachers or subject…" aria-label="Search teachers or subject expertise" />
          </div>
          {(() => {
            const assignedHere = searchResults.filter((teacher) => isTeacherAssignedToSection(teacher.id));
            const sortedResults = [...searchResults].sort((a, b) => {
              const aHere = isTeacherAssignedToSection(a.id) ? 0 : 1;
              const bHere = isTeacherAssignedToSection(b.id) ? 0 : 1;
              if (aHere !== bHere) return aHere - bHere;
              return (a.fullName ?? a.name ?? "").localeCompare(b.fullName ?? b.name ?? "");
            });
            const displayedTeachers = teacherScope === "section" && (teacherEditor || assignedHere.length > 0) ? assignedHere : sortedResults;
            return (
              <>
                <div className="flex items-center gap-1.5" role="group" aria-label="Filter teachers by class assignment">
                  <button
                    type="button"
                    onClick={() => setTeacherScope("section")}
                    className={`flex-1 rounded-md border px-2 py-1 text-xs font-semibold transition-colors ${
                      teacherScope === "section"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    This class ({assignedHere.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeacherScope("all")}
                    className={`flex-1 rounded-md border px-2 py-1 text-xs font-semibold transition-colors ${
                      teacherScope === "all"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    All ({searchResults.length})
                  </button>
                </div>
                <ul className="min-h-0 max-h-[28rem] flex-1 space-y-1.5 overflow-y-auto pr-1 xl:max-h-none">
                  {displayedTeachers.map((teacher) => {
                    const conflict = availabilityFor(teacher.id, targetSlot.dayOfWeek, targetSlot.periodId);
                    const isBusy = Boolean(conflict);
                    const dailyLoad = dailyCountFor(teacher.id, targetSlot.dayOfWeek);
                    const limitReached = Boolean(maxTeacherPeriodsPerDay && dailyLoad >= maxTeacherPeriodsPerDay);
                    const isEligible = isTeacherAssignedToSection(teacher.id);
                    const expertise = expertiseFor(teacher);
                    const teacherDisplayName = teacher.fullName ?? teacher.name ?? "Teacher";
                    const sectionSubjects = [...new Set(
                      assignmentRows
                        .filter((item) => item.staffIdentityId === teacher.id && item.classId === classId && item.sectionId === sectionId && item.subjectId)
                        .map((item) => data.subjects?.find((subject) => subject.id === item.subjectId)?.name)
                        .filter(Boolean),
                    )];
                    const isClassTeacherHere = assignmentRows.some(
                      (item) => item.staffIdentityId === teacher.id && item.classId === classId && item.sectionId === sectionId && !item.subjectId,
                    );
                    const otherSections = [...new Set(
                      assignmentRows
                        .filter((item) => item.staffIdentityId === teacher.id && (item.classId !== classId || item.sectionId !== sectionId) && item.className && item.sectionName)
                        .map((item) => `${item.className} · ${item.sectionName}`),
                    )];
                    const canAssign = Boolean(targetSlot.periodId) && !isBusy && !limitReached && isEligible;
                    return <li key={teacher.id}>
                      <article
                        draggable={canAssign}
                        onMouseEnter={() => setHoveredTeacherId(teacher.id)}
                        onMouseLeave={() => setHoveredTeacherId("")}
                        onDragStart={(event) => {
                          const data = JSON.stringify({ type: "teacher", id: teacher.id });
                          event.dataTransfer.setData(dragType, data);
                          event.dataTransfer.setData("text/plain", data);
                          event.dataTransfer.effectAllowed = "copyMove";
                        }}
                        className={`group rounded-lg border p-2.5 transition-colors ${
                          isBusy || limitReached
                            ? "border-warning/40 bg-warning-surface/70"
                            : "border-border bg-card hover:border-primary/40 hover:bg-accent/20"
                        } ${!isEligible ? "opacity-65" : ""} ${canAssign ? "cursor-grab active:cursor-grabbing" : ""}`}
                      >
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
                            {teacherInitials(teacherDisplayName)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <p className="truncate text-[13px] font-semibold text-foreground">{teacherDisplayName}</p>
                              <GripVertical size={14} className="shrink-0 text-muted-foreground/60" aria-hidden="true" />
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              {isClassTeacherHere && <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-foreground">Class Teacher</span>}
                              {sectionSubjects.length > 0 ? (
                                <span className="truncate text-xs font-medium text-primary">{sectionSubjects.join(", ")}</span>
                              ) : (
                                <span className="truncate text-xs text-muted-foreground">{expertise.length ? expertise.join(", ") : teacher.jobTitle || "No subject"}</span>
                              )}
                            </div>
                            {otherSections.length > 0 && (
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground" title={otherSections.join(", ")}>
                                Also: {otherSections.join(", ")}
                              </p>
                            )}
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                isBusy || limitReached
                                  ? "bg-warning/15 text-warning-foreground"
                                  : "bg-success-surface text-success-foreground"
                              }`} aria-live="polite">
                                {isBusy ? "BUSY" : limitReached ? "MAX" : "FREE"}
                                {maxTeacherPeriodsPerDay ? ` · ${dailyLoad}/${maxTeacherPeriodsPerDay}` : ""}
                              </span>
                              <button
                                type="button"
                                disabled={!canAssign}
                                onClick={() => assignTeacherToSlot({ teacherId: teacher.id, dayOfWeek: targetSlot.dayOfWeek, periodId: targetSlot.periodId })}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                <Plus size={12} aria-hidden="true" /> Assign
                              </button>
                            </div>
                            {isBusy && (
                              <p className="mt-1 truncate text-[11px] text-warning-foreground">
                                In {conflict.className ?? "Class"} · {conflict.sectionName ?? "Sec"} ({conflict.startsAt}–{conflict.endsAt})
                              </p>
                            )}
                          </div>
                        </div>
                      </article>
                    </li>;
                  })}
                  {!displayedTeachers.length && <li className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">No active teachers match this search.</li>}
                </ul>
              </>
            );
          })()}
          </div>
        </aside>}

        <section aria-label="Monday to Saturday timetable" className="planner-schedule min-w-0 overflow-x-auto">
          {!periods.length ? <div className="rounded-lg border border-dashed p-6 text-center">
            <p className="font-semibold">{teacherEditor ? "No bell times for this class yet." : "Configure the school period timings to start."}</p>
            <p className="mt-1 text-sm text-muted-foreground">{teacherEditor ? "Ask the principal to set the bell schedule." : "Enter the actual bell times your school uses. The weekly grid will use these period slots."}</p>
          </div> : loading ? <DataState kind="loading">Loading the weekly timetable…</DataState> : (
            <div className={teacherEditor ? "space-y-2" : "space-y-2"}>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/35 px-3 py-1.5 text-xs">
                <span className="font-medium text-muted-foreground">
                  {teacherEditor ? "Repeats weekly · " + session.name : <><strong className="text-foreground">Fixed weekly schedule</strong> · Repeats every week for {session?.name ?? "this session"} until updated</>}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button type="button" size="xs" variant="outline" aria-label="Previous week" onClick={() => setWeekOffset((v) => v - 1)}>
                    <ChevronLeft size={14} aria-hidden="true" />
                  </Button>
                  <button
                    type="button"
                    onClick={() => setWeekOffset(0)}
                    className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    {weekOffset === 0 ? `This week · ${weekDates.rangeLabel}` : weekDates.rangeLabel}
                  </button>
                  <Button type="button" size="xs" variant="outline" aria-label="Next week" onClick={() => setWeekOffset((v) => v + 1)}>
                    <ChevronRight size={14} aria-hidden="true" />
                  </Button>
                </div>
              </div>
              {teacherEditor && (
                <div className="planner-days" role="group" aria-label="Edit weekday">
                  {timetableWeekdays.map(day => (
                    <button key={day.id} type="button" aria-label={day.name} aria-pressed={dayId === day.id}
                      onClick={() => {
                        setDayId(day.id);
                        setInlineAssignKey("");
                        setTargetSlot(current => ({ ...current, dayOfWeek: day.id }));
                      }}>
                      {day.name.slice(0, 3)}
                    </button>
                  ))}
                </div>
              )}
              <div className="planner-grid grid min-w-[44rem] grid-cols-[5.25rem_repeat(6,minmax(0,1fr))] gap-1.5">
                <div className="sticky top-0 z-10 rounded-lg bg-muted/90 px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Period</div>
                {timetableWeekdays.map((day) => {
                  const info = weekDates.datesByDayId.get(day.id);
                  return (
                    <div key={day.id} data-other-day={day.id !== dayId} className={`sticky top-0 z-10 rounded-lg px-2.5 py-1.5 text-xs font-bold ${info?.isToday ? "bg-accent text-accent-foreground ring-1 ring-primary/30" : "bg-muted/90 text-foreground"}`}>
                      <div className="flex items-center justify-between gap-1">
                        <span>{day.name}</span>
                        {info?.isToday && <span className="rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary-foreground">Today</span>}
                      </div>
                      {info && <div className="text-[11px] font-normal text-muted-foreground">{info.label}</div>}
                    </div>
                  );
                })}
                {periods.map((period) => isBreakPeriod(period) ? (
                  <div key={period.id} className="col-span-full flex items-center justify-between rounded-md border border-warning/35 bg-warning-surface/80 px-3 py-1.5 text-xs font-semibold text-warning-foreground">
                    <span>{period.name}</span>
                    <span className="tabular-nums opacity-85">{period.startsAt}–{period.endsAt} · Break across all days</span>
                  </div>
                ) : <div key={period.id} className="contents">
                  <div className="flex flex-col justify-center rounded-md border border-border/60 bg-muted/50 px-2.5 py-2 text-xs">
                    <p className="font-bold text-foreground">{period.name}</p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">{period.startsAt}–{period.endsAt}</p>
                  </div>
                  {timetableWeekdays.map((day) => {
                    if (viewMode !== "class") {
                      const activeTid = viewTeacherId || activeTeachers[0]?.id || "";
                      const activeRid = viewRoomId || rooms[0]?.id || "";
                      const allRows = [...externalEntries, ...entries].filter((item) => item.isActive !== false);
                      const matched = allRows.find((item) => (
                        item.dayOfWeek === day.id
                        && (item.periodId === period.id || (item.startsAt === period.startsAt && item.endsAt === period.endsAt))
                        && (viewMode === "teacher" ? item.staffIdentityId === activeTid : item.roomId === activeRid)
                      ));
                      const subject = matched && data.subjects?.find((item) => item.id === matched.subjectId);
                      const subjectLabel = subject?.name ?? matched?.subjectName ?? "Subject";
                      const classLabel = `${matched?.className ?? classNameById.get(matched?.classId) ?? "Class"} · ${matched?.sectionName ?? sectionNameById.get(matched?.sectionId) ?? ""}`.trim();
                      const teach = matched && data.staff?.find((person) => person.id === matched.staffIdentityId);
                      return (
                        <div key={`${period.id}:${day.id}`} data-other-day={day.id !== dayId} className="min-h-[4.75rem] rounded-lg">
                          {matched ? (
                            <article className={`flex h-full flex-col justify-between rounded-lg border border-border/80 border-l-4 px-2.5 py-2 shadow-xs ${subjectTone(subjectLabel)}`}>
                              <p className="line-clamp-2 text-[13px] font-bold leading-snug">{subjectLabel}</p>
                              <p className="mt-1 truncate text-[11px] font-semibold opacity-85">{classLabel}</p>
                              {viewMode === "room" && (
                                <p className="truncate text-[10px] opacity-75">{teach?.fullName ?? teach?.name ?? matched.teacherName ?? "Teacher"}</p>
                              )}
                            </article>
                          ) : (
                            <div className="flex h-full min-h-[4.75rem] items-center justify-center rounded-lg border border-dashed border-border/75 bg-muted/15 text-[11px] font-semibold text-muted-foreground/75">
                              FREE
                            </div>
                          )}
                        </div>
                      );
                    }
                    const entry = entries.find((item) => item.dayOfWeek === day.id && periodForEntry(item, periods)?.id === period.id && item.isActive !== false);
                    const highlighted = targetSlot.dayOfWeek === day.id && targetSlot.periodId === period.id;
                    const teacher = entry && data.staff?.find((person) => person.id === entry.staffIdentityId);
                    const subject = entry && data.subjects?.find((item) => item.id === entry.subjectId);
                    const room = entry && rooms.find((item) => item.id === entry.roomId);
                    const subjectLabel = subject?.name ?? entry?.subjectName ?? "Subject";
                    const teacherLabel = teacher?.fullName ?? teacher?.name ?? entry?.teacherName ?? "Teacher";
                    const isFocusedTeacher = Boolean(hoveredTeacherId && entry?.staffIdentityId === hoveredTeacherId);
                    const isDimmedByTeacher = Boolean(hoveredTeacherId && entry && entry.staffIdentityId !== hoveredTeacherId);
                    return <div key={`${period.id}:${day.id}`} data-other-day={day.id !== dayId} onPointerEnter={() => setTargetSlot({ dayOfWeek: day.id, periodId: period.id })}
                      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.effectAllowed === "move" ? "move" : "copy"; setTargetSlot({ dayOfWeek: day.id, periodId: period.id }); }}
                      onDrop={(event) => onDrop(event, day.id, period.id)}
                      className={`min-h-[4.75rem] rounded-lg transition-all ${highlighted && !entry ? "ring-2 ring-primary/40" : ""}`}>
                      {entry ? <article draggable={!entry.locked} onDragStart={(event) => {
                        if (entry.locked) { event.preventDefault(); return; }
                        const data = JSON.stringify({ type: "entry", id: entry.id });
                        event.dataTransfer.setData(dragType, data);
                        event.dataTransfer.setData("text/plain", data);
                        event.dataTransfer.effectAllowed = "copyMove";
                      }} className={`group relative flex h-full min-h-[4.9rem] flex-col justify-between rounded-xl border border-border/80 border-l-4 px-3 py-2.5 shadow-[0_1px_4px_rgba(20,21,51,0.04)] transition-all hover:shadow-md ${entry.locked ? "cursor-default ring-1 ring-primary/35" : "cursor-grab active:cursor-grabbing"} ${subjectTone(subjectLabel)} ${isFocusedTeacher ? "ring-2 ring-primary shadow-sm" : ""} ${isDimmedByTeacher ? "opacity-35" : ""}`}>
                        <p className="line-clamp-2 pr-4 text-[13px] font-bold leading-snug">{subjectLabel}</p>
                        <div className={`pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-md bg-card/95 p-0.5 shadow-sm ring-1 ring-border/70 transition-opacity ${entry.locked ? "pointer-events-auto opacity-100" : "opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"}`}>
                          <button
                            type="button"
                            aria-label={entry.locked ? `Unlock ${subjectLabel}` : `Lock ${subjectLabel}`}
                            title={entry.locked ? "Locked (kept during Auto-generate)" : "Lock slot"}
                            onClick={() => toggleLockEntry(entry.id)}
                            className={`flex h-5 w-5 items-center justify-center rounded transition-colors ${entry.locked ? "text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                          >
                            {entry.locked ? <Lock size={11} /> : <Unlock size={11} />}
                          </button>
                          {!entry.locked && (
                            <button
                              type="button"
                              aria-label={`Remove ${subjectLabel} from ${day.name} ${period.name}`}
                              onClick={() => removeEntry(entry.id)}
                              className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                        {!entry.locked && (
                          <GripVertical size={12} className="pointer-events-none absolute top-2 right-1.5 text-muted-foreground/45 transition-opacity group-hover:opacity-0" aria-hidden="true" />
                        )}
                        <div className="mt-1.5 flex items-center justify-between gap-1.5">
                          <p className="truncate text-[11.5px] font-medium opacity-85">{teacherLabel}</p>
                          {(entry.isDraft || draftSaved) && (
                            <span className="size-2 shrink-0 rounded-full bg-warning" title="Draft (unpublished)" aria-label="Draft" />
                          )}
                        </div>
                        {room && <p className="mt-0.5 truncate text-[10px] opacity-70">{room.name}</p>}
                      </article> : inlineAssignKey === `${period.id}:${day.id}` ? (
                        <div className="flex h-full min-h-[4.75rem] flex-col justify-center gap-1 rounded-lg border border-primary/50 bg-accent/40 p-1.5">
                          <SelectField
                            size="compact"
                            autoFocus
                            value=""
                            aria-label={`Select teacher for ${day.name} ${period.name}`}
                            onChange={(event) => {
                              if (event.target.value) assignTeacherToSlot({ teacherId: event.target.value, dayOfWeek: day.id, periodId: period.id });
                            }}
                          >
                            <option value="">Choose teacher…</option>
                            {activeTeachers
                              .filter((t) => isTeacherAssignedToSection(t.id) && !availabilityFor(t.id, day.id, period.id) && (!maxTeacherPeriodsPerDay || dailyCountFor(t.id, day.id) < maxTeacherPeriodsPerDay))
                              .map((t) => {
                                const subj = subjects.find((s) => isTeacherEligible(t.id, s.id));
                                return <option key={t.id} value={t.id}>{t.fullName ?? t.name}{subj ? ` · ${subj.name}` : ""}</option>;
                              })}
                          </SelectField>
                          <button type="button" onClick={() => setInlineAssignKey("")} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">Cancel</button>
                        </div>
                      ) : <button type="button" aria-label={`Assign teacher for ${day.name} ${period.name}`} onClick={() => { setTargetSlot({ dayOfWeek: day.id, periodId: period.id }); setInlineAssignKey(`${period.id}:${day.id}`); }} className={`group flex h-full min-h-[4.75rem] w-full flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed px-2 py-1.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-ring ${highlighted ? "border-primary/60 bg-accent/45" : "border-border/75 bg-muted/15 hover:border-primary/50 hover:bg-accent/35"}`}>
                        <span className="text-xs font-semibold text-muted-foreground group-hover:hidden">{teacherEditor ? "+ Assign" : "FREE"}</span>
                        <span className="hidden items-center gap-1 text-xs font-semibold text-primary group-hover:inline-flex"><Plus size={13} aria-hidden="true" /> Assign</span>
                      </button>}
                    </div>;
                  })}
                </div>)}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="planner-copy grid gap-3 border-t border-border p-4 lg:grid-cols-2">
        <Panel title="Copy one day" description="Replace the target day in this section's draft with a copy of the source day.">
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 p-3">
            <SelectField value={copySourceDay} onChange={(event) => setCopySourceDay(Number(event.target.value))}>{timetableWeekdays.map((day) => <option key={day.id} value={day.id}>{day.name}</option>)}</SelectField>
            <SelectField value={copyTargetDay} onChange={(event) => setCopyTargetDay(Number(event.target.value))}>{timetableWeekdays.map((day) => <option key={day.id} value={day.id}>{day.name}</option>)}</SelectField>
            <Button type="button" variant="outline" disabled={copySourceDay === copyTargetDay || !periods.length} onClick={copyDay}><Copy size={14} />Copy day</Button>
          </div>
        </Panel>
        <Panel title="Copy complete class timetable" description="Copy a source section's full week into this selected section. Teacher eligibility is checked again when you save.">
          <div className="grid grid-cols-[1fr_auto] gap-2 p-3">
            <SelectField value={copySourceSection} onChange={(event) => setCopySourceSection(event.target.value)}>
              <option value="">Choose source class and section</option>
              {availableSections.filter((section) => section.id !== sectionId).map((section) => <option key={section.id} value={section.id}>{section.className} · {section.name}</option>)}
            </SelectField>
            <Button type="button" variant="outline" disabled={!copySourceSection} onClick={copyWeekToCurrentSection}><Copy size={14} />Copy full week</Button>
          </div>
        </Panel>
      </div>
    </Panel>

    {preview && <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 print:static print:block print:bg-white print:p-0" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreview(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="week-preview-title" className="max-h-[90vh] w-full max-w-6xl overflow-auto rounded-xl border border-border bg-white p-6 text-foreground shadow-xl print:max-h-none print:w-full print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b-2 border-foreground/80 pb-3">
          <div>
            <h2 id="week-preview-title" className="text-xl font-bold tracking-tight text-foreground">
              {selectedClassName || selectedSection?.className || "Class"} · {selectedSectionName || selectedSection?.name || "Section"} — Weekly Timetable
            </h2>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              Academic Session: {session?.name ?? "—"} · {teachingPeriods.length} periods/day
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button type="button" size="sm" variant="outline" onClick={handleExportCsv}>
              <Download size={14} aria-hidden="true" /> Export CSV
            </Button>
            <Button type="button" size="sm" onClick={handlePrint}>
              <Printer size={14} aria-hidden="true" /> Print
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setPreview(false)}>
              Close
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[52rem] border-collapse text-left text-xs print:min-w-0">
            <thead>
              <tr className="bg-muted/60 print:bg-neutral-100">
                <th className="w-28 border border-border px-2.5 py-2 font-bold uppercase tracking-wider text-foreground">Period</th>
                {timetableWeekdays.map((day) => (
                  <th key={day.id} className="border border-border px-2.5 py-2 font-bold text-foreground">{day.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) => isBreakPeriod(period) ? (
                <tr key={period.id} className="bg-muted/40 print:bg-neutral-50">
                  <td className="border border-border px-2.5 py-2 font-bold text-foreground">
                    <div>{period.name}</div>
                    <div className="font-normal tabular-nums text-muted-foreground">{period.startsAt}–{period.endsAt}</div>
                  </td>
                  <td colSpan={timetableWeekdays.length} className="border border-border px-2.5 py-2 text-center font-semibold uppercase tracking-wider text-muted-foreground">
                    {period.name} ({period.startsAt}–{period.endsAt})
                  </td>
                </tr>
              ) : (
                <tr key={period.id} className="break-inside-avoid">
                  <td className="border border-border bg-muted/20 px-2.5 py-2 align-top">
                    <div className="font-bold text-foreground">{period.name}</div>
                    <div className="mt-0.5 tabular-nums text-[11px] text-muted-foreground">{period.startsAt}–{period.endsAt}</div>
                  </td>
                  {timetableWeekdays.map((day) => {
                    const item = entries.find((entry) => entry.dayOfWeek === day.id && periodForEntry(entry, periods)?.id === period.id && entry.isActive !== false);
                    const subject = data.subjects?.find((row) => row.id === item?.subjectId);
                    const teacher = data.staff?.find((row) => row.id === item?.staffIdentityId);
                    const room = item && rooms.find((row) => row.id === item.roomId);
                    const subjectLabel = subject?.name ?? item?.subjectName ?? "Subject";
                    return (
                      <td key={`${day.id}:${period.id}`} className="border border-border px-2.5 py-2 align-top">
                        {item ? (
                          <div>
                            <div className="font-bold leading-snug text-foreground">{subjectLabel}</div>
                            <div className="mt-0.5 text-[11px] text-muted-foreground">{teacher?.fullName ?? teacher?.name ?? item.teacherName ?? "Teacher"}</div>
                            {room && <div className="mt-0.5 text-[10px] text-muted-foreground">{room.name}</div>}
                          </div>
                        ) : (
                          <span className="text-[11px] font-medium text-muted-foreground">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>}
  </div>;
}
