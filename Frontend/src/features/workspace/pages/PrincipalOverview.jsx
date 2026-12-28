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

function KpiCard({ title, value, subtitle, icon: Icon, variant = "purple", onClick }) {
  const palette = {
    purple: {
      card: "bg-[#5c6bff] text-white shadow-[0_8px_20px_rgba(92,107,255,0.26)]",
      pillText: "text-[#5c6bff]",
      wave: "#808cff",
    },
    green: {
      card: "bg-[#0d8a6a] text-white shadow-[0_8px_20px_rgba(13,138,106,0.22)]",
      pillText: "text-[#0d8a6a]",
      wave: "#2eb38f",
    },
    sky: {
      card: "bg-[#5c6bff] text-white shadow-[0_8px_20px_rgba(92,107,255,0.26)]",
      pillText: "text-[#5c6bff]",
      wave: "#808cff",
    },
    teal: {
      card: "bg-[#f5bc42] text-[#171936] shadow-[0_8px_20px_rgba(245,188,66,0.24)]",
      pillText: "text-[#b06e06]",
      wave: "#ffd16b",
    },
    orange: {
      card: "bg-[#f05d43] text-white shadow-[0_8px_20px_rgba(240,93,67,0.24)]",
      pillText: "text-[#f05d43]",
      wave: "#ff856e",
    },
    indigo: {
      card: "bg-[#141533] text-white shadow-[0_8px_20px_rgba(20,21,51,0.24)]",
      pillText: "text-[#141533]",
      wave: "#2e3168",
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
      <section className="rounded-2xl border border-[#D7E3F0] bg-white px-5 py-5 shadow-[0_2px_10px_rgba(10,59,110,0.06)] sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="hidden h-20 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#E6F1FC] p-1.5 sm:grid">
              <img
                src={schoolIcon}
                alt={schoolName ? `${schoolName} icon` : "School"}
                className="h-full w-full object-contain"
              />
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
            allUnmarked.length
              ? `${allUnmarked.length} section(s) have not submitted attendance yet (${studentAtt.unmarked} unmarked students).`
              : "All active sections have submitted attendance today."
          }
          action={
            <Button
              type="button"
              size="sm"
              className="rounded-full border border-[#93C5FD] bg-[#EFF6FF] px-3.5 font-bold text-[#0B63B6] hover:bg-[#DBEAFE]"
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
                  <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#4B647A]" aria-hidden="true" />
                  <input
                    type="search"
                    value={unmarkedSearch}
                    onChange={(e) => {
                      setUnmarkedSearch(e.target.value);
                      setUnmarkedPage(1);
                    }}
                    placeholder="Filter class or section…"
                    className="h-8 w-full rounded-full border border-[#D7E3F0] bg-[#F8FBFF] pr-3 pl-8 text-xs text-[#0A3B6E] placeholder:text-[#6B8196] focus:border-[#0B63B6] focus:outline-none"
                  />
                </div>
                <span className="inline-flex items-center rounded-full bg-[#FFF3E8] px-3 py-1 text-xs font-bold text-[#EA6A12] tabular-nums">
                  {filteredUnmarked.length} pending
                </span>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#D7E3F0]">
                <WorkspaceTable
                  caption="Unmarked sections today"
                  columns={[{ label: "Class & section" }, { label: "Enrolled", numeric: true }, { label: "Status" }]}
                  empty="No matching unmarked sections."
                >
                  {pagedUnmarked.map((sec) => (
                    <tr key={sec.sectionId} className="hover:bg-[#F4F9FF]">
                      <td className="font-semibold text-[#0A3B6E]">
                        {sec.className} · {sec.sectionName}
                      </td>
                      <td className="text-right font-semibold tabular-nums text-[#0B63B6]">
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
                <p className="text-xs font-medium text-[#4B647A] tabular-nums">
                  {filteredUnmarked.length
                    ? `Showing ${unmarkedStart + 1}–${Math.min(unmarkedStart + UNMARKED_PAGE_SIZE, filteredUnmarked.length)} of ${filteredUnmarked.length}`
                    : "0 results"}
                </p>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    className="rounded-full border border-[#D7E3F0] bg-white px-2.5 text-[#0A3B6E] hover:bg-[#EFF6FF] disabled:opacity-45"
                    disabled={currentUnmarkedPage <= 1}
                    onClick={() => setUnmarkedPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                    Prev
                  </Button>
                  <span className="rounded-full bg-[#0A3B6E] px-3 py-1 text-xs font-bold text-white tabular-nums">
                    {currentUnmarkedPage} / {unmarkedTotalPages}
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    className="rounded-full border border-[#D7E3F0] bg-white px-2.5 text-[#0A3B6E] hover:bg-[#EFF6FF] disabled:opacity-45"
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
              className="rounded-full border border-[#FDBA74] bg-[#FFF3E8] px-3.5 font-bold text-[#EA6A12] hover:bg-[#FFE6CF]"
              onClick={() => onNavigate({ page: "substitutions" })}
            >
              Assign cover
            </Button>
          }
        >
          {gaps.items?.length ? (
            <div className="p-4">
              <div className="overflow-hidden rounded-xl border border-[#D7E3F0]">
                <WorkspaceTable
                  caption="Substitution gaps today"
                  columns={[{ label: "Time" }, { label: "Class / Subject" }, { label: "Teacher on leave" }]}
                  empty="No gaps."
                >
                  {gaps.items.map((gap) => (
                    <tr key={gap.entryId} className="hover:bg-[#FFF9F3]">
                      <td className="whitespace-nowrap font-semibold tabular-nums text-[#EA6A12]">{gap.startsAt}–{gap.endsAt}</td>
                      <td>
                        <span className="font-semibold text-[#0A3B6E]">{gap.className} {gap.sectionName}</span>
                        <span className="block text-xs text-[#4B647A]">{gap.subjectName}</span>
                      </td>
                      <td className="font-medium text-[#0A3B6E]">{gap.teacherName}</td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            </div>
          ) : (
            <div className="m-4 flex items-center gap-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#1FA14B] text-white">
                <CalendarCheck size={18} aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-[#14532D]">All classes covered</p>
                <p className="text-xs text-[#166534]">All scheduled periods for absent staff are covered today.</p>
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
              className="rounded-full border border-[#7DD3FC] bg-[#E0F2FE] px-3.5 font-bold text-[#0284C7] hover:bg-[#BAE6FD]"
              onClick={() => onNavigate({ page: "finance/dues" })}
            >
              All dues
            </Button>
          }
        >
          <div className="space-y-3 border-b border-[#E6EEF6] p-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#EAF8EE] p-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#1FA14B]">Collected</p>
                <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#0A3B6E]">{formatInr(fees.collectedPaise)}</p>
              </div>
              <div className="rounded-xl bg-[#EBF4FF] p-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#0284C7]">Target</p>
                <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#0A3B6E]">{formatInr(fees.targetPaise)}</p>
              </div>
              <div className="rounded-xl bg-[#FFF3E8] p-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#EA6A12]">Overdue</p>
                <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#C2410C]">{formatInr(fees.overduePaise)}</p>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[#4B647A]">Session collection progress</span>
              <span className="rounded-full bg-[#E0F2FE] px-2.5 py-0.5 font-extrabold tabular-nums text-[#0284C7]">
                {fees.collectionRate !== null ? `${fees.collectionRate}%` : "—"}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[#E6EEF6]">
              <div
                className="h-full rounded-full bg-[#0284C7] transition-all"
                style={{ width: `${Math.min(100, Math.max(0, fees.collectionRate ?? 0))}%` }}
              />
            </div>
          </div>
          {fees.topDefaulters?.length ? (
            <div className="p-4">
              <div className="overflow-hidden rounded-xl border border-[#D7E3F0]">
                <WorkspaceTable
                  caption="Top fee defaulters"
                  columns={[{ label: "Student" }, { label: "Dues", numeric: true }, { label: "Overdue", numeric: true }]}
                  empty="No overdue fees."
                >
                  {fees.topDefaulters.map((def) => (
                    <tr key={def.studentId} className="hover:bg-[#F4F9FF]">
                      <td>
                        <span className="font-semibold text-[#0A3B6E]">{def.studentName}</span>
                        <span className="block text-xs text-[#4B647A]">{def.admissionNumber || def.studentId} · Oldest: {def.oldestDueDate}</span>
                      </td>
                      <td className="text-right font-semibold tabular-nums text-[#0B63B6]">{def.dueCount}</td>
                      <td className="text-right font-bold tabular-nums text-[#C2410C]">{formatInr(def.overduePaise)}</td>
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
              className="rounded-full border border-[#BFDBFE] bg-[#EEF2FF] px-3.5 font-bold text-[#1D54B5] hover:bg-[#E0E7FF]"
              onClick={() => onNavigate({ page: "transport" })}
            >
              Open transport
            </Button>
          }
        >
          <div className="space-y-3 p-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/70 p-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#1D54B5] text-white">
                <Bus size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-[#0A3B6E]">Transport fleet alerts</p>
                  <span className="rounded-full bg-[#FFF3E8] px-2.5 py-0.5 text-[11px] font-bold text-[#EA6A12] tabular-nums">
                    {transport.expiredDocsCount} expired · {transport.expiringDocsCount} expiring ({transport.alertWindowDays || 30}d)
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#4B647A]">
                  {transport.openIncidentsCount} open incidents ({transport.emergencyCount} emergency) · {transport.pendingMaintenanceCount} pending maintenance · {transport.underMaintenance} buses in shop
                </p>
                {transport.expiredDocs?.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {transport.expiredDocs.map((doc, idx) => (
                      <li
                        key={`${doc.vehicleId}-${doc.docName}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-xs font-semibold text-[#B91C1C]"
                      >
                        <AlertTriangle size={12} aria-hidden="true" />
                        {doc.vehicleNumber}: {doc.docName} expired on {doc.expiryDate}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-[#E9D5FF] bg-[#F3EFFE]/70 p-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#7B3FE4] text-white">
                <BookOpen size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-[#0A3B6E]">Library circulation</p>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#7B3FE4] tabular-nums">
                    {library.overdueCount} overdue · {library.dueSoonCount} due soon
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#4B647A]">
                  {library.activeLoans} active loans across {library.totalTitles} titles ({library.totalCopies} copies)
                </p>
                {library.overdueItems?.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-[#4B647A]">
                    {library.overdueItems.map((item) => (
                      <li key={item.id} className="rounded-lg bg-white/80 px-2.5 py-1">
                        <span className="font-semibold text-[#0A3B6E]">{item.bookTitle}</span> ({item.accession}) · {item.studentName} · due {item.dueOn}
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
              className="rounded-full border border-[#DDD6FE] bg-[#F3EFFE] px-3.5 font-bold text-[#7B3FE4] hover:bg-[#E7DDFC]"
              onClick={() => onNavigate({ page: "leaves" })}
            >
              View all
            </Button>
          }
        >
          {data.pendingLeaves.items.length ? (
            <ul className="divide-y divide-[#E6EEF6]">
              {data.pendingLeaves.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm hover:bg-[#F8FBFF]">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold text-[#0A3B6E]">
                      {item.applicantName || item.studentName}
                      <StatusPill tone={item.applicantType === "teacher" ? "info" : "muted"}>
                        {item.applicantType === "teacher" ? "Staff" : "Student"}
                      </StatusPill>
                    </p>
                    <p className="text-xs text-[#4B647A]">
                      {[item.className, item.sectionName].filter(Boolean).join(" · ")} · {item.startDate}
                      {item.endDate !== item.startDate ? ` to ${item.endDate}` : ""}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[#4B647A]">{item.reason}</p>
                  </div>
                  <StatusPill tone="warning">Pending</StatusPill>
                </li>
              ))}
            </ul>
          ) : (
            <div className="m-4 flex items-center gap-3 rounded-xl border border-[#DDD6FE] bg-[#F3EFFE]/60 p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#7B3FE4] text-white">
                <CalendarOff size={16} aria-hidden="true" />
              </span>
              <p className="text-sm font-semibold text-[#4C1D95]">No pending leave requests right now.</p>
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
              className="rounded-full border border-[#BBF7D0] bg-[#EAF8EE] px-3.5 font-bold text-[#1FA14B] hover:bg-[#D7F1DF]"
              onClick={() => onNavigate({ page: "admin-admissions" })}
            >
              View all
            </Button>
          }
        >
          {data.pendingAdmissions.items.length ? (
            <ul className="divide-y divide-[#E6EEF6]">
              {data.pendingAdmissions.items.map((app) => (
                <li key={app.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm hover:bg-[#F8FBFF]">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0A3B6E]">{app.studentName}</p>
                    <p className="text-xs text-[#4B647A]">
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
            <div className="m-4 flex items-center gap-3 rounded-xl border border-[#BBF7D0] bg-[#EAF8EE]/70 p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#1FA14B] text-white">
                <GraduationCap size={16} aria-hidden="true" />
              </span>
              <p className="text-sm font-semibold text-[#14532D]">No pending admission applications.</p>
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
            className="rounded-full border border-[#A5F3FC] bg-[#E6F6FA] px-3.5 font-bold text-[#0891B2] hover:bg-[#CFFAFE]"
            onClick={() => onNavigate({ page: "exams" })}
          >
            Manage exams
          </Button>
        }
      >
        {data.exams.items.length ? (
          <div className="p-4">
            <div className="overflow-hidden rounded-xl border border-[#D7E3F0]">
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
                  <tr key={exam.id} className="hover:bg-[#F4F9FF]">
                    <td>
                      <span className="flex items-center gap-2 font-semibold text-[#0A3B6E]">
                        <CalendarCheck size={15} className="text-[#0891B2]" aria-hidden="true" />
                        {exam.title}
                      </span>
                      <span className="block text-xs text-[#4B647A]">
                        {exam.examCode}{exam.resultDate ? ` · Result: ${exam.resultDate}` : ""}
                      </span>
                    </td>
                    <td>
                      <StatusPill tone={exam.status === "released" ? "success" : exam.isWindowOpen ? "warning" : "muted"}>
                        {exam.status === "released" ? "Released" : exam.isWindowOpen ? "Window open" : "Draft"}
                      </StatusPill>
                    </td>
                    <td className="text-right tabular-nums text-[#0A3B6E]">{exam.stats?.appeared ?? 0}</td>
                    <td className="text-right tabular-nums text-[#1FA14B] font-semibold">{exam.stats?.passed ?? 0}</td>
                    <td className="text-right font-bold tabular-nums text-[#0891B2]">
                      {exam.stats?.passRate !== null && exam.stats?.passRate !== undefined ? `${exam.stats.passRate}%` : "—"}
                    </td>
                    <td className="text-right font-semibold tabular-nums text-[#0A3B6E]">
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
