import { BookOpen, CalendarDays, ClipboardCheck, UsersRound } from "lucide-react";
import { useRecords } from "@/features/students/records.js";
import { TeacherRoster } from "./TeacherRoster.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";

export function TeacherClassesPage({ token, assignments, staffLinked, session, onOpenAttendance, onOpenTimetable }) {
  const calendar = useRecords(session && `/api/v1/academics/calendar?sessionId=${encodeURIComponent(session.id)}`, token);
  const sections = new Map();
  for (const assignment of assignments) {
    if (assignment.academicSessionId !== session?.id) continue;
    if (!sections.has(assignment.sectionId)) sections.set(assignment.sectionId, []);
    sections.get(assignment.sectionId).push(assignment);
  }
  const records = Array.from(sections, ([id, entries]) => {
    const { className, sectionName, sectionCapacity } = entries[0];
    const subjects = new Set(entries.map((entry) => entry.subjectName || "Section teacher"));
    const isClassTeacher = entries.some((entry) => !entry.subjectId);
    return { id, name: `${className} · ${sectionName}`, subjects: Array.from(subjects).join(", "), capacity: sectionCapacity, isClassTeacher };
  });
  const subjectCount = new Set(assignments.filter((item) => item.academicSessionId === session?.id && item.subjectId).map((item) => item.subjectId)).size;
  const classTeacherCount = records.filter((item) => item.isClassTeacher).length;

  return (
    <div className="space-y-5">
      <PageHeader title="My classes" context={session?.name} />
      {calendar.error && <p role="alert" className="rounded-lg bg-error-surface px-4 py-3 text-sm text-destructive">{calendar.error}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          [UsersRound, "Assigned sections", records.length, "Your active teaching groups"],
          [BookOpen, "Subjects", subjectCount, "Subjects across your sections"],
          [ClipboardCheck, "Class teacher groups", classTeacherCount, "Sections with attendance access"],
        ].map(([Icon, label, value, detail]) => (
          <div key={label} className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-primary"><Icon size={18} /></span>
            <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-0.5 text-2xl font-bold tabular-nums">{value}</p><p className="truncate text-xs text-muted-foreground">{detail}</p></div>
          </div>
        ))}
      </div>
      {!!calendar.data?.events.length && <Panel title="School calendar" description="Upcoming events and notices for your teaching schedule." action={<CalendarDays size={18} className="text-primary" />}>
        <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">{calendar.data.events.map((event) => <div className="rounded-lg border border-border bg-muted/20 p-3" key={event.id}><p className="text-xs font-semibold uppercase tracking-wide text-primary">{event.event_date}{event.starts_at ? ` · ${event.starts_at}` : ""}</p><p className="mt-1 font-semibold">{event.title}</p><p className="mt-0.5 text-xs text-muted-foreground">{[event.section, event.room].filter(Boolean).join(" · ") || "School-wide"}</p></div>)}</div>
      </Panel>}
      <Panel title="Assigned sections" description="Open attendance or timetable tools for your class-teacher sections.">
        {!staffLinked ? <DataState>Ask an administrator to link your account to a staff record.</DataState> : !records.length ? <DataState>You have no class assignments for this session.</DataState> : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {records.map(({ id, name, subjects, capacity, isClassTeacher }) => (
              <article key={id} className="flex min-h-44 flex-col justify-between rounded-xl border border-border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm">
                <div>
                  <div className="flex items-start justify-between gap-2"><p className="font-bold wrap-break-word">{name}</p>{isClassTeacher && <span className="shrink-0 rounded-full bg-success-surface px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-success">Class teacher</span>}</div>
                  <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Subjects</p>
                  <p className="mt-1 min-h-10 text-sm leading-5 wrap-break-word">{subjects}</p>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <span className="text-xs text-muted-foreground">{capacity != null ? `${capacity.toLocaleString()} seats` : "Capacity not set"}</span>
                  <div className="flex gap-2">{onOpenAttendance && isClassTeacher && <Button type="button" variant="outline" size="sm" onClick={() => onOpenAttendance(id)}><ClipboardCheck size={14} /> Attendance</Button>}{onOpenTimetable && isClassTeacher && <Button type="button" variant="ghost" size="sm" onClick={() => onOpenTimetable(id)}><CalendarDays size={14} /> Timetable</Button>}</div>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>
      {session && !!records.length && <TeacherRoster key={session.id} token={token} records={records} session={session} />}
    </div>
  );
}
