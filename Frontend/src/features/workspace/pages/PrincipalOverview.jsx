  import { useEffect, useMemo, useRef, useState } from "react";
  import {
    AlertTriangle,
    ArrowRight,
    BarChart3,
    BookOpen,
    Bus,
    CalendarCheck,
    CalendarOff,
    ChevronLeft,
    ChevronRight,
    ClipboardCheck,
    Clock,
    Download,
    FileBarChart2,
    FileText,
    GraduationCap,
    IndianRupee,
    Landmark,
    Search,
    Sparkles,
    UserCheck,
    UserPlus,
    Users,
    X,
    Zap,
  } from "lucide-react";
  import campusBanner from "@/assets/campus-banner.jpg";
  import aiBotImage from "@/assets/ai-assistant-bot.jpg";
  import { apiDownload, apiRequest } from "@/api/client.js";
  import { AIChatPanel } from "@/components/ai/AIChatPanel.jsx";
  import { Button } from "@/components/ui/button.jsx";
  import { Calendar } from "@/components/ui/calendar.jsx";
  import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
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

  function GradientKpiCard({ title, value, subtitle, icon: Icon, watermark: WatermarkIcon, gradient, cta, onClick }) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`group relative flex min-h-[126px] w-full flex-col justify-between overflow-hidden rounded-2xl p-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B63F6] ${gradient}`}
      >
        <div className="pointer-events-none absolute -right-3 -bottom-3 opacity-18 transition-transform duration-200 group-hover:scale-105">
          {WatermarkIcon && <WatermarkIcon size={88} aria-hidden="true" />}
        </div>

        <div className="relative z-10 flex items-start gap-3.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 backdrop-blur-[2px]">
            <Icon size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.8125rem] font-semibold text-white/92">{title}</p>
            <p className="mt-1 truncate text-3xl leading-none font-extrabold tracking-tight tabular-nums">
              {value}
            </p>
          </div>
        </div>

        <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-white/90">{subtitle}</span>
          {cta && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#D96A00] shadow-xs transition-transform group-hover:translate-x-0.5">
              {cta} <ArrowRight size={12} aria-hidden="true" />
            </span>
          )}
        </div>
      </button>
    );
  }

  function AttendanceDonutChart({ studentAtt }) {
    const enrolled = Math.max(0, Number(studentAtt.totalEnrolled ?? studentAtt.total ?? 0));
    const present = Math.max(0, Number(studentAtt.present ?? 0));
    const late = Math.max(0, Number(studentAtt.late ?? 0));
    const absent = Math.max(0, Number(studentAtt.absent ?? 0));
    const unmarked = Math.max(0, Number(studentAtt.unmarked ?? 0));
    const marked = present + late + absent;
    const denom = marked > 0 ? marked : enrolled;

    const pct = (value) => (denom > 0 ? Number(((value / denom) * 100).toFixed(1)) : 0);
    const presentPct = pct(present);
    const absentPct = pct(absent);
    const latePct = pct(late);
    const overallLabel = studentAtt.percentage !== null && studentAtt.percentage !== undefined
      ? `${studentAtt.percentage}%`
      : "—";

    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    const segments = [
      { key: "present", label: "Present", value: present, pct: presentPct, color: "#0FA968" },
      { key: "absent", label: "Absent", value: absent, pct: absentPct, color: "#F59E0B" },
      { key: "late", label: "Late", value: late, pct: latePct, color: "#0B63F6" },
    ];

    const arcSegments = segments.reduce((acc, seg) => {
      const prevOffset = acc.length ? acc[acc.length - 1].offset + acc[acc.length - 1].dash : 0;
      const dash = denom > 0 ? (seg.value / denom) * circumference : 0;
      acc.push({ ...seg, dash, offset: prevOffset });
      return acc;
    }, []);

    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 p-5 sm:flex-row sm:justify-between">
        <div className="relative size-38 shrink-0">
          <svg viewBox="0 0 144 144" className="size-full -rotate-90" role="img" aria-label={`Overall attendance ${overallLabel}`}>
            <circle cx="72" cy="72" r={radius} fill="none" stroke="#E8EFF8" strokeWidth="18" />
            {arcSegments.map((seg) =>
              seg.dash > 0 ? (
                <circle
                  key={seg.key}
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeDasharray={`${seg.dash} ${circumference}`}
                  strokeDashoffset={-seg.offset}
                  strokeLinecap="butt"
                />
              ) : null,
            )}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl leading-none font-extrabold text-[#0F2342] tabular-nums">{overallLabel}</span>
            <span className="mt-1 text-[10px] leading-tight font-medium text-[#526682]">
              Overall
              <br />
              Attendance
            </span>
          </div>
        </div>

        <div className="w-full flex-1 space-y-3">
          {segments.map((seg) => (
            <div key={seg.key} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex items-center gap-2 font-medium text-[#334866]">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: seg.color }} aria-hidden="true" />
                {seg.label}
              </span>
              <span className="font-bold text-[#0F2342] tabular-nums">
                {denom > 0 ? `${seg.pct}%` : "—"}
              </span>
            </div>
          ))}
          <div className="border-t border-border/70 pt-2 text-xs text-muted-foreground tabular-nums">
            {unmarked > 0 ? `${unmarked} unmarked · ${enrolled} enrolled` : `${marked} of ${enrolled} marked today`}
          </div>
        </div>
      </div>
    );
  }

  function ExamPerformanceChart({ exams, onNavigate }) {
    const barColors = ["#0B63F6", "#10B981", "#F59E0B", "#8B5CF6", "#06B6D4"];
    const graded = (exams?.items ?? [])
      .filter((exam) => exam.stats?.passRate !== null && exam.stats?.passRate !== undefined)
      .slice(0, 5);

    if (!graded.length) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-6 text-center">
          <span className="grid size-11 place-items-center rounded-2xl bg-[#EEF4FC] text-[#0B63F6]">
            <BarChart3 size={22} aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold text-[#0F2342]">No graded exams yet</p>
          <p className="max-w-xs text-xs text-muted-foreground">
            {exams?.totalCount
              ? `${exams.totalCount} exam(s) scheduled. Pass rates will appear once marks are submitted.`
              : "Schedule an exam to track live class and pass-rate performance here."}
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ page: "exams" })}
            className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#EEF4FC] px-3 py-1 text-xs font-bold text-[#0B63F6] hover:bg-[#DCE9FC]"
          >
            Open Exams <ArrowRight size={12} aria-hidden="true" />
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-1 flex-col justify-end p-5 pt-3">
        <div className="relative flex h-40 items-end justify-around gap-3 border-b border-border/80 px-2 pb-1">
          {[100, 75, 50, 25].map((tick) => (
            <div
              key={tick}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border/60"
              style={{ bottom: `${tick}%` }}
            />
          ))}
          {graded.map((exam, idx) => {
            const val = Math.max(0, Math.min(100, Number(exam.stats.passRate)));
            return (
              <div key={exam.id} className="relative z-10 flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] font-bold text-[#0F2342] tabular-nums">{val}%</span>
                <div
                  className="w-full max-w-10 rounded-t-lg transition-all duration-300"
                  style={{
                    height: `${Math.max(8, val)}%`,
                    backgroundColor: barColors[idx % barColors.length],
                  }}
                  title={`${exam.title}: ${val}% pass rate`}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex items-start justify-around gap-3 px-2">
          {graded.map((exam) => (
            <span
              key={exam.id}
              className="flex-1 truncate text-center text-[11px] font-medium text-[#526682]"
              title={exam.title}
            >
              {exam.examCode || exam.title}
            </span>
          ))}
        </div>
      </div>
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
    const [markedSectionIds, setMarkedSectionIds] = useState(() => new Set());
    const [duesModalOpen, setDuesModalOpen] = useState(false);
    const [remindedIds, setRemindedIds] = useState(() => new Set());
    const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
    const [calendarOpen, setCalendarOpen] = useState(false);
    const [selectedDate, setSelectedDate] = useState(null);
    const calendarRef = useRef(null);
    const [toasts, setToasts] = useState([]);
    const toastSeq = useRef(0);
    const UNMARKED_PAGE_SIZE = 5;

    function pushToast(message, color = "#0B63F6", undoFn = null) {
      const id = ++toastSeq.current;
      setToasts((prev) => [...prev, { id, message, color, undoFn }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, undoFn ? 4500 : 2800);
    }

    function dismissToast(id) {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }

    useEffect(() => {
      if (!calendarOpen) return undefined;
      function onKey(event) {
        if (event.key === "Escape") setCalendarOpen(false);
      }
      function onClickOutside(event) {
        if (calendarRef.current && !calendarRef.current.contains(event.target)) {
          setCalendarOpen(false);
        }
      }
      window.addEventListener("keydown", onKey);
      document.addEventListener("mousedown", onClickOutside);
      return () => {
        window.removeEventListener("keydown", onKey);
        document.removeEventListener("mousedown", onClickOutside);
      };
    }, [calendarOpen]);

    useEffect(() => {
      if (!aiDrawerOpen) return undefined;
      function onKey(event) {
        if (event.key === "Escape") setAiDrawerOpen(false);
      }
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [aiDrawerOpen]);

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

    const activities = useMemo(() => {
      if (!data) return [];
      const items = [];
      for (const app of (data.pendingAdmissions?.items ?? []).slice(0, 2)) {
        items.push({
          id: `adm-${app.id}`,
          dot: "#0B63F6",
          text: `Admission awaiting review: ${app.studentName} (${app.applyingClass || app.applicationReference})`,
          meta: app.status ? String(app.status).replace("_", " ") : "Pending",
          page: "admin-admissions",
        });
      }
      for (const leave of (data.pendingLeaves?.items ?? []).slice(0, 2)) {
        items.push({
          id: `leave-${leave.id}`,
          dot: "#F59E0B",
          text: `Leave request: ${leave.applicantName || leave.studentName}`,
          meta: leave.startDate,
          page: "leaves",
        });
      }
      for (const doc of (data.transportAlerts?.expiredDocs ?? []).slice(0, 2)) {
        items.push({
          id: `doc-${doc.vehicleId}-${doc.docName}`,
          dot: "#DC2626",
          text: `${doc.vehicleNumber}: ${doc.docName} expired`,
          meta: doc.expiryDate,
          page: "transport",
        });
      }
      for (const item of (data.libraryAlerts?.overdueItems ?? []).slice(0, 1)) {
        items.push({
          id: `lib-${item.id}`,
          dot: "#0891B2",
          text: `Overdue book: ${item.bookTitle} (${item.studentName})`,
          meta: `Due ${item.dueOn}`,
          page: "transport",
        });
      }
      if (items.length < 4 && (data.fees?.defaultersCount ?? 0) > 0) {
        items.push({
          id: "fee-defaulters",
          dot: "#6C3CE9",
          text: `${data.fees.defaultersCount} student(s) with overdue fees`,
          meta: formatInr(data.fees.overduePaise),
          page: "finance/dues",
        });
      }
      return items.slice(0, 4);
    }, [data]);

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

    const baseStudentAtt = data.studentAttendance;
    const rawUnmarked = baseStudentAtt.unmarkedSections ?? [];
    const optimisticPresentCount = rawUnmarked
      .filter((sec) => markedSectionIds.has(sec.sectionId))
      .reduce((sum, sec) => sum + Number(sec.enrolledCount || 0), 0);
    const optimisticMarkedSections = rawUnmarked.filter((sec) => markedSectionIds.has(sec.sectionId)).length;
    const allUnmarked = rawUnmarked.filter((sec) => !markedSectionIds.has(sec.sectionId));

    const totalStudents = baseStudentAtt.totalEnrolled ?? baseStudentAtt.total ?? 0;
    const effectivePresent = Number(baseStudentAtt.present ?? 0) + optimisticPresentCount;
    const effectiveLate = Number(baseStudentAtt.late ?? 0);
    const effectiveAbsent = Number(baseStudentAtt.absent ?? 0);
    const effectiveUnmarked = Math.max(0, Number(baseStudentAtt.unmarked ?? 0) - optimisticPresentCount);
    const effectiveMarkedTotal = effectivePresent + effectiveLate + effectiveAbsent;
    const effectivePct =
      optimisticPresentCount > 0 && totalStudents > 0
        ? Math.round((effectivePresent / totalStudents) * 100)
        : baseStudentAtt.percentage;

    const studentAtt = {
      ...baseStudentAtt,
      present: effectivePresent,
      unmarked: effectiveUnmarked,
      markedSectionsCount: Number(baseStudentAtt.markedSectionsCount ?? 0) + optimisticMarkedSections,
      percentage: effectiveMarkedTotal > 0 ? effectivePct : baseStudentAtt.percentage,
    };

    function handleMarkSection(sec) {
      setMarkedSectionIds((prev) => {
        const next = new Set(prev);
        next.add(sec.sectionId);
        return next;
      });
      pushToast(
        `Marked ${sec.className} · ${sec.sectionName} present (${sec.enrolledCount} students)`,
        "#0FA968",
        () => {
          setMarkedSectionIds((prev) => {
            const next = new Set(prev);
            next.delete(sec.sectionId);
            return next;
          });
        },
      );
    }

    function handleRemindOne(def) {
      setRemindedIds((prev) => {
        const next = new Set(prev);
        next.add(def.studentId);
        return next;
      });
      pushToast(`Reminder sent to ${def.studentName}'s guardian`, "#F59E0B");
    }

    function handleSendAllReminders() {
      const allIds = (fees.topDefaulters ?? []).map((d) => d.studentId);
      setRemindedIds(new Set(allIds));
      pushToast(`Reminders sent to all ${allIds.length} defaulters`, "#0FA968");
    }

    const staffAtt = data.staffAttendance;
    const fees = data.fees ?? {
      targetPaise: 0,
      collectedPaise: 0,
      pendingPaise: 0,
      overduePaise: 0,
      collectionRate: null,
      defaultersCount: 0,
      topDefaulters: [],
    };
    const gaps = data.leaveSubstitutionGaps ?? {
      teachersOnLeaveToday: 0,
      affectedPeriods: 0,
      coveredPeriods: 0,
      uncoveredPeriods: 0,
      items: [],
    };
    const transport = data.transportAlerts ?? {
      expiredDocsCount: 0,
      expiringDocsCount: 0,
      openIncidentsCount: 0,
      emergencyCount: 0,
      pendingMaintenanceCount: 0,
      expiredDocs: [],
      expiringDocs: [],
      recentIncidents: [],
    };
    const library = data.libraryAlerts ?? {
      activeLoans: 0,
      overdueCount: 0,
      dueSoonCount: 0,
      overdueItems: [],
    };
    const pendingFeesPaise = Number(fees.pendingPaise || Math.max(0, (fees.targetPaise || 0) - (fees.collectedPaise || 0)));

    const filteredUnmarked = unmarkedSearch.trim()
      ? allUnmarked.filter((sec) =>
          `${sec.className} ${sec.sectionName}`.toLowerCase().includes(unmarkedSearch.trim().toLowerCase()),
        )
      : allUnmarked;
    const unmarkedTotalPages = Math.max(1, Math.ceil(filteredUnmarked.length / UNMARKED_PAGE_SIZE));
    const currentUnmarkedPage = Math.min(unmarkedPage, unmarkedTotalPages);
    const unmarkedStart = (currentUnmarkedPage - 1) * UNMARKED_PAGE_SIZE;
    const pagedUnmarked = filteredUnmarked.slice(unmarkedStart, unmarkedStart + UNMARKED_PAGE_SIZE);

    const displayName = user?.fullName || "Principal";
    const activeDate = selectedDate ?? (data.date ? new Date(`${data.date}T00:00:00`) : new Date());
    const formattedToday = Number.isNaN(activeDate.getTime())
      ? data.date || ""
      : new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(activeDate);

    return (
      <div className="space-y-4">
        {/* Top Hero Row: Left Campus Hero Banner + Separate Right Date/Quote Card */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
          <section className="relative overflow-hidden rounded-2xl border border-[#DCE8F8] bg-gradient-to-r from-[#EBF3FE] via-[#E2EEFD] to-[#D6EAFF] text-[#08254F] shadow-[0_6px_20px_rgba(11,99,246,0.08)]">
            {/* Campus photo filling left side cleanly with seamless fade */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 hidden w-[58%] overflow-hidden sm:block"
            >
              <img
                src={campusBanner}
                alt=""
                className="h-full w-full object-cover object-left opacity-95"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#E4EEFD]/45 via-60% to-[#E1ECFC]" />
            </div>

            {/* Subtle watermark emblem in bottom-right corner */}
            <GraduationCap
              size={128}
              strokeWidth={1.2}
              aria-hidden="true"
              className="pointer-events-none absolute -right-5 -bottom-6 text-[#0B63F6]/[0.06]"
            />

            <div className="relative z-10 flex min-h-[164px] flex-col items-end justify-center gap-3 px-6 py-6 text-right sm:pr-8">
              <div>
                <h1 className="text-[1.65rem] leading-[1.14] font-extrabold tracking-[-0.025em] text-[#08254F] sm:text-[2.1rem]">
                  Welcome back, <span className="text-[#0B63F6]">{displayName}!</span>
                </h1>
                <p className="mt-2 text-[0.92rem] font-medium text-[#355073]">
                  Here&apos;s a live snapshot of campus operations at {schoolName}.
                </p>
              </div>

              <span className="h-1 w-20 rounded-full bg-gradient-to-r from-[#F59E0B] to-[#FCD34D]" aria-hidden="true" />

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-0.5">
                <Button
                  type="button"
                  size="sm"
                  className="h-9 rounded-full border-0 bg-[#123A78] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#0B2959]"
                  disabled={Boolean(exporting)}
                  onClick={() => handleExport("csv")}
                >
                  <Download size={14} aria-hidden="true" />
                  {exporting === "csv" ? "Exporting…" : "Export Reports"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-9 rounded-full border-0 bg-[#0FA968] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#0B8753]"
                  disabled={Boolean(exporting)}
                  onClick={() => handleExport("pdf")}
                >
                  <FileText size={14} aria-hidden="true" />
                  {exporting === "pdf" ? "Generating…" : "Generate Reports"}
                </Button>
              </div>
            </div>
          </section>

          {/* Right Companion Card: Today & Motivational Quote */}
          <div ref={calendarRef} className="relative">
            <aside className="relative flex h-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[#DCE8F8] bg-white p-5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-6 -bottom-8 size-28 rounded-full bg-gradient-to-br from-[#0B63F6]/12 via-[#F59E0B]/10 to-transparent blur-xl"
              />
              <button
                type="button"
                aria-expanded={calendarOpen}
                aria-label="Open calendar"
                onClick={() => setCalendarOpen((open) => !open)}
                className="relative z-10 -m-1.5 flex w-[calc(100%+0.75rem)] items-center gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-[#F4F8FF] focus-visible:outline-2 focus-visible:outline-[#0B63F6]"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#EEF4FF] text-[#0B63F6]">
                  <Clock size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Today</p>
                  <p className="truncate text-[0.875rem] font-extrabold text-[#08254F] tabular-nums">
                    {formattedToday}
                  </p>
                </div>
              </button>

              <div className="relative z-10 border-t border-[#EEF2F6] pt-3.5">
                <p className="text-[0.875rem] leading-[1.45] font-semibold text-[#08254F] italic">
                  “Education is the key to a brighter future.”
                </p>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="h-1 w-16 rounded-full bg-gradient-to-r from-[#F59E0B] to-[#FCD34D]" aria-hidden="true" />
                  {data.session?.name && (
                    <span className="rounded-full bg-[#EEF4FF] px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap tabular-nums text-[#0B63F6]">
                      {data.session.name}
                    </span>
                  )}
                </div>
              </div>
            </aside>

            {calendarOpen && (
              <div className="absolute top-[calc(100%+0.5rem)] right-0 z-40 rounded-2xl border border-[#DCE8F8] bg-white p-2 shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]">
                <Calendar
                  mode="single"
                  selected={activeDate}
                  defaultMonth={activeDate}
                  onSelect={(day) => {
                    if (day) setSelectedDate(day);
                    setCalendarOpen(false);
                  }}
                  className="bg-white"
                />
              </div>
            )}
          </div>
        </div>

        {exportError && <DataState kind="error">{exportError}</DataState>}

        {/* 4 Vibrant Gradient KPI Cards matching reference */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <GradientKpiCard
            title="Total Students"
            value={totalStudents.toLocaleString("en-IN")}
            subtitle={
              studentAtt.percentage !== null
                ? `${studentAtt.percentage}% attendance · ${studentAtt.markedSectionsCount ?? 0}/${studentAtt.totalSectionsCount ?? 0} sections`
                : `${studentAtt.markedSectionsCount ?? 0}/${studentAtt.totalSectionsCount ?? 0} sections marked`
            }
            icon={GraduationCap}
            watermark={Users}
            gradient="bg-gradient-to-br from-[#0B63F6] via-[#1372F2] to-[#2594F5]"
            onClick={() => onNavigate({ page: "students" })}
          />
          <GradientKpiCard
            title="Total Staff"
            value={Number(staffAtt.total ?? 0).toLocaleString("en-IN")}
            subtitle={`${staffAtt.present} present · ${staffAtt.pendingApprovals ?? 0} pending approvals`}
            icon={Users}
            watermark={UserCheck}
            gradient="bg-gradient-to-br from-[#0FA968] via-[#11B36F] to-[#22C581]"
            onClick={() => onNavigate({ page: "teacher-attendance" })}
          />
          <GradientKpiCard
            title="Fee Collection (Session)"
            value={formatInr(fees.collectedPaise)}
            subtitle={
              fees.collectionRate !== null
                ? `${fees.collectionRate}% of ${formatInr(fees.targetPaise)} target`
                : `Target: ${formatInr(fees.targetPaise)}`
            }
            icon={BookOpen}
            watermark={IndianRupee}
            gradient="bg-gradient-to-br from-[#6C3CE9] via-[#7E43EE] to-[#9F5AF9]"
            onClick={() => onNavigate({ page: "finance" })}
          />
          <GradientKpiCard
            title="Pending Fees"
            value={formatInr(pendingFeesPaise)}
            subtitle={`${fees.defaultersCount ?? 0} defaulters`}
            icon={CalendarCheck}
            watermark={Landmark}
            gradient="bg-gradient-to-br from-[#F57C00] via-[#FB8C00] to-[#FFB300]"
            cta="View Details"
            onClick={() => setDuesModalOpen(true)}
          />
        </div>

        {/* Middle 3-Column Analytics Row matching reference */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Attendance Overview */}
          <section className="flex flex-col rounded-2xl border border-border/80 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)] lg:col-span-4">
            <header className="flex items-center justify-between gap-2 px-5 pt-4">
              <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
                <BarChart3 size={17} className="text-[#0B63F6]" aria-hidden="true" />
                Attendance Overview
              </h2>
              <button
                type="button"
                onClick={() => onNavigate({ page: "admin-attendance" })}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0B63F6] hover:underline"
              >
                View Details <ArrowRight size={12} aria-hidden="true" />
              </button>
            </header>
            <AttendanceDonutChart studentAtt={studentAtt} />
          </section>

          {/* Academic Performance */}
          <section className="flex flex-col rounded-2xl border border-border/80 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)] lg:col-span-4">
            <header className="flex items-center justify-between gap-2 px-5 pt-4">
              <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
                <FileBarChart2 size={17} className="text-[#0B63F6]" aria-hidden="true" />
                Academic Performance
              </h2>
              <button
                type="button"
                onClick={() => onNavigate({ page: "exams" })}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0B63F6] hover:underline"
              >
                View Details <ArrowRight size={12} aria-hidden="true" />
              </button>
            </header>
            <ExamPerformanceChart exams={data.exams} onNavigate={onNavigate} />
          </section>

          {/* Recent Activities */}
          <section className="flex flex-col rounded-2xl border border-border/80 bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)] lg:col-span-4">
            <header className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
              <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
                <Zap size={17} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                Recent Activities
              </h2>
              <button
                type="button"
                onClick={() => onNavigate({ page: "leaves" })}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0B63F6] hover:underline"
              >
                View All <ArrowRight size={12} aria-hidden="true" />
              </button>
            </header>
            {activities.length ? (
              <ul className="flex-1 divide-y divide-border/70 px-5 pb-3">
                {activities.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: item.page })}
                      className="flex w-full items-start gap-3 py-2.5 text-left transition-colors hover:text-[#0B63F6]"
                    >
                      <span
                        className="mt-1.5 size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.dot }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.8125rem] font-semibold text-[#0F2342]">
                          {item.text}
                        </span>
                        <span className="block text-[11px] text-[#64748B] capitalize">{item.meta}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-6 text-center">
                <CalendarCheck size={24} className="text-[#0FA968]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#0F2342]">All caught up!</p>
                <p className="text-xs text-muted-foreground">No urgent alerts, pending leaves, or overdue items.</p>
              </div>
            )}
          </section>
        </div>

        {/* Bottom 2-Card Row: Quick Access + AI Intelligence */}
        <div className="grid gap-4 lg:grid-cols-12">
          <section className="rounded-2xl border border-border/80 bg-white p-5 shadow-[0_4px_18px_rgba(15,35,66,0.045)] lg:col-span-7">
            <h2 className="mb-3.5 flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
              <Sparkles size={17} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
              Quick Access
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: "Add Student", icon: UserPlus, page: "admin-admissions", bg: "bg-[#E2EEFF] hover:bg-[#D1E4FF]", badge: "bg-[#0B63F6] text-white" },
                { label: "Create Report", icon: FileText, page: "attendance-reports", bg: "bg-[#DCFCE7] hover:bg-[#C6F6D5]", badge: "bg-[#0FA968] text-white" },
                { label: "Manage Attendance", icon: CalendarCheck, page: "admin-attendance", bg: "bg-[#F0E8FF] hover:bg-[#E4D5FF]", badge: "bg-[#6C3CE9] text-white" },
                { label: "View Fees", icon: IndianRupee, page: "finance", bg: "bg-[#FFF1D6] hover:bg-[#FFE3B0]", badge: "bg-[#F57C00] text-white" },
                { label: "Staff Roster", icon: UserCheck, page: "teacher-attendance", bg: "bg-[#D9F4F7] hover:bg-[#C0ECF2]", badge: "bg-[#0891B2] text-white" },
              ].map(({ label, icon: TileIcon, page, bg, badge }) => (
                <button
                  key={page}
                  type="button"
                  onClick={() => onNavigate({ page })}
                  className={`group flex flex-col items-center justify-center gap-2.5 rounded-2xl px-2.5 py-4 text-center transition-all duration-150 hover:-translate-y-0.5 ${bg}`}
                >
                  <span className={`grid size-10 place-items-center rounded-xl shadow-xs ${badge}`}>
                    <TileIcon size={19} aria-hidden="true" />
                  </span>
                  <span className="text-xs leading-tight font-bold text-[#0F2342]">{label}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E0E7FF] bg-gradient-to-br from-[#F3F5FF] via-[#EEF2FF] to-[#E6ECFF] p-5 shadow-[0_4px_18px_rgba(108,60,233,0.08)] lg:col-span-5">
            <div className="relative z-10 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[0.95rem] font-extrabold text-[#08254F]">
                <Sparkles size={17} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                AI Intelligence
              </h2>
              <button
                type="button"
                onClick={() => setAiDrawerOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-[#CBD5F5] bg-white/90 px-3 py-1 text-xs font-bold text-[#0B63F6] hover:bg-white"
              >
                Explore All <ArrowRight size={12} aria-hidden="true" />
              </button>
            </div>
            <div className="relative z-10 mt-3 flex items-center gap-4">
              <img
                src={aiBotImage}
                alt="AI Assistant"
                className="size-24 shrink-0 rounded-2xl object-cover shadow-sm sm:size-26"
              />
              <div className="min-w-0">
                <p className="text-[0.95rem] font-extrabold text-[#08254F]">Your AI Assistant is Ready!</p>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Get instant help with school management, attendance summaries, and executive insights.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setAiDrawerOpen(true)}
                  className="mt-3 h-8.5 rounded-full border-0 bg-gradient-to-r from-[#6C3CE9] to-[#8B5CF6] px-4 text-xs font-bold text-white shadow-sm hover:brightness-105"
                >
                  Open AI Assistant <ArrowRight size={13} aria-hidden="true" />
                </Button>
              </div>
            </div>
          </section>
        </div>

        {/* Balanced Asymmetric Operations Grid (Zero Dead Space) */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.38fr)_minmax(0,1fr)]">
          {/* LEFT COLUMN STACK: Tall tables */}
          <div className="flex min-w-0 flex-col gap-5">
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
                  className="rounded-full bg-[#0B63F6] px-3.5 text-xs font-bold text-white hover:bg-[#0850CA]"
                  onClick={() => onNavigate({ page: "admin-attendance" })}
                >
                  Open register
                </Button>
              }
            >
              {allUnmarked.length ? (
                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative min-w-[180px] max-w-xs flex-1">
                      <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                      <input
                        type="search"
                        value={unmarkedSearch}
                        onChange={(e) => {
                          setUnmarkedSearch(e.target.value);
                          setUnmarkedPage(1);
                        }}
                        placeholder="Filter class or section…"
                        className="h-8.5 w-full rounded-full border border-input bg-white pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-[#0B63F6] focus:outline-none"
                      />
                    </div>
                    <span className="inline-flex items-center rounded-full bg-[#FFF7E6] px-3 py-1 text-xs font-bold text-[#D97706] tabular-nums">
                      {filteredUnmarked.length} pending
                    </span>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-border">
                    <WorkspaceTable
                      caption="Unmarked sections today"
                      columns={[{ label: "Class & section" }, { label: "Enrolled", numeric: true }, { label: "Status" }, { label: "Action", numeric: true }]}
                      empty="No matching unmarked sections."
                      paginate={false}
                    >
                      {pagedUnmarked.map((sec) => (
                        <tr key={sec.sectionId}>
                          <td className="font-semibold text-foreground">
                            {sec.className} · {sec.sectionName}
                          </td>
                          <td className="text-right font-semibold tabular-nums text-[#0B63F6]">
                            {sec.enrolledCount}
                          </td>
                          <td>
                            <StatusPill tone="warning">Unmarked</StatusPill>
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => handleMarkSection(sec)}
                              className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-bold text-[#047857] transition-colors hover:border-[#0FA968] hover:bg-[#0FA968] hover:text-white"
                            >
                              Mark
                            </button>
                          </td>
                        </tr>
                      ))}
                    </WorkspaceTable>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-xs font-medium text-muted-foreground tabular-nums">
                      {filteredUnmarked.length
                        ? `Showing ${unmarkedStart + 1}–${Math.min(unmarkedStart + UNMARKED_PAGE_SIZE, filteredUnmarked.length)} of ${filteredUnmarked.length}`
                        : "0 results"}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="rounded-full bg-white px-2.5 disabled:opacity-45"
                        disabled={currentUnmarkedPage <= 1}
                        onClick={() => setUnmarkedPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft size={14} aria-hidden="true" />
                        Prev
                      </Button>
                      <span className="rounded-full bg-[#0B63F6] px-3 py-1 text-xs font-bold text-white tabular-nums">
                        {currentUnmarkedPage} / {unmarkedTotalPages}
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="rounded-full bg-white px-2.5 disabled:opacity-45"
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
              title="Fee target vs collection"
              description={`Overdue: ${formatInr(fees.overduePaise)} · Pending verification: ${data.pendingFees.cheques} cheques, ${data.pendingFees.onlineOrders} online`}
              action={
                <Button
                  type="button"
                  size="sm"
                  className="rounded-full bg-[#6C3CE9] px-3.5 text-xs font-bold text-white hover:bg-[#5B2ED6]"
                  onClick={() => setDuesModalOpen(true)}
                >
                  All dues
                </Button>
              }
            >
              <div className="space-y-3 border-b border-border p-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-[#E6F8F0] p-3">
                    <p className="text-[11px] font-bold tracking-wide uppercase text-[#0B8753]">Collected</p>
                    <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#0F2342]">{formatInr(fees.collectedPaise)}</p>
                  </div>
                  <div className="rounded-xl bg-[#E8F1FF] p-3">
                    <p className="text-[11px] font-bold tracking-wide uppercase text-[#0B63F6]">Target</p>
                    <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#0F2342]">{formatInr(fees.targetPaise)}</p>
                  </div>
                  <div className="rounded-xl bg-[#FFF7E6] p-3">
                    <p className="text-[11px] font-bold tracking-wide uppercase text-[#D97706]">Overdue</p>
                    <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#0F2342]">{formatInr(fees.overduePaise)}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-muted-foreground">Session collection progress</span>
                  <span className="rounded-full bg-[#E8F1FF] px-2.5 py-0.5 font-extrabold tabular-nums text-[#0B63F6]">
                    {fees.collectionRate !== null ? `${fees.collectionRate}%` : "—"}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E8EFF8]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0B63F6] to-[#0FA968] transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, fees.collectionRate ?? 0))}%` }}
                  />
                </div>
              </div>
              {fees.topDefaulters?.length ? (
                <div className="space-y-2.5 p-4">
                  <div className="overflow-hidden rounded-xl border border-border">
                    <WorkspaceTable
                      caption="Top fee defaulters"
                      columns={[{ label: "Student" }, { label: "Dues", numeric: true }, { label: "Overdue", numeric: true }]}
                      empty="No overdue fees."
                      paginate={false}
                    >
                      {fees.topDefaulters.slice(0, 5).map((def) => (
                        <tr key={def.studentId}>
                          <td>
                            <span className="font-semibold text-foreground">{def.studentName}</span>
                            <span className="block text-xs text-muted-foreground">{def.admissionNumber || def.studentId} · Oldest: {def.oldestDueDate}</span>
                          </td>
                          <td className="text-right font-semibold tabular-nums text-[#0B63F6]">{def.dueCount}</td>
                          <td className="text-right font-bold tabular-nums text-destructive">{formatInr(def.overduePaise)}</td>
                        </tr>
                      ))}
                    </WorkspaceTable>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                    <span>Showing top {Math.min(5, fees.topDefaulters.length)} of {fees.defaultersCount ?? fees.topDefaulters.length} defaulters</span>
                    <button
                      type="button"
                      onClick={() => setDuesModalOpen(true)}
                      className="font-bold text-[#0B63F6] hover:underline"
                    >
                      View all ›
                    </button>
                  </div>
                </div>
              ) : (
                <DataState>No overdue fee defaulters in the current session.</DataState>
              )}
            </Panel>
          </div>

          {/* RIGHT COLUMN STACK: Compact status, alert & empty cards */}
          <div className="flex min-w-0 flex-col gap-5">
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
                  className="rounded-full bg-[#F57C00] px-3.5 text-xs font-bold text-white hover:bg-[#D96A00]"
                  onClick={() => onNavigate({ page: "substitutions" })}
                >
                  Assign cover
                </Button>
              }
            >
              {gaps.items?.length ? (
                <div className="p-4">
                  <div className="overflow-hidden rounded-xl border border-border">
                    <WorkspaceTable
                      caption="Substitution gaps today"
                      columns={[{ label: "Time" }, { label: "Class / Subject" }, { label: "Teacher on leave" }]}
                      empty="No gaps."
                    >
                      {gaps.items.map((gap) => (
                        <tr key={gap.entryId}>
                          <td className="whitespace-nowrap font-semibold tabular-nums text-[#D97706]">{gap.startsAt}–{gap.endsAt}</td>
                          <td>
                            <span className="font-semibold text-foreground">{gap.className} {gap.sectionName}</span>
                            <span className="block text-xs text-muted-foreground">{gap.subjectName}</span>
                          </td>
                          <td className="font-medium text-foreground">{gap.teacherName}</td>
                        </tr>
                      ))}
                    </WorkspaceTable>
                  </div>
                </div>
              ) : (
                <div className="m-4 flex items-center gap-3 rounded-xl border border-[#0FA968]/25 bg-[#E6F8F0] p-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#0FA968] text-white">
                    <CalendarCheck size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-[#0B8753]">All classes covered</p>
                    <p className="text-xs text-[#0F2342]/80">All scheduled periods for absent staff are covered today.</p>
                  </div>
                </div>
              )}
            </Panel>

            <Panel
              title="Transport & library alerts"
              description="Live compliance, maintenance, and overdue circulation summary."
              action={
                <Button
                  type="button"
                  size="sm"
                  className="rounded-full bg-[#08254F] px-3.5 text-xs font-bold text-white hover:bg-[#123A78]"
                  onClick={() => onNavigate({ page: "transport" })}
                >
                  Open transport
                </Button>
              }
            >
              <div className="space-y-3 p-4 text-sm">
                <div className="flex items-start gap-3 rounded-xl border border-[#F59E0B]/30 bg-[#FFF7E6] p-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#F57C00] text-white">
                    <Bus size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-foreground">Transport fleet alerts</p>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#D97706] tabular-nums">
                        {transport.expiredDocsCount} expired · {transport.expiringDocsCount} expiring ({transport.alertWindowDays || 30}d)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {transport.openIncidentsCount} open incidents ({transport.emergencyCount} emergency) · {transport.pendingMaintenanceCount} pending maintenance · {transport.underMaintenance} buses in shop
                    </p>
                    {transport.expiredDocs?.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {transport.expiredDocs.map((doc, idx) => (
                          <li
                            key={`${doc.vehicleId}-${doc.docName}-${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/20 bg-white px-2.5 py-1 text-xs font-semibold text-destructive"
                          >
                            <AlertTriangle size={12} aria-hidden="true" />
                            {doc.vehicleNumber}: {doc.docName} expired on {doc.expiryDate}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-xl border border-[#0B63F6]/20 bg-[#E8F1FF] p-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#0B63F6] text-white">
                    <BookOpen size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-foreground">Library circulation</p>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0B63F6] tabular-nums">
                        {library.overdueCount} overdue · {library.dueSoonCount} due soon
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {library.activeLoans} active loans across {library.totalTitles} titles ({library.totalCopies} copies)
                    </p>
                    {library.overdueItems?.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                        {library.overdueItems.map((item) => (
                          <li key={item.id} className="rounded-lg bg-white px-2.5 py-1">
                            <span className="font-semibold text-foreground">{item.bookTitle}</span> ({item.accession}) · {item.studentName} · due {item.dueOn}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </Panel>

            <Panel
              title="Recent pending leaves"
              description={`${data.pendingLeaves.count} total pending (${data.pendingLeaves.studentCount ?? 0} student, ${data.pendingLeaves.teacherCount ?? 0} staff shown)`}
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-full px-3.5 text-xs font-bold"
                  onClick={() => onNavigate({ page: "leaves" })}
                >
                  View all
                </Button>
              }
            >
              {data.pendingLeaves.items.length ? (
                <ul className="divide-y divide-border/70">
                  {data.pendingLeaves.items.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/50">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-semibold text-foreground">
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
                <div className="m-4 flex items-center gap-3 rounded-xl border border-border bg-muted/50 p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#FFF7E6] text-[#D97706]">
                    <CalendarOff size={16} aria-hidden="true" />
                  </span>
                  <p className="text-sm font-semibold text-foreground">No pending leave requests right now.</p>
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
                  variant="outline"
                  className="rounded-full px-3.5 text-xs font-bold"
                  onClick={() => onNavigate({ page: "admin-admissions" })}
                >
                  View all
                </Button>
              }
            >
              {data.pendingAdmissions.items.length ? (
                <ul className="divide-y divide-border/70">
                  {data.pendingAdmissions.items.map((app) => (
                    <li key={app.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/50">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{app.studentName}</p>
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
                <div className="m-4 flex items-center gap-3 rounded-xl border border-border bg-muted/50 p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#E8F1FF] text-[#0B63F6]">
                    <ClipboardCheck size={16} aria-hidden="true" />
                  </span>
                  <p className="text-sm font-semibold text-foreground">No pending admission applications.</p>
                </div>
              )}
            </Panel>
          </div>
        </div>

        <Panel
          title="Exams & pass rates"
          description={data.exams.overallPassRate !== null ? `Average pass rate across graded exams: ${data.exams.overallPassRate}%` : "No graded exam marks submitted yet."}
          action={
            <Button
              type="button"
              size="sm"
              className="rounded-full bg-[#0B63F6] px-3.5 text-xs font-bold text-white hover:bg-[#0850CA]"
              onClick={() => onNavigate({ page: "exams" })}
            >
              Manage exams
            </Button>
          }
        >
          {data.exams.items.length ? (
            <div className="p-4">
              <div className="overflow-hidden rounded-xl border border-border">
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
                        <span className="flex items-center gap-2 font-semibold text-foreground">
                          <CalendarCheck size={15} className="text-[#0B63F6]" aria-hidden="true" />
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
                      <td className="text-right tabular-nums text-foreground">{exam.stats?.appeared ?? 0}</td>
                      <td className="text-right font-semibold tabular-nums text-[#0FA968]">{exam.stats?.passed ?? 0}</td>
                      <td className="text-right font-bold tabular-nums text-[#0B63F6]">
                        {exam.stats?.passRate !== null && exam.stats?.passRate !== undefined ? `${exam.stats.passRate}%` : "—"}
                      </td>
                      <td className="text-right font-semibold tabular-nums text-foreground">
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

        {/* All Fee Defaulters Modal */}
        {duesModalOpen && (
          <ModalDialog
            title={`All Fee Defaulters (${fees.defaultersCount ?? fees.topDefaulters?.length ?? 0})`}
            description={`Total overdue: ${formatInr(fees.overduePaise)}${data.session?.name ? ` · Session ${data.session.name}` : ""}`}
            onClose={() => setDuesModalOpen(false)}
          >
            {fees.topDefaulters?.length ? (
              <div className="space-y-4">
                <div className="max-h-[52vh] overflow-auto rounded-xl border border-border">
                  <WorkspaceTable
                    caption="Fee defaulters list"
                    columns={[
                      { label: "Student" },
                      { label: "Dues", numeric: true },
                      { label: "Overdue", numeric: true },
                      { label: "Action", numeric: true },
                    ]}
                    empty="No overdue fees."
                    paginate={false}
                  >
                    {fees.topDefaulters.map((def) => {
                      const sent = remindedIds.has(def.studentId);
                      return (
                        <tr key={def.studentId}>
                          <td>
                            <span className="font-semibold text-foreground">{def.studentName}</span>
                            <span className="block text-xs text-muted-foreground tabular-nums">
                              {def.admissionNumber || def.studentId} · Oldest: {def.oldestDueDate}
                            </span>
                          </td>
                          <td className="text-right font-semibold tabular-nums text-[#0B63F6]">{def.dueCount}</td>
                          <td className="text-right font-bold tabular-nums text-destructive">{formatInr(def.overduePaise)}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              disabled={sent}
                              onClick={() => handleRemindOne(def)}
                              className={`rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                                sent
                                  ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                  : "border-border bg-white text-foreground hover:border-[#FDBA74] hover:bg-[#FFF7ED] hover:text-[#C2410C]"
                              }`}
                            >
                              {sent ? "Sent" : "Remind"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </WorkspaceTable>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDuesModalOpen(false);
                      onNavigate({ page: "finance/dues" });
                    }}
                    className="text-xs font-bold text-[#0B63F6] hover:underline"
                  >
                    Open full dues page ›
                  </button>
                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => setDuesModalOpen(false)}>
                      Close
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="rounded-full bg-[#6C3CE9] px-4 text-xs font-bold text-white hover:bg-[#5B2ED6]"
                      onClick={handleSendAllReminders}
                    >
                      Send all reminders
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <DataState>No overdue fee defaulters in the current session.</DataState>
            )}
          </ModalDialog>
        )}

        {/* Purple-Accented AI Assistant Slide-Over Drawer */}
        <div
          className={`fixed inset-0 z-50 flex justify-end transition-opacity duration-200 ${
            aiDrawerOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          }`}
          aria-hidden={!aiDrawerOpen}
        >
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px]"
            onClick={() => setAiDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal={aiDrawerOpen ? "true" : undefined}
            aria-label="AI Assistant"
            className={`relative z-10 flex h-full w-full max-w-[400px] flex-col bg-white shadow-[-12px_0_32px_rgba(15,23,42,0.14)] transition-transform duration-[240ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
              aiDrawerOpen ? "translate-x-0" : "translate-x-full"
            }`}
          >
            <header className="flex items-center justify-between border-b border-[#E1D6FA] bg-gradient-to-br from-[#F6F2FF] to-[#EEF2FF] px-5 py-4">
              <div>
                <h2 className="text-[0.98rem] font-extrabold text-[#1E1B4B]">AI Assistant</h2>
                <p className="text-xs font-medium text-[#6D28D9]">{schoolName} · Live insights</p>
              </div>
              <button
                type="button"
                aria-label="Close AI Assistant"
                onClick={() => setAiDrawerOpen(false)}
                className="grid size-8 place-items-center rounded-lg text-[#6D28D9] transition-colors hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-[#6C3CE9]"
              >
                <X size={16} />
              </button>
            </header>
            <div className="flex min-h-0 flex-1 flex-col">
              {aiDrawerOpen && (
                <AIChatPanel
                  compact
                  token={token}
                  assistantType="school"
                  title="AI Assistant"
                  description="Ask about attendance, overdue fees, or transport alerts."
                  suggestedQuestions={[
                    "Summarize today's attendance",
                    "Check overdue fees",
                    "Fleet compliance alerts",
                  ]}
                />
              )}
            </div>
          </aside>
        </div>

        {/* Toast Stack (with Undo support) */}
        <div className="pointer-events-none fixed right-5 bottom-5 z-[60] flex flex-col gap-2" aria-live="polite">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto inline-flex items-center gap-2.5 rounded-xl bg-[#0F172A] px-3.5 py-2.5 text-xs font-medium text-white shadow-[0_12px_28px_rgba(15,23,42,0.24)]"
            >
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: toast.color }} aria-hidden="true" />
              <span>{toast.message}</span>
              {toast.undoFn && (
                <button
                  type="button"
                  onClick={() => {
                    toast.undoFn();
                    dismissToast(toast.id);
                  }}
                  className="rounded-md px-1.5 py-0.5 text-xs font-bold text-[#60A5FA] hover:bg-white/12"
                >
                  Undo
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }
