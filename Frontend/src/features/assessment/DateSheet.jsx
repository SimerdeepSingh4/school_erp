import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  List,
  Plus,
  Printer,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";
import { getRoster, saveSheet } from "@/api/exams.api.js";

const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const order = (a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || ""));
const format = (date) =>
  new Date(date).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const weekdayShort = (date) => {
  if (!date) return "";
  const d = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" });
};
const isSunday = (date) => {
  if (!date) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.getUTCDay() === 0;
};
const addDays = (dateStr, days) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const shiftMonth = (monthStr, delta) => {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const timesOverlap = (aStart, aEnd, bStart, bEnd) => {
  if (!aStart || !aEnd || !bStart || !bEnd) return false;
  return aStart < bEnd && bStart < aEnd;
};

const lookup = (items, id) => items.find((x) => x.id === id)?.name;
const sectionName = (data, id) => {
  const s = data.sections.find((x) => x.id === id);
  return [s?.className, s?.name].filter(Boolean).join(" · ");
};
const classForSection = (data, sectionId) => {
  const s = data.sections.find((x) => x.id === sectionId);
  return {
    classId: s?.classId || sectionId,
    className: s?.className || s?.name || sectionName(data, sectionId),
  };
};

export function PaperList({ rows }) {
  return (
    <ol className="divide-y divide-border">
      {[...rows].sort(order).map((row, i) => {
        const isLeave = row.subject === "Holiday" || row.subject === "Preparation leave";
        const d = row.date ? new Date(`${row.date}T00:00:00Z`) : null;
        const hasValidDate = d && !Number.isNaN(d.getTime());
        const dayShort = hasValidDate ? d.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" }) : "";
        const dayNum = hasValidDate ? d.toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit" }) : "";
        const monthShort = hasValidDate ? d.toLocaleDateString("en-GB", { timeZone: "UTC", month: "short" }) : "";

        return (
          <li
            key={i}
            className={`flex flex-wrap items-center gap-3 px-2 py-3 sm:flex-nowrap ${
              row.duty
                ? "border-l-4 border-l-primary bg-accent/20"
                : isLeave
                  ? "bg-muted/25 italic"
                  : ""
            }`}
          >
            <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-card py-1.5 text-center leading-tight">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{dayShort}</span>
              <span className="text-lg font-bold tabular-nums">{dayNum || "—"}</span>
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">{monthShort}</span>
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm font-bold sm:text-base">
                  {row.subject}
                </strong>
                {row.duty && <StatusPill tone="success">Invigilation duty</StatusPill>}
                {isLeave && <StatusPill tone="muted">{row.subject}</StatusPill>}
              </div>
              <p className="text-xs text-muted-foreground sm:text-sm">
                {row.section || "All sections"}
                {row.start && !isLeave && (
                  <span className="ml-2 font-semibold text-primary tabular-nums">
                    · {row.start}–{row.end}
                  </span>
                )}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1 text-right text-xs sm:text-sm">
              {row.room ? (
                <span className="rounded-md border border-border bg-card px-2.5 py-1 font-semibold">
                  {row.room}
                </span>
              ) : !isLeave ? (
                <span className="text-xs text-muted-foreground">Room TBA</span>
              ) : null}
              {!hasValidDate && <span className="text-xs text-muted-foreground">{format(row.date)}</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function ClassDateSheetArticle({ school, examTitle, className, sessionName, rows, notice }) {
  return (
    <article className="rounded-xl border border-border bg-card p-6 sm:p-8">
      <header className="mb-5 border-b-2 border-foreground/80 pb-4 text-center">
        <p className="text-xl font-bold uppercase tracking-wider">{school}</p>
        <h2 className="mt-1 text-lg font-bold">{examTitle} — Date Sheet</h2>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-sm font-semibold">
          <span>Class: {className}</span>
          {sessionName && <span>Session: {sessionName}</span>}
        </div>
      </header>

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-muted/60 text-left">
            <th className="border border-border px-3 py-2 font-bold">Date</th>
            <th className="border border-border px-3 py-2 font-bold">Day</th>
            <th className="border border-border px-3 py-2 font-bold">Timing</th>
            <th className="border border-border px-3 py-2 font-bold">Subject / Remark</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const isLeave = Boolean(row.kind);
            const formattedDate = new Date(`${row.date}T00:00:00Z`).toLocaleDateString("en-GB", {
              timeZone: "UTC",
              day: "2-digit",
              month: "short",
              year: "numeric",
            });
            const dayText = weekdayShort(row.date);
            return (
              <tr key={idx} className={isLeave ? "is-leave bg-muted/30 italic" : ""}>
                <td className="whitespace-nowrap border border-border px-3 py-2.5 font-medium tabular-nums">
                  {formattedDate}
                </td>
                <td className="whitespace-nowrap border border-border px-3 py-2.5">
                  {dayText}
                </td>
                <td className="whitespace-nowrap border border-border px-3 py-2.5 tabular-nums">
                  {isLeave ? "—" : `${row.start}–${row.end}`}
                </td>
                <td className="border border-border px-3 py-2.5 font-semibold">
                  {row.kind ? `${row.kind}${row.kind === "Holiday" ? " (School Closed)" : ""}` : row.subject}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {notice && (
        <div className="mt-4 rounded-md border border-border bg-muted/20 p-3 text-xs">
          <p className="font-bold uppercase tracking-wide">Important Notice / Instructions</p>
          <p className="mt-1 whitespace-pre-line">{notice}</p>
        </div>
      )}

      <footer className="mt-8 flex flex-wrap items-end justify-between gap-4 border-t border-border pt-4 text-xs text-muted-foreground">
        <p>Note: Students should report to school at least 15 minutes before the scheduled start time.</p>
        <div className="flex gap-8 font-semibold text-foreground">
          <div className="text-center">
            <p className="mb-6">&nbsp;</p>
            <p className="border-t border-foreground/60 px-3 pt-1">Exam Controller</p>
          </div>
          <div className="text-center">
            <p className="mb-6">&nbsp;</p>
            <p className="border-t border-foreground/60 px-3 pt-1">Principal</p>
          </div>
        </div>
      </footer>
    </article>
  );
}

export function ExamPrint({ exam, session, data, school, token, cards, back }) {
  const [selectedClassId, setSelectedClassId] = useState("all");
  const roster = useQuery({
    queryKey: ["admit", token, exam.id],
    enabled: cards,
    gcTime: 0,
    queryFn: ({ signal }) => getRoster(token, exam.id, signal),
  });
  const rows = useMemo(
    () =>
      (exam.publishedSheet ?? []).map((r) => ({
        ...r,
        section: sectionName(data, r.sectionId),
        subject: r.kind || lookup(data.subjects, r.subjectId),
        room: lookup(data.rooms ?? [], r.roomId),
        ...classForSection(data, r.sectionId),
      })),
    [exam.publishedSheet, data],
  );

  const classPages = useMemo(() => {
    const orderByClass = new Map((data.classes ?? []).map((c, idx) => [c.id, idx]));
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r.classId)) {
        map.set(r.classId, { classId: r.classId, className: r.className, items: new Map() });
      }
      const entry = map.get(r.classId);
      const key = r.kind ? `${r.kind}::${r.date}` : `${r.subjectId}::${r.date}::${r.start}`;
      if (!entry.items.has(key)) entry.items.set(key, r);
    }
    return Array.from(map.values())
      .sort((a, b) => (orderByClass.get(a.classId) ?? 9999) - (orderByClass.get(b.classId) ?? 9999) || a.className.localeCompare(b.className))
      .map((entry) => {
        const sorted = Array.from(entry.items.values()).sort(order);
        const examDates = sorted.filter((r) => !r.kind && r.date).map((r) => r.date).sort();
        const firstExam = examDates[0];
        const lastExam = examDates.at(-1);
        // Only include Holidays / Prep leaves that fall between this class's first and last exam
        const trimmed = firstExam && lastExam
          ? sorted.filter((r) => !r.kind || (r.date >= firstExam && r.date <= lastExam))
          : sorted;
        return {
          classId: entry.classId,
          className: entry.className,
          rows: trimmed,
        };
      });
  }, [rows, data.classes]);

  const visibleClassPages =
    selectedClassId === "all"
      ? classPages
      : classPages.filter((c) => c.classId === selectedClassId);

  const people = cards ? roster.data?.students ?? [] : [];

  function handlePrint() {
    const previousTitle = globalThis.document.title;
    const suffix = cards
      ? "Admit_Cards"
      : selectedClassId === "all"
        ? "All_Classes_DateSheet"
        : `${(visibleClassPages[0]?.className || "Class").replace(/\s+/g, "_")}_DateSheet`;
    globalThis.document.title = `${(exam.title || "Exam").replace(/\s+/g, "_")}_${suffix}`;
    window.print();
    setTimeout(() => {
      globalThis.document.title = previousTitle;
    }, 500);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={back}>Back</Button>
        {!cards && classPages.length > 1 && (
          <label className="flex items-center gap-2 text-sm font-semibold">
            Class
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="h-9 rounded-md border bg-card px-2 font-normal"
            >
              <option value="all">All classes (1 class per page)</option>
              {classPages.map((c) => (
                <option key={c.classId} value={c.classId}>{c.className}</option>
              ))}
            </select>
          </label>
        )}
        <Button
          disabled={cards ? !people.length || !roster.isSuccess : !visibleClassPages.length}
          onClick={handlePrint}
        >
          <Printer size={15} /> {!cards && selectedClassId === "all" && visibleClassPages.length > 1 ? "Download all classes PDF" : "Print / Save PDF"}
        </Button>
      </div>

      {cards ? (
        roster.isError ? (
          <DataState kind="error" onRetry={roster.refetch}>Could not load admit cards.</DataState>
        ) : !people.length ? (
          <DataState>{roster.isPending ? "Loading students…" : "No eligible students."}</DataState>
        ) : (
          <div className="exam-print space-y-4">
            {people.map((person) => (
              <article className="rounded-xl border bg-card p-6" key={person.id}>
                <div className="border-b pb-3 text-center">
                  <p className="text-lg font-bold uppercase tracking-wide">{school}</p>
                  <h2 className="text-base font-semibold">{exam.title} · Admit Card</h2>
                </div>
                <p className="my-4 border-y py-3 text-sm font-semibold">
                  {person.fullName} · {person.admissionNumber} · {sectionName(data, person.sectionId)}
                  {person.seat && (
                    <span className="mt-1 block text-primary">
                      Exam Room: {person.seat.roomName} ({person.seat.roomCode}) · Bench {person.seat.benchLabel} · Seat #{person.seat.seatNumber}
                    </span>
                  )}
                </p>
                {!rows.length && (
                  <p className="text-sm">
                    Subjects · {exam.tasks
                      .filter((t) => t.sectionId === person.sectionId)
                      .map((t) => lookup(data.subjects, t.subjectId))
                      .join(", ")}
                  </p>
                )}
                <PaperList rows={rows.filter((row) => person.sectionId === row.sectionId)} />
              </article>
            ))}
          </div>
        )
      ) : !visibleClassPages.length ? (
        <DataState>No published date sheet entries found.</DataState>
      ) : (
        <div className="exam-print space-y-6">
          {visibleClassPages.map((clsPage) => (
            <ClassDateSheetArticle
              key={clsPage.classId}
              school={school}
              examTitle={exam.title}
              className={clsPage.className}
              sessionName={session?.name}
              rows={clsPage.rows}
              notice={exam.sheetNotice}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function DateSheet({ exam, data, token, run, busy, back, schoolHolidays = [] }) {
  const minDate = todayIso();
  const schoolHolidayMap = useMemo(
    () => new Map(schoolHolidays.filter((h) => h?.date).map((h) => [h.date, h.title || "School Holiday"])),
    [schoolHolidays],
  );

  // Group all exam sections by Class so Principals schedule per Class, not per Section
  const classes = useMemo(() => {
    const map = new Map();
    const secIds = [...new Set(exam.tasks.map((t) => t.sectionId))];
    for (const secId of secIds) {
      const { classId, className } = classForSection(data, secId);
      if (!map.has(classId)) {
        map.set(classId, { id: classId, name: className, sectionIds: [] });
      }
      map.get(classId).sectionIds.push(secId);
    }
    return Array.from(map.values());
  }, [exam.tasks, data]);

  const [selectedClassId, setSelectedClassId] = useState(classes[0]?.id ?? "");
  const activeClass = classes.find((c) => c.id === selectedClassId) ?? classes[0];
  const activeSectionIds = useMemo(() => new Set(activeClass?.sectionIds ?? []), [activeClass]);

  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("11:00");
  const [autoStartDate, setAutoStartDate] = useState(() => {
    const existing = exam.sheet?.[0]?.date ?? exam.resultDate ?? minDate;
    return existing && existing >= minDate ? existing : minDate;
  });
  const [gapDays, setGapDays] = useState(1);
  const [skipSundays, setSkipSundays] = useState(true);
  const [leaveKind, setLeaveKind] = useState("Holiday");
  const [leaveFrom, setLeaveFrom] = useState(() => minDate);
  const [leaveTo, setLeaveTo] = useState(() => minDate);
  const [calendar, setCalendar] = useState(false);
  const [calendarMode, setCalendarMode] = useState("exam"); // "exam" | "Holiday" | "Preparation leave"
  const [month, setMonth] = useState(() => {
    const existing = exam.sheet?.[0]?.date ?? minDate;
    return (existing && existing >= minDate ? existing : minDate).slice(0, 7);
  });
  const [feedback, setFeedback] = useState("");
  const [unfilledInvigilationCount, setUnfilledInvigilationCount] = useState(0);
  const [notice, setNotice] = useState(exam.sheetNotice ?? "");
  const [invigilationEnabled, setInvigilationEnabled] = useState(Boolean(exam.plan?.duties));
  const [rows, setRows] = useState(() => [
    ...exam.tasks.map((t) => ({
      taskId: t.id,
      sectionId: t.sectionId,
      subjectId: t.subjectId,
      date: "",
      start: "09:00",
      end: "11:00",
      ...exam.sheet?.find((r) => r.taskId === t.id),
    })),
    ...(exam.sheet ?? []).filter((r) => r.kind),
  ]);

  // Unique display rows for the currently selected Class (1 row per subject + leave/holiday days)
  const classSubjects = useMemo(() => {
    if (!activeClass) return [];
    const seen = new Map();
    for (const r of rows) {
      if (r.kind || !activeSectionIds.has(r.sectionId)) continue;
      if (!seen.has(r.subjectId)) seen.set(r.subjectId, r);
    }
    return Array.from(seen.values());
  }, [rows, activeClass, activeSectionIds]);

  const classLeaves = useMemo(() => {
    if (!activeClass) return [];
    const seen = new Map();
    for (const r of rows) {
      if (!r.kind) continue;
      // Holidays are school-wide (all classes); Prep leave is per class
      if (r.kind !== "Holiday" && !activeSectionIds.has(r.sectionId)) continue;
      const key = `${r.kind}::${r.date}`;
      if (!seen.has(key)) seen.set(key, r);
    }
    return Array.from(seen.values());
  }, [rows, activeClass, activeSectionIds]);

  const currentItems = useMemo(() => {
    const combined = [...classSubjects, ...classLeaves];
    return combined.sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return a.date.localeCompare(b.date) || (a.start || "").localeCompare(b.start || "") || (a.kind ? -1 : 1);
    });
  }, [classSubjects, classLeaves]);

  const shuffleArray = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  function insertLeaveAfter(afterDate, kind) {
    if (!activeClass) return;
    const isHoliday = kind === "Holiday";
    const baseDate = afterDate && afterDate >= minDate ? afterDate : autoStartDate >= minDate ? autoStartDate : minDate;
    let leaveDate = addDays(baseDate, 1);
    while (skipSundays && isSunday(leaveDate)) {
      leaveDate = addDays(leaveDate, 1);
    }

    const existingHolidayDates = new Set([
      ...schoolHolidayMap.keys(),
      ...rows.filter((r) => r.kind === "Holiday" && r.date).map((r) => r.date),
    ]);
    const targetSectionIds = isHoliday
      ? [...new Set(classes.flatMap((c) => c.sectionIds))]
      : activeClass.sectionIds;
    const targetSecSet = new Set(targetSectionIds);

    const nextOpenDate = (d) => {
      let cand = addDays(d, 1);
      let guard = 0;
      while (((skipSundays && isSunday(cand)) || existingHolidayDates.has(cand) || cand === leaveDate) && guard < 400) {
        cand = addDays(cand, 1);
        guard += 1;
      }
      return cand;
    };

    // Insert the holiday/prep day and shift any colliding subsequent exams forward cleanly
    setRows((prev) => {
      const shifted = prev.map((r) => {
        if (r.kind || !r.date || !targetSecSet.has(r.sectionId)) return r;
        if (r.date === leaveDate) {
          return { ...r, date: nextOpenDate(r.date) };
        }
        return r;
      });
      const newEntries = targetSectionIds.map((sectionId) => ({
        kind,
        sectionId,
        date: leaveDate,
      }));
      return [...shifted, ...newEntries];
    });
    setMonth(leaveDate.slice(0, 7));
    setFeedback(
      isHoliday
        ? `Inserted Holiday on ${leaveDate} for all classes (shifted any overlapping exam forward).`
        : `Inserted Preparation leave on ${leaveDate} for ${activeClass.name} (shifted any overlapping exam forward).`,
    );
  }

  function swapSubjectDates(subjectIdA, subjectIdB) {
    const a = classSubjects.find((s) => s.subjectId === subjectIdA);
    const b = classSubjects.find((s) => s.subjectId === subjectIdB);
    if (!a || !b) return;
    setFeedback("");
    setRows((prev) =>
      prev.map((r) => {
        if (r.kind || !activeSectionIds.has(r.sectionId)) return r;
        if (r.subjectId === subjectIdA) return { ...r, date: b.date };
        if (r.subjectId === subjectIdB) return { ...r, date: a.date };
        return r;
      }),
    );
  }

  // Update all sections of the active class together when a subject row changes
  const patchClassSubject = (subjectId, changes) => {
    setFeedback("");
    setRows((prev) =>
      prev.map((r) =>
        !r.kind && r.subjectId === subjectId && activeSectionIds.has(r.sectionId)
          ? { ...r, ...changes }
          : r,
      ),
    );
  };

  const patchSectionSubject = (sectionId, subjectId, changes) => {
    setFeedback("");
    setRows((prev) => prev.map((r) =>
      !r.kind && r.sectionId === sectionId && r.subjectId === subjectId ? { ...r, ...changes } : r,
    ));
  };

  function autoFillInvigilators() {
    const teachers = data.staff ?? [];
    const scheduled = rows
      .filter((row) => !row.kind && row.date)
      .sort((a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")));
    if (!teachers.length) {
      setFeedback("No active teachers are available for invigilation.");
      return;
    }
    const bookings = new Map(teachers.map((teacher) => [teacher.id, []]));
    const loads = new Map(teachers.map((teacher) => [teacher.id, 0]));
    const assignments = new Map();
    let unfilled = 0;

    for (const row of scheduled) {
      const available = teachers
        .filter((teacher) => (bookings.get(teacher.id) || []).every((booking) =>
          booking.date !== row.date || !timesOverlap(booking.start, booking.end, row.start, row.end),
        ))
        .sort((a, b) => (loads.get(a.id) - loads.get(b.id)) || a.fullName.localeCompare(b.fullName));
      const teacher = available[0];
      if (!teacher) {
        assignments.set(row.taskId, null);
        unfilled += 1;
        continue;
      }
      assignments.set(row.taskId, teacher.id);
      bookings.get(teacher.id).push(row);
      loads.set(teacher.id, loads.get(teacher.id) + 1);
    }

    setRows((prev) => prev.map((row) =>
      !row.kind && assignments.has(row.taskId) ? { ...row, invigilatorId: assignments.get(row.taskId) } : row,
    ));
    setInvigilationEnabled(true);
    setUnfilledInvigilationCount(unfilled);
    setFeedback(
      unfilled
        ? `Auto-filled ${scheduled.length - unfilled} papers. ${unfilled} paper${unfilled === 1 ? " is" : "s are"} left unassigned because all teachers overlap.`
        : `Auto-filled ${scheduled.length} papers without overlapping invigilation duties.`,
    );
  }

  function adjustInvigilationTimings() {
    if (!unfilledInvigilationCount || !(data.staff ?? []).length) return;
    if (!window.confirm("Some papers overlap because there are not enough teachers. Move papers to later time slots so every paper gets a non-overlapping invigilator?")) return;

    const teachers = data.staff ?? [];
    const scheduled = rows
      .filter((row) => !row.kind && row.date)
      .sort((a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")));
    const bookings = new Map(teachers.map((teacher) => [teacher.id, []]));
    const loads = new Map(teachers.map((teacher) => [teacher.id, 0]));
    const updated = new Map();
    const toMinutes = (value) => {
      const [hour, minute] = String(value || "09:00").split(":").map(Number);
      return (hour || 0) * 60 + (minute || 0);
    };
    const fromMinutes = (value) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
    const nextExamDate = (date) => {
      let next = addDays(date, 1);
      while (isSunday(next) || schoolHolidayMap.has(next)) next = addDays(next, 1);
      return next;
    };

    for (const row of scheduled) {
      const duration = Math.max(1, toMinutes(row.end) - toMinutes(row.start));
      let date = row.date;
      let startMinutes = toMinutes(row.start);
      let teacher = null;
      let endMinutes = startMinutes + duration;
      for (let attempt = 0; attempt < 500 && !teacher; attempt += 1) {
        if (endMinutes > 23 * 60) {
          date = nextExamDate(date);
          startMinutes = toMinutes(row.start);
          endMinutes = startMinutes + duration;
        }
        const candidate = { date, start: fromMinutes(startMinutes), end: fromMinutes(endMinutes) };
        const available = teachers
          .filter((person) => (bookings.get(person.id) || []).every((booking) =>
            booking.date !== candidate.date || !timesOverlap(booking.start, booking.end, candidate.start, candidate.end),
          ))
          .sort((a, b) => (loads.get(a.id) - loads.get(b.id)) || a.fullName.localeCompare(b.fullName));
        teacher = available[0];
        if (!teacher) {
          startMinutes = endMinutes + 15;
          endMinutes = startMinutes + duration;
        } else {
          bookings.get(teacher.id).push(candidate);
          loads.set(teacher.id, loads.get(teacher.id) + 1);
          updated.set(row.taskId, { date, start: candidate.start, end: candidate.end, invigilatorId: teacher.id });
        }
      }
    }

    setRows((prev) => prev.map((row) =>
      !row.kind && updated.has(row.taskId) ? { ...row, ...updated.get(row.taskId) } : row,
    ));
    setInvigilationEnabled(true);
    setUnfilledInvigilationCount(scheduled.length - updated.size);
    setFeedback(
      updated.size === scheduled.length
        ? `Adjusted exam timings and assigned all ${scheduled.length} invigilation duties without overlaps. Review the new timings before saving.`
        : `Adjusted timings where possible. ${scheduled.length - updated.size} paper${scheduled.length - updated.size === 1 ? " is" : "s are"} still unassigned.`,
    );
  }

  const patchClassLeave = (leaveRow, changes) => {
    setFeedback("");
    const isHoliday = leaveRow.kind === "Holiday";
    setRows((prev) =>
      prev.map((r) =>
        r.kind === leaveRow.kind &&
        r.date === leaveRow.date &&
        (isHoliday || activeSectionIds.has(r.sectionId))
          ? { ...r, ...changes }
          : r,
      ),
    );
  };

  const removeClassLeave = (leaveRow) => {
    setFeedback("");
    const isHoliday = leaveRow.kind === "Holiday";
    setRows((prev) =>
      prev.filter(
        (r) =>
          !(
            r.kind === leaveRow.kind &&
            r.date === leaveRow.date &&
            (isHoliday || activeSectionIds.has(r.sectionId))
          ),
      ),
    );
  };

  const addClassLeave = (kind) => {
    if (!activeClass) return;
    setFeedback("");
    const startVal = autoStartDate >= minDate ? autoStartDate : minDate;
    // Holidays apply to ALL classes and ALL sections across the exam
    const targetSectionIds =
      kind === "Holiday"
        ? [...new Set(classes.flatMap((c) => c.sectionIds))]
        : activeClass.sectionIds;
    const newEntries = targetSectionIds.map((sectionId) => ({
      kind,
      sectionId,
      date: startVal,
    }));
    setRows((prev) => [...prev, ...newEntries]);
    setMonth(startVal.slice(0, 7));
    if (kind === "Holiday") {
      setFeedback(`Added holiday on ${startVal} for all ${classes.length} classes.`);
    }
  };

  function addLeaveRange() {
    if (!activeClass) return;
    if (!leaveFrom || !leaveTo || leaveFrom < minDate || leaveTo < leaveFrom) {
      setFeedback("Select a valid future date range (From date ≤ To date).");
      return;
    }
    const dates = [];
    let cursor = leaveFrom;
    while (cursor <= leaveTo && dates.length < 31) {
      dates.push(cursor);
      cursor = addDays(cursor, 1);
    }
    const isHoliday = leaveKind === "Holiday";
    const targetSectionIds = isHoliday
      ? [...new Set(classes.flatMap((c) => c.sectionIds))]
      : activeClass.sectionIds;
    const targetSecSet = new Set(targetSectionIds);
    const addedDateSet = new Set(dates);

    const existingHolidayDates = new Set([
      ...schoolHolidayMap.keys(),
      ...rows.filter((r) => r.kind === "Holiday" && r.date).map((r) => r.date),
    ]);
    const nextOpenDate = (d) => {
      let cand = addDays(d, 1);
      let guard = 0;
      while (
        ((skipSundays && isSunday(cand)) || existingHolidayDates.has(cand) || addedDateSet.has(cand)) &&
        guard < 400
      ) {
        cand = addDays(cand, 1);
        guard += 1;
      }
      return cand;
    };

    setRows((prev) => {
      const existingKeys = new Set(
        prev.filter((r) => r.kind === leaveKind).map((r) => `${r.sectionId}::${r.date}`),
      );
      const newEntries = [];
      for (const date of dates) {
        for (const sectionId of targetSectionIds) {
          if (!existingKeys.has(`${sectionId}::${date}`)) {
            newEntries.push({ kind: leaveKind, sectionId, date });
          }
        }
      }
      const shiftedDateByKey = new Map();
      const clsBySection = new Map();
      for (const cls of classes) {
        for (const sid of cls.sectionIds) clsBySection.set(sid, cls.id);
      }
      const occupiedByClass = new Map();
      for (const r of prev) {
        if (r.kind || !r.date || !targetSecSet.has(r.sectionId) || addedDateSet.has(r.date)) continue;
        const cid = clsBySection.get(r.sectionId);
        if (!occupiedByClass.has(cid)) occupiedByClass.set(cid, new Set());
        occupiedByClass.get(cid).add(r.date);
      }
      const collidingByClass = new Map();
      for (const r of prev) {
        if (r.kind || !r.date || !targetSecSet.has(r.sectionId) || !addedDateSet.has(r.date)) continue;
        const cid = clsBySection.get(r.sectionId);
        if (!collidingByClass.has(cid)) collidingByClass.set(cid, new Map());
        if (!collidingByClass.get(cid).has(r.subjectId)) {
          collidingByClass.get(cid).set(r.subjectId, r.date);
        }
      }
      for (const [cid, subMap] of collidingByClass.entries()) {
        if (!occupiedByClass.has(cid)) occupiedByClass.set(cid, new Set());
        const used = occupiedByClass.get(cid);
        for (const [subId, oldDate] of [...subMap.entries()].sort((a, b) => a[1].localeCompare(b[1]))) {
          let cand = nextOpenDate(oldDate);
          let guard = 0;
          while (used.has(cand) && guard < 400) {
            cand = nextOpenDate(cand);
            guard += 1;
          }
          used.add(cand);
          shiftedDateByKey.set(`${cid}::${subId}`, cand);
        }
      }
      const shifted = prev.map((r) => {
        if (r.kind || !r.date || !targetSecSet.has(r.sectionId) || !addedDateSet.has(r.date)) return r;
        const cid = clsBySection.get(r.sectionId);
        const nextDate = shiftedDateByKey.get(`${cid}::${r.subjectId}`);
        return nextDate ? { ...r, date: nextDate } : r;
      });
      return [...shifted, ...newEntries];
    });
    setMonth(leaveFrom.slice(0, 7));
    setFeedback(
      `Added ${dates.length} ${leaveKind === "Holiday" ? "holiday" : "prep leave"} day${dates.length === 1 ? "" : "s"} (${leaveFrom}${leaveTo !== leaveFrom ? ` to ${leaveTo}` : ""}) for ${isHoliday ? `all ${classes.length} classes` : activeClass.name}.`,
    );
  }

  function toggleCalendarLeave(date, kind) {
    if (!activeClass || date < minDate) return;
    const isHoliday = kind === "Holiday";
    const targetSectionIds = isHoliday
      ? [...new Set(classes.flatMap((c) => c.sectionIds))]
      : activeClass.sectionIds;
    const targetSecSet = new Set(targetSectionIds);

    const alreadyMarked = rows.some(
      (r) => r.kind === kind && r.date === date && (isHoliday || activeSectionIds.has(r.sectionId)),
    );

    if (alreadyMarked) {
      setRows((prev) =>
        prev.filter((r) => !(r.kind === kind && r.date === date && (isHoliday || activeSectionIds.has(r.sectionId)))),
      );
      setFeedback(`Removed ${kind === "Holiday" ? "Holiday" : "Prep leave"} on ${date}.`);
      return;
    }

    const blockedDates = new Set([
      ...schoolHolidayMap.keys(),
      ...rows.filter((r) => r.kind === "Holiday" && r.date).map((r) => r.date),
    ]);
    blockedDates.add(date);
    const nextOpenDate = (d) => {
      let cand = addDays(d, 1);
      let guard = 0;
      while (((skipSundays && isSunday(cand)) || blockedDates.has(cand)) && guard < 400) {
        cand = addDays(cand, 1);
        guard += 1;
      }
      return cand;
    };

    setRows((prev) => {
      const clsBySection = new Map();
      for (const cls of classes) {
        for (const sid of cls.sectionIds) clsBySection.set(sid, cls.id);
      }
      const occupiedByClass = new Map();
      for (const r of prev) {
        if (r.kind || !r.date || !targetSecSet.has(r.sectionId) || r.date === date) continue;
        const cid = clsBySection.get(r.sectionId);
        if (!occupiedByClass.has(cid)) occupiedByClass.set(cid, new Set());
        occupiedByClass.get(cid).add(r.date);
      }
      const shiftedDateByKey = new Map();
      for (const r of prev) {
        if (r.kind || r.date !== date || !targetSecSet.has(r.sectionId)) continue;
        const cid = clsBySection.get(r.sectionId);
        const key = `${cid}::${r.subjectId}`;
        if (shiftedDateByKey.has(key)) continue;
        if (!occupiedByClass.has(cid)) occupiedByClass.set(cid, new Set());
        const used = occupiedByClass.get(cid);
        let cand = nextOpenDate(date);
        let guard = 0;
        while (used.has(cand) && guard < 400) {
          cand = nextOpenDate(cand);
          guard += 1;
        }
        used.add(cand);
        shiftedDateByKey.set(key, cand);
      }
      const shifted = prev.map((r) => {
        if (r.kind || r.date !== date || !targetSecSet.has(r.sectionId)) return r;
        const cid = clsBySection.get(r.sectionId);
        const nextDate = shiftedDateByKey.get(`${cid}::${r.subjectId}`);
        return nextDate ? { ...r, date: nextDate } : r;
      });
      const added = targetSectionIds.map((sectionId) => ({ kind, sectionId, date }));
      return [...shifted, ...added];
    });
    setFeedback(
      isHoliday
        ? `Marked ${date} as Holiday (all classes). Any overlapping exams were shifted forward.`
        : `Marked ${date} as Prep leave (${activeClass.name}). Any overlapping exams were shifted forward.`,
    );
  }

  const first = new Date(`${month}-01T00:00:00Z`);
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const monthLabel = first.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });

  // Conflict detection grouped by Class (sections of the same class sharing a subject date is normal!)
  const conflictsByItem = useMemo(() => {
    const getTitle = (r) => r.kind || lookup(data.subjects, r.subjectId) || "Subject";
    const issues = new Map();
    const addIssue = (key, msg) => {
      const list = issues.get(key) || [];
      if (!list.includes(msg)) list.push(msg);
      issues.set(key, list);
    };

    for (const cls of classes) {
      const secSet = new Set(cls.sectionIds);
      const uniqueSubjects = [];
      const seenSub = new Set();
      const uniqueLeaves = [];
      const seenLeave = new Set();
      for (const r of rows) {
        if (!secSet.has(r.sectionId) || !r.date) continue;
        if (r.kind) {
          const lk = `${r.kind}::${r.date}`;
          if (!seenLeave.has(lk)) {
            seenLeave.add(lk);
            uniqueLeaves.push(r);
          }
        } else if (!seenSub.has(r.subjectId)) {
          seenSub.add(r.subjectId);
          uniqueSubjects.push(r);
        }
      }

      for (let i = 0; i < uniqueSubjects.length; i += 1) {
        const a = uniqueSubjects[i];
        const aKey = `${cls.id}::${a.subjectId}`;
        if (a.date < minDate) {
          addIssue(aKey, "Past date is not allowed");
        }
        if (a.start && a.end && a.end <= a.start) {
          addIssue(aKey, "End time must be after start time");
        }
        if (isSunday(a.date)) {
          addIssue(aKey, "Scheduled on Sunday");
        }
        if (schoolHolidayMap.has(a.date)) {
          addIssue(aKey, `School holiday: ${schoolHolidayMap.get(a.date)}`);
        }
        for (const lv of uniqueLeaves) {
          if (lv.date === a.date) {
            addIssue(aKey, `Clashes with ${lv.kind}`);
          }
        }
        for (let j = i + 1; j < uniqueSubjects.length; j += 1) {
          const b = uniqueSubjects[j];
          if (a.date === b.date && timesOverlap(a.start, a.end, b.start, b.end)) {
            const bKey = `${cls.id}::${b.subjectId}`;
            addIssue(aKey, `Overlaps with ${getTitle(b)}`);
            addIssue(bKey, `Overlaps with ${getTitle(a)}`);
          }
        }
      }
    }
    return issues;
  }, [classes, rows, data.subjects, minDate, schoolHolidayMap]);

  const classStats = useMemo(
    () =>
      classes.map((cls) => {
        const secSet = new Set(cls.sectionIds);
        const bySub = new Map();
        for (const r of rows) {
          if (r.kind || !secSet.has(r.sectionId)) continue;
          if (!bySub.has(r.subjectId)) bySub.set(r.subjectId, r);
        }
        const subjects = Array.from(bySub.values());
        const done = subjects.filter((s) => s.date).length;
        const hasIssue = subjects.some((s) => conflictsByItem.has(`${cls.id}::${s.subjectId}`));
        return { id: cls.id, name: cls.name, sectionCount: cls.sectionIds.length, done, total: subjects.length, hasIssue };
      }),
    [classes, rows, conflictsByItem],
  );

  const totalClassSubjects = classStats.reduce((sum, c) => sum + c.total, 0);
  const scheduledClassSubjects = classStats.reduce((sum, c) => sum + c.done, 0);
  const progressPct = totalClassSubjects ? Math.round((scheduledClassSubjects / totalClassSubjects) * 100) : 0;
  const totalTasks = exam.tasks.length;
  const scheduledTasks = rows.filter((r) => !r.kind && r.date).length;

  const hasPastDates = rows.some((r) => r.date && r.date < minDate);
  const blockingConflicts = Array.from(conflictsByItem.values()).some((msgs) =>
    msgs.some((m) => !m.includes("Sunday")),
  );

  const save = (publish) =>
    run(
      () =>
        saveSheet(token, exam.id, {
          version: exam.sheetVersion ?? 0,
          publish,
          duties: invigilationEnabled,
          notice: notice.trim(),
          rows: rows.filter((row) => row.date),
        }),
      publish ? "Date sheet published for all classes." : "Date sheet draft saved.",
      "Exams",
    );

  function autoFillDates(allClasses, shuffle = false) {
    if (!autoStartDate || autoStartDate < minDate) {
      setFeedback("Pick today or a future date as the first exam date.");
      return;
    }
    const step = Math.max(1, Number(gapDays) || 1);
    const blockedHolidays = new Set([
      ...schoolHolidayMap.keys(),
      ...rows.filter((r) => r.kind === "Holiday" && r.date).map((r) => r.date),
    ]);
    const isBlocked = (date, classBlockedSet) =>
      (skipSundays && isSunday(date)) || blockedHolidays.has(date) || classBlockedSet.has(date);

    const nextValidDate = (currentDate, isFirst, classBlockedSet) => {
      let candidate = isFirst ? currentDate : addDays(currentDate, step);
      let guard = 0;
      while (isBlocked(candidate, classBlockedSet) && guard < 400) {
        candidate = addDays(candidate, 1);
        guard += 1;
      }
      return candidate;
    };

    const targetClasses = allClasses ? classes : activeClass ? [activeClass] : [];
    const assignedDateMap = new Map();
    let globalCursor = autoStartDate;
    const sharedSubjectDates = new Map();

    // Assign unique non-overlapping dates per class (skipping Sundays, Holidays, Prep leaves, rolling across months cleanly)
    for (const cls of targetClasses) {
      const secSet = new Set(cls.sectionIds);
      const classPrepDates = new Set(
        rows.filter((r) => r.kind === "Preparation leave" && secSet.has(r.sectionId) && r.date).map((r) => r.date),
      );
      const rawOrder = [...new Set(rows.filter((r) => !r.kind && secSet.has(r.sectionId)).map((r) => r.subjectId))];
      const classSubjectOrder = shuffle ? shuffleArray(rawOrder) : rawOrder;
      const usedDatesForClass = new Set();

      for (const subjectId of classSubjectOrder) {
        let chosen = shuffle ? null : sharedSubjectDates.get(subjectId);
        if (!chosen || isBlocked(chosen, classPrepDates) || usedDatesForClass.has(chosen)) {
          chosen = nextValidDate(
            shuffle ? (usedDatesForClass.size ? Array.from(usedDatesForClass).sort().at(-1) : autoStartDate) : globalCursor,
            shuffle ? usedDatesForClass.size === 0 : assignedDateMap.size === 0 && !sharedSubjectDates.size,
            new Set([...classPrepDates, ...usedDatesForClass]),
          );
          if (!shuffle) {
            sharedSubjectDates.set(subjectId, chosen);
            globalCursor = chosen;
          }
        }
        usedDatesForClass.add(chosen);
        for (const secId of cls.sectionIds) {
          assignedDateMap.set(`${secId}::${subjectId}`, chosen);
        }
      }
    }

    setRows((prev) =>
      prev.map((r) => {
        if (r.kind) return r;
        const nextDate = assignedDateMap.get(`${r.sectionId}::${r.subjectId}`);
        return nextDate ? { ...r, date: nextDate, start, end } : r;
      }),
    );
    setMonth(autoStartDate.slice(0, 7));
    setFeedback(
      shuffle
        ? `Shuffled and scheduled ${allClasses ? `all ${classes.length} classes` : activeClass?.name} with no overlaps.`
        : allClasses
          ? `Auto-filled dates across all ${classes.length} classes with no overlaps (skipping holidays${skipSundays ? " and Sundays" : ""}).`
          : `Auto-filled ${activeClass?.name} with no overlaps (skipping holidays${skipSundays ? " and Sundays" : ""}).`,
    );
  }

  function copyFromClass(sourceClassId) {
    if (!sourceClassId || !activeClass) return;
    const sourceCls = classes.find((c) => c.id === sourceClassId);
    if (!sourceCls) return;
    if (
      classSubjects.some((row) => row.date) &&
      !window.confirm(`Replace matching subject dates/times and leave days for ${activeClass.name}?`)
    ) {
      return;
    }
    const sourceSecSet = new Set(sourceCls.sectionIds);
    const sourceBySub = new Map();
    const sourceLeaves = [];
    const seenLeave = new Set();
    for (const r of rows) {
      if (!sourceSecSet.has(r.sectionId) || !r.date) continue;
      if (r.kind) {
        const key = `${r.kind}::${r.date}`;
        if (!seenLeave.has(key)) {
          seenLeave.add(key);
          sourceLeaves.push({ kind: r.kind, date: r.date });
        }
      } else if (!sourceBySub.has(r.subjectId)) {
        sourceBySub.set(r.subjectId, r);
      }
    }

    setRows((prev) => [
      ...prev
        .filter((r) => !(r.kind && activeSectionIds.has(r.sectionId)))
        .map((r) => {
          if (r.kind || !activeSectionIds.has(r.sectionId)) return r;
          const match = sourceBySub.get(r.subjectId);
          return match ? { ...r, date: match.date, start: match.start, end: match.end } : r;
        }),
      ...activeClass.sectionIds.flatMap((sectionId) =>
        sourceLeaves.map((lv) => ({ ...lv, sectionId })),
      ),
    ]);
    setFeedback(`Copied schedule from ${sourceCls.name} to ${activeClass.name}.`);
  }

  function applyClassToAll() {
    if (!activeClass) return;
    const sourceBySub = new Map(classSubjects.filter((r) => r.date).map((r) => [r.subjectId, r]));
    if (!sourceBySub.size) {
      setFeedback("Schedule at least one subject in this class first.");
      return;
    }
    if (
      classes.length > 1 &&
      !window.confirm(`Copy matching dates, timings, and leave days from ${activeClass.name} to all ${classes.length} classes?`)
    ) {
      return;
    }
    const sourceLeaves = classLeaves.filter((l) => l.date).map((l) => ({ kind: l.kind, date: l.date }));
    setRows((prev) => [
      ...prev
        .filter((r) => !r.kind || activeSectionIds.has(r.sectionId))
        .map((r) => {
          if (r.kind || activeSectionIds.has(r.sectionId)) return r;
          const match = sourceBySub.get(r.subjectId);
          return match ? { ...r, date: match.date, start: match.start, end: match.end } : r;
        }),
      ...classes
        .filter((c) => c.id !== activeClass.id)
        .flatMap((c) =>
          c.sectionIds.flatMap((sectionId) => sourceLeaves.map((lv) => ({ ...lv, sectionId }))),
        ),
    ]);
    setFeedback(`Applied ${activeClass.name} schedule to all ${classes.length} classes.`);
  }

  function clearClass() {
    if (!activeClass) return;
    if (!window.confirm(`Clear all scheduled dates and leave days for ${activeClass.name}?`)) return;
    setRows((prev) =>
      prev
        .filter((r) => !(r.kind && activeSectionIds.has(r.sectionId)))
        .map((r) => (activeSectionIds.has(r.sectionId) ? { ...r, date: "" } : r)),
    );
    setFeedback(`Cleared dates for ${activeClass.name}.`);
  }

  return (
    <div className="exam-fields space-y-4">
      <Panel
        title={`${exam.title} · Date sheet builder`}
        description={`${scheduledClassSubjects} of ${totalClassSubjects} class papers scheduled (${progressPct}%) · Applies automatically across all sections`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setCalendar(!calendar)}>
              {calendar ? <List size={14} /> : <CalendarDays size={14} />}
              {calendar ? "Table view" : "Calendar view"}
            </Button>
            <Button variant="outline" size="sm" onClick={back}>Back to exams</Button>
          </div>
        }
      >
        <div className="h-1.5 w-full bg-muted">
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${progressPct}%` }}
            aria-label={`${progressPct}% scheduled`}
          />
        </div>

        {/* Class switcher pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-b bg-muted/20 p-3" role="tablist" aria-label="Exam classes">
          {classStats.map((stat) => {
            const active = stat.id === activeClass?.id;
            const complete = stat.done === stat.total && stat.total > 0;
            return (
              <button
                key={stat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedClassId(stat.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted"
                }`}
              >
                <span>{stat.name}</span>
                <span className={active ? "text-primary-foreground/85" : "text-muted-foreground"}>
                  {stat.done}/{stat.total}
                </span>
                {stat.hasIssue ? (
                  <AlertTriangle size={12} className={active ? "text-lime" : "text-warning"} aria-label="Has warning" />
                ) : complete ? (
                  <CheckCircle2 size={12} className={active ? "text-lime" : "text-success"} aria-label="Complete" />
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Quick Auto-fill & bulk tools */}
        <div className="grid gap-3 border-b bg-warm/60 p-4 lg:grid-cols-[1fr_auto]">
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="grid gap-1 text-xs font-semibold">
              First exam date
              <input
                type="date"
                min={minDate}
                value={autoStartDate}
                onChange={(e) => setAutoStartDate(e.target.value)}
                className="h-9 rounded-md border bg-card px-2 font-normal"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Gap (days)
              <input
                type="number"
                min={1}
                max={14}
                value={gapDays}
                onChange={(e) => setGapDays(Number(e.target.value) || 1)}
                className="h-9 w-20 rounded-md border bg-card px-2 font-normal"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Start time
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="h-9 rounded-md border bg-card px-2 font-normal" />
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              End time
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="h-9 rounded-md border bg-card px-2 font-normal" />
            </label>
            <label className="flex h-9 items-center gap-1.5 px-1 text-xs font-medium">
              <input type="checkbox" checked={skipSundays} onChange={(e) => setSkipSundays(e.target.checked)} className="accent-primary" />
              Skip Sundays
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="button" size="sm" onClick={() => autoFillDates(false, false)}>
              <Sparkles size={13} /> Auto-fill class
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => autoFillDates(false, true)}>
              <Shuffle size={13} /> Shuffle class
            </Button>
            {classes.length > 1 && (
              <>
                <Button type="button" size="sm" variant="outline" onClick={() => autoFillDates(true, false)}>
                  <Sparkles size={13} /> Auto-fill all
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => autoFillDates(true, true)}>
                  <Shuffle size={13} /> Shuffle all
                </Button>
              </>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setRows((prev) =>
                  prev.map((r) => (!r.kind && activeSectionIds.has(r.sectionId) ? { ...r, start, end } : r)),
                );
                setFeedback(`Applied ${start}–${end} to ${activeClass?.name}.`);
              }}
            >
              Apply time only
            </Button>
          </div>
        </div>

        {/* Copy & add leave/holiday row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {classes.length > 1 && (
              <>
                <select
                  aria-label="Copy from class"
                  value=""
                  onChange={(e) => copyFromClass(e.target.value)}
                  className="h-8 rounded-md border bg-background px-2"
                >
                  <option value="">Copy from class…</option>
                  {classes
                    .filter((c) => c.id !== activeClass?.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                </select>
                <Button type="button" size="sm" variant="outline" onClick={applyClassToAll}>
                  <Copy size={12} /> Apply this class to all
                </Button>
              </>
            )}
            <Button type="button" size="sm" variant="outline" onClick={() => addClassLeave("Preparation leave")}>
              <Plus size={12} /> Prep leave
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => addClassLeave("Holiday")}>
              <Plus size={12} /> Holiday
            </Button>
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={clearClass}>
            <Trash2 size={12} /> Clear class
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-primary/5 px-4 py-3">
          <div>
            <p className="font-semibold">Invigilation duty</p>
            <p className="text-muted-foreground">Assign active teachers to each section’s exam paper.</p>
          </div>
          <label className="flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={invigilationEnabled}
              onChange={(e) => setInvigilationEnabled(e.target.checked)}
              className="accent-primary"
            />
            Enable teacher invigilation
          </label>
          <Button type="button" size="sm" variant="outline" onClick={autoFillInvigilators} disabled={!data.staff?.length}>
            <Sparkles size={13} /> Auto-fill invigilators
          </Button>
        </div>

        {/* Multi-date Holiday / Prep leave range bar */}
        <div className="flex flex-wrap items-end gap-2 border-b bg-muted/15 px-4 py-2.5 text-xs">
          <label className="grid gap-1 font-semibold">
            Add multiple days
            <select
              value={leaveKind}
              onChange={(e) => setLeaveKind(e.target.value)}
              className="h-8 rounded-md border bg-card px-2 font-normal"
            >
              <option value="Holiday">Holiday (all classes)</option>
              <option value="Preparation leave">Prep leave (this class)</option>
            </select>
          </label>
          <label className="grid gap-1 font-semibold">
            From
            <input
              type="date"
              min={minDate}
              value={leaveFrom}
              onChange={(e) => {
                const v = e.target.value;
                setLeaveFrom(v);
                if (!leaveTo || v > leaveTo) setLeaveTo(v);
              }}
              className="h-8 rounded-md border bg-card px-2 font-normal"
            />
          </label>
          <label className="grid gap-1 font-semibold">
            To
            <input
              type="date"
              min={leaveFrom || minDate}
              value={leaveTo}
              onChange={(e) => setLeaveTo(e.target.value)}
              className="h-8 rounded-md border bg-card px-2 font-normal"
            />
          </label>
          <Button type="button" size="sm" variant="outline" onClick={addLeaveRange}>
            <Plus size={12} /> Add days
          </Button>
          <span className="pb-1 text-[0.7rem] text-muted-foreground">
            Automatically shifts any overlapping exams forward.
          </span>
        </div>

        {feedback && (
          <div className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-md bg-success-surface px-3 py-2 text-xs text-success">
            <p role="status" className="mr-auto">{feedback}</p>
            {unfilledInvigilationCount > 0 && (
              <Button type="button" size="sm" variant="outline" onClick={adjustInvigilationTimings}>
                Adjust timings and assign all
              </Button>
            )}
          </div>
        )}

        {calendar ? (
          <div className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={month <= minDate.slice(0, 7)}
                  onClick={() => setMonth((m) => shiftMonth(m, -1))}
                  aria-label="Previous month"
                >
                  <ChevronLeft size={15} />
                </Button>
                <span className="min-w-36 text-center text-sm font-semibold">{monthLabel}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setMonth((m) => shiftMonth(m, 1))}
                  aria-label="Next month"
                >
                  <ChevronRight size={15} />
                </Button>
                <input
                  type="month"
                  min={minDate.slice(0, 7)}
                  value={month}
                  onChange={(e) => e.target.value && setMonth(e.target.value)}
                  className="h-9 rounded-md border bg-background px-2 text-xs"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {calendarMode === "exam"
                  ? "Drag a subject onto any future date cell, or pick its date directly."
                  : `Click multiple future dates on the calendar to toggle ${calendarMode === "Holiday" ? "Holidays (all classes)" : "Prep leaves (this class)"}.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Calendar click mode">
              {[
                { id: "exam", label: "Drag exams" },
                { id: "Holiday", label: "Click to mark Holidays (all classes)" },
                { id: "Preparation leave", label: "Click to mark Prep leave (this class)" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCalendarMode(m.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    calendarMode === m.id
                      ? m.id === "Holiday"
                        ? "border-warning bg-warning-surface text-warning"
                        : m.id === "Preparation leave"
                          ? "border-info bg-info-surface text-info"
                          : "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {currentItems.map((row, i) => {
                const label = row.kind || lookup(data.subjects, row.subjectId) || "Subject";
                return (
                  <div
                    key={row.kind ? `cal-leave-${i}` : `cal-sub-${row.subjectId}`}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", String(i))}
                    className="flex cursor-grab items-center justify-between gap-2 rounded-lg border bg-accent/60 p-2 text-xs"
                  >
                    <span className="truncate font-semibold">{label}</span>
                    <input
                      aria-label={label}
                      type="date"
                      min={minDate}
                      value={row.date}
                      onChange={(e) =>
                        row.kind
                          ? patchClassLeave(row, { date: e.target.value })
                          : patchClassSubject(row.subjectId, { date: e.target.value })
                      }
                      className="h-8 rounded border bg-card px-1.5"
                    />
                  </div>
                );
              })}
            </div>
            <div className="overflow-auto">
              <div className="grid min-w-[38rem] grid-cols-7 gap-1">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <strong key={d} className="px-2 py-1 text-xs text-muted-foreground">{d}</strong>
                ))}
                {Array.from({ length: days }, (_, i) => {
                  const date = `${month}-${String(i + 1).padStart(2, "0")}`;
                  const isPast = date < minDate;
                  const schoolHolidayTitle = schoolHolidayMap.get(date);
                  const dayRows = currentItems.filter((row) => row.date === date);
                  const hasHoliday = Boolean(schoolHolidayTitle) || dayRows.some((r) => r.kind === "Holiday");
                  const hasPrep = dayRows.some((r) => r.kind === "Preparation leave");
                  const clickable = !isPast && calendarMode !== "exam";
                  return (
                    <div
                      key={date}
                      role={clickable ? "button" : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      onClick={() => { if (clickable) toggleCalendarLeave(date, calendarMode); }}
                      onKeyDown={(e) => { if (clickable && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggleCalendarLeave(date, calendarMode); } }}
                      style={!i ? { gridColumnStart: ((first.getUTCDay() + 6) % 7) + 1 } : undefined}
                      className={`min-h-20 rounded-lg border p-2 text-xs transition-colors ${
                        isPast
                          ? "bg-muted/60 text-muted-foreground opacity-60"
                          : hasHoliday
                            ? "border-warning/60 bg-warning-surface/50"
                            : hasPrep
                              ? "border-info/60 bg-info-surface/50"
                              : isSunday(date)
                                ? "bg-muted/30"
                                : "bg-card"
                      } ${clickable ? "cursor-pointer hover:ring-2 hover:ring-primary/40" : ""}`}
                      onDragOver={(e) => { if (!isPast && !schoolHolidayTitle) e.preventDefault(); }}
                      onDrop={(e) => {
                        if (isPast) return;
                        e.preventDefault();
                        const row = currentItems[e.dataTransfer.getData("text/plain")];
                        if (!row) return;
                        if (!row.kind && schoolHolidayTitle) {
                          setFeedback(`Cannot schedule exam on school holiday: ${schoolHolidayTitle} (${date}).`);
                          return;
                        }
                        if (row.kind) patchClassLeave(row, { date });
                        else patchClassSubject(row.subjectId, { date });
                      }}
                    >
                      <span className="font-semibold">{i + 1}</span>
                      {schoolHolidayTitle && (
                        <p className="mt-1 rounded bg-warning-surface px-1.5 py-0.5 font-semibold text-warning" title={`School Calendar holiday: ${schoolHolidayTitle}`}>
                          Holiday: {schoolHolidayTitle}
                        </p>
                      )}
                      {dayRows.map((row, j) => (
                        <p
                          key={j}
                          className={`mt-1 rounded px-1.5 py-0.5 font-semibold ${
                            row.kind === "Holiday"
                              ? "bg-warning-surface text-warning"
                              : row.kind === "Preparation leave"
                                ? "bg-info-surface text-info"
                                : "bg-primary/10 text-primary"
                          }`}
                        >
                          {row.kind || lookup(data.subjects, row.subjectId)}
                        </p>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="divide-y">
            {currentItems.map((row, i) => {
              const label = row.kind || lookup(data.subjects, row.subjectId) || "Subject";
              const rowIssues = row.kind ? [] : conflictsByItem.get(`${activeClass?.id}::${row.subjectId}`) || [];
              const dayName = weekdayShort(row.date);
              const prevSubject = !row.kind ? [...currentItems.slice(0, i)].reverse().find((x) => !x.kind && x.date) : null;
              const nextSubject = !row.kind ? currentItems.slice(i + 1).find((x) => !x.kind && x.date) : null;
              const rowBg = rowIssues.length
                ? "bg-warning-surface/40"
                : row.kind === "Holiday"
                  ? "bg-warning-surface/25"
                  : row.kind === "Preparation leave"
                    ? "bg-accent/40"
                    : "";
              return (
                <div key={row.kind ? `leave-${row.kind}-${i}` : `sub-${row.subjectId}`} className={rowBg}>
                  <div className="flex flex-wrap items-end gap-3 p-4">
                    <div className="w-48">
                      <strong className="block text-sm">{label}</strong>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {rowIssues.length ? (
                          <StatusPill tone="warning">Warning</StatusPill>
                        ) : row.kind === "Holiday" ? (
                          <StatusPill tone="warning">All classes holiday</StatusPill>
                        ) : row.kind === "Preparation leave" ? (
                          <StatusPill tone="info">Prep day</StatusPill>
                        ) : row.date ? (
                          <StatusPill tone="success">Scheduled</StatusPill>
                        ) : (
                          <StatusPill tone="muted">Unscheduled</StatusPill>
                        )}
                        {!row.kind && activeClass && activeClass.sectionIds.length > 1 && (
                          <span className="text-[0.7rem] text-muted-foreground">
                            {activeClass.sectionIds.length} sections
                          </span>
                        )}
                      </div>
                    </div>
                    <label className="grid gap-1 text-xs font-semibold">
                      Date {dayName && <span className="inline font-normal text-muted-foreground">({dayName})</span>}
                      <input
                        type="date"
                        min={minDate}
                        value={row.date}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (row.kind) patchClassLeave(row, { date: val });
                          else patchClassSubject(row.subjectId, { date: val });
                        }}
                        className="h-9 rounded-md border bg-background px-2 font-normal"
                      />
                    </label>
                    {row.kind ? (
                      <Button type="button" aria-label="Remove day" variant="ghost" size="sm" onClick={() => removeClassLeave(row)}>
                        <X size={15} /> Remove
                      </Button>
                    ) : (
                      <>
                        {["start", "end"].map((k) => (
                          <label className="grid gap-1 text-xs font-semibold capitalize" key={k}>
                            {k}
                            <input
                              type="time"
                              value={row[k]}
                              onChange={(e) => patchClassSubject(row.subjectId, { [k]: e.target.value })}
                              className="h-9 rounded-md border bg-background px-2 font-normal"
                            />
                          </label>
                        ))}
                        {row.date && (prevSubject || nextSubject) && (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={!prevSubject}
                              aria-label={`Move ${label} earlier`}
                              title="Swap date with previous exam"
                              onClick={() => prevSubject && swapSubjectDates(row.subjectId, prevSubject.subjectId)}
                            >
                              <ArrowUp size={14} />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={!nextSubject}
                              aria-label={`Move ${label} later`}
                              title="Swap date with next exam"
                              onClick={() => nextSubject && swapSubjectDates(row.subjectId, nextSubject.subjectId)}
                            >
                              <ArrowDown size={14} />
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                    {rowIssues.length > 0 && (
                      <p className="w-full text-xs font-medium text-warning">
                        <AlertTriangle size={12} className="mr-1 inline" aria-hidden="true" />
                        {rowIssues.join(" · ")}
                      </p>
                    )}
                  </div>
                  {!row.kind && row.date && (
                    <div className="flex flex-wrap items-center gap-3 border-t border-dashed border-border/60 bg-muted/15 px-4 py-2 text-[0.7rem] text-muted-foreground">
                      {invigilationEnabled && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">Invigilators:</span>
                          {activeClass.sectionIds.map((sectionId) => {
                            const sectionRow = rows.find((item) =>
                              !item.kind && item.sectionId === sectionId && item.subjectId === row.subjectId,
                            );
                            if (!sectionRow) return null;
                            const section = data.sections?.find((item) => item.id === sectionId);
                            return (
                              <label key={sectionId} className="flex items-center gap-1 text-foreground">
                                <span>{section?.name || "Section"}</span>
                                <select
                                  aria-label={`Invigilator for ${label} ${section?.name || "section"}`}
                                  value={sectionRow.invigilatorId || ""}
                                  onChange={(e) => patchSectionSubject(sectionId, row.subjectId, { invigilatorId: e.target.value || null })}
                                  className="h-8 rounded border bg-card px-2 text-xs font-normal"
                                >
                                  <option value="">Choose teacher</option>
                                  {(data.staff || []).map((teacher) => (
                                    <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>
                                  ))}
                                </select>
                              </label>
                            );
                          })}
                        </div>
                      )}
                      <span>Insert after this exam:</span>
                      <button
                        type="button"
                        onClick={() => insertLeaveAfter(row.date, "Preparation leave")}
                        className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-0.5 font-medium text-foreground hover:bg-accent"
                      >
                        <Plus size={11} /> Prep leave
                      </button>
                      <button
                        type="button"
                        onClick={() => insertLeaveAfter(row.date, "Holiday")}
                        className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-0.5 font-medium text-foreground hover:bg-warning-surface"
                      >
                        <Plus size={11} /> Holiday (all classes)
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel
        title="Notice / instructions below date sheet (optional)"
        description="Shown on every class page of the printed/PDF date sheet and to students/teachers (e.g., exam rules, fee clearance reminder, admit card notice)."
      >
        <div className="p-4">
          <textarea
            rows={3}
            maxLength={1500}
            value={notice}
            onChange={(e) => setNotice(e.target.value)}
            placeholder="e.g., All pending school fees must be cleared before the first exam. Students must bring their admit card daily and arrive 15 minutes early."
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
          <p className="mt-1 text-right text-xs text-muted-foreground tabular-nums">
            {notice.length}/1500
          </p>
        </div>
      </Panel>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className="mr-auto text-sm text-muted-foreground">
          {hasPastDates
            ? "Past dates are not allowed. Update any highlighted rows to today or a future date."
            : blockingConflicts
              ? "Resolve scheduling conflicts before publishing."
              : scheduledTasks === totalTasks
                ? "All classes scheduled and ready to publish."
                : "Save a draft anytime. Publishing requires all papers across all classes to have dates."}
        </p>
        <Button variant="outline" disabled={busy || hasPastDates} onClick={() => save(false)}>
          Save draft
        </Button>
        <Button disabled={busy || scheduledTasks !== totalTasks || blockingConflicts || hasPastDates} onClick={() => save(true)}>
          Publish date sheet
        </Button>
      </div>
    </div>
  );
}
