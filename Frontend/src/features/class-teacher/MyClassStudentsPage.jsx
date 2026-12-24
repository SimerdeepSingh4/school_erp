import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Search, User } from "lucide-react";
import { fetchClassTeacherStudents } from "@/api/classTeacher.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { StudentQuickViewDrawer } from "./StudentQuickViewDrawer.jsx";

export function MyClassStudentsPage({ token, session, onNavigate }) {
  const [search, setSearch] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [quickViewStudentId, setQuickViewStudentId] = useState("");

  const query = useQuery({
    queryKey: ["class-teacher-students", token, session?.id ?? "", sectionId],
    enabled: Boolean(token),
    queryFn: ({ signal }) =>
      fetchClassTeacherStudents(
        token,
        { academicSessionId: session?.id, sectionId },
        signal,
      ),
  });

  const students = useMemo(() => {
    const rows = query.data?.students ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter(
      (s) =>
        s.fullName.toLowerCase().includes(term) ||
        s.admissionNumber.toLowerCase().includes(term),
    );
  }, [query.data, search]);

  const assignedSections = query.data?.assignedSections ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Class Students / Student Quick-View"
        context={session?.name || "Class Teacher roster"}
        description="View students in your assigned class and section, inspect attendance and guardian details, and open quick-view profiles."
      />

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <label className="grid min-w-60 flex-1 gap-1 text-sm font-semibold">
          Search student
          <span className="relative flex items-center">
            <Search size={15} className="pointer-events-none absolute left-3 text-muted-foreground" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by student name or admission number…"
              className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm font-normal"
            />
          </span>
        </label>

        {assignedSections.length > 1 && (
          <label className="grid gap-1 text-sm font-semibold">
            Class / Section
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="h-10 rounded-md border bg-background px-2 font-normal"
            >
              <option value="">All assigned sections</option>
              {assignedSections.map((sec) => (
                <option key={sec.sectionId} value={sec.sectionId}>
                  {sec.className} · {sec.sectionName}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="ml-auto text-sm text-muted-foreground">
          {students.length} student{students.length === 1 ? "" : "s"}
        </div>
      </div>

      <Panel title="Assigned class students">
        {query.isError ? (
          <DataState kind="error" onRetry={query.refetch}>
            {query.error?.message || "Could not load your class students."}
          </DataState>
        ) : query.isPending ? (
          <DataState kind="loading">Loading class students…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Class teacher student roster"
              columns={[
                { label: "Student" },
                { label: "Admission no." },
                { label: "Class & section" },
                { label: "Roll no." },
                { label: "Parent / Guardian" },
                { label: "Contact" },
                { label: "Attendance %", numeric: true },
                { label: "Student requests" },
                { label: "Action" },
              ]}
              empty="No students match your filters in your assigned class."
            >
              {students.map((stu) => (
                <tr key={stu.studentId}>
                  <td>
                    <button
                      type="button"
                      onClick={() => setQuickViewStudentId(stu.studentId)}
                      className="flex items-center gap-2.5 text-left font-semibold hover:text-primary"
                    >
                      {stu.photoUrl ? (
                        <img
                          src={stu.photoUrl}
                          alt={stu.fullName}
                          className="size-8 rounded-full border object-cover"
                        />
                      ) : (
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
                          <User size={14} />
                        </span>
                      )}
                      <span>{stu.fullName}</span>
                    </button>
                  </td>
                  <td className="whitespace-nowrap tabular-nums">{stu.admissionNumber}</td>
                  <td className="whitespace-nowrap">
                    {[stu.className, stu.sectionName].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="tabular-nums">{stu.rollNumber || "—"}</td>
                  <td>{stu.guardianName || "—"}</td>
                  <td className="whitespace-nowrap tabular-nums">{stu.guardianPhone || "—"}</td>
                  <td className="text-right tabular-nums">
                    {stu.attendancePercentage === null ? (
                      <StatusPill tone="muted">No records</StatusPill>
                    ) : (
                      <StatusPill
                        tone={
                          stu.attendancePercentage >= 75
                            ? "success"
                            : stu.attendancePercentage >= 60
                              ? "warning"
                              : "error"
                        }
                      >
                        {stu.attendancePercentage}%
                      </StatusPill>
                    )}
                  </td>
                  <td>
                    {stu.pendingLeaveCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => onNavigate?.({ page: "student-leaves" })}
                        className="inline-flex items-center"
                      >
                        <StatusPill tone="warning">
                          {stu.pendingLeaveCount} pending leave
                        </StatusPill>
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setQuickViewStudentId(stu.studentId)}
                    >
                      <Eye size={14} /> Quick-view
                    </Button>
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        )}
      </Panel>

      <StudentQuickViewDrawer
        token={token}
        studentId={quickViewStudentId}
        onClose={() => setQuickViewStudentId("")}
        onMessageStudent={
          onNavigate
            ? (sid) => {
                setQuickViewStudentId("");
                onNavigate({ page: "parent-communication", tab: "messages", student: sid });
              }
            : undefined
        }
      />
    </div>
  );
}
