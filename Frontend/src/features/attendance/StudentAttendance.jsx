import { useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, FileCheck2, Minus, RefreshCw, X } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

const marks = {
  present: { label: "Present", icon: Check, tone: "success", style: "bg-success-surface text-success" },
  absent: { label: "Absent", icon: X, tone: "error", style: "bg-error-surface text-destructive" },
  late: { label: "Late", icon: Clock3, tone: "warning", style: "bg-warning-surface text-warning" },
  excused: { label: "Excused", icon: FileCheck2, tone: "info", style: "bg-info-surface text-info" },
};
const unmarked = { label: "Unmarked", icon: Minus, tone: "muted", style: "bg-muted text-muted-foreground" };

function labelFor(value) {
  const monthly = value.length === 7;
  return new Date(monthly ? value + "-01" : value).toLocaleDateString("en-GB", {
    timeZone: "UTC", year: "numeric", month: "long",
    ...(!monthly && { day: "numeric", weekday: "short" }),
  });
}

function MonthGrid({ month, records, today, onDay }) {
  const first = new Date(month + "-01");
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return (
    <Panel title={labelFor(month)} description={records.length ? "Select a date to see its records." : undefined}>
      {!records.length && (
        <div className="flex items-center gap-3 border-b border-border bg-accent px-4 py-3 text-sm text-accent-foreground" role="status">
          <CalendarDays size={18} className="shrink-0" aria-hidden="true" />
          No attendance recorded this month.
        </div>
      )}
      <div className="grid grid-cols-7 gap-1 p-2 sm:gap-2 sm:p-4">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day =>
          <span key={day} className="py-1 text-center text-xs font-semibold text-muted-foreground">{day}</span>)}
        {Array.from({ length: days }, (_, index) => {
          const date = month + "-" + String(index + 1).padStart(2, "0");
          const rows = records.filter(row => row.date === date);
          const mark = rows.length === 1 ? marks[rows[0].status] ?? unmarked : null;
          const detail = mark?.label ?? (rows.length ? rows.length + " records" : "No record");
          return (
            <button key={date} type="button" disabled={date > today} onClick={() => onDay(date)}
              aria-label={labelFor(date) + ", " + detail} aria-current={date === today ? "date" : undefined}
              style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
              className={`flex min-h-11 flex-col items-center justify-center rounded-lg text-sm font-semibold tabular-nums enabled:hover:bg-accent enabled:hover:text-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-45 ${mark?.style ?? "text-muted-foreground"} ${date === today ? "ring-2 ring-primary bg-accent text-primary" : ""}`}>
              {index + 1}
              {mark ? <mark.icon size={14} aria-hidden="true" /> : rows.length > 1 && <span className="text-xs">×{rows.length}</span>}
            </button>
          );
        })}
      </div>
      {records.length > 0 && <p className="px-4 pb-4 text-xs text-muted-foreground">Dates without a symbol have no attendance record.</p>}
    </Panel>
  );
}

function AttendanceRecords({ records, monthly, value, today, onDay }) {
  const [filter, setFilter] = useState("");
  const categories = { ...marks };
  if (records.some(row => !marks[row.status])) categories.unmarked = unmarked;
  const matches = (row, id) => (marks[row.status] ? row.status : "unmarked") === id;
  const visible = filter ? records.filter(row => matches(row, filter)) : records;
  const multiple = new Set(records.map(row => row.studentId)).size > 1;
  if (monthly && !records.length) {
    return <MonthGrid month={value} records={records} today={today} onDay={onDay} />;
  }
  return (
    <>
      {monthly && records.length > 0 && !multiple && (
        <div className="grid grid-cols-2 gap-2 lg:flex" role="group" aria-label="Filter attendance history">
          {[["", { label: "All records", icon: CalendarDays }], ...Object.entries(categories)].map(([id, category]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
              className={`flex min-h-16 items-center gap-2 rounded-xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-ring lg:flex-1 ${!id ? "col-span-2 border-rail bg-rail text-rail-foreground" : "border-border bg-card hover:bg-muted"} ${filter === id ? "ring-2 ring-primary ring-offset-1" : ""}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${category.style ?? "bg-rail-active text-lime"}`}>
                <category.icon size={17} aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold">{category.label}
                <strong className="block text-2xl leading-7 tabular-nums">{id ? records.filter(row => matches(row, id)).length : records.length}</strong>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className={monthly ? "grid items-start gap-4 @min-[50rem]:grid-cols-[1.1fr_1fr]" : ""}>
        {monthly && <MonthGrid month={value} today={today} records={records} onDay={onDay} />}
        <Panel title={monthly ? "Attendance history" : labelFor(value)}
          description={filter ? categories[filter]?.label : monthly ? "Newest first" : undefined}
          action={filter && <Button variant="ghost" onClick={() => setFilter("")}>Clear filter</Button>}>
          {!visible.length ? <DataState>{filter ? "No matching records." : monthly ? "No attendance recorded for " + labelFor(value) + "." : "No attendance recorded for this day."}</DataState> :
            <ul className="max-h-[30rem] divide-y divide-border overflow-y-auto">
              {visible.map((row, index) => {
                const mark = marks[row.status] ?? unmarked;
                return (
                  <li key={row.studentId + row.date + index} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      {(multiple || monthly) && <p className="font-semibold">{multiple ? row.displayName : labelFor(row.date)}</p>}
                      <p className="text-sm text-muted-foreground">{[multiple && monthly && labelFor(row.date), row.class, row.section && "Section " + row.section].filter(Boolean).join(" · ")}</p>
                    </div>
                    <StatusPill tone={mark.tone}>{mark.label}</StatusPill>
                  </li>
                );
              })}
            </ul>}
        </Panel>
      </div>
    </>
  );
}

export function StudentAttendance({ today, period, value, valid, onPeriod, onChange, onDay, records, loading, error, refresh }) {
  const monthly = period === "month";
  const current = monthly ? today.slice(0, 7) : today;
  function step(direction) {
    const target = new Date(monthly ? value + "-01" : value);
    if (monthly) target.setUTCMonth(target.getUTCMonth() + direction);
    else target.setUTCDate(target.getUTCDate() + direction);
    onChange(target.toISOString().slice(0, current.length));
  }
  return (
    <div className="@container mx-auto w-full min-w-0 max-w-6xl space-y-4">
      <PageHeader title="My attendance" actions={
        <Button variant="outline" onClick={refresh} disabled={!value || loading} className="min-h-11 sm:min-h-9">
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </Button>
      } />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid w-full grid-cols-2 rounded-lg border border-border bg-muted p-1 @min-[36rem]:w-auto" role="group" aria-label="Attendance view">
          {["month", "date"].map(id => (
            <button key={id} type="button" onClick={() => onPeriod(id)} aria-pressed={period === id}
              className={`min-h-11 rounded-md px-4 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 ${period === id ? "bg-primary text-primary-foreground" : "hover:bg-card"}`}>
              {id === "month" ? "Monthly" : "Daily"}
            </button>
          ))}
        </div>
        <div className="flex w-full min-w-0 items-center gap-2 @min-[36rem]:w-auto">
          <Button variant="outline" className="size-11" disabled={!valid} aria-label={monthly ? "Previous month" : "Previous day"} onClick={() => step(-1)}><ChevronLeft /></Button>
          <input type={period} aria-label={monthly ? "Month" : "Date"} value={value} max={current}
            onChange={event => onChange(event.target.value)}
            className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-2 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring sm:w-48" />
          <Button variant="outline" className="size-11" disabled={!valid || value >= current} aria-label={monthly ? "Next month" : "Next day"} onClick={() => step(1)}><ChevronRight /></Button>
        </div>
      </div>
      {!valid ? <DataState>Choose a current or past {period} to see attendance.</DataState>
        : loading ? <DataState kind="loading">Loading attendance…</DataState>
          : error ? <DataState kind="error" onRetry={refresh}>{error}</DataState>
            : <AttendanceRecords key={value} records={records} monthly={monthly} value={value} today={today} onDay={onDay} />}
    </div>
  );
}
