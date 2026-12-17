import { useRecords } from "@/features/students/records.js";
import { TeacherRoster } from "./TeacherRoster.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

const columns = [{ label: "Class section" }, { label: "Subjects and assignment" }, { label: "Capacity", numeric: true }, { label: "Actions", numeric: true }];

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

  return (
    <div className="space-y-4">
      <PageHeader title="My classes" context={session?.name} />
      {calendar.error&&<p role="alert">{calendar.error}</p>}
      {!!calendar.data?.events.length&&<Panel title="Timetable and school notices">{calendar.data.events.map(e=><p className="p-3" key={e.id}>{e.event_date} {e.starts_at} {e.section} · {e.title} {e.room}</p>)}</Panel>}
      <Panel title="Assigned sections">
        {!staffLinked ? <DataState>Ask an administrator to link your account to a staff record.</DataState> :
          !records.length ? <DataState>You have no class assignments for this session.</DataState> : (
            <>
              <ul className="divide-y divide-border px-4 sm:hidden">
                {records.map(({ id, name, subjects, capacity, isClassTeacher }) => (
                  <li key={id} className="flex min-h-16 flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold wrap-break-word">{name}</p>
                      <p className="text-sm text-muted-foreground wrap-break-word">{subjects}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {capacity != null && <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{capacity.toLocaleString()} seats</p>}
                      {onOpenAttendance && isClassTeacher && (
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpenAttendance(id)}>
                          Attendance
                        </Button>
                      )}
                      {onOpenTimetable && isClassTeacher && <Button type="button" variant="outline" size="sm" onClick={() => onOpenTimetable(id)}>Timetable</Button>}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="hidden sm:block">
                <WorkspaceTable caption="Assigned class sections" columns={columns}>
                  {records.map(({ id, name, subjects, capacity, isClassTeacher }) => (
                    <tr key={id}>
                      <td className="font-semibold">{name}</td>
                      <td className="text-muted-foreground">{subjects}</td>
                      <td className="text-right tabular-nums">{capacity?.toLocaleString() ?? "—"}</td>
                      <td className="text-right">
                        <div className="flex justify-end gap-2">
                          {onOpenAttendance && isClassTeacher && <Button type="button" variant="outline" size="sm" onClick={() => onOpenAttendance(id)}>Attendance</Button>}
                          {onOpenTimetable && isClassTeacher && <Button type="button" variant="outline" size="sm" onClick={() => onOpenTimetable(id)}>Timetable</Button>}
                          {!isClassTeacher && <span className="text-xs text-muted-foreground">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            </>
          )}
      </Panel>
      {session && !!records.length && <TeacherRoster key={session.id} token={token} records={records} session={session}/>}
    </div>
  );
}
