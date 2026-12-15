import { useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { cn } from "@/lib/utils.js";
import { getOverviewData, schoolDateLabel } from "../overviewData.js";

const feeColumns = [{ label: "Receipt" }, { label: "Student" }, { label: "Method" }, { label: "Amount", numeric: true }];

function SummaryPanel({ title, value, status, footer, prominent }) {
  return (
    <section className={cn("flex min-h-32 min-w-0 flex-col rounded-xl border p-5 shadow-[0_1px_2px_rgba(25,39,34,0.05)]", prominent ? "border-rail bg-rail text-rail-foreground" : "border-border bg-card")}>
      <div className="flex items-start justify-between gap-2">
        <h2 className={cn("text-xs font-semibold tracking-wide uppercase", prominent ? "text-lime" : "text-muted-foreground")}>{title}</h2>
        <span className={cn("text-xs whitespace-nowrap", prominent ? "text-lime" : "text-primary")}>{status}</span>
      </div>
      <p className="my-2 text-3xl/9 font-bold tracking-tight tabular-nums">{value}</p>
      <p className={cn("mt-auto flex items-center gap-2 text-sm", prominent ? "text-rail-foreground" : "text-muted-foreground")}>{footer}</p>
    </section>
  );
}

function QueueSummary({ actions, onNavigate }) {
  return (
    <section className="min-h-32 rounded-xl border border-border bg-warm p-5 shadow-[0_1px_2px_rgba(25,39,34,0.05)] sm:col-span-2 xl:col-span-1">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-wide uppercase">Pending actions</h2>
        <Button variant="ghost" size="xs" onClick={() => onNavigate({ page: "operations" })}>Open queue <ArrowRight aria-hidden="true" /></Button>
      </div>
      {actions.length ? <ul className="space-y-1">
        {actions.slice(0, 4).map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => onNavigate(item.destination)} className="flex min-h-7 w-full items-center justify-between gap-2 rounded text-left text-sm hover:text-primary focus-visible:outline-2 focus-visible:outline-ring">
              <span>{item.title}</span><ArrowRight size={14} className="shrink-0 text-primary" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul> : <p className="mt-4 text-sm text-muted-foreground">No pending setup actions.</p>}
    </section>
  );
}

function ActionQueue({ actions, onNavigate }) {
  const [filter, setFilter] = useState("all");
  const filtered = filter === "all" ? actions : actions.filter(({ id }) => filter === "staff" ? id === "staff" || id === "assignments" : id === "sessions" || id === "classes" || id === "sections");
  return (
    <section aria-labelledby="action-queue-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="action-queue-heading" className="text-lg font-bold">Action queue</h2>
        {!!actions.length && <span className="rounded-md bg-rail px-2 py-0.5 text-xs font-semibold text-rail-foreground">{actions.length} open</span>}
      </div>
      <div role="group" aria-label="Filter action queue" className="my-3 flex flex-wrap gap-1">
        {[{ id: "all", label: "All" }, { id: "academic", label: "Academic setup" }, { id: "staff", label: "Staff" }].map(({ id, label }) => (
          <Button key={id} size="sm" variant={filter === id ? "outline" : "ghost"} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</Button>
        ))}
      </div>
      {filtered.length ? <ul className="space-y-2">
        {filtered.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-[0_1px_2px_rgba(25,39,34,0.04)] transition-colors hover:border-primary/30">
            <div className="min-w-0"><p className="font-semibold">{item.title}</p><p className="text-sm text-muted-foreground">{item.detail}</p></div>
            <Button size="sm" variant="outline" onClick={() => onNavigate(item.destination)}>{item.action}</Button>
          </li>
        ))}
      </ul> : <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">No pending setup actions in this view.</p>}
    </section>
  );
}

function ScheduleTimeline({ schoolDate }) {
  return (
    <Panel title="School-day timeline" action={<time dateTime={schoolDate} className="text-xs font-semibold text-primary">{schoolDateLabel(schoolDate)}</time>}>
      <div className="flex min-h-14 items-center gap-3 px-4 py-4 text-sm text-muted-foreground">
        <CalendarDays size={17} aria-hidden="true" /> Timetable data unavailable.
      </div>
    </Panel>
  );
}

export function FeeCollections() {
  return (
    <Panel title="Recent fee collections">
      <WorkspaceTable caption="Recent fee collections" columns={feeColumns} empty="Fee collection data unavailable." />
    </Panel>
  );
}

function UpcomingEvents({ events }) {
  return (
    <Panel title="School notices & events">
      {events.length ? (
        <ul className="divide-y divide-border px-4">
          {events.map((event) => (
            <li key={`${event.title}-${event.date}`} className="flex items-center gap-3 py-3">
              <time dateTime={event.date} className="w-8 shrink-0 text-center text-2xl/6 font-bold tabular-nums text-rail">{event.day}</time>
              <div><p className="text-sm font-semibold">{event.title}</p><p className="text-xs text-muted-foreground">{event.month} · Academic session</p></div>
            </li>
          ))}
        </ul>
      ) : <DataState>No upcoming academic session dates.</DataState>}
    </Panel>
  );
}

export function AdminOverview({ data, schoolName, session, operations, onNavigate }) {
  const { today, staff, sections, actions, events } = getOverviewData(data, session);
  const summaries = <>
    <SummaryPanel title="Monthly fee collections" value="₹ —" prominent footer="Fee data unavailable." />
    <SummaryPanel title="Attendance today" value="—" status={`${staff.length} active staff`} footer="Attendance data unavailable." />
  </>;
  const header = <PageHeader title={operations ? "School operations" : "School overview"} context={[
    schoolName, schoolDateLabel(today), session?.name, session ? `${sections.length} sections` : "",
  ].filter(Boolean).join(" · ")} actions={<>
    {operations && <Button variant="outline" onClick={() => onNavigate({ page: "overview" })}>School overview</Button>}
    <Button onClick={() => onNavigate({ page: "setup", tab: session ? "classes" : "sessions" })}>School setup</Button>
  </>} />;

  return (
    <div className="space-y-4">
      {header}
      {operations ? (
        <WorkspaceColumns label="Action queue and upcoming events" detail={<><ActionQueue actions={actions} onNavigate={onNavigate} /><UpcomingEvents events={events} /></>}>
          <div className="grid gap-3 sm:grid-cols-2">{summaries}</div>
          <ScheduleTimeline schoolDate={today} />
          <FeeCollections />
        </WorkspaceColumns>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
            {summaries}<QueueSummary actions={actions} onNavigate={onNavigate} />
          </div>
          <ScheduleTimeline schoolDate={today} />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"><FeeCollections /><UpcomingEvents events={events} /></div>
        </>
      )}
    </div>
  );
}
