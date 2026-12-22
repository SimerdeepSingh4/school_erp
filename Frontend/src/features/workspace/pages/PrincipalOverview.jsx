import { useEffect, useState } from "react";
import {
  CalendarCheck,
  CalendarOff,
  ClipboardCheck,
  GraduationCap,
  Landmark,
  UserCheck,
  UsersRound,
} from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

function KpiCard({ title, value, subtitle, icon: Icon, tone = "default", onClick }) {
  const accent =
    tone === "success"
      ? "border-l-success"
      : tone === "warning"
        ? "border-l-warning"
        : tone === "primary"
          ? "border-l-primary"
          : "";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-start gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring ${accent ? `border-l-4 ${accent}` : ""}`}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </span>
        <span className="mt-0.5 block text-2xl font-bold tabular-nums">{value}</span>
        <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
      </span>
    </button>
  );
}

export function PrincipalOverview({ token, schoolName, user, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/admin/principal-overview", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load overview.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  if (loading) {
    return (
      <Panel>
        <DataState kind="loading">Loading Principal overview…</DataState>
      </Panel>
    );
  }

  if (error || !data) {
    return (
      <Panel>
        <DataState
          kind="error"
          onRetry={() => {
            setLoading(true);
            setAttempt((n) => n + 1);
          }}
        >
          {error || "Overview data unavailable."}
        </DataState>
      </Panel>
    );
  }

  const studentAtt = data.studentAttendance;
  const staffAtt = data.staffAttendance;

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-4 rounded-xl bg-rail px-5 py-6 text-rail-foreground sm:px-7">
        <div>
          <p className="text-sm text-rail-foreground/80">
            {schoolName}{data.session?.name ? ` · ${data.session.name}` : ""}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            Welcome back, {user?.fullName || "Principal"}
          </h1>
          <p className="mt-1 text-sm text-rail-foreground/80">
            Daily snapshot of attendance, pending approvals, admissions, fees, and exams.
          </p>
        </div>
        <div className="text-sm font-semibold">{data.date}</div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          title="Student attendance today"
          value={studentAtt.percentage !== null ? `${studentAtt.percentage}%` : "—"}
          subtitle={studentAtt.total ? `${studentAtt.present} present · ${studentAtt.absent} absent` : "No marks recorded yet today"}
          icon={ClipboardCheck}
          tone="success"
          onClick={() => onNavigate({ page: "admin-attendance" })}
        />
        <KpiCard
          title="Staff attendance today"
          value={staffAtt.percentage !== null ? `${staffAtt.percentage}%` : "—"}
          subtitle={`${staffAtt.present}/${staffAtt.total} present · ${staffAtt.pendingApprovals} pending approval`}
          icon={UserCheck}
          tone={staffAtt.pendingApprovals > 0 ? "warning" : "primary"}
          onClick={() => onNavigate({ page: "teacher-attendance" })}
        />
        <KpiCard
          title="Pending student leaves"
          value={data.pendingLeaves.count}
          subtitle={data.pendingLeaves.count ? "Awaiting teacher or principal review" : "All caught up"}
          icon={CalendarOff}
          tone={data.pendingLeaves.count > 0 ? "warning" : "default"}
          onClick={() => onNavigate({ page: "leaves" })}
        />
        <KpiCard
          title="Pending admissions"
          value={data.pendingAdmissions.count}
          subtitle="Submitted, under review, or waitlisted"
          icon={UsersRound}
          tone={data.pendingAdmissions.count > 0 ? "primary" : "default"}
          onClick={() => onNavigate({ page: "admin-admissions" })}
        />
        <KpiCard
          title="Pending fee verifications"
          value={data.pendingFees.total}
          subtitle={`${data.pendingFees.cheques} cheques · ${data.pendingFees.onlineOrders} online pending`}
          icon={Landmark}
          tone={data.pendingFees.total > 0 ? "warning" : "default"}
          onClick={() => onNavigate({ page: "finance/verification" })}
        />
        <KpiCard
          title="Open / upcoming exams"
          value={data.exams.openCount}
          subtitle={`${data.exams.items.length} recent exams tracked`}
          icon={GraduationCap}
          tone="primary"
          onClick={() => onNavigate({ page: "exams" })}
        />
      </div>

      <Panel title="Quick actions" description="Jump directly to daily Principal workflows.">
        <div className="flex flex-wrap gap-2 p-4">
          <Button type="button" onClick={() => onNavigate({ page: "leaves" })}>Review leaves</Button>
          <Button type="button" variant="outline" onClick={() => onNavigate({ page: "admin-admissions" })}>Admissions queue</Button>
          <Button type="button" variant="outline" onClick={() => onNavigate({ page: "teacher-attendance" })}>Staff attendance</Button>
          <Button type="button" variant="outline" onClick={() => onNavigate({ page: "admin-timetable" })}>Timetable & lessons</Button>
          <Button type="button" variant="outline" onClick={() => onNavigate({ page: "results" })}>Results & marks</Button>
          <Button type="button" variant="outline" onClick={() => onNavigate({ page: "finance" })}>Finance overview</Button>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Recent pending leaves"
          action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "leaves" })}>View all</Button>}
        >
          {data.pendingLeaves.items.length ? (
            <ul className="divide-y divide-border">
              {data.pendingLeaves.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold">{item.studentName}</p>
                    <p className="text-xs text-muted-foreground">
                      {[item.className, item.sectionName].filter(Boolean).join(" · ")} · {item.startDate}
                      {item.endDate !== item.startDate ? ` to ${item.endDate}` : ""}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.reason}</p>
                  </div>
                  <StatusPill tone="warning">Pending</StatusPill>
                </li>
              ))}
            </ul>
          ) : (
            <DataState>No pending student leave requests.</DataState>
          )}
        </Panel>

        <Panel
          title="Recent pending admissions"
          action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "admin-admissions" })}>View all</Button>}
        >
          {data.pendingAdmissions.items.length ? (
            <ul className="divide-y divide-border">
              {data.pendingAdmissions.items.map((app) => (
                <li key={app.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold">{app.studentName}</p>
                    <p className="text-xs text-muted-foreground">
                      {app.applicationReference} · {app.applyingClass}
                    </p>
                  </div>
                  <StatusPill tone={app.status === "waitlisted" ? "warning" : "info"}>
                    {String(app.status || "").replace("_", " ")}
                  </StatusPill>
                </li>
              ))}
            </ul>
          ) : (
            <DataState>No pending admission applications.</DataState>
          )}
        </Panel>
      </div>

      <Panel
        title="Exams & result windows"
        action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "exams" })}>Manage exams</Button>}
      >
        {data.exams.items.length ? (
          <ul className="divide-y divide-border">
            {data.exams.items.map((exam) => (
              <li key={exam.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div className="flex items-center gap-2.5">
                  <CalendarCheck size={16} className="text-primary" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">{exam.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {exam.examCode}{exam.resultDate ? ` · Result date: ${exam.resultDate}` : ""}
                    </p>
                  </div>
                </div>
                <StatusPill tone={exam.status === "released" ? "success" : exam.isWindowOpen ? "warning" : "muted"}>
                  {exam.status === "released" ? "Released" : exam.isWindowOpen ? "Marks window open" : "Draft"}
                </StatusPill>
              </li>
            ))}
          </ul>
        ) : (
          <DataState>No exams scheduled yet.</DataState>
        )}
      </Panel>
    </div>
  );
}
