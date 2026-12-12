import { useState } from "react";

export function TeacherClassesPage({ sessions, assignments, staffLinked }) {
  const [viewedSessionId, setViewedSessionId] = useState(null);
  const sessionId =
    viewedSessionId ??
    sessions.find((session) => session.isCurrent)?.id ??
    sessions[0]?.id ??
    "";
  const sections = new Map();
  for (const assignment of assignments) {
    if (assignment.academicSessionId !== sessionId) continue;
    const key = assignment.sectionId;
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(assignment);
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <h1 className="text-3xl font-bold">My classes</h1>
        {sessions.length > 0 && (
          <label className="grid w-full gap-1.5 text-sm font-semibold sm:w-56">
            Academic session
            <select
              value={sessionId}
              onChange={(event) => setViewedSessionId(event.target.value)}
              className="h-11 w-full rounded-md border border-input bg-card px-3 text-base"
            >
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.name}
                  {session.isCurrent ? " · Current" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {sections.size ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card px-5">
          {Array.from(sections, ([id, entries]) => {
            const { className, sectionName, sectionCapacity } = entries[0];
            const labels = entries.map(
              (entry) => entry.subjectName || "Section teacher",
            );
            return (
              <li key={id} className="space-y-1 py-4">
                <p className="font-semibold">
                  {className} · {sectionName}
                </p>
                <p className="text-sm text-muted-foreground">
                  {labels.join(", ")}
                </p>
                {sectionCapacity != null && (
                  <p className="text-sm text-muted-foreground">
                    Student capacity {sectionCapacity}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl border border-border bg-card p-5">
          {staffLinked
            ? "You have no class assignments for this session."
            : "Ask an administrator to link your account to a staff record."}
        </p>
      )}
    </section>
  );
}
