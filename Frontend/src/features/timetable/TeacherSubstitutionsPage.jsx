import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { fetchTeacherSubstitutions } from "@/api/timetable.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatDayName(dateStr, fallbackDayName) {
  if (fallbackDayName) return fallbackDayName;
  if (!dateStr) return "";
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long" });
}

export function TeacherSubstitutionsPage({ token, session }) {
  const [view, setView] = useState("upcoming");
  const today = useMemo(() => todayIsoIST(), []);

  const substitutionsQuery = useQuery({
    queryKey: ["teacher-substitutions", token, session?.id ?? "all"],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchTeacherSubstitutions(token, session?.id, signal),
    refetchOnWindowFocus: true,
  });

  const allSubstitutions = useMemo(
    () => substitutionsQuery.data?.substitutions ?? [],
    [substitutionsQuery.data],
  );

  const todayCount = useMemo(
    () => allSubstitutions.filter((item) => item.substitutionDate === today && item.status !== "cancelled").length,
    [allSubstitutions, today],
  );

  const upcomingCount = useMemo(
    () => allSubstitutions.filter((item) => item.substitutionDate > today && item.status !== "cancelled").length,
    [allSubstitutions, today],
  );

  const visibleSubstitutions = useMemo(() => {
    if (view === "today") {
      return allSubstitutions.filter((item) => item.substitutionDate === today && item.status !== "cancelled");
    }
    if (view === "upcoming") {
      return allSubstitutions.filter((item) => item.substitutionDate >= today && item.status !== "cancelled");
    }
    if (view === "cancelled") {
      return allSubstitutions.filter((item) => item.status === "cancelled");
    }
    return allSubstitutions;
  }, [allSubstitutions, view, today]);

  const filterTabs = [
    { id: "upcoming", label: `Today & upcoming (${todayCount + upcomingCount})` },
    { id: "today", label: `Today (${todayCount})` },
    { id: "all", label: `All (${allSubstitutions.length})` },
    { id: "cancelled", label: "Cancelled" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Substitution Schedule"
        context={session?.name || "Assigned cover periods"}
        description="View cover periods assigned to you by the Principal, including today’s and upcoming dates."
        action={
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={substitutionsQuery.isFetching}
            onClick={() => substitutionsQuery.refetch()}
          >
            <RefreshCw size={14} className={substitutionsQuery.isFetching ? "animate-spin" : ""} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Substitution schedule filters">
        {filterTabs.map((tab) => {
          const active = view === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setView(tab.id)}
              className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <Panel
        title="Assigned substitution periods"
        description="Changes or cancellations made by the Principal appear here automatically."
      >
        {substitutionsQuery.isError ? (
          <DataState kind="error" onRetry={() => substitutionsQuery.refetch()}>
            {substitutionsQuery.error?.message || "Could not load your substitution schedule."}
          </DataState>
        ) : substitutionsQuery.isPending ? (
          <DataState kind="loading">Loading substitution schedule…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="My assigned substitution periods"
              columns={[
                { label: "Date & day" },
                { label: "Period" },
                { label: "Time" },
                { label: "Class & section" },
                { label: "Subject" },
                { label: "Original teacher" },
                { label: "Room" },
                { label: "Principal instructions" },
                { label: "Status" },
              ]}
              empty={
                view === "today"
                  ? "No substitution periods assigned to you for today."
                  : view === "cancelled"
                    ? "No cancelled substitution assignments."
                    : "No substitution periods assigned to you."
              }
            >
              {visibleSubstitutions.map((item) => {
                const dayName = formatDayName(item.substitutionDate, item.dayName);
                const isToday = item.substitutionDate === today;
                const periodLabel = item.periodNumber
                  ? `Period ${item.periodNumber}`
                  : item.periodName || "—";
                const isCancelled = item.status === "cancelled";

                return (
                  <tr key={item.id}>
                    <td className="whitespace-nowrap">
                      <div className="flex items-center gap-2 font-medium">
                        <span className="tabular-nums">{item.substitutionDate}</span>
                        {isToday && <StatusPill tone="info">Today</StatusPill>}
                      </div>
                      {dayName && <div className="text-xs text-muted-foreground">{dayName}</div>}
                    </td>

                    <td className="whitespace-nowrap">{periodLabel}</td>

                    <td className="whitespace-nowrap tabular-nums">
                      {item.startsAt}–{item.endsAt}
                    </td>

                    <td className="whitespace-nowrap">
                      {[item.className, item.sectionName].filter(Boolean).join(" · ") || "—"}
                    </td>

                    <td>{item.subjectName || "—"}</td>

                    <td>{item.originalTeacherName || "—"}</td>

                    <td className="whitespace-nowrap">{item.roomName || "—"}</td>

                    <td className="max-w-xs break-words text-xs">
                      {item.instructions || "—"}
                    </td>

                    <td>
                      <StatusPill tone={isCancelled ? "error" : "success"}>
                        {isCancelled ? "Cancelled" : "Assigned"}
                      </StatusPill>
                    </td>
                  </tr>
                );
              })}
            </WorkspaceTable>
          </div>
        )}
      </Panel>
    </div>
  );
}
