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
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          [UsersRound, "Assigned sections", records.length, "Your active teaching groups", "bg-[#057878]"],
          [BookOpen, "Subjects", subjectCount, "Subjects across your sections", "bg-[#B8860B]"],
          [ClipboardCheck, "Class teacher groups", classTeacherCount, "Sections with attendance access", "bg-[#1E4D6B]"],
        ].map(([Icon, label, value, detail, bg]) => (
          <div key={label} className={`flex items-center gap-3.5 rounded-2xl p-5 text-white shadow-xs ${bg}`}>
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/20 text-white"><Icon size={22} /></span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">{label}</p>
              <p className="mt-1 text-3xl leading-none font-extrabold tabular-nums text-white">{value}</p>
              <p className="mt-1 truncate text-xs text-white/85">{detail}</p>
            </div>
          </div>
        ))}
      </div>
      {!!calendar.data?.events.length && (
        <Panel title="School calendar" description="Upcoming events and notices for your teaching schedule." action={<CalendarDays size={18} className="text-[#057878]" />}>
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {calendar.data.events.map((event) => (
              <div className="rounded-xl border border-[#d5e0e0] border-l-4 border-l-[#B8860B] bg-[#f8fbfb] p-3.5" key={event.id}>
                <p className="inline-flex rounded-full bg-[#057878] px-2.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                  {event.event_date}{event.starts_at ? ` · ${event.starts_at}` : ""}
                </p>
                <p className="mt-2 font-bold text-[#142020]">{event.title}</p>
                <p className="mt-0.5 text-xs text-[#4c5e5e]">{[event.section, event.room].filter(Boolean).join(" · ") || "School-wide"}</p>
              </div>
            ))}
          </div>
        </Panel>
      )}
      <Panel title="Assigned sections" description="Open attendance or timetable tools for your class-teacher sections.">
        {!staffLinked ? <DataState>Ask an administrator to link your account to a staff record.</DataState> : !records.length ? <DataState>You have no class assignments for this session.</DataState> : (
          <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {records.map(({ id, name, subjects, capacity, isClassTeacher }) => (
              <article
                key={id}
                className={`flex min-h-44 flex-col justify-between rounded-2xl border border-[#d5e0e0] border-t-4 bg-white p-4 shadow-2xs transition-all hover:-translate-y-0.5 hover:shadow-sm ${
                  isClassTeacher ? "border-t-[#057878]" : "border-t-[#B8860B]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-base font-bold text-[#057878] wrap-break-word">{name}</p>
                    {isClassTeacher ? (
                      <span className="shrink-0 rounded-full bg-[#1B6B4F] px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-white">
                        Class teacher
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-[#B8860B]/15 px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-[#8F6800]">
                        Subject
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-[#4c5e5e]">Subjects</p>
                  <div className="mt-1.5 flex min-h-8 flex-wrap gap-1.5">
                    {subjects.split(", ").filter(Boolean).map((sub) => (
                      <span key={sub} className="rounded-full bg-[#e4f2f2] px-2.5 py-0.5 text-xs font-semibold text-[#057878]">
                        {sub}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef3f3] pt-3">
                  <span className="text-xs font-semibold text-[#4c5e5e] tabular-nums">
                    {capacity != null ? `${capacity.toLocaleString()} seats` : "Capacity not set"}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {onOpenAttendance && isClassTeacher && (
                      <Button type="button" size="sm" onClick={() => onOpenAttendance(id)} className="rounded-full border-0 bg-[#057878] px-3.5 font-bold text-white hover:bg-[#046060]">
                        <ClipboardCheck size={14} /> Attendance
                      </Button>
                    )}
                    {onOpenTimetable && isClassTeacher && (
                      <Button type="button" size="sm" onClick={() => onOpenTimetable(id)} className="rounded-full border-0 bg-[#B8860B] px-3.5 font-bold text-white hover:bg-[#9B7006]">
                        <CalendarDays size={14} /> Timetable
                      </Button>
                    )}
                  </div>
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
