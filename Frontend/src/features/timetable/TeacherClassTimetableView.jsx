import { useEffect, useMemo, useState } from "react";
import { Coffee, X } from "lucide-react";
import {
  fetchTeacherWeeklyTimetable,
  publishTeacherWeeklyTimetable,
  saveTeacherWeeklyDraft,
} from "@/api/timetable.api.js";
import { DataState } from "@/components/ui/workspace.jsx";
import { cn } from "@/lib/utils.js";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const SECTION_THEMES = [
  {
    dot: "#0FA968",
    youBg: "bg-[#ECFDF5]",
    youBorder: "border-[#6EE7B7]",
    youText: "text-[#059669]",
    youBadge: "bg-[#D1FAE5] text-[#065F46]",
  },
  {
    dot: "#0B63F6",
    youBg: "bg-[#EFF6FF]",
    youBorder: "border-[#93C5FD]",
    youText: "text-[#2563EB]",
    youBadge: "bg-[#DBEAFE] text-[#1D4ED8]",
  },
  {
    dot: "#6C3CE9",
    youBg: "bg-[#F5F3FF]",
    youBorder: "border-[#C4B5FD]",
    youText: "text-[#7C3AED]",
    youBadge: "bg-[#EDE9FE] text-[#6D28D9]",
  },
  {
    dot: "#EA580C",
    youBg: "bg-[#FFF7ED]",
    youBorder: "border-[#FDBA74]",
    youText: "text-[#EA580C]",
    youBadge: "bg-[#FFEDD5] text-[#C2410C]",
  },
  {
    dot: "#0891B2",
    youBg: "bg-[#ECFEFF]",
    youBorder: "border-[#67E8F9]",
    youText: "text-[#0891B2]",
    youBadge: "bg-[#CFFAFE] text-[#0E7490]",
  },
];

function isBreakPeriod(period) {
  const lower = String(period?.name ?? "").trim().toLowerCase();
  return lower.includes("lunch") || lower.includes("break") || lower.includes("recess");
}

function themeForIndex(idx) {
  return SECTION_THEMES[idx % SECTION_THEMES.length];
}

export function TeacherClassTimetableView({
  token,
  data,
  session,
  myEntries = [],
  initialSectionId = "",
  onUpdated,
}) {
  const sessionId = session?.id ?? "";
  const sections = useMemo(
    () =>
      (data?.classTeacherSections ?? []).filter(
        (s) => (s.academicSessionId ?? s.sessionId) === sessionId,
      ),
    [data?.classTeacherSections, sessionId],
  );

  const [selectedSectionId, setSelectedSectionId] = useState(() =>
    initialSectionId && sections.some((s) => s.id === initialSectionId)
      ? initialSectionId
      : sections[0]?.id ?? "",
  );

  const activeSection = useMemo(
    () => sections.find((s) => s.id === selectedSectionId) ?? sections[0] ?? null,
    [sections, selectedSectionId],
  );
  const activeSectionIdx = useMemo(
    () => Math.max(0, sections.findIndex((s) => s.id === activeSection?.id)),
    [sections, activeSection?.id],
  );
  const activeTheme = themeForIndex(activeSectionIdx);

  const [weeklyEntries, setWeeklyEntries] = useState([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);

  // Track visual "substitution" flags locally per slot key for this session
  const [subFlags, setSubFlags] = useState({});

  // Edit modal state
  const [editingSlot, setEditingSlot] = useState(null);
  const [editSubjectId, setEditSubjectId] = useState("");
  const [editStaffId, setEditStaffId] = useState("");
  const [editIsSub, setEditIsSub] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [notice, setNotice] = useState("");

  const requestKey = `${token}:${sessionId}:${activeSection?.id ?? ""}:${attempt}`;

  useEffect(() => {
    if (!sessionId || !activeSection?.id) return undefined;
    const controller = new AbortController();
    fetchTeacherWeeklyTimetable(token, sessionId, activeSection.id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const raw = result?.draft?.entries?.length
          ? result.draft.entries
          : result?.entries ?? result?.publishedEntries ?? [];
        setWeeklyEntries(raw.filter((e) => e.isActive !== false));
        setLoadedKey(requestKey);
        setLoadError("");
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setLoadedKey(requestKey);
          setLoadError(err.message);
        }
      });
    return () => controller.abort();
  }, [token, sessionId, activeSection?.id, requestKey]);

  // Identify the logged-in teacher so we can highlight their periods with "You"
  const myStaffIds = useMemo(() => {
    const ids = new Set();
    for (const e of myEntries) {
      if (e.staffIdentityId) ids.add(String(e.staffIdentityId));
    }
    return ids;
  }, [myEntries]);

  const myTeacherNames = useMemo(() => {
    const names = new Set();
    for (const e of myEntries) {
      if (e.teacherName) names.add(String(e.teacherName).trim().toLowerCase());
    }
    return names;
  }, [myEntries]);

  const periods = useMemo(() => {
    const list = [...(data?.periods ?? [])];
    return list.sort((a, b) => {
      if (a.sortOrder != null && b.sortOrder != null && a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }
      return String(a.startsAt ?? "").localeCompare(String(b.startsAt ?? ""));
    });
  }, [data?.periods]);

  const subjectById = useMemo(
    () => new Map((data?.subjects ?? []).map((s) => [s.id, s])),
    [data?.subjects],
  );
  const staffById = useMemo(
    () => new Map((data?.staff ?? []).map((p) => [p.id, p])),
    [data?.staff],
  );

  const classSubjects = useMemo(() => {
    const classId = activeSection?.classId;
    const ids = (data?.classSubjects ?? [])
      .filter((cs) => (cs.sessionId ?? cs.academicSessionId) === sessionId && cs.classId === classId)
      .flatMap((cs) => cs.subjectIds ?? []);
    if (ids.length > 0) return (data?.subjects ?? []).filter((s) => ids.includes(s.id));
    return data?.subjects ?? [];
  }, [data?.classSubjects, data?.subjects, sessionId, activeSection?.classId]);

  const activeTeachers = useMemo(
    () =>
      (data?.staff ?? []).filter(
        (p) => p.isActive !== false && p.isAccountActive !== false && p.roles?.includes("teacher"),
      ),
    [data?.staff],
  );

  function entryAt(period, dayOfWeek) {
    return weeklyEntries.find(
      (e) =>
        Number(e.dayOfWeek) === dayOfWeek &&
        (e.periodId === period.id || (e.startsAt === period.startsAt && e.endsAt === period.endsAt)),
    );
  }

  function isMyEntry(entry) {
    if (!entry) return false;
    if (entry.staffIdentityId && myStaffIds.has(String(entry.staffIdentityId))) return true;
    const tName = String(entry.teacherName ?? staffById.get(entry.staffIdentityId)?.fullName ?? "")
      .trim()
      .toLowerCase();
    return Boolean(tName && myTeacherNames.has(tName));
  }

  function slotKey(dayOfWeek, periodId) {
    return `${activeSection?.id ?? ""}:${dayOfWeek}:${periodId}`;
  }

  function openEditModal(period, dayOfWeek, existing) {
    setEditingSlot({ period, dayOfWeek, existing });
    setEditSubjectId(existing?.subjectId ?? classSubjects[0]?.id ?? "");
    setEditStaffId(existing?.staffIdentityId ?? activeTeachers[0]?.id ?? "");
    setEditIsSub(Boolean(subFlags[slotKey(dayOfWeek, period.id)] || existing?.isSubstitution));
    setModalError("");
  }

  async function saveSlot(event) {
    event.preventDefault();
    if (!editingSlot || !activeSection) return;
    if (!editSubjectId || !editStaffId) {
      setModalError("Please select both a subject and a teacher.");
      return;
    }
    setSaving(true);
    setModalError("");
    setNotice("");

    const { period, dayOfWeek } = editingSlot;
    const filtered = weeklyEntries.filter(
      (e) =>
        !(
          Number(e.dayOfWeek) === dayOfWeek &&
          (e.periodId === period.id || (e.startsAt === period.startsAt && e.endsAt === period.endsAt))
        ),
    );
    const updatedEntry = {
      periodId: period.id,
      dayOfWeek,
      startsAt: period.startsAt,
      endsAt: period.endsAt,
      subjectId: editSubjectId,
      staffIdentityId: editStaffId,
      roomId: editingSlot.existing?.roomId || null,
      subjectName: subjectById.get(editSubjectId)?.name ?? editingSlot.existing?.subjectName ?? "",
      teacherName: staffById.get(editStaffId)?.fullName ?? staffById.get(editStaffId)?.name ?? "",
      isActive: true,
    };
    const nextEntries = [...filtered, updatedEntry];

    const payload = {
      academicSessionId: sessionId,
      classId: activeSection.classId,
      sectionId: activeSection.id,
      entries: nextEntries.map(({ periodId, dayOfWeek: dow, subjectId, staffIdentityId, roomId }) => ({
        periodId,
        dayOfWeek: Number(dow),
        subjectId,
        staffIdentityId,
        roomId: roomId || null,
      })),
    };

    try {
      await saveTeacherWeeklyDraft(token, payload);
      await publishTeacherWeeklyTimetable(token, {
        academicSessionId: sessionId,
        classId: activeSection.classId,
        sectionId: activeSection.id,
      });
      setWeeklyEntries(nextEntries);
      setSubFlags((prev) => ({ ...prev, [slotKey(dayOfWeek, period.id)]: editIsSub }));
      setEditingSlot(null);
      setNotice("Class period saved and published.");
      onUpdated?.();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function clearSlot() {
    if (!editingSlot || !activeSection || !editingSlot.existing) return;
    setSaving(true);
    setModalError("");
    setNotice("");

    const { period, dayOfWeek } = editingSlot;
    const nextEntries = weeklyEntries.filter(
      (e) =>
        !(
          Number(e.dayOfWeek) === dayOfWeek &&
          (e.periodId === period.id || (e.startsAt === period.startsAt && e.endsAt === period.endsAt))
        ),
    );
    const payload = {
      academicSessionId: sessionId,
      classId: activeSection.classId,
      sectionId: activeSection.id,
      entries: nextEntries.map(({ periodId, dayOfWeek: dow, subjectId, staffIdentityId, roomId }) => ({
        periodId,
        dayOfWeek: Number(dow),
        subjectId,
        staffIdentityId,
        roomId: roomId || null,
      })),
    };
    try {
      await saveTeacherWeeklyDraft(token, payload);
      await publishTeacherWeeklyTimetable(token, {
        academicSessionId: sessionId,
        classId: activeSection.classId,
        sectionId: activeSection.id,
      });
      setWeeklyEntries(nextEntries);
      setSubFlags((prev) => {
        const copy = { ...prev };
        delete copy[slotKey(dayOfWeek, period.id)];
        return copy;
      });
      setEditingSlot(null);
      setNotice("Period cleared and published.");
      onUpdated?.();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!sections.length) {
    return <DataState>No Class Teacher assignments are available for this session.</DataState>;
  }

  return (
    <div className="space-y-0">
      {/* Sub-toolbar: section pills + highlighted hint */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          {sections.map((sec, idx) => {
            const theme = themeForIndex(idx);
            const active = sec.id === activeSection?.id;
            const label = [sec.className, sec.name].filter(Boolean).join(" · ");
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  setSelectedSectionId(sec.id);
                  setNotice("");
                }}
                className={cn(
                  "inline-flex h-8.5 items-center gap-2 rounded-full border px-3.5 text-[12.5px] font-bold transition-colors",
                  active
                    ? "border-[#08254F] bg-[#08254F] text-white"
                    : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1] hover:text-[#08254F]",
                )}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: theme.dot }}
                  aria-hidden="true"
                />
                {label}
              </button>
            );
          })}
        </div>

        <span className="inline-flex h-7.5 items-center rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 text-[11.5px] font-bold text-[#0B63F6]">
          Your periods highlighted · Click any slot to edit
        </span>
      </div>

      {notice && (
        <div className="mx-5 mt-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#065F46]" role="status">
          {notice}
        </div>
      )}

      {loadError ? (
        <div className="p-5">
          <DataState kind="error" onRetry={() => setAttempt((n) => n + 1)}>
            {loadError}
          </DataState>
        </div>
      ) : loadedKey !== requestKey ? (
        <div className="p-5">
          <DataState kind="loading">Loading class timetable…</DataState>
        </div>
      ) : periods.length === 0 ? (
        <div className="p-5">
          <DataState>No periods are configured for this section yet.</DataState>
        </div>
      ) : (
        <div className="overflow-x-auto px-5 pt-4 pb-5">
          <div className="grid min-w-[920px] grid-cols-[112px_repeat(6,minmax(132px,1fr))] gap-2.5">
            {/* Header Row */}
            <div className="sticky left-0 z-10 flex items-center rounded-xl bg-[#F4F7FB] px-3.5 py-2.5 text-[11px] font-extrabold tracking-[0.06em] uppercase text-[#64748B]">
              Period
            </div>
            {DAY_NAMES.map((day) => (
              <div
                key={day}
                className="flex items-center rounded-xl bg-[#F4F7FB] px-3.5 py-2.5 text-[13px] font-extrabold text-[#08254F]"
              >
                {day}
              </div>
            ))}

            {/* Period Rows */}
            {periods.map((period) =>
              isBreakPeriod(period) ? (
                <div key={period.id} className="contents">
                  <div className="sticky left-0 z-10 flex items-center rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-[11px] font-extrabold text-[#92400E] tabular-nums">
                    {period.startsAt}–{period.endsAt}
                  </div>
                  <div className="col-span-6 flex items-center rounded-xl border border-[#FDE68A] bg-[repeating-linear-gradient(-45deg,#FFFBEB,#FFFBEB_10px,#FEF6D8_10px,#FEF6D8_20px)] px-4 py-2 text-xs font-bold text-[#92400E]">
                    <span className="inline-flex items-center gap-2">
                      <Coffee size={14} aria-hidden="true" />
                      {period.name} · Break across all days
                    </span>
                  </div>
                </div>
              ) : (
                <div key={period.id} className="contents">
                  <div className="sticky left-0 z-10 flex min-h-[78px] flex-col justify-center rounded-xl border border-[#EEF2F6] bg-[#F4F7FB] px-3.5 py-2.5">
                    <span className="text-[12.5px] font-extrabold text-[#08254F]">{period.name}</span>
                    <span className="mt-0.5 text-[11px] font-medium text-[#64748B] tabular-nums">
                      {period.startsAt}–{period.endsAt}
                    </span>
                  </div>

                  {DAY_NAMES.map((day, dIdx) => {
                    const dayOfWeek = dIdx + 1;
                    const entry = entryAt(period, dayOfWeek);
                    const isMine = isMyEntry(entry);
                    const isSub = Boolean(entry && (subFlags[slotKey(dayOfWeek, period.id)] || entry.isSubstitution));
                    const subjectName = entry
                      ? entry.subjectName || subjectById.get(entry.subjectId)?.name || "Subject"
                      : "";
                    const teacherName = entry
                      ? entry.teacherName || staffById.get(entry.staffIdentityId)?.fullName || staffById.get(entry.staffIdentityId)?.name || "Teacher"
                      : "";

                    return (
                      <button
                        key={`${period.id}:${day}`}
                        type="button"
                        onClick={() => openEditModal(period, dayOfWeek, entry)}
                        className={cn(
                          "group flex min-h-[78px] w-full flex-col justify-between rounded-xl border px-3.5 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(15,35,66,0.08)]",
                          entry
                            ? isMine
                              ? cn(activeTheme.youBg, activeTheme.youBorder)
                              : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
                            : "border-dashed border-[#E2E8F0] bg-[#F8FAFC]/70 hover:border-[#BFDBFE] hover:bg-[#EFF6FF]",
                        )}
                      >
                        {entry ? (
                          <>
                            <div className="flex w-full items-start justify-between gap-1.5">
                              <span className="truncate text-[13px] font-extrabold text-[#08254F]">
                                {subjectName}
                              </span>
                              <span className="flex shrink-0 items-center gap-1">
                                {isSub && (
                                  <span className="rounded-md bg-[#FEF3C7] px-1.5 py-0.5 text-[9.5px] font-bold text-[#92400E]">
                                    Sub
                                  </span>
                                )}
                                {isMine && (
                                  <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-bold", activeTheme.youBadge)}>
                                    You
                                  </span>
                                )}
                              </span>
                            </div>
                            <span
                              className={cn(
                                "truncate text-[12px] font-semibold",
                                isMine ? activeTheme.youText : "text-[#64748B]",
                              )}
                            >
                              {teacherName}
                            </span>
                          </>
                        ) : (
                          <span className="my-auto w-full text-center text-[11.5px] font-medium text-[#94A3B8] group-hover:text-[#0B63F6]">
                            <span className="group-hover:hidden">Free</span>
                            <span className="hidden font-semibold group-hover:inline">+ Assign</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ),
            )}
          </div>
        </div>
      )}

      {/* ==================== EDIT CLASS PERIOD MODAL ==================== */}
      {editingSlot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit class period"
          onClick={() => !saving && setEditingSlot(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#091B36]/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]"
          >
            <header className="flex items-center justify-between border-b border-[#EEF2F6] px-5 py-4">
              <div>
                <h2 className="text-[16px] font-extrabold text-[#08254F]">Edit class period</h2>
                <p className="mt-0.5 text-xs font-medium text-[#64748B]">
                  {DAY_NAMES[editingSlot.dayOfWeek - 1]} · {editingSlot.period.name} ({editingSlot.period.startsAt}–{editingSlot.period.endsAt})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                disabled={saving}
                onClick={() => setEditingSlot(null)}
                className="grid size-8 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#08254F]"
              >
                <X size={17} />
              </button>
            </header>

            <form onSubmit={saveSlot}>
              <div className="space-y-4 p-5">
                {modalError && (
                  <p role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#DC2626]">
                    {modalError}
                  </p>
                )}

                <label className="flex flex-col gap-1.5 text-xs font-bold text-[#334866]">
                  Subject *
                  <select
                    required
                    value={editSubjectId}
                    onChange={(e) => setEditSubjectId(e.target.value)}
                    className="h-10.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-[13.5px] font-medium text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  >
                    <option value="">Select subject</option>
                    {classSubjects.map((subj) => (
                      <option key={subj.id} value={subj.id}>
                        {subj.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-bold text-[#334866]">
                  Teacher name *
                  <select
                    required
                    value={editStaffId}
                    onChange={(e) => setEditStaffId(e.target.value)}
                    className="h-10.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-[13.5px] font-medium text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  >
                    <option value="">Select teacher</option>
                    {activeTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName ?? t.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-semibold text-[#334866] select-none">
                  <input
                    type="checkbox"
                    checked={editIsSub}
                    onChange={(e) => setEditIsSub(e.target.checked)}
                    className="size-4 rounded border-[#CBD5E1] accent-[#0B63F6]"
                  />
                  Mark as substitution period
                </label>
              </div>

              <footer className="flex items-center justify-between gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3.5">
                <div>
                  {editingSlot.existing && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={clearSlot}
                      className="text-xs font-bold text-[#DC2626] hover:underline disabled:opacity-45"
                    >
                      Clear slot
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditingSlot(null)}
                    className="inline-flex h-9 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-9 items-center rounded-full bg-[#0B63F6] px-4.5 text-xs font-bold text-white shadow-[0_4px_12px_rgba(11,99,246,0.28)] hover:bg-[#0850CA] disabled:opacity-45"
                  >
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
