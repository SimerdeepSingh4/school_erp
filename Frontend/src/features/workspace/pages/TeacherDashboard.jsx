import { BookOpen, CalendarDays, ClipboardCheck, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import { AnnouncementMarquee } from "@/features/operations/AnnouncementMarquee.jsx";

function SummaryCard({ icon: Icon, label, value, detail, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-28 items-start gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-[0_1px_2px_rgba(25,39,34,0.04)] transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon size={18} aria-hidden="true" /></span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="mt-1 block text-2xl font-bold tabular-nums">{value}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
    </button>
  );
}

export function TeacherDashboard({ token, user, assignments = [], session, onNavigate }) {
  const assignedSections = new Map();
  for (const assignment of assignments) {
    if (assignment.academicSessionId !== session?.id) continue;
    assignedSections.set(assignment.sectionId, assignment);
  }
  const sections = Array.from(assignedSections.values());

  return (
    <div className="space-y-4">
      <AnnouncementMarquee token={token} onNavigate={onNavigate} />
      <section className="flex flex-wrap items-end justify-between gap-4 rounded-xl bg-rail px-5 py-6 text-rail-foreground sm:px-7">
        <div>
          <p className="text-sm text-rail-foreground/80">{session?.name || "Teaching workspace"}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Welcome back, {user?.fullName || "Teacher"}</h1>
          <p className="mt-1 text-sm text-rail-foreground/80">Your classes, attendance, timetable and teaching actions in one place.</p>
        </div>
        <Button type="button" variant="secondary" onClick={() => onNavigate({ page: "teaching" })}>Open my classes</Button>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard icon={UsersRound} label="Assigned sections" value={sections.length} detail={sections.length ? "Current session" : "No assignments yet"} onClick={() => onNavigate({ page: "teaching" })} />
        <SummaryCard icon={ClipboardCheck} label="Attendance" value="Open" detail="Mark today’s register" onClick={() => onNavigate({ page: "attendance" })} />
        <SummaryCard icon={CalendarDays} label="Timetable" value="View" detail="See your periods" onClick={() => onNavigate({ page: "timetable" })} />
        <SummaryCard icon={BookOpen} label="Assignments" value="Manage" detail="Publish class work" onClick={() => onNavigate({ page: "academic-content" })} />
      </div>

      <Panel title="Assigned sections" description={session?.name ? `Your sections for ${session.name}` : "Choose an academic session to see your sections"}>
        {!sections.length ? (
          <DataState>No class assignments are available for this session.</DataState>
        ) : (
          <ul className="divide-y divide-border">
            {sections.map((section) => (
              <li key={section.sectionId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-semibold">{section.className} · {section.sectionName}</p>
                  <p className="text-sm text-muted-foreground">{section.subjectName || "Section teacher"}</p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "attendance", sectionId: section.sectionId })}>Attendance</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
