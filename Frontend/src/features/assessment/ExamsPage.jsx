import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CalendarDays, ClipboardList, LayoutTemplate, MapPin, Plus, Printer, ShieldCheck } from "lucide-react";
import { generateSchemeExams, getExams, getPresets, getSheets, getStaffSheets } from "@/api/exams.api.js";
import { toggleAdminResultWindow } from "@/api/assessment.api.js";
import { Button } from "@/components/ui/button.jsx";
import { Panel, DataState, StatusPill } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { ClassDateSheetArticle, DateSheet, ExamPrint, PaperList } from "./DateSheet.jsx";
import { TeacherExamsView } from "./TeacherExamsView.jsx";
import { SeatingPlan, SeatingPrint } from "./SeatingPlan.jsx";
import { ExamForm, SchemeForm } from "./ExamForm.jsx";
import { TwoTerms } from "./TwoTerms.jsx";
import { percent, monthName } from "./termPatterns.js";
import "./exams.css";

function AllClassSheets({ token, session, embedded = false }) {
  const [pickedSessionId, setPickedSessionId] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("all");
  const [seatingExamId, setSeatingExamId] = useState("");
  const activeSessionId = pickedSessionId || session?.id || "";

  const query = useQuery({
    queryKey: ["staff-sheets", token, activeSessionId],
    gcTime: 0,
    queryFn: ({ signal }) => getStaffSheets(token, activeSessionId, signal),
  });

  if (seatingExamId) {
    return <SeatingPrint token={token} examId={seatingExamId} back={() => setSeatingExamId("")} />;
  }

  const sessions = query.data?.sessions ?? [];
  const exams = query.data?.exams ?? [];
  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0];
  const classPages = activeExam?.classes ?? [];
  const visibleClassPages =
    selectedClassId === "all"
      ? classPages
      : classPages.filter((c) => c.classId === selectedClassId);

  function handlePrint() {
    if (!activeExam || !visibleClassPages.length) return;
    const previousTitle = globalThis.document.title;
    const suffix =
      selectedClassId === "all"
        ? "All_Classes_DateSheet"
        : `${(visibleClassPages[0]?.className || "Class").replace(/\s+/g, "_")}_DateSheet`;
    globalThis.document.title = `${(activeExam.name || "Exam").replace(/\s+/g, "_")}_${suffix}`;
    window.print();
    setTimeout(() => {
      globalThis.document.title = previousTitle;
    }, 500);
  }

  return (
    <div className="space-y-4">
      {!embedded && (
        <PageHeader
          title="Exam date sheets"
          context={query.data?.school || query.data?.session?.name}
          actions={
            visibleClassPages.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {activeExam?.seatingPublished && (
                  <Button variant="outline" onClick={() => setSeatingExamId(activeExam.id)}>
                    <Printer size={15} /> Seating plan PDF
                  </Button>
                )}
                <Button onClick={handlePrint}>
                  <Printer size={15} /> {selectedClassId === "all" ? "Download all classes PDF" : "Print / Save PDF"}
                </Button>
              </div>
            )
          }
        />
      )}

      {(sessions.length > 1 || exams.length > 1 || classPages.length > 1 || (embedded && visibleClassPages.length > 0)) && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
          {sessions.length > 1 && (
            <label className="grid gap-1 text-xs font-semibold">
              Academic session
              <select
                value={query.data?.session?.id || activeSessionId}
                onChange={(e) => {
                  setPickedSessionId(e.target.value);
                  setSelectedExamId("");
                  setSelectedClassId("all");
                }}
                className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {exams.length > 1 && (
            <label className="grid gap-1 text-xs font-semibold">
              Exam
              <select
                value={activeExam?.id || ""}
                onChange={(e) => {
                  setSelectedExamId(e.target.value);
                  setSelectedClassId("all");
                }}
                className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
              >
                {exams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {classPages.length > 1 && (
            <label className="grid gap-1 text-xs font-semibold">
              Class
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
              >
                <option value="all">All classes (1 class per page · {classPages.length} pages)</option>
                {classPages.map((cls) => (
                  <option key={cls.classId} value={cls.classId}>
                    {cls.className}
                  </option>
                ))}
              </select>
            </label>
          )}

          {embedded && visibleClassPages.length > 0 && (
            <div className="ml-auto flex flex-wrap gap-2">
              {activeExam?.seatingPublished && (
                <Button variant="outline" onClick={() => setSeatingExamId(activeExam.id)}>
                  <Printer size={15} /> Seating plan PDF
                </Button>
              )}
              <Button onClick={handlePrint}>
                <Printer size={15} /> {selectedClassId === "all" ? "Download all classes PDF" : "Print / Save PDF"}
              </Button>
            </div>
          )}
        </div>
      )}

      {query.isError ? (
        <DataState kind="error" onRetry={query.refetch}>
          Could not load published date sheets.
        </DataState>
      ) : query.isPending ? (
        <DataState kind="loading">Loading date sheets…</DataState>
      ) : !activeExam || !visibleClassPages.length ? (
        <DataState>No published date sheets yet for this session.</DataState>
      ) : (
        <div className="exam-print space-y-6">
          {visibleClassPages.map((clsPage) => (
            <ClassDateSheetArticle
              key={clsPage.classId}
              school={query.data?.school}
              examTitle={activeExam.name}
              className={clsPage.className}
              sessionName={query.data?.session?.name}
              rows={clsPage.rows}
              notice={activeExam.notice}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function istTodayIso() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function daysUntilLabel(dateStr, todayIso) {
  if (!dateStr) return "";
  const a = Date.parse(`${dateStr}T00:00:00Z`);
  const b = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return "";
  const diff = Math.round((a - b) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff > 1) return `In ${diff} days`;
  return "Completed";
}

function formatDayHeading(dateStr) {
  if (!dateStr) return "Date unset";
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function isLeaveRow(r) {
  return r.subject === "Holiday" || r.subject === "Preparation leave";
}

function deduplicateExamRows(rows) {
  const leaveSeen = new Set();
  const out = [];
  for (const r of rows) {
    if (isLeaveRow(r)) {
      const key = `${r.date}::${r.subject}`;
      if (leaveSeen.has(key)) continue;
      leaveSeen.add(key);
      out.push({ ...r, section: "All classes" });
    } else {
      out.push(r);
    }
  }
  return out;
}

function mergeRowsByPaper(rows) {
  const map = new Map();
  for (const r of rows) {
    if (isLeaveRow(r)) {
      const key = `leave::${r.date}::${r.subject}`;
      if (!map.has(key)) map.set(key, { ...r, sections: ["All classes"] });
      continue;
    }
    const key = `${r.date}::${r.start || ""}::${r.end || ""}::${r.subject}::${r.room || ""}::${r.duty ? "1" : "0"}`;
    if (!map.has(key)) {
      map.set(key, { ...r, sections: r.section ? [r.section] : [] });
    } else {
      const entry = map.get(key);
      if (r.section && !entry.sections.includes(r.section)) entry.sections.push(r.section);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")) ||
      (b.duty ? 1 : 0) - (a.duty ? 1 : 0) ||
      (a.subject || "").localeCompare(b.subject || ""),
  );
}

function GroupedPaperRow({ row, showDate = false }) {
  const leave = isLeaveRow(row);
  const d = row.date ? new Date(`${row.date}T00:00:00Z`) : null;
  const valid = d && !Number.isNaN(d.getTime());
  const dayShort = valid ? d.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" }) : "";
  const dayNum = valid ? d.toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit" }) : "";
  const monthShort = valid ? d.toLocaleDateString("en-GB", { timeZone: "UTC", month: "short" }) : "";
  const sections = row.sections ?? (row.section ? [row.section] : []);

  return (
    <li
      className={`flex flex-wrap items-center gap-3 px-3 py-2.5 sm:flex-nowrap ${
        row.duty
          ? "border-l-4 border-l-primary bg-accent/20"
          : leave
            ? "bg-muted/25 italic"
            : ""
      }`}
    >
      {showDate ? (
        <div className="flex w-13 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-card py-1 text-center leading-tight">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{dayShort}</span>
          <span className="text-base font-bold tabular-nums">{dayNum || "—"}</span>
          <span className="text-[10px] font-semibold uppercase text-muted-foreground">{monthShort}</span>
        </div>
      ) : (
        <div className="w-24 shrink-0 text-xs font-bold tabular-nums text-primary">
          {leave ? "All day" : row.start && row.end ? `${row.start}–${row.end}` : "—"}
        </div>
      )}

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-sm font-bold">{row.subject}</strong>
          {row.duty && <StatusPill tone="success">Invigilation duty</StatusPill>}
          {leave && <StatusPill tone="muted">{row.subject === "Holiday" ? "School closed" : "Prep leave"}</StatusPill>}
          {showDate && row.start && !leave && (
            <span className="text-xs font-semibold tabular-nums text-primary">{row.start}–{row.end}</span>
          )}
        </div>
        {!leave && sections.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {[...sections].sort().map((sec) => (
              <span key={sec} className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                {sec}
              </span>
            ))}
          </div>
        )}
      </div>

      {!leave && (
        <div className="shrink-0 text-right text-xs">
          {row.room ? (
            <span className="inline-block rounded-md border border-border bg-card px-2 py-1 font-semibold">
              {row.room}
            </span>
          ) : (
            <span className="text-muted-foreground">Room TBA</span>
          )}
        </div>
      )}
    </li>
  );
}

function GroupedPaperList({ rows, groupBy, todayIso }) {
  if (groupBy === "class") {
    const classMap = new Map();
    for (const r of rows) {
      const label = isLeaveRow(r) ? "Holidays & preparation leaves" : (r.section || "General");
      if (!classMap.has(label)) classMap.set(label, []);
      classMap.get(label).push(r);
    }
    const entries = Array.from(classMap.entries()).sort(([a], [b]) => {
      if (a === "Holidays & preparation leaves") return 1;
      if (b === "Holidays & preparation leaves") return -1;
      return a.localeCompare(b, undefined, { numeric: true });
    });
    return (
      <div className="space-y-3 p-4">
        {entries.map(([label, items]) => (
          <section key={label} className="overflow-hidden rounded-lg border border-border">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
              <h3 className="text-sm font-bold">{label}</h3>
              <span className="text-xs font-medium text-muted-foreground">
                {items.length} {items.length === 1 ? "entry" : "entries"}
              </span>
            </header>
            <ol className="divide-y divide-border">
              {[...items]
                .sort((a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")))
                .map((row, i) => (
                  <GroupedPaperRow key={i} row={row} showDate />
                ))}
            </ol>
          </section>
        ))}
      </div>
    );
  }

  if (groupBy === "type") {
    const duties = mergeRowsByPaper(rows.filter((r) => r.duty && !isLeaveRow(r)));
    const papers = mergeRowsByPaper(rows.filter((r) => !r.duty && !isLeaveRow(r)));
    const leaves = mergeRowsByPaper(rows.filter(isLeaveRow));
    const groups = [
      { id: "duty", title: "Invigilation duties", tone: "success", items: duties },
      { id: "papers", title: "My class papers", tone: "muted", items: papers },
      { id: "leaves", title: "Holidays & preparation leaves", tone: "muted", items: leaves },
    ].filter((g) => g.items.length > 0);

    return (
      <div className="space-y-3 p-4">
        {groups.map((g) => (
          <section key={g.id} className="overflow-hidden rounded-lg border border-border">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
              <h3 className="text-sm font-bold">{g.title}</h3>
              <StatusPill tone={g.tone}>{g.items.length}</StatusPill>
            </header>
            <ol className="divide-y divide-border">
              {g.items.map((row, i) => (
                <GroupedPaperRow key={i} row={row} showDate />
              ))}
            </ol>
          </section>
        ))}
      </div>
    );
  }

  // Default: Group by Date (merging identical papers across sections)
  const dateMap = new Map();
  for (const r of rows) {
    const key = r.date || "unset";
    if (!dateMap.has(key)) dateMap.set(key, []);
    dateMap.get(key).push(r);
  }
  const dateEntries = Array.from(dateMap.entries()).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="space-y-3 p-4">
      {dateEntries.map(([dateStr, items]) => {
        const merged = mergeRowsByPaper(items);
        const countdown = daysUntilLabel(dateStr, todayIso);
        const isHolidayOnly = merged.every(isLeaveRow);
        return (
          <section key={dateStr} className="overflow-hidden rounded-lg border border-border">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
              <h3 className="text-sm font-bold">{formatDayHeading(dateStr)}</h3>
              <div className="flex items-center gap-2">
                {!isHolidayOnly && countdown && (
                  <StatusPill tone={countdown === "Today" || countdown === "Tomorrow" ? "success" : "muted"}>
                    {countdown}
                  </StatusPill>
                )}
                <span className="text-xs font-medium text-muted-foreground">
                  {merged.length} {merged.length === 1 ? "item" : "items"}
                </span>
              </div>
            </header>
            <ol className="divide-y divide-border">
              {merged.map((row, i) => (
                <GroupedPaperRow key={i} row={row} showDate={false} />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function Published({ token, role, session }) {
  const [view, setView] = useState("mine");
  const [filter, setFilter] = useState("all"); // "all" | "duty" | "classes" | "leave"
  const [groupBy, setGroupBy] = useState("date"); // "date" | "class" | "type"
  const isTeacher = role === "teacher";
  const todayIso = istTodayIso();
  const query = useQuery({
    queryKey: ["sheets", token, role, session?.id],
    gcTime: 0,
    enabled: !isTeacher || view === "mine",
    queryFn: ({ signal }) => getSheets(token, role, session?.id, signal),
  });

  const exams = query.data?.exams ?? [];
  const allRows = exams.flatMap((e) => deduplicateExamRows(e.rows ?? []));
  const totalPapers = allRows.filter((r) => !isLeaveRow(r)).length;
  const totalDuties = allRows.filter((r) => r.duty && !isLeaveRow(r)).length;
  const totalLeaves = allRows.filter(isLeaveRow).length;
  const upcomingDates = allRows
    .filter((r) => !isLeaveRow(r) && r.date >= todayIso)
    .map((r) => r.date)
    .sort();
  const nextDate = upcomingDates[0] || "";
  const nextDateFormatted = nextDate
    ? new Date(`${nextDate}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" })
    : "—";

  const filterRow = (r) => {
    if (filter === "duty") return Boolean(r.duty) && !isLeaveRow(r);
    if (filter === "classes") return !r.duty && !isLeaveRow(r);
    if (filter === "leave") return isLeaveRow(r);
    return true;
  };

  function handlePrintMine() {
    const prev = globalThis.document.title;
    globalThis.document.title = isTeacher ? "Exam_Schedule_And_Duties" : "My_Exam_Date_Sheet";
    window.print();
    setTimeout(() => {
      globalThis.document.title = prev;
    }, 500);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Exam date sheets"
        context={query.data?.school}
        actions={
          (!isTeacher || view === "mine") && exams.length > 0 && (
            <Button variant="outline" onClick={handlePrintMine}>
              <Printer size={15} /> Print / Save PDF
            </Button>
          )
        }
      />

      {isTeacher && (
        <nav aria-label="Date sheet views" className="flex flex-wrap gap-2 border-b pb-3">
          <Button
            variant={view === "mine" ? "default" : "ghost"}
            aria-current={view === "mine" ? "page" : undefined}
            onClick={() => setView("mine")}
          >
            My schedule &amp; duties
          </Button>
          <Button
            variant={view === "all" ? "default" : "ghost"}
            aria-current={view === "all" ? "page" : undefined}
            onClick={() => setView("all")}
          >
            All classes (PDF)
          </Button>
        </nav>
      )}

      {isTeacher && view === "all" ? (
        <AllClassSheets token={token} session={session} embedded />
      ) : query.isError ? (
        <DataState kind="error" onRetry={query.refetch}>Could not load exams.</DataState>
      ) : query.isPending ? (
        <DataState kind="loading">Loading exams…</DataState>
      ) : !exams.length ? (
        <DataState>No date sheets published yet.</DataState>
      ) : (
        <>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <div className="flex items-center justify-between rounded-2xl bg-[#1769E8] p-4 text-white shadow-xs">
              <div>
                <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">
                  {isTeacher ? "Invigilation duties" : "Scheduled papers"}
                </p>
                <strong className="mt-1 block text-2xl font-extrabold tabular-nums">
                  {isTeacher ? totalDuties : totalPapers}
                </strong>
                <p className="text-xs text-white/80">
                  {exams.length} published {exams.length === 1 ? "exam" : "exams"}
                </p>
              </div>
              <span className="grid size-11 place-items-center rounded-xl bg-white/20 text-white">
                <ShieldCheck size={20} aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-[#08A66C] p-4 text-white shadow-xs">
              <div>
                <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">
                  {isTeacher ? "Total papers" : "Exam days"}
                </p>
                <strong className="mt-1 block text-2xl font-extrabold tabular-nums">{totalPapers}</strong>
                <p className="text-xs text-white/80">
                  {isTeacher ? `${totalPapers - totalDuties} class paper(s) · ${totalDuties} duty` : "Across published schedules"}
                </p>
              </div>
              <span className="grid size-11 place-items-center rounded-xl bg-white/20 text-white">
                <CalendarDays size={20} aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-[#F08A16] p-4 text-white shadow-xs">
              <div>
                <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Next upcoming</p>
                <strong className="mt-1 block text-2xl font-extrabold tabular-nums">{nextDateFormatted}</strong>
                <p className="text-xs font-medium text-white/85">
                  {nextDate ? daysUntilLabel(nextDate, todayIso) : "No upcoming dates"}
                </p>
              </div>
              <span className="grid size-11 place-items-center rounded-xl bg-white/20 text-white">
                <CalendarClock size={20} aria-hidden="true" />
              </span>
            </div>
          </div>

          {isTeacher && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: `All (${allRows.length})` },
                  { id: "duty", label: `Invigilation duties (${totalDuties})` },
                  { id: "classes", label: `My classes (${totalPapers - totalDuties})` },
                  { id: "leave", label: `Holidays (${totalLeaves})` },
                ].map((item) => (
                  <Button
                    key={item.id}
                    type="button"
                    size="sm"
                    variant={filter === item.id ? "default" : "outline"}
                    onClick={() => setFilter(item.id)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <span>Group by:</span>
                {[
                  { id: "date", label: "Date" },
                  { id: "class", label: "Class" },
                  { id: "type", label: "Type" },
                ].map((g) => (
                  <Button
                    key={g.id}
                    type="button"
                    size="sm"
                    variant={groupBy === g.id ? "secondary" : "ghost"}
                    onClick={() => setGroupBy(g.id)}
                  >
                    {g.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="exam-print space-y-4">
            {exams.map((exam) => {
              const deduped = deduplicateExamRows(exam.rows ?? []);
              const rows = isTeacher ? deduped.filter(filterRow) : deduped;
              const examDutyCount = deduped.filter((r) => r.duty && !isLeaveRow(r)).length;
              return (
                <Panel
                  key={exam.id}
                  title={exam.name}
                  description={query.data?.school}
                  action={
                    isTeacher && examDutyCount > 0 ? (
                      <StatusPill tone="success">
                        {examDutyCount} {examDutyCount === 1 ? "duty" : "duties"}
                      </StatusPill>
                    ) : null
                  }
                >
                  {exam.mySeat && (
                    <div className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-accent/40 px-3 py-2.5 text-sm">
                      <MapPin size={16} className="shrink-0 text-primary" aria-hidden="true" />
                      <span>
                        <strong>Your exam seat:</strong> {exam.mySeat.roomName} ({exam.mySeat.roomCode}) · Bench{" "}
                        {exam.mySeat.benchLabel} · Seat #{exam.mySeat.seatNumber}
                      </span>
                    </div>
                  )}
                  {rows.length ? (
                    isTeacher ? (
                      <GroupedPaperList rows={rows} groupBy={groupBy} todayIso={todayIso} />
                    ) : (
                      <div className="px-4 py-1"><PaperList rows={rows} /></div>
                    )
                  ) : (
                    <DataState>No entries match this filter.</DataState>
                  )}
                  {exam.notice && (
                    <div className="mx-4 mb-4 rounded-lg border border-border bg-muted/25 p-3 text-xs">
                      <p className="font-bold uppercase tracking-wide">Important Notice / Instructions</p>
                      <p className="mt-1 whitespace-pre-line">{exam.notice}</p>
                    </div>
                  )}
                </Panel>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function PrincipalExams({ token, session, data, school }) {
  const [tab, setTab] = useState("Exams");
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState("");
  const source = tab === "History" && past ? past : session.id;
  const exams = useQuery({ queryKey: ["exams", token, source], gcTime: 0, queryFn: ({ signal }) => getExams(token, source, signal) });
  const library = useQuery({ queryKey: ["exam-presets", token], gcTime: 0, queryFn: ({ signal }) => getPresets(token, signal) });
  const templates = library.data?.items.filter(p => p.kind === "template") ?? [];
  const schemes = library.data?.items.filter(p => p.kind === "scheme") ?? [];
  const list = exams.data?.exams ?? [];
  const open = next => { setNotice(""); setError(""); setEditor(next); window.scrollTo(0, 0); };
  const cancel = () => open(null);
  async function run(action, message, next = tab) {
    setBusy(true); setNotice(""); setError("");
    try {
      await action();
      await Promise.all([exams.refetch(), library.refetch()]);
      setTab(next); setEditor(null); setNotice(message);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); window.scrollTo(0, 0); }
  }
  const common = { token, data, session, editor, run, busy, cancel };
  const actionLabel = { Exams: "Create exam", Templates: "New template", "Annual planner": "New scheme" };
  return <div className="space-y-4 text-sm">
    <PageHeader title="Exams" context={session.name} actions={!editor && actionLabel[tab] &&
      <Button onClick={() => open({ kind: tab === "Exams" ? "exam" : tab === "Templates" ? "template" : "scheme" })}><Plus />{actionLabel[tab]}</Button>} />
    {!editor && <nav aria-label="Exam management" className="flex flex-wrap gap-2 border-b pb-3">
      {["Exams", "Templates", "Annual planner", "History"].map(name => <Button key={name} variant={name === tab ? "default" : "ghost"}
        aria-current={name === tab ? "page" : undefined} onClick={() => { cancel(); setTab(name); }}>{name}</Button>)}
    </nav>}
    {error && <DataState kind="error">{error}</DataState>}
    {notice && <p role="status" className="rounded-lg bg-success-surface p-3 text-success">{notice}</p>}
    {editor ? editor.kind === "twoTerms" ? <TwoTerms {...common} /> : editor.kind === "scheme" ? <SchemeForm {...common} templates={templates} scheme={editor.scheme} /> :
      editor.kind === "sheet" ? <DateSheet {...common} exam={editor.exam} schoolHolidays={exams.data?.schoolHolidays ?? []} back={cancel} /> :
        editor.kind === "seating" ? <SeatingPlan exam={editor.exam} token={token} back={cancel} /> :
          editor.kind === "print" ? <ExamPrint {...common} school={exams.data?.school || school} exam={editor.exam} cards={editor.cards} back={cancel} /> :
            <ExamForm {...common} /> :
      exams.isError || library.isError ? <DataState kind="error" onRetry={() => { exams.refetch(); library.refetch(); }}>Could not load exam plans.</DataState> :
        exams.isPending || library.isPending ? <DataState kind="loading">Loading exams…</DataState> :
          <>
            {tab === "Exams" && <>
              <div className="grid gap-3.5 sm:grid-cols-3">
                {[
                  [ClipboardList, "Exams", list.length, "bg-[#1769E8]", "Active session exams"],
                  [CalendarDays, "Published date sheets", list.filter(e => e.publishedSheet).length, "bg-[#08A66C]", "Visible to teachers & students"],
                  [LayoutTemplate, "Reusable templates", templates.length, "bg-[#0B1F49]", "Ready to schedule"],
                ].map(([Icon, label, count, bg, sub]) => (
                  <div key={label} className={`flex items-center justify-between gap-3 rounded-2xl p-4 text-white shadow-xs ${bg}`}>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">{label}</p>
                      <strong className="mt-1 block text-2xl font-extrabold tabular-nums">{count}</strong>
                      <p className="text-xs text-white/80">{sub}</p>
                    </div>
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 text-white">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                  </div>
                ))}
              </div>
              <Panel
                title="Plan the school year"
                description="Half-Yearly and Annual · 50% each · Automatic subject splits"
                action={
                  <Button
                    className="rounded-full border-0 bg-[#F08A16] px-4 font-bold text-white shadow-xs hover:bg-[#D96D00]"
                    onClick={() => open({ kind: "twoTerms" })}
                  >
                    Set up two terms
                  </Button>
                }
              />
              <Panel
                title="Start from a template"
                action={
                  <Button
                    className="rounded-full border-0 bg-[#1769E8] px-4 font-bold text-white shadow-xs hover:bg-[#0B1F49]"
                    onClick={() => open({ kind: "template" })}
                  >
                    <Plus size={15} /> New template
                  </Button>
                }
              >
                {templates.length ? (
                  <div className="flex flex-wrap gap-2.5 bg-[#F8FAFC] p-4">
                    {templates.map(t => (
                      <button
                        type="button"
                        key={t._id}
                        onClick={() => open({ kind: "exam", template: t })}
                        className="inline-flex items-center gap-2 rounded-full border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-bold text-[#1769E8] shadow-2xs transition-colors hover:border-[#1769E8] hover:bg-[#1769E8] hover:text-white"
                      >
                        <LayoutTemplate size={14} aria-hidden="true" />
                        {t.config.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <DataState>Save the classes, marking rules and exam options once, then reuse them each session.</DataState>
                )}
              </Panel>
            </>}
            {tab === "History" && <label className="flex items-center gap-2">Academic session<select className="rounded-lg border p-2" value={source} onChange={e => setPast(e.target.value)}>
              {data.sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            {["Exams", "History"].includes(tab) && <Panel title={tab === "History" ? "Exam history" : "Session exams"}>
              {!list.length && <DataState>No exams in this session.</DataState>}
              <div className="divide-y divide-[#F3F5FF]">{list.map(exam => {
                const dates = exam.publishedSheet?.map(r => r.date).sort() ?? [];
                const stage = !dates.length ? (exam.status === "released" ? "Completed" : "Unscheduled") :
                  dates.at(-1) < data.today ? "Completed" : dates[0] > data.today ? "Scheduled" : "Ongoing";
                return <article key={exam.id} className="flex flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-[#f4f9f9]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold text-[#1769E8]">{exam.title}</h3>
                      <StatusPill tone={dates.length ? "success" : "muted"}>{stage}</StatusPill>
                      {exam.seatingPublished && <StatusPill tone="success">Seating published</StatusPill>}
                      {exam.sheet && JSON.stringify(exam.sheet) !== JSON.stringify(exam.publishedSheet) && <StatusPill tone="warning">Schedule draft</StatusPill>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{exam.tasks.length} {exam.tasks.length === 1 ? "paper" : "papers"} · Result date {exam.resultDate ?? "unset"} · Marks entry {exam.isWindowOpen !== false && exam.status !== "released" ? "open" : "closed"}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {tab === "History" ? <Button variant="outline" onClick={() => open({ kind: "exam", prior: exam })}>Copy to {session.name}</Button> : <>
                      {exam.plan?.schedule && <Button size="sm" className="rounded-full border-0 bg-[#1769E8] px-3.5 font-semibold text-white hover:bg-[#0B1F49]" onClick={() => open({ kind: "sheet", exam })}>Date sheet</Button>}
                      <Button size="sm" className="rounded-full border-0 bg-[#0B1F49] px-3.5 font-semibold text-white hover:bg-[#163a52]" onClick={() => open({ kind: "seating", exam })}>Seating plan</Button>
                      {exam.status !== "released" && <Button size="sm" className="rounded-full border-0 bg-[#F08A16] px-3.5 font-semibold text-white hover:bg-[#D96D00]" disabled={busy} onClick={() => run(() =>
                        toggleAdminResultWindow(token, exam.id, exam.isWindowOpen === false), "Marks entry updated.")}>
                        {exam.isWindowOpen === false ? "Open" : "Close"} marks entry</Button>}
                    </>}
                    {exam.publishedSheet && <Button size="sm" variant="outline" className="rounded-full border-[#CBD5E1] font-semibold text-[#1769E8] hover:bg-[#EAF2FF]" onClick={() => open({ kind: "print", exam, cards: false })}>Print schedule</Button>}
                    {exam.plan?.cards && (!exam.plan.schedule || exam.publishedSheet) &&
                      <Button size="sm" variant="outline" className="rounded-full border-[#CBD5E1] font-semibold text-[#C97A00] hover:bg-[#fff6dc]" onClick={() => open({ kind: "print", exam, cards: true })}>Admit cards</Button>}
                  </div>
                </article>;
              })}</div>
            </Panel>}
            {tab === "Templates" && <Panel title="School templates">
              {!templates.length && <DataState>No templates yet. Create a template for a test you repeat.</DataState>}
              {templates.map(t => <div key={t._id} className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
                <div><strong>{t.config.name}</strong><p>{data.classes.filter(c => t.config.classIds.includes(c.id)).map(c => c.name).join(", ")}</p></div>
                <div className="flex gap-2"><Button variant="outline" onClick={() => open({ kind: "template", template: t })}>Edit</Button>
                  <Button onClick={() => {
                    const parentScheme = schemes.find(s => s.config?.items?.some(i => i.templateId === t._id));
                    open({ kind: "exam", template: t, scheme: parentScheme });
                  }}>Use template</Button></div>
              </div>)}
            </Panel>}
            {tab === "Annual planner" && <>
              <Panel title="Two-term system" description="Generate both templates and review suggested splits for each class."
                action={<Button onClick={() => open({ kind: "twoTerms" })}>Set up two terms</Button>} />
              {!schemes.length && <DataState>Choose two terms or create a custom scheme. Every exam in a new plan counts equally.</DataState>}
              {schemes.map(scheme => <Panel key={scheme._id} title={scheme.config.name} action={
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => open({ kind: "scheme", scheme })}>Edit scheme</Button>
                  <Button disabled={busy} onClick={() => run(async () => {
                    const res = await generateSchemeExams(token, scheme._id, { academicSessionId: session.id, isWindowOpen: true });
                    if (res.createdCount === 0) throw new Error("All term exams for this scheme already exist in this session.");
                  }, "Generated term examinations for this session.", "Exams")}>Generate all term exams</Button>
                </div>
              }>
                {scheme.config.items.map(item => {
                  const template = templates.find(t => t._id === item.templateId);
                  const alreadyCreated = list.some(e => e.plan?.schemeId === scheme._id && e.plan?.templateId === item.templateId);
                  return <div key={item.templateId} className="flex flex-wrap items-center gap-4 border-b p-4">
                    <span className="w-24">{monthName(item.month)}</span>
                    <strong>{template?.config.name}</strong><span>{percent(item.weight)}</span>
                    {alreadyCreated ? (
                      <StatusPill className="ml-auto" tone="success">Created</StatusPill>
                    ) : (
                      <Button className="ml-auto" variant="outline" disabled={!template} onClick={() => open({ kind: "exam", template, scheme })}>Create exam</Button>
                    )}
                  </div>;
                })}
              </Panel>)}
            </>}
          </>}
  </div>;
}

export default function ExamsPage(props) {
  if (props.role === "student") return <Published {...props} />;
  if (props.role === "staff") return <AllClassSheets {...props} />;
  if (!props.session) return <DataState>Select an academic session to see exams.</DataState>;
  if (props.role === "teacher") {
    return (
      <TeacherExamsView
        key={props.session.id}
        token={props.token}
        session={props.session}
        renderAllClasses={() => <AllClassSheets token={props.token} session={props.session} embedded />}
      />
    );
  }
  return props.role === "principal" ? <PrincipalExams key={props.session.id} {...props} /> : <Published {...props} />;
}
