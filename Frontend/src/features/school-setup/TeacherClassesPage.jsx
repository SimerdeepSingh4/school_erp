import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

const columns = [{ label: "Class section" }, { label: "Subjects and assignment" }, { label: "Capacity", numeric: true }];

export function TeacherClassesPage({ assignments, staffLinked, session }) {
  const sections = new Map();
  for (const assignment of assignments) {
    if (assignment.academicSessionId !== session?.id) continue;
    if (!sections.has(assignment.sectionId)) sections.set(assignment.sectionId, []);
    sections.get(assignment.sectionId).push(assignment);
  }
  const records = Array.from(sections, ([id, entries]) => {
    const { className, sectionName, sectionCapacity } = entries[0];
    const subjects = new Set(entries.map((entry) => entry.subjectName || "Section teacher"));
    return { id, name: `${className} · ${sectionName}`, subjects: Array.from(subjects).join(", "), capacity: sectionCapacity };
  });

  return (
    <div className="space-y-4">
      <PageHeader title="My classes" context={session?.name} />
      <Panel title="Assigned sections">
        {!staffLinked ? <DataState>Ask an administrator to link your account to a staff record.</DataState> :
          !records.length ? <DataState>You have no class assignments for this session.</DataState> : (
            <>
              <ul className="divide-y divide-border px-4 sm:hidden">
                {records.map(({ id, name, subjects, capacity }) => (
                  <li key={id} className="flex min-h-16 flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold wrap-break-word">{name}</p>
                      <p className="text-sm text-muted-foreground wrap-break-word">{subjects}</p>
                    </div>
                    {capacity != null && <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{capacity.toLocaleString()} seats</p>}
                  </li>
                ))}
              </ul>
              <div className="hidden sm:block">
                <WorkspaceTable caption="Assigned class sections" columns={columns}>
                  {records.map(({ id, name, subjects, capacity }) => (
                    <tr key={id}>
                      <td className="font-semibold">{name}</td>
                      <td className="text-muted-foreground">{subjects}</td>
                      <td className="text-right tabular-nums">{capacity?.toLocaleString() ?? "—"}</td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            </>
          )}
      </Panel>
    </div>
  );
}
