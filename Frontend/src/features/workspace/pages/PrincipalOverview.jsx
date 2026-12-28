import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bus,
  CalendarCheck,
  CalendarOff,
  ClipboardCheck,
  Download,
  FileText,
  GraduationCap,
  Landmark,
  RefreshCw,
  School,
  UserCheck,
  Zap,
} from "lucide-react";
import { apiDownload, apiRequest } from "@/api/client.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

function formatInr(paise) {
  const rupees = Number(paise || 0) / 100;
  return `₹${rupees.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function KpiCard({ title, value, subtitle, icon: Icon, variant = "purple", onClick }) {
  const palette = {
    purple: {
      card: "bg-[#7B3FE4] text-white shadow-[0_8px_20px_rgba(123,63,228,0.28)]",
      pillText: "text-[#7B3FE4]",
      wave: "#9E6BF2",
    },
    green: {
      card: "bg-[#1FA14B] text-white shadow-[0_8px_20px_rgba(31,161,75,0.28)]",
      pillText: "text-[#1FA14B]",
      wave: "#48C774",
    },
    sky: {
      card: "bg-[#0284C7] text-white shadow-[0_8px_20px_rgba(2,132,199,0.28)]",
      pillText: "text-[#0284C7]",
      wave: "#38BDF8",
    },
    teal: {
      card: "bg-[#0891B2] text-white shadow-[0_8px_20px_rgba(8,145,178,0.28)]",
      pillText: "text-[#0891B2]",
      wave: "#22D3EE",
    },
    orange: {
      card: "bg-[#EA6A12] text-white shadow-[0_8px_20px_rgba(234,106,18,0.28)]",
      pillText: "text-[#EA6A12]",
      wave: "#FB923C",
    },
    indigo: {
      card: "bg-[#1D54B5] text-white shadow-[0_8px_20px_rgba(29,84,181,0.28)]",
      pillText: "text-[#1D54B5]",
      wave: "#4C82E6",
    },
  };
  const s = palette[variant] ?? palette.purple;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl p-5 text-left transition-all duration-150 hover:-translate-y-1 hover:brightness-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${s.card}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 320 90"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 w-full opacity-35"
      >
        <path
          d="M0 58 C 65 20, 125 85, 200 45 C 250 18, 285 30, 320 12 L320 90 L0 90 Z"
          fill={s.wave}
        />
        <path
          d="M0 74 C 80 42, 160 90, 240 58 C 275 44, 300 48, 320 40 L320 90 L0 90 Z"
          fill="#ffffff"
          fillOpacity="0.22"
        />
      </svg>
      <div className="relative z-10 flex w-full items-start gap-3.5">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/22 text-white backdrop-blur-[2px]">
          <Icon size={24} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-white/90">
            {title}
          </span>
          <span className="mt-1 block text-4xl leading-none font-extrabold tabular-nums text-white">
            {value}
          </span>
        </div>
      </div>
      <div className="relative z-10 flex w-full flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-white/90">{subtitle}</span>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3.5 py-1 text-xs font-bold shadow-xs transition-transform group-hover:translate-x-0.5 ${s.pillText}`}>
          View Details →
        </span>
      </div>
    </button>
  );
}

export function PrincipalOverview({ token, schoolName, user, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState("");
  const [exportError, setExportError] = useState("");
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

  async function handleExport(format) {
    setExporting(format);
    setExportError("");
    try {
      const blob = await apiDownload(
        `/api/v1/admin/principal-overview/export?format=${format}`,
        { token },
      );
      triggerDownload(blob, `principal-executive-report-${data?.date || "today"}.${format}`);
    } catch (err) {
      setExportError(err.message || `Could not export ${format.toUpperCase()} report.`);
    } finally {
      setExporting("");
    }
  }

  if (loading) {
    return (
      <Panel>
        <DataState kind="loading">Loading Principal executive overview…</DataState>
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
  const fees = data.fees ?? { targetPaise: 0, collectedPaise: 0, pendingPaise: 0, overduePaise: 0, collectionRate: null, defaultersCount: 0, topDefaulters: [] };
  const gaps = data.leaveSubstitutionGaps ?? { teachersOnLeaveToday: 0, affectedPeriods: 0, coveredPeriods: 0, uncoveredPeriods: 0, items: [] };
  const transport = data.transportAlerts ?? { expiredDocsCount: 0, expiringDocsCount: 0, openIncidentsCount: 0, emergencyCount: 0, pendingMaintenanceCount: 0, expiredDocs: [], expiringDocs: [], recentIncidents: [] };
  const library = data.libraryAlerts ?? { activeLoans: 0, overdueCount: 0, dueSoonCount: 0, overdueItems: [] };
  const totalAlerts = transport.expiredDocsCount + transport.openIncidentsCount + library.overdueCount;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#D7E3F0] bg-white px-5 py-5 shadow-[0_2px_10px_rgba(10,59,110,0.06)] sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="hidden size-16 shrink-0 place-items-center rounded-2xl bg-[#E6F1FC] text-[#0B63B6] sm:grid">
              <School size={32} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full bg-[#E6F1FC] px-3 py-1 text-xs font-bold text-[#0B63B6]">
                {schoolName}{data.session?.name ? ` · ${data.session.name}` : ""} · {data.date}
              </p>
              <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#0A3B6E] sm:text-3xl">
                Welcome back, {user?.fullName || "Principal"}
              </h1>
              <p className="mt-0.5 text-sm text-[#4B647A]">
                Executive view of attendance, fee collection, staffing coverage, exams, transport, and library alerts.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#0B63B6] px-4 font-bold text-white shadow-xs hover:bg-[#084D91]"
              disabled={Boolean(exporting)}
              onClick={() => handleExport("csv")}
            >
              <Download size={14} aria-hidden="true" />
              {exporting === "csv" ? "Exporting…" : "Export CSV"}
            </Button>
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#7B3FE4] px-4 font-bold text-white shadow-xs hover:bg-[#6730C7]"
              disabled={Boolean(exporting)}
              onClick={() => handleExport("pdf")}
            >
              <FileText size={14} aria-hidden="true" />
              {exporting === "pdf" ? "Exporting…" : "Export PDF"}
            </Button>
            <Button
              type="button"
              size="sm"
              className="rounded-full border border-[#93C5FD] bg-[#EFF6FF] px-4 font-bold text-[#0B63B6] hover:bg-[#DBEAFE]"
              onClick={() => {
                setLoading(true);
                setAttempt((n) => n + 1);
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>
      </section>

      {exportError && <DataState kind="error">{exportError}</DataState>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          title="Student attendance today"
          value={studentAtt.percentage !== null ? `${studentAtt.percentage}%` : "—"}
          subtitle={`${studentAtt.present + studentAtt.late}/${studentAtt.totalEnrolled ?? studentAtt.total} enrolled · ${studentAtt.markedSectionsCount ?? 0}/${studentAtt.totalSectionsCount ?? 0} sections marked`}
          icon={ClipboardCheck}
          variant="purple"
          onClick={() => onNavigate({ page: "admin-attendance" })}
        />
        <KpiCard
          title="Staff attendance today"
          value={staffAtt.percentage !== null ? `${staffAtt.percentage}%` : "—"}
          subtitle={`${staffAtt.present}/${staffAtt.total} active · ${staffAtt.unmarked ?? 0} unmarked · ${staffAtt.pendingApprovals} pending`}
          icon={UserCheck}
          variant="green"
          onClick={() => onNavigate({ page: "teacher-attendance" })}
        />
        <KpiCard
          title="Fee collection (session)"
          value={fees.collectionRate !== null ? `${fees.collectionRate}%` : "—"}
          subtitle={`${formatInr(fees.collectedPaise)} / ${formatInr(fees.targetPaise)} · ${fees.defaultersCount} defaulters`}
          icon={Landmark}
          variant="sky"
          onClick={() => onNavigate({ page: "finance" })}
        />
        <KpiCard
          title="Exams & pass rate"
          value={data.exams.overallPassRate !== null ? `${data.exams.overallPassRate}%` : "—"}
          subtitle={`${data.exams.openCount} open/draft · ${data.exams.totalCount ?? data.exams.items.length} total exams`}
          icon={GraduationCap}
          variant="teal"
          onClick={() => onNavigate({ page: "exams" })}
        />
        <KpiCard
          title="Leave & substitution gaps"
          value={gaps.uncoveredPeriods}
          subtitle={`${gaps.teachersOnLeaveToday} staff on leave · ${gaps.coveredPeriods}/${gaps.affectedPeriods} periods covered`}
          icon={CalendarOff}
          variant="orange"
          onClick={() => onNavigate({ page: "substitutions" })}
        />
        <KpiCard
          title="Transport & library alerts"
          value={totalAlerts}
          subtitle={`${transport.expiredDocsCount} expired docs · ${transport.openIncidentsCount} incidents · ${library.overdueCount} overdue books`}
          icon={AlertTriangle}
          variant={transport.emergencyCount > 0 ? "orange" : "indigo"}
          onClick={() => onNavigate({ page: "transport" })}
        />
      </div>

      <section className="rounded-2xl border border-[#D7E3F0] bg-white p-5 shadow-[0_2px_10px_rgba(10,59,110,0.05)]">
        <div className="mb-4 flex items-start gap-2.5">
          <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-[#FEF3C7] text-[#F59E0B]">
            <Zap size={16} className="fill-[#F59E0B]" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-[#0A3B6E]">Quick actions</h2>
            <p className="text-xs text-[#4B647A]">Jump directly to daily Principal workflows.</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: "Teaching oversight", icon: ClipboardCheck, bg: "bg-[#EBF4FF] hover:bg-[#DCEBFF]", color: "text-[#0B63B6]", page: "teaching-oversight" },
            { label: `Review leaves (${data.pendingLeaves.count})`, icon: CalendarOff, bg: "bg-[#F3EFFE] hover:bg-[#E7DDFC]", color: "text-[#7B3FE4]", page: "leaves" },
            { label: `Admissions (${data.pendingAdmissions.count})`, icon: GraduationCap, bg: "bg-[#EAF8EE] hover:bg-[#D7F1DF]", color: "text-[#1FA14B]", page: "admin-admissions" },
            { label: "Staff attendance", icon: UserCheck, bg: "bg-[#FFF3E8] hover:bg-[#FFE6CF]", color: "text-[#EA6A12]", page: "teacher-attendance" },
            { label: "Substitutions", icon: CalendarCheck, bg: "bg-[#E6F6FA] hover:bg-[#D1EFF6]", color: "text-[#0891B2]", page: "substitutions" },
            { label: "Fee defaulters", icon: Landmark, bg: "bg-[#EEF2FF] hover:bg-[#E0E7FF]", color: "text-[#1D54B5]", page: "finance/dues" },
            { label: "Results & marks", icon: BookOpen, bg: "bg-[#FDF2F8] hover:bg-[#FCE7F3]", color: "text-[#BE185D]", page: "results" },
          ].map(({ label, icon: TileIcon, bg, color, page }) => (
            <button
              key={page}
              type="button"
              onClick={() => onNavigate({ page })}
              className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-transparent px-3 py-3.5 text-center transition-all duration-150 hover:-translate-y-0.5 hover:border-[#D7E3F0] ${bg}`}
            >
              <TileIcon size={22} className={color} aria-hidden="true" />
              <span className="text-xs font-bold leading-tight text-[#0A3B6E]">{label}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Unmarked sections today"
          description={
            studentAtt.unmarkedSections?.length
              ? `${studentAtt.unmarkedSections.length} section(s) have not submitted attendance yet (${studentAtt.unmarked} unmarked students).`
              : "All active sections have submitted attendance today."
          }
          action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "admin-attendance" })}>Open register</Button>}
        >
          {studentAtt.unmarkedSections?.length ? (
            <WorkspaceTable
              caption="Unmarked sections today"
              columns={[{ label: "Class & section" }, { label: "Enrolled", numeric: true }, { label: "Status" }]}
              empty="All sections marked."
            >
              {studentAtt.unmarkedSections.map((sec) => (
                <tr key={sec.sectionId}>
                  <td className="font-semibold">{sec.className} · {sec.sectionName}</td>
                  <td className="text-right tabular-nums">{sec.enrolledCount}</td>
                  <td><StatusPill tone="warning">Unmarked</StatusPill></td>
                </tr>
              ))}
            </WorkspaceTable>
          ) : (
            <DataState>Every active section has submitted attendance for {data.date}.</DataState>
          )}
        </Panel>

        <Panel
          title="Substitution gaps today"
          description={
            gaps.uncoveredPeriods > 0
              ? `${gaps.uncoveredPeriods} period(s) need cover for staff on approved leave.`
              : "No uncovered classes due to approved staff leave today."
          }
          action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "substitutions" })}>Assign cover</Button>}
        >
          {gaps.items?.length ? (
            <WorkspaceTable
              caption="Substitution gaps today"
              columns={[{ label: "Time" }, { label: "Class / Subject" }, { label: "Teacher on leave" }]}
              empty="No gaps."
            >
              {gaps.items.map((gap) => (
                <tr key={gap.entryId}>
                  <td className="whitespace-nowrap tabular-nums">{gap.startsAt}–{gap.endsAt}</td>
                  <td>
                    <span className="font-semibold">{gap.className} {gap.sectionName}</span>
                    <span className="block text-xs text-muted-foreground">{gap.subjectName}</span>
                  </td>
                  <td>{gap.teacherName}</td>
                </tr>
              ))}
            </WorkspaceTable>
          ) : (
            <DataState>All scheduled periods for absent staff are covered.</DataState>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Fee target vs collection"
          description={`Overdue: ${formatInr(fees.overduePaise)} · Pending verification: ${data.pendingFees.cheques} cheques, ${data.pendingFees.onlineOrders} online`}
          action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "finance/dues" })}>All dues</Button>}
        >
          <div className="space-y-3 border-b border-border p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Collected {formatInr(fees.collectedPaise)} of {formatInr(fees.targetPaise)}</span>
              <span className="font-bold tabular-nums">{fees.collectionRate !== null ? `${fees.collectionRate}%` : "—"}</span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[#e4f2f8]">
              <div
                className="h-full rounded-full bg-[#088F54] transition-all"
                style={{ width: `${Math.min(100, Math.max(0, fees.collectionRate ?? 0))}%` }}
              />
            </div>
          </div>
          {fees.topDefaulters?.length ? (
            <WorkspaceTable
              caption="Top fee defaulters"
              columns={[{ label: "Student" }, { label: "Dues", numeric: true }, { label: "Overdue", numeric: true }]}
              empty="No overdue fees."
            >
              {fees.topDefaulters.map((def) => (
                <tr key={def.studentId}>
                  <td>
                    <span className="font-semibold">{def.studentName}</span>
                    <span className="block text-xs text-muted-foreground">{def.admissionNumber || def.studentId} · Oldest: {def.oldestDueDate}</span>
                  </td>
                  <td className="text-right tabular-nums">{def.dueCount}</td>
                  <td className="text-right font-semibold tabular-nums text-destructive">{formatInr(def.overduePaise)}</td>
                </tr>
              ))}
            </WorkspaceTable>
          ) : (
            <DataState>No overdue fee defaulters in the current session.</DataState>
          )}
        </Panel>

        <Panel
          title="Transport & library alerts"
          action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "transport" })}>Open transport</Button>}
        >
          <div className="divide-y divide-border text-sm">
            <div className="flex items-start gap-3 px-4 py-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#00618F]/12 text-[#00618F]">
                <Bus size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Transport: {transport.expiredDocsCount} expired · {transport.expiringDocsCount} expiring ({transport.alertWindowDays || 30}d)
                </p>
                <p className="text-xs text-muted-foreground">
                  {transport.openIncidentsCount} open incidents ({transport.emergencyCount} emergency) · {transport.pendingMaintenanceCount} pending maintenance · {transport.underMaintenance} buses in shop
                </p>
                {transport.expiredDocs?.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-xs text-destructive">
                    {transport.expiredDocs.map((doc, idx) => (
                      <li key={`${doc.vehicleId}-${doc.docName}-${idx}`}>
                        {doc.vehicleNumber}: {doc.docName} expired on {doc.expiryDate}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="flex items-start gap-3 px-4 py-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#A848AB]/15 text-[#A848AB]">
                <BookOpen size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Library: {library.overdueCount} overdue · {library.dueSoonCount} due within 3 days
                </p>
                <p className="text-xs text-muted-foreground">
                  {library.activeLoans} active loans across {library.totalTitles} titles ({library.totalCopies} copies)
                </p>
                {library.overdueItems?.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                    {library.overdueItems.map((item) => (
                      <li key={item.id}>
                        <span className="font-medium text-foreground">{item.bookTitle}</span> ({item.accession}) · {item.studentName} · due {item.dueOn}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Recent pending leaves"
          description={`${data.pendingLeaves.count} total pending (${data.pendingLeaves.studentCount ?? 0} student, ${data.pendingLeaves.teacherCount ?? 0} staff shown)`}
          action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "leaves" })}>View all</Button>}
        >
          {data.pendingLeaves.items.length ? (
            <ul className="divide-y divide-border">
              {data.pendingLeaves.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold">
                      {item.applicantName || item.studentName}
                      <StatusPill tone={item.applicantType === "teacher" ? "info" : "muted"}>
                        {item.applicantType === "teacher" ? "Staff" : "Student"}
                      </StatusPill>
                    </p>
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
            <DataState>No pending leave requests.</DataState>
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
        title="Exams & pass rates"
        description={data.exams.overallPassRate !== null ? `Average pass rate across graded exams: ${data.exams.overallPassRate}%` : "No graded exam marks submitted yet."}
        action={<Button type="button" size="sm" variant="outline" onClick={() => onNavigate({ page: "exams" })}>Manage exams</Button>}
      >
        {data.exams.items.length ? (
          <WorkspaceTable
            caption="Exams and pass rates"
            columns={[
              { label: "Exam" },
              { label: "Status" },
              { label: "Appeared", numeric: true },
              { label: "Passed", numeric: true },
              { label: "Pass rate", numeric: true },
              { label: "Avg %", numeric: true },
            ]}
            empty="No exams scheduled yet."
          >
            {data.exams.items.map((exam) => (
              <tr key={exam.id}>
                <td>
                  <span className="flex items-center gap-2 font-semibold">
                    <CalendarCheck size={15} className="text-primary" aria-hidden="true" />
                    {exam.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {exam.examCode}{exam.resultDate ? ` · Result: ${exam.resultDate}` : ""}
                  </span>
                </td>
                <td>
                  <StatusPill tone={exam.status === "released" ? "success" : exam.isWindowOpen ? "warning" : "muted"}>
                    {exam.status === "released" ? "Released" : exam.isWindowOpen ? "Window open" : "Draft"}
                  </StatusPill>
                </td>
                <td className="text-right tabular-nums">{exam.stats?.appeared ?? 0}</td>
                <td className="text-right tabular-nums">{exam.stats?.passed ?? 0}</td>
                <td className="text-right font-semibold tabular-nums">
                  {exam.stats?.passRate !== null && exam.stats?.passRate !== undefined ? `${exam.stats.passRate}%` : "—"}
                </td>
                <td className="text-right tabular-nums">
                  {exam.stats?.averagePct !== null && exam.stats?.averagePct !== undefined ? `${exam.stats.averagePct}%` : "—"}
                </td>
              </tr>
            ))}
          </WorkspaceTable>
        ) : (
          <DataState>No exams scheduled yet.</DataState>
        )}
      </Panel>
    </div>
  );
}
