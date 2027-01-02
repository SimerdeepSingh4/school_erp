import { useMemo, useState } from "react";
import {
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  List,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

const KINDS = [
  { id: "holiday", label: "Holidays", singleLabel: "Holiday", tone: "success", dot: "#08A66C", chip: "bg-[#D1FAE5] text-[#065F46] border-[#6EE7B7]", activeBtn: "bg-[#08A66C] border-[#08A66C] text-white", inactiveBtn: "bg-[#E6F7F0] border-[#BCEAD6] text-[#065F46] hover:bg-[#D1FAE5]" },
  { id: "exam", label: "Exams", singleLabel: "Exam", tone: "accent", dot: "#873BE8", chip: "bg-[#EDE9FE] text-[#5B21B6] border-[#C4B5FD]", activeBtn: "bg-[#873BE8] border-[#873BE8] text-white", inactiveBtn: "bg-[#F3EBFE] border-[#DFC9FA] text-[#5B21B6] hover:bg-[#EDE9FE]" },
  { id: "ptm", label: "PTMs", singleLabel: "PTM", tone: "info", dot: "#1769E8", chip: "bg-[#DBEAFE] text-[#1E40AF] border-[#93C5FD]", activeBtn: "bg-[#1769E8] border-[#1769E8] text-white", inactiveBtn: "bg-[#EAF2FF] border-[#C9DFFE] text-[#1769E8] hover:bg-[#DBEAFE]" },
  { id: "event", label: "School Events", singleLabel: "Event", tone: "warning", dot: "#F08A16", chip: "bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]", activeBtn: "bg-[#F08A16] border-[#F08A16] text-white", inactiveBtn: "bg-[#FFF6E0] border-[#F8DF9C] text-[#92400E] hover:bg-[#FEF3C7]" },
  { id: "activity", label: "Activities", singleLabel: "Activity", tone: "success", dot: "#08A66C", chip: "bg-[#D1FAE5] text-[#065F46] border-[#6EE7B7]", activeBtn: "bg-[#08A66C] border-[#08A66C] text-white", inactiveBtn: "bg-[#E6F7F0] border-[#BCEAD6] text-[#065F46] hover:bg-[#D1FAE5]" },
  { id: "notice", label: "Notices", singleLabel: "Notice", tone: "error", dot: "#E5484D", chip: "bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]", activeBtn: "bg-[#E5484D] border-[#E5484D] text-white", inactiveBtn: "bg-[#FDECEC] border-[#F8C6C8] text-[#991B1B] hover:bg-[#FEE2E2]" },
  { id: "period", label: "Schedule", singleLabel: "Schedule", tone: "muted", dot: "#64748B", chip: "bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]", activeBtn: "bg-[#0B1F49] border-[#0B1F49] text-white", inactiveBtn: "bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]" },
];
const KIND_MAP = Object.fromEntries(KINDS.map((k) => [k.id, k]));

const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const shiftMonth = (monthStr, delta) => {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

const formatDateLong = (iso) => {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
};

const eventCoversDate = (event, dateIso) => {
  const end = event.endDate || event.eventDate;
  return event.eventDate <= dateIso && dateIso <= end;
};

const formatDateRange = (event) =>
  event.endDate && event.endDate !== event.eventDate
    ? `${formatDateLong(event.eventDate)} – ${formatDateLong(event.endDate)}`
    : formatDateLong(event.eventDate);

const groupByMonth = (events) => {
  const map = new Map();
  for (const ev of events) {
    const key = (ev.eventDate || "").slice(0, 7) || "other";
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(ev);
  }
  return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
};

const monthTitle = (monthStr) => {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return "Other";
  const d = new Date(`${monthStr}-01T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
};

function EventForm({ initial, defaultDate, busy, onSave, onCancel }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [kind, setKind] = useState(initial?.kind ?? "holiday");
  const [date, setDate] = useState(initial?.eventDate ?? defaultDate ?? todayIso());
  const [endDate, setEndDate] = useState(initial?.endDate ?? "");
  const [startsAt, setStartsAt] = useState(initial?.startsAt ?? "");
  const [endsAt, setEndsAt] = useState(initial?.endsAt ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [visibleToStudents, setVisibleToStudents] = useState(initial ? initial.visibleToStudents !== false : true);
  const [err, setErr] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim()) {
      setErr("Event title is required.");
      return;
    }
    if (endDate && endDate < date) {
      setErr("End date must be on or after the start date.");
      return;
    }
    setErr("");
    const failure = await onSave({
      title: title.trim(),
      kind,
      date,
      endDate: endDate || null,
      startsAt: startsAt || null,
      endsAt: endsAt || null,
      description: description.trim(),
      visibleToStudents,
    });
    if (failure) setErr(failure);
  }

  return (
    <Panel
      title={initial ? "Edit calendar event" : "Add calendar event"}
      description="Holidays, exams, PTMs, school events, and optional staff-only meetings."
      action={<Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>}
    >
      <form onSubmit={handleSubmit} className="space-y-4 p-4">
        {err && <DataState kind="error">{err}</DataState>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-xs font-semibold sm:col-span-2">
            Event title
            <input
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Independence Day / Annual Sports Day"
              className="h-9 rounded-md border bg-background px-3 text-sm font-normal"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold">
            Category
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
            >
              {KINDS.filter((k) => k.id !== "period").map((k) => (
                <option key={k.id} value={k.id}>{k.label}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold">
            Start date
            <input
              required
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold">
            End date (multi-day optional)
            <input
              type="date"
              min={date}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold">
            Start time (optional)
            <input
              type="time"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold">
            End time (optional)
            <input
              type="time"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
            />
          </label>
          <label className="flex items-center gap-2 self-end rounded-md border bg-muted/40 px-3 py-2 text-xs font-semibold">
            <input
              type="checkbox"
              checked={visibleToStudents}
              onChange={(e) => setVisibleToStudents(e.target.checked)}
            />
            Visible to students &amp; parents
          </label>
        </div>
        <label className="grid gap-1 text-xs font-semibold">
          Description / note (optional)
          <textarea
            rows={2}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional instructions, dress code, timing details, or circular notes…"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm font-normal"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : initial ? "Save changes" : "Add to calendar"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

export function SchoolCalendarView({
  events = [],
  canManage = false,
  busy = false,
  onCreate,
  onUpdate,
  onDelete,
  onToggleHoliday,
  headerActions,
  title = "School calendar",
  description = "Holidays, exams, PTMs, events, and important notices.",
}) {
  const today = useMemo(() => todayIso(), []);
  const [view, setView] = useState("month"); // "month" | "list"
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(today);
  const [filterKind, setFilterKind] = useState("all");
  const [formState, setFormState] = useState(null); // null | { mode: "create", date } | { mode: "edit", event }

  const filtered = useMemo(
    () => (filterKind === "all" ? events : events.filter((e) => e.kind === filterKind)),
    [events, filterKind],
  );

  const holidayCount = events.filter((e) => e.kind === "holiday").length;
  const examPtmCount = events.filter((e) => e.kind === "exam" || e.kind === "ptm").length;
  const upcomingNext = useMemo(
    () => [...filtered]
      .filter((e) => (e.endDate || e.eventDate) >= today)
      .sort((left, right) => left.eventDate.localeCompare(right.eventDate))[0] || null,
    [filtered, today],
  );
  const upcomingIsToday = upcomingNext ? eventCoversDate(upcomingNext, today) : false;

  // Build month grid cells (Monday-start)
  const calendarCells = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const startOffset = (first.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const cells = [];
    for (let i = 0; i < startOffset; i += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
      cells.push({
        iso,
        day,
        isSunday: dow === 0,
        isToday: iso === today,
        dayEvents: filtered.filter((ev) => eventCoversDate(ev, iso)),
      });
    }
    return cells;
  }, [month, filtered, today]);

  const selectedDayEvents = useMemo(
    () => filtered.filter((ev) => eventCoversDate(ev, selectedDate)),
    [filtered, selectedDate],
  );
  const selectedHoliday = events.find((event) => event.kind === "holiday" && eventCoversDate(event, selectedDate));

  const monthGroups = useMemo(() => groupByMonth(filtered), [filtered]);

  function handlePrint() {
    const prev = globalThis.document.title;
    globalThis.document.title = `School_Calendar_${month}`;
    window.print();
    setTimeout(() => {
      globalThis.document.title = prev;
    }, 500);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setFilterKind("holiday")}
          className="group relative flex items-center justify-between overflow-hidden rounded-2xl bg-[#1769E8] p-5 text-left text-white shadow-[0_8px_20px_rgba(23,105,232,0.22)] transition-transform duration-150 hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-3.5">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/20">
              <CalendarDays size={24} aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold text-white/90">Total Holidays</p>
              <strong className="mt-0.5 block text-3xl leading-none font-extrabold tabular-nums">{holidayCount}</strong>
              <p className="mt-1 text-[11px] text-white/85">Scheduled breaks &amp; closures</p>
            </div>
          </div>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/20 transition-transform group-hover:translate-x-0.5">
            <ChevronRight size={17} aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterKind("exam")}
          className="group relative flex items-center justify-between overflow-hidden rounded-2xl bg-[#873BE8] p-5 text-left text-white shadow-[0_8px_20px_rgba(135,59,232,0.22)] transition-transform duration-150 hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-3.5">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/20">
              <CalendarClock size={24} aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold text-white/90">Exams &amp; PTMs</p>
              <strong className="mt-0.5 block text-3xl leading-none font-extrabold tabular-nums">{examPtmCount}</strong>
              <p className="mt-1 text-[11px] text-white/85">{events.length} total calendar entries</p>
            </div>
          </div>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/20 transition-transform group-hover:translate-x-0.5">
            <ChevronRight size={17} aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (upcomingNext) {
              setMonth(upcomingNext.eventDate.slice(0, 7));
              setSelectedDate(upcomingIsToday ? today : upcomingNext.eventDate);
            }
          }}
          className="group relative flex items-center justify-between overflow-hidden rounded-2xl bg-[#08A66C] p-5 text-left text-white shadow-[0_8px_20px_rgba(8,166,108,0.22)] transition-transform duration-150 hover:-translate-y-0.5"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/20">
              <Clock size={24} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white/90">{upcomingIsToday ? "Today's Event" : "Next Upcoming"}</p>
              <p className="mt-0.5 truncate text-lg leading-tight font-extrabold">{upcomingNext ? upcomingNext.title : "None upcoming"}</p>
              <p className="mt-1 text-[11px] text-white/85">
                {upcomingNext ? (upcomingIsToday ? formatDateLong(today) : formatDateLong(upcomingNext.eventDate)) : "No events scheduled ahead"}
              </p>
            </div>
          </div>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/20 transition-transform group-hover:translate-x-0.5">
            <ChevronRight size={17} aria-hidden="true" />
          </span>
        </button>
      </div>

      {canManage && formState && (
        <EventForm
          initial={formState.mode === "edit" ? formState.event : null}
          defaultDate={formState.date || selectedDate}
          busy={busy}
          onCancel={() => setFormState(null)}
          onSave={async (payload) => {
            const err =
              formState.mode === "edit"
                ? await onUpdate(formState.event.id, payload)
                : await onCreate(payload);
            if (!err) setFormState(null);
            return err;
          }}
        />
      )}

      <Panel
        title={title}
        description={description}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border p-0.5">
              <Button type="button" size="sm" variant={view === "month" ? "default" : "ghost"} onClick={() => setView("month")}>
                <CalendarDays size={14} /> Month
              </Button>
              <Button type="button" size="sm" variant={view === "list" ? "default" : "ghost"} onClick={() => setView("list")}>
                <List size={14} /> List
              </Button>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={handlePrint}>
              <Printer size={14} /> Print
            </Button>
            {headerActions}
            {canManage && (
              <Button type="button" size="sm" onClick={() => setFormState({ mode: "create", date: selectedDate })}>
                <Plus size={14} /> Add event
              </Button>
            )}
          </div>
        }
      >
        <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
          <button
            type="button"
            onClick={() => setFilterKind("all")}
            className={`inline-flex h-8 cursor-pointer items-center rounded-full border px-3.5 text-xs font-bold transition-all ${
              filterKind === "all"
                ? "border-[#1769E8] bg-[#1769E8] text-white shadow-2xs"
                : "border-[#C9DFFE] bg-[#EAF2FF] text-[#1769E8] hover:bg-[#DBEAFE]"
            }`}
          >
            All ({events.length})
          </button>
          {KINDS.filter((k) => k.id !== "period").map((k) => {
            const cnt = events.filter((e) => e.kind === k.id).length;
            if (!cnt && filterKind !== k.id) return null;
            const active = filterKind === k.id;
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => setFilterKind(k.id)}
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition-all ${
                  active ? `${k.activeBtn} shadow-2xs` : k.inactiveBtn
                }`}
              >
                <span className="size-1.5 rounded-full" style={{ backgroundColor: active ? "#ffffff" : k.dot }} aria-hidden="true" />
                {k.label} ({cnt})
              </button>
            );
          })}
        </div>

        {view === "month" ? (
          <div className="grid gap-4 p-4 lg:grid-cols-[1.55fr_1fr]">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Previous month">
                  <ChevronLeft size={16} />
                </Button>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold">{monthTitle(month)}</h3>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setMonth(today.slice(0, 7));
                      setSelectedDate(today);
                    }}
                  >
                    Today
                  </Button>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => setMonth((m) => shiftMonth(m, 1))} aria-label="Next month">
                  <ChevronRight size={16} />
                </Button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <div key={d} className={d === "Sun" ? "text-destructive/80" : ""}>{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} className="min-h-18 rounded-lg bg-muted/20" />;
                  const isSelected = cell.iso === selectedDate;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setSelectedDate(cell.iso)}
                      className={`flex min-h-18 flex-col items-start gap-1 rounded-lg border p-1.5 text-left transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-ring ${
                        isSelected
                          ? "border-primary bg-accent/35 ring-1 ring-primary"
                          : cell.isToday
                            ? "border-primary/60 bg-card"
                            : cell.isSunday
                              ? "border-border bg-muted/35"
                              : "border-border bg-card"
                      }`}
                    >
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          cell.isToday
                            ? "rounded-full bg-primary px-1.5 py-0.5 text-primary-foreground"
                            : cell.isSunday
                              ? "text-destructive/80"
                              : ""
                        }`}
                      >
                        {cell.day}
                      </span>
                      <div className="flex w-full flex-col gap-0.5 overflow-hidden">
                        {cell.dayEvents.slice(0, 2).map((ev) => {
                          const meta = KIND_MAP[ev.kind] || KIND_MAP.event;
                          return (
                            <span
                              key={ev.id}
                              className={`truncate rounded border px-1 py-0.5 text-[10px] font-semibold leading-none ${meta.chip}`}
                            >
                              {ev.title}
                            </span>
                          );
                        })}
                        {cell.dayEvents.length > 2 && (
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            +{cell.dayEvents.length - 2} more
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <aside className="flex flex-col rounded-2xl border border-[#E2E8F0] border-t-4 border-t-[#1769E8] bg-[#F8FAFC] p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-[#1769E8] uppercase">Selected date</p>
                  <h3 className="text-base font-extrabold text-[#0B1F49]">{formatDateLong(selectedDate)}</h3>
                </div>
                {canManage && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      size="xs"
                      className={selectedHoliday
                        ? "rounded-full bg-[#08A66C] px-3 text-white hover:bg-[#068A59]"
                        : "rounded-full bg-[#1769E8] px-3 text-white hover:bg-[#1255C2]"}
                      disabled={busy}
                      onClick={() => onToggleHoliday?.(selectedDate, !selectedHoliday)}
                    >
                      {selectedHoliday ? "Mark working day" : "Mark holiday"}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      className="rounded-full bg-[#873BE8] px-3 text-white hover:bg-[#6E27CA]"
                      onClick={() => setFormState({ mode: "create", date: selectedDate })}
                    >
                      <Plus size={12} /> Add event
                    </Button>
                  </div>
                )}
              </div>

              {!selectedDayEvents.length ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
                  <span className="grid size-12 place-items-center rounded-2xl bg-[#EAF2FF] text-[#1769E8]">
                    <CalendarDays size={24} aria-hidden="true" />
                  </span>
                  <p className="text-sm font-bold text-[#0B1F49]">No events scheduled!</p>
                  <p className="text-xs text-[#64748B]">Select another day or add a new event.</p>
                </div>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {selectedDayEvents.map((ev) => {
                    const meta = KIND_MAP[ev.kind] || KIND_MAP.event;
                    return (
                      <li key={ev.id} className="space-y-1.5 rounded-xl border border-[#E2E8F0] bg-white p-3 text-sm shadow-2xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <strong className="font-bold text-[#0B1F49]">{ev.title}</strong>
                          <StatusPill tone={meta.tone}>{meta.singleLabel || meta.label}</StatusPill>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {formatDateRange(ev)}
                          {ev.startsAt && (
                            <span className="ml-2 inline-flex items-center gap-1">
                              <Clock size={11} aria-hidden="true" />
                              {ev.startsAt}{ev.endsAt ? `–${ev.endsAt}` : ""}
                            </span>
                          )}
                        </p>
                        {ev.description && <p className="text-xs text-foreground/85">{ev.description}</p>}
                        {ev.readOnly ? (
                          <div className="pt-1">
                            <StatusPill tone="muted">From Date Sheet</StatusPill>
                          </div>
                        ) : canManage && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {ev.visibleToStudents === false && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                                <EyeOff size={12} /> Staff only
                              </span>
                            )}
                            <Button
                              type="button"
                              size="xs"
                              className="rounded-full bg-[#1769E8] px-3 text-white hover:bg-[#1255C2]"
                              onClick={() => setFormState({ mode: "edit", event: ev })}
                            >
                              <Pencil size={12} /> Edit
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              disabled={busy}
                              className="rounded-full bg-[#E5484D] px-3 text-white hover:bg-[#C8373C]"
                              onClick={() => onDelete(ev.id)}
                            >
                              <Trash2 size={12} /> Delete
                            </Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </aside>
          </div>
        ) : !monthGroups.length ? (
          <DataState>No calendar events match this filter yet.</DataState>
        ) : (
          <div className="space-y-4 p-4">
            {monthGroups.map(([monthKey, items]) => (
              <section key={monthKey} className="overflow-hidden rounded-lg border border-border">
                <header className="flex items-center justify-between border-b bg-muted/50 px-3 py-2">
                  <h3 className="text-sm font-bold">{monthTitle(monthKey)}</h3>
                  <span className="text-xs font-medium text-muted-foreground">
                    {items.length} {items.length === 1 ? "event" : "events"}
                  </span>
                </header>
                <ul className="divide-y divide-border">
                  {items.map((ev) => {
                    const meta = KIND_MAP[ev.kind] || KIND_MAP.event;
                    return (
                      <li key={ev.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-sm">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong>{ev.title}</strong>
                            <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                            {canManage && ev.visibleToStudents === false && (
                              <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                <EyeOff size={11} /> Staff only
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {formatDateRange(ev)}
                            {ev.startsAt ? ` · ${ev.startsAt}${ev.endsAt ? `–${ev.endsAt}` : ""}` : ""}
                          </p>
                          {ev.description && <p className="text-xs text-foreground/85">{ev.description}</p>}
                        </div>
                        {ev.readOnly ? (
                          <StatusPill tone="muted">From Date Sheet</StatusPill>
                        ) : canManage && (
                          <div className="flex shrink-0 gap-1">
                            <Button type="button" size="xs" variant="outline" onClick={() => setFormState({ mode: "edit", event: ev })}>
                              <Pencil size={12} /> Edit
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              disabled={busy}
                              className="text-destructive hover:text-destructive"
                              onClick={() => onDelete(ev.id)}
                            >
                              <Trash2 size={12} />
                            </Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
