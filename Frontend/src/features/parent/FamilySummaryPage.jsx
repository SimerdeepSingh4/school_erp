import { AlertTriangle, Bell, CalendarOff, CheckCircle2, ChevronRight, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

function formatInr(paise) {
  const rupees = (Number(paise) || 0) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}

function attendanceLabel(mark) {
  if (mark === "present") return { text: "Present", tone: "success" };
  if (mark === "absent") return { text: "Absent", tone: "error" };
  if (mark === "late") return { text: "Late", tone: "warning" };
  if (mark === "excused") return { text: "Excused", tone: "info" };
  return { text: "Not marked", tone: "neutral" };
}

export function FamilySummaryPage({
  childrenList,
  date,
  highlightedCount,
  loading,
  error,
  onRetry,
  onOpenChild,
  onOpenFees,
}) {
  if (loading && childrenList.length === 0) {
    return <Panel><DataState kind="loading">Loading your children…</DataState></Panel>;
  }
  if (error && childrenList.length === 0) {
    return <Panel><DataState kind="error" onRetry={onRetry}>{error}</DataState></Panel>;
  }
  if (childrenList.length === 0) {
    return (
      <Panel>
        <DataState>
          No active student records are linked to this parent account yet. Contact the school office to link your child.
        </DataState>
      </Panel>
    );
  }

  const totalPendingFees = childrenList.reduce((sum, c) => sum + (Number(c.pendingFeeTotal) || 0), 0);
  const highlightedChildren = childrenList.filter((c) => c.highlight?.isHighlighted);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">All children</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {date ? `Today · ${date} · ` : ""}
            {childrenList.length} linked {childrenList.length === 1 ? "student" : "students"}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => onOpenFees(null)}>
          <CreditCard size={16} aria-hidden="true" />
          Family fees ({formatInr(totalPendingFees)})
        </Button>
      </div>

      {highlightedCount > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[#74500B]/30 bg-[#F6F0DB] px-4 py-3 text-sm text-[#74500B]"
        >
          <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
          <span className="font-semibold">Needs attention:</span>
          <span>
            {highlightedChildren
              .map((c) => `${c.fullName} (${(c.highlight.reasons || []).join(", ")})`)
              .join(" · ")}
          </span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {childrenList.map((child) => {
          const isHighlighted = Boolean(child.highlight?.isHighlighted);
          const isUrgent = Boolean(child.highlight?.absentToday || child.highlight?.hasUrgentNotice);
          const att = attendanceLabel(child.todayAttendance?.mark);
          const cardTone = isUrgent
            ? "border-[#A22C34]/40 bg-[#FBECEF]/45"
            : isHighlighted
              ? "border-[#74500B]/40 bg-[#F6F0DB]/45"
              : "border-border bg-card";

          return (
            <section
              key={child.studentId}
              className={`flex flex-col justify-between rounded-[10px] border p-5 transition-colors ${cardTone}`}
              aria-label={child.fullName}
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-foreground">{child.fullName}</h2>
                    <p className="text-xs text-muted-foreground">
                      {[child.className, child.sectionName ? `Section ${child.sectionName}` : null]
                        .filter(Boolean)
                        .join(" · ") || "Placement pending"}
                      {child.admissionNumber ? ` · Adm ${child.admissionNumber}` : ""}
                    </p>
                  </div>
                  <StatusPill tone={att.tone}>{att.text}</StatusPill>
                </div>

                {isHighlighted && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {child.highlight.reasons.map((reason) => (
                      <span
                        key={reason}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          isUrgent
                            ? "bg-[#FBECEF] text-[#A22C34]"
                            : "bg-[#F6F0DB] text-[#74500B]"
                        }`}
                      >
                        {reason.toLowerCase().includes("absent") ? (
                          <CalendarOff size={12} aria-hidden="true" />
                        ) : reason.toLowerCase().includes("leave") ? (
                          <CheckCircle2 size={12} aria-hidden="true" />
                        ) : (
                          <Bell size={12} aria-hidden="true" />
                        )}
                        {reason}
                      </span>
                    ))}
                  </div>
                )}

                <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-border/70 pt-3 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Pending fee</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-foreground">
                      {formatInr(child.pendingFeeTotal)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Unread notices</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-foreground">
                      {child.unreadNoticeCount ?? 0}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Leave updates</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-foreground">
                      {child.unreadLeaveUpdateCount ?? 0}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onOpenFees(child.studentId)}
                >
                  View fees
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onOpenChild(child.studentId)}
                >
                  Open portal
                  <ChevronRight size={15} aria-hidden="true" />
                </Button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
