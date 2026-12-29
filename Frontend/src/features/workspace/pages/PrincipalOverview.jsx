import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bus,
  CalendarCheck,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileText,
  GraduationCap,
  Landmark,
  RefreshCw,
  Search,
  UserCheck,
  Zap,
} from "lucide-react";
import schoolIcon from "@/assets/school-icon.png";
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

function KpiCard({ title, value, subtitle, icon: Icon, variant = "teal", onClick }) {
  const palette = {
    teal: {
      card: "bg-[#069494] text-white shadow-xs",
      pillText: "text-[#069494]",
      iconWrap: "bg-white/20 text-white",
      titleText: "text-white/90",
      valText: "text-white",
      subText: "text-white/90",
      wave: "#FCE883",
    },
    yellow: {
      card: "bg-[#FCE883] text-[#142020] shadow-xs",
      pillText: "text-[#142020]",
      iconWrap: "bg-white/75 text-[#142020]",
      titleText: "text-[#142020]/85",
      valText: "text-[#142020]",
      subText: "text-[#142020]/85",
      wave: "#FF8243",
    },
    orange: {
      card: "bg-[#FF8243] text-white shadow-xs",
      pillText: "text-[#FF8243]",
      iconWrap: "bg-white/20 text-white",
      titleText: "text-white/90",
      valText: "text-white",
      subText: "text-white/90",
      wave: "#FCE883",
    },
    rust: {
      card: "bg-[#FFC0CB] text-[#142020] shadow-xs",
      pillText: "text-[#142020]",
      iconWrap: "bg-white/70 text-[#142020]",
      titleText: "text-[#142020]/85",
      valText: "text-[#142020]",
      subText: "text-[#142020]/85",
      wave: "#FCE883",
    },
  };
  const s = palette[variant] ?? palette.teal;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl p-5 text-left transition-all duration-150 hover:-translate-y-1 hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${s.card}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 320 90"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 w-full opacity-25"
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
        <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${s.iconWrap}`}>
          <Icon size={24} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <span className={`block text-[11px] font-bold uppercase tracking-wider ${s.titleText}`}>
            {title}
          </span>
          <span className={`mt-1 block text-4xl leading-none font-extrabold tabular-nums ${s.valText}`}>
            {value}
          </span>
        </div>
      </div>
      <div className="relative z-10 flex w-full flex-wrap items-center justify-between gap-2">
        <span className={`min-w-0 flex-1 truncate text-xs font-semibold ${s.subText}`}>{subtitle}</span>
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
  const [unmarkedPage, setUnmarkedPage] = useState(1);
  const [unmarkedSearch, setUnmarkedSearch] = useState("");
  const UNMARKED_PAGE_SIZE = 7;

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
  const allUnmarked = studentAtt.unmarkedSections ?? [];
  const filteredUnmarked = unmarkedSearch.trim()
    ? allUnmarked.filter((sec) =>
        `${sec.className} ${sec.sectionName}`.toLowerCase().includes(unmarkedSearch.trim().toLowerCase()),
      )
    : allUnmarked;
  const unmarkedTotalPages = Math.max(1, Math.ceil(filteredUnmarked.length / UNMARKED_PAGE_SIZE));
  const currentUnmarkedPage = Math.min(unmarkedPage, unmarkedTotalPages);
  const unmarkedStart = (currentUnmarkedPage - 1) * UNMARKED_PAGE_SIZE;
  const pagedUnmarked = filteredUnmarked.slice(unmarkedStart, unmarkedStart + UNMARKED_PAGE_SIZE);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#d5e0e0] border-t-4 border-t-[#FCE883] bg-white px-5 py-5 shadow-xs sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="hidden h-20 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-[#d5e0e0] bg-[#FFF8DB] p-1.5 sm:grid">
              <img
                src={schoolIcon}
                alt={schoolName ? `${schoolName} icon` : "School"}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full bg-[#FCE883] px-3 py-1 text-xs font-bold text-[#142020]">
                {schoolName}{data.session?.name ? ` · ${data.session.name}` : ""} · {data.date}
              </p>
              <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#069494] sm:text-3xl">
                Welcome back, {user?.fullName || "Principal"}
              </h1>
              <p className="mt-0.5 text-sm text-[#4c5e5e]">
                Executive view of attendance, fee collection, staffing coverage, exams, transport, and library alerts.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#069494] px-4 font-bold text-white shadow-xs hover:bg-[#FF8243]"
              disabled={Boolean(exporting)}
              onClick={() => handleExport("csv")}
            >
              <Download size={14} aria-hidden="true" />
              {exporting === "csv" ? "Exporting…" : "Export CSV"}
            </Button>
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#FF8243] px-4 font-bold text-white shadow-xs hover:bg-[#FFC0CB]"
              disabled={Boolean(exporting)}
              onClick={() => handleExport("pdf")}
            >
              <FileText size={14} aria-hidden="true" />
              {exporting === "pdf" ? "Exporting…" : "Export PDF"}
            </Button>
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#FCE883] px-4 font-bold text-[#142020] hover:bg-[#FF8243] hover:text-white"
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
          variant="teal"
          onClick={() => onNavigate({ page: "admin-attendance" })}
        />
        <KpiCard
          title="Staff attendance today"
          value={staffAtt.percentage !== null ? `${staffAtt.percentage}%` : "—"}
          subtitle={`${staffAtt.present}/${staffAtt.total} active · ${staffAtt.unmarked ?? 0} unmarked · ${staffAtt.pendingApprovals} pending`}
          icon={UserCheck}
          variant="yellow"
          onClick={() => onNavigate({ page: "teacher-attendance" })}
        />
        <KpiCard
          title="Fee collection (session)"
          value={fees.collectionRate !== null ? `${fees.collectionRate}%` : "—"}
          subtitle={`${formatInr(fees.collectedPaise)} / ${formatInr(fees.targetPaise)} · ${fees.defaultersCount} defaulters`}
          icon={Landmark}
          variant="orange"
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
          variant="rust"
          onClick={() => onNavigate({ page: "substitutions" })}
        />
        <KpiCard
          title="Transport & library alerts"
          value={totalAlerts}
          subtitle={`${transport.expiredDocsCount} expired docs · ${transport.openIncidentsCount} incidents · ${library.overdueCount} overdue books`}
          icon={AlertTriangle}
          variant={transport.emergencyCount > 0 ? "rust" : "yellow"}
          onClick={() => onNavigate({ page: "transport" })}
        />
      </div>

      <section className="rounded-2xl border border-[#d5e0e0] bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between gap-2 overflow-hidden rounded-xl">
          <div className="flex flex-1 items-center gap-2.5 bg-[#069494] px-4 py-2.5 text-white">
            <Zap size={16} className="fill-[#FCE883] text-[#FCE883]" aria-hidden="true" />
            <h2 className="text-sm font-extrabold tracking-wide uppercase">Quick Actions</h2>
          </div>
          <div className="hidden bg-[#FCE883] px-4 py-2.5 text-xs font-extrabold tracking-wide uppercase text-[#142020] sm:block">
            Principal Services
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: "Teaching oversight", icon: ClipboardCheck, page: "teaching-oversight", top: "border-t-[#069494]", badge: "bg-[#069494] text-white" },
            { label: `Review leaves (${data.pendingLeaves.count})`, icon: CalendarOff, page: "leaves", top: "border-t-[#FCE883]", badge: "bg-[#FCE883] text-[#142020]" },
            { label: `Admissions (${data.pendingAdmissions.count})`, icon: GraduationCap, page: "admin-admissions", top: "border-t-[#FF8243]", badge: "bg-[#FF8243] text-white" },
            { label: "Staff attendance", icon: UserCheck, page: "teacher-attendance", top: "border-t-[#FFC0CB]", badge: "bg-[#FFC0CB] text-[#142020]" },
            { label: "Substitutions", icon: CalendarCheck, page: "substitutions", top: "border-t-[#069494]", badge: "bg-[#069494] text-white" },
            { label: "Fee defaulters", icon: Landmark, page: "finance/dues", top: "border-t-[#FCE883]", badge: "bg-[#FCE883] text-[#142020]" },
            { label: "Results & marks", icon: BookOpen, page: "results", top: "border-t-[#FF8243]", badge: "bg-[#FF8243] text-white" },
          ].map(({ label, icon: TileIcon, page, top, badge }) => (
            <button
              key={page}
              type="button"
              onClick={() => onNavigate({ page })}
              className={`group flex flex-col items-center justify-center gap-2.5 rounded-xl border border-[#d5e0e0] border-t-3 ${top} bg-white px-3 py-4 text-center shadow-2xs transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#FFF8DB]`}
            >
              <span className={`grid size-11 place-items-center rounded-xl ${badge}`}>
                <TileIcon size={22} aria-hidden="true" />
              </span>
              <span className="text-xs font-bold leading-tight text-[#142020]">{label}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Unmarked sections today"
          description={
            allUnmarked.length
              ? `${allUnmarked.length} section(s) have not submitted attendance yet (${studentAtt.unmarked} unmarked students).`
              : "All active sections have submitted attendance today."
          }
          action={
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#069494] px-3.5 font-bold text-white hover:bg-[#FF8243]"
              onClick={() => onNavigate({ page: "admin-attendance" })}
            >
              Open register
            </Button>
          }
        >
          {allUnmarked.length ? (
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative min-w-[180px] flex-1 max-w-xs">
                  <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#4c5e5e]" aria-hidden="true" />
                  <input
                    type="search"
                    value={unmarkedSearch}
                    onChange={(e) => {
                      setUnmarkedSearch(e.target.value);
                      setUnmarkedPage(1);
                    }}
                    placeholder="Filter class or section…"
                    className="h-8 w-full rounded-full border border-[#9cb2b2] bg-white pr-3 pl-8 text-xs text-[#142020] placeholder:text-[#6b7f7f] focus:border-[#069494] focus:outline-none"
                  />
                </div>
                <span className="inline-flex items-center rounded-full bg-[#FFC0CB] px-3 py-1 text-xs font-bold text-[#142020] tabular-nums">
                  {filteredUnmarked.length} pending
                </span>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#d5e0e0]">
                <WorkspaceTable
                  caption="Unmarked sections today"
                  columns={[{ label: "Class & section" }, { label: "Enrolled", numeric: true }, { label: "Status" }]}
                  empty="No matching unmarked sections."
                >
                  {pagedUnmarked.map((sec) => (
                    <tr key={sec.sectionId} className="hover:bg-[#FFF8DB]">
                      <td className="font-semibold text-[#142020]">
                        {sec.className} · {sec.sectionName}
                      </td>
                      <td className="text-right font-semibold tabular-nums text-[#069494]">
                        {sec.enrolledCount}
                      </td>
                      <td>
                        <StatusPill tone="warning">Unmarked</StatusPill>
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-xs font-medium text-[#4c5e5e] tabular-nums">
                  {filteredUnmarked.length
                    ? `Showing ${unmarkedStart + 1}–${Math.min(unmarkedStart + UNMARKED_PAGE_SIZE, filteredUnmarked.length)} of ${filteredUnmarked.length}`
                    : "0 results"}
                </p>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    className="rounded-full border border-[#d5e0e0] bg-white px-2.5 text-[#142020] hover:bg-[#FCE883]/45 disabled:opacity-45"
                    disabled={currentUnmarkedPage <= 1}
                    onClick={() => setUnmarkedPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                    Prev
                  </Button>
                  <span className="rounded-full bg-[#069494] px-3 py-1 text-xs font-bold text-white tabular-nums">
                    {currentUnmarkedPage} / {unmarkedTotalPages}
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    className="rounded-full border border-[#d5e0e0] bg-white px-2.5 text-[#142020] hover:bg-[#FCE883]/45 disabled:opacity-45"
                    disabled={currentUnmarkedPage >= unmarkedTotalPages}
                    onClick={() => setUnmarkedPage((p) => Math.min(unmarkedTotalPages, p + 1))}
                  >
                    Next
                    <ChevronRight size={14} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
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
          action={
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#FF8243] px-3.5 font-bold text-white hover:bg-[#FFC0CB]"
              onClick={() => onNavigate({ page: "substitutions" })}
            >
              Assign cover
            </Button>
          }
        >
          {gaps.items?.length ? (
            <div className="p-4">
              <div className="overflow-hidden rounded-xl border border-[#d5e0e0]">
                <WorkspaceTable
                  caption="Substitution gaps today"
                  columns={[{ label: "Time" }, { label: "Class / Subject" }, { label: "Teacher on leave" }]}
                  empty="No gaps."
                >
                  {gaps.items.map((gap) => (
                    <tr key={gap.entryId} className="hover:bg-[#FFF8DB]">
                      <td className="whitespace-nowrap font-semibold tabular-nums text-[#FF8243]">{gap.startsAt}–{gap.endsAt}</td>
                      <td>
                        <span className="font-semibold text-[#142020]">{gap.className} {gap.sectionName}</span>
                        <span className="block text-xs text-[#4c5e5e]">{gap.subjectName}</span>
                      </td>
                      <td className="font-medium text-[#142020]">{gap.teacherName}</td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            </div>
          ) : (
            <div className="m-4 flex items-center gap-3 rounded-xl border border-[#069494]/35 bg-[#069494]/10 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#069494] text-white">
                <CalendarCheck size={18} aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-[#069494]">All classes covered</p>
                <p className="text-xs text-[#142020]/80">All scheduled periods for absent staff are covered today.</p>
              </div>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Fee target vs collection"
          description={`Overdue: ${formatInr(fees.overduePaise)} · Pending verification: ${data.pendingFees.cheques} cheques, ${data.pendingFees.onlineOrders} online`}
          action={
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#FCE883] px-3.5 font-bold text-[#142020] hover:bg-[#FF8243] hover:text-white"
              onClick={() => onNavigate({ page: "finance/dues" })}
            >
              All dues
            </Button>
          }
        >
          <div className="space-y-3 border-b border-[#d5e0e0] p-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#069494] p-2.5 text-white">
                <p className="text-[11px] font-bold uppercase tracking-wide text-white/85">Collected</p>
                <p className="mt-0.5 text-sm font-extrabold tabular-nums">{formatInr(fees.collectedPaise)}</p>
              </div>
              <div className="rounded-xl bg-[#FCE883] p-2.5 text-[#142020]">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#142020]/80">Target</p>
                <p className="mt-0.5 text-sm font-extrabold tabular-nums">{formatInr(fees.targetPaise)}</p>
              </div>
              <div className="rounded-xl bg-[#FFC0CB] p-2.5 text-[#142020]">
                <p className="text-[11px] font-bold uppercase tracking-wide text-white/85">Overdue</p>
                <p className="mt-0.5 text-sm font-extrabold tabular-nums">{formatInr(fees.overduePaise)}</p>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[#4c5e5e]">Session collection progress</span>
              <span className="rounded-full bg-[#FCE883] px-2.5 py-0.5 font-extrabold tabular-nums text-[#142020]">
                {fees.collectionRate !== null ? `${fees.collectionRate}%` : "—"}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[#eef3f3]">
              <div
                className="h-full rounded-full bg-[#069494] transition-all"
                style={{ width: `${Math.min(100, Math.max(0, fees.collectionRate ?? 0))}%` }}
              />
            </div>
          </div>
          {fees.topDefaulters?.length ? (
            <div className="p-4">
              <div className="overflow-hidden rounded-xl border border-[#d5e0e0]">
                <WorkspaceTable
                  caption="Top fee defaulters"
                  columns={[{ label: "Student" }, { label: "Dues", numeric: true }, { label: "Overdue", numeric: true }]}
                  empty="No overdue fees."
                >
                  {fees.topDefaulters.map((def) => (
                    <tr key={def.studentId} className="hover:bg-[#FFF8DB]">
                      <td>
                        <span className="font-semibold text-[#142020]">{def.studentName}</span>
                        <span className="block text-xs text-[#4c5e5e]">{def.admissionNumber || def.studentId} · Oldest: {def.oldestDueDate}</span>
                      </td>
                      <td className="text-right font-semibold tabular-nums text-[#069494]">{def.dueCount}</td>
                      <td className="text-right font-bold tabular-nums text-[#8F2D3E]">{formatInr(def.overduePaise)}</td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            </div>
          ) : (
            <DataState>No overdue fee defaulters in the current session.</DataState>
          )}
        </Panel>

        <Panel
          title="Transport & library alerts"
          description="Live compliance, maintenance, and overdue circulation summary."
          action={
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#069494] px-3.5 font-bold text-white hover:bg-[#FF8243]"
              onClick={() => onNavigate({ page: "transport" })}
            >
              Open transport
            </Button>
          }
        >
          <div className="space-y-3 p-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-[#FF8243]/35 bg-[#FF8243]/10 p-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#FF8243] text-white">
                <Bus size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-[#142020]">Transport fleet alerts</p>
                  <span className="rounded-full bg-[#FFC0CB] px-2.5 py-0.5 text-[11px] font-bold text-[#142020] tabular-nums">
                    {transport.expiredDocsCount} expired · {transport.expiringDocsCount} expiring ({transport.alertWindowDays || 30}d)
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#4c5e5e]">
                  {transport.openIncidentsCount} open incidents ({transport.emergencyCount} emergency) · {transport.pendingMaintenanceCount} pending maintenance · {transport.underMaintenance} buses in shop
                </p>
                {transport.expiredDocs?.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {transport.expiredDocs.map((doc, idx) => (
                      <li
                        key={`${doc.vehicleId}-${doc.docName}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFC0CB] bg-[#FFC0CB]/30 px-2.5 py-1 text-xs font-semibold text-[#142020]"
                      >
                        <AlertTriangle size={12} aria-hidden="true" />
                        {doc.vehicleNumber}: {doc.docName} expired on {doc.expiryDate}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-[#069494]/35 bg-[#069494]/10 p-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#069494] text-white">
                <BookOpen size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-[#142020]">Library circulation</p>
                  <span className="rounded-full bg-[#FCE883] px-2.5 py-0.5 text-[11px] font-bold text-[#142020] tabular-nums">
                    {library.overdueCount} overdue · {library.dueSoonCount} due soon
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#4c5e5e]">
                  {library.activeLoans} active loans across {library.totalTitles} titles ({library.totalCopies} copies)
                </p>
                {library.overdueItems?.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-[#4c5e5e]">
                    {library.overdueItems.map((item) => (
                      <li key={item.id} className="rounded-lg bg-white px-2.5 py-1">
                        <span className="font-semibold text-[#142020]">{item.bookTitle}</span> ({item.accession}) · {item.studentName} · due {item.dueOn}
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
          action={
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#FF8243] px-3.5 font-bold text-white hover:bg-[#FFC0CB]"
              onClick={() => onNavigate({ page: "leaves" })}
            >
              View all
            </Button>
          }
        >
          {data.pendingLeaves.items.length ? (
            <ul className="divide-y divide-[#eef3f3]">
              {data.pendingLeaves.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm hover:bg-[#FFF8DB]">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold text-[#142020]">
                      {item.applicantName || item.studentName}
                      <StatusPill tone={item.applicantType === "teacher" ? "info" : "muted"}>
                        {item.applicantType === "teacher" ? "Staff" : "Student"}
                      </StatusPill>
                    </p>
                    <p className="text-xs text-[#4c5e5e]">
                      {[item.className, item.sectionName].filter(Boolean).join(" · ")} · {item.startDate}
                      {item.endDate !== item.startDate ? ` to ${item.endDate}` : ""}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[#4c5e5e]">{item.reason}</p>
                  </div>
                  <StatusPill tone="warning">Pending</StatusPill>
                </li>
              ))}
            </ul>
          ) : (
            <div className="m-4 flex items-center gap-3 rounded-xl border border-[#FCE883] bg-[#FFF8DB] p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#FCE883] text-[#142020]">
                <CalendarOff size={16} aria-hidden="true" />
              </span>
              <p className="text-sm font-semibold text-[#142020]">No pending leave requests right now.</p>
            </div>
          )}
        </Panel>

        <Panel
          title="Recent pending admissions"
          description="Applications awaiting review or waitlist action."
          action={
            <Button
              type="button"
              size="sm"
              className="rounded-full border-0 bg-[#069494] px-3.5 font-bold text-white hover:bg-[#FF8243]"
              onClick={() => onNavigate({ page: "admin-admissions" })}
            >
              View all
            </Button>
          }
        >
          {data.pendingAdmissions.items.length ? (
            <ul className="divide-y divide-[#eef3f3]">
              {data.pendingAdmissions.items.map((app) => (
                <li key={app.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm hover:bg-[#FFF8DB]">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#142020]">{app.studentName}</p>
                    <p className="text-xs text-[#4c5e5e]">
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
            <div className="m-4 flex items-center gap-3 rounded-xl border border-[#069494]/35 bg-[#069494]/10 p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#069494] text-white">
                <GraduationCap size={16} aria-hidden="true" />
              </span>
              <p className="text-sm font-semibold text-[#069494]">No pending admission applications.</p>
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title="Exams & pass rates"
        description={data.exams.overallPassRate !== null ? `Average pass rate across graded exams: ${data.exams.overallPassRate}%` : "No graded exam marks submitted yet."}
        action={
          <Button
            type="button"
            size="sm"
            className="rounded-full border-0 bg-[#FCE883] px-3.5 font-bold text-[#142020] hover:bg-[#FF8243] hover:text-white"
            onClick={() => onNavigate({ page: "exams" })}
          >
            Manage exams
          </Button>
        }
      >
        {data.exams.items.length ? (
          <div className="p-4">
            <div className="overflow-hidden rounded-xl border border-[#d5e0e0]">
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
                  <tr key={exam.id} className="hover:bg-[#FFF8DB]">
                    <td>
                      <span className="flex items-center gap-2 font-semibold text-[#142020]">
                        <CalendarCheck size={15} className="text-[#069494]" aria-hidden="true" />
                        {exam.title}
                      </span>
                      <span className="block text-xs text-[#4c5e5e]">
                        {exam.examCode}{exam.resultDate ? ` · Result: ${exam.resultDate}` : ""}
                      </span>
                    </td>
                    <td>
                      <StatusPill tone={exam.status === "released" ? "success" : exam.isWindowOpen ? "warning" : "muted"}>
                        {exam.status === "released" ? "Released" : exam.isWindowOpen ? "Window open" : "Draft"}
                      </StatusPill>
                    </td>
                    <td className="text-right tabular-nums text-[#142020]">{exam.stats?.appeared ?? 0}</td>
                    <td className="text-right font-semibold tabular-nums text-[#069494]">{exam.stats?.passed ?? 0}</td>
                    <td className="text-right font-bold tabular-nums text-[#FF8243]">
                      {exam.stats?.passRate !== null && exam.stats?.passRate !== undefined ? `${exam.stats.passRate}%` : "—"}
                    </td>
                    <td className="text-right font-semibold tabular-nums text-[#142020]">
                      {exam.stats?.averagePct !== null && exam.stats?.averagePct !== undefined ? `${exam.stats.averagePct}%` : "—"}
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            </div>
          </div>
        ) : (
          <DataState>No exams scheduled yet.</DataState>
        )}
      </Panel>
    </div>
  );
}
