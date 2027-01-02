import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Lock,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  getMyTeacherAttendance,
  submitMyTeacherAttendance,
} from "@/api/teacherAttendance.api.js";
import { apiRequest } from "@/api/client.js";
import { buildPdfDocumentHtml, escapePdfHtml, openAndPrintPdf } from "@/lib/pdfPrint.js";
import { cn } from "@/lib/utils.js";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STATUS_LABELS = { present: "Present", half_day: "Half day", absent: "Absent", leave: "Leave" };
const CIRC = 2 * Math.PI * 39;

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function parseIso(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function fmtLongDate(iso) {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long", day: "numeric", month: "short", year: "numeric",
  }).format(parseIso(iso));
}

function fmtMedDate(iso) {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
  }).format(parseIso(iso));
}

function fmtShortDate(iso) {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short", day: "numeric", month: "short",
  }).format(parseIso(iso));
}

function initialsOf(name) {
  return String(name || "T")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "T";
}

function recordVisualKey(r) {
  if (r.approvalStatus === "rejected") return "rejected";
  if (r.approvalStatus === "pending") return "pending";
  if (r.attendanceStatus === "present") return "approved-present";
  if (r.attendanceStatus === "half_day") return "halfday";
  if (r.attendanceStatus === "absent") return "absent";
  return "leave";
}

function statusPillClasses(status) {
  if (status === "present") return { cls: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]", dot: "#0FA968" };
  if (status === "half_day") return { cls: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]", dot: "#0B63F6" };
  if (status === "absent") return { cls: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]", dot: "#DC2626" };
  return { cls: "border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]", dot: "#64748B" };
}

function approvalPillClasses(approval) {
  if (approval === "approved") return { cls: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]", dot: "#0FA968", label: "Approved" };
  if (approval === "rejected") return { cls: "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]", dot: "#EA580C", label: "Rejected" };
  return { cls: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]", dot: "#F59E0B", label: "Pending" };
}

const CAL_STYLES = {
  "approved-present": { box: "border-[#A7F3D0] bg-[#ECFDF5]", dot: "#0FA968", text: "#047857" },
  pending: { box: "border-[#FDE68A] bg-[#FFFBEB]", dot: "#F59E0B", text: "#B45309" },
  halfday: { box: "border-[#BFDBFE] bg-[#EFF6FF]", dot: "#0B63F6", text: "#1D4ED8" },
  absent: { box: "border-[#FECACA] bg-[#FEF2F2]", dot: "#DC2626", text: "#B91C1C" },
  leave: { box: "border-[#CBD5E1] bg-[#F1F5F9]", dot: "#64748B", text: "#334155" },
  rejected: { box: "border-[#FED7AA] bg-[#FFF7ED]", dot: "#EA580C", text: "#C2410C" },
};

export function MyAttendanceView({ token }) {
  const todayIso = useMemo(() => todayIsoIST(), []);
  const todayDateObj = useMemo(() => parseIso(todayIso), [todayIso]);

  const [viewYear, setViewYear] = useState(todayDateObj.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayDateObj.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selectedStatus, setSelectedStatus] = useState("present");
  const [remarks, setRemarks] = useState("");

  const [rows, setRows] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [reload, setReload] = useState(0);

  // Filters
  const [legendFilter, setLegendFilter] = useState(null);
  const [histSearch, setHistSearch] = useState("");
  const [histStatus, setHistStatus] = useState("all");
  const [histApproval, setHistApproval] = useState("all");

  // Shift check-in / check-out
  const [punchState, setPunchState] = useState({ enabled: false, punch: null, shift: null });
  const [punchBusy, setPunchBusy] = useState(false);

  // Modal & toast
  const [detailDate, setDetailDate] = useState(null);
  const [toast, setToast] = useState(null);

  const monthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;

  function showToast(msg, color = "#0B63F6") {
    setToast({ msg, color, id: globalThis.crypto.randomUUID() });
  }

  useEffect(() => {
    if (!toast) return undefined;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const controller = new AbortController();
    getMyTeacherAttendance(token, { month: monthKey, page: 1, limit: 100 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setRows(res.items ?? []);
          setProfile(res.teacher ?? null);
          setError("");
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message || "Attendance could not be loaded.");
          setRows([]);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [token, monthKey, reload]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/hr/attendance/today", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setPunchState({ enabled: Boolean(res.enabled), punch: res.punch ?? null, shift: res.shift ?? null });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [token, reload]);

  const recordByDate = useMemo(() => {
    const map = new Map();
    for (const r of rows) {
      if (r.date) map.set(r.date, r);
    }
    return map;
  }, [rows]);

  const stats = useMemo(() => {
    let present = 0;
    let half = 0;
    let absent = 0;
    let leave = 0;
    let pending = 0;
    let approved = 0;
    let rejected = 0;

    for (const r of rows) {
      if (r.attendanceStatus === "present") present += 1;
      else if (r.attendanceStatus === "half_day") half += 1;
      else if (r.attendanceStatus === "absent") absent += 1;
      else if (r.attendanceStatus === "leave") leave += 1;

      if (r.approvalStatus === "pending") pending += 1;
      else if (r.approvalStatus === "approved") approved += 1;
      else if (r.approvalStatus === "rejected") rejected += 1;
    }

    const submitted = rows.length;
    const rate = submitted > 0 ? Math.round(((present + half * 0.5) / submitted) * 100) : 0;
    return { submitted, present, half, absent, leave, pending, approved, rejected, rate };
  }, [rows]);

  const filteredHistory = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return [...rows]
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
      .filter((r) => {
        if (histStatus !== "all" && r.attendanceStatus !== histStatus) return false;
        if (histApproval !== "all" && r.approvalStatus !== histApproval) return false;
        if (q && !`${fmtMedDate(r.date)} ${r.teacherRemarks || ""} ${r.principalRemarks || ""} ${STATUS_LABELS[r.attendanceStatus] || ""}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
  }, [rows, histSearch, histStatus, histApproval]);

  function selectDateIntoForm(iso, syncMonth = false) {
    setSelectedDate(iso);
    const existing = recordByDate.get(iso);
    if (existing) {
      setSelectedStatus(existing.attendanceStatus || "present");
      setRemarks(existing.teacherRemarks || "");
    } else {
      setSelectedStatus("present");
      setRemarks("");
    }
    if (syncMonth) {
      const dt = parseIso(iso);
      setViewYear(dt.getFullYear());
      setViewMonth(dt.getMonth());
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const existing = recordByDate.get(selectedDate);
    if (existing && existing.approvalStatus === "approved") return;
    setBusy(true);
    setError("");
    try {
      await submitMyTeacherAttendance(token, {
        date: selectedDate,
        attendanceStatus: selectedStatus,
        teacherRemarks: remarks.trim(),
      });
      showToast(
        existing
          ? `Updated attendance for ${fmtShortDate(selectedDate)}`
          : `Submitted ${STATUS_LABELS[selectedStatus]} for ${fmtShortDate(selectedDate)} · Pending approval`,
        "#F59E0B",
      );
      setRemarks("");
      setReload((n) => n + 1);
    } catch (err) {
      setError(err.message || "Attendance could not be submitted.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePunch(mode) {
    setPunchBusy(true);
    setError("");
    try {
      const res = await apiRequest(`/api/v1/hr/attendance/${mode}`, {
        method: "POST",
        token,
        body: JSON.stringify({ source: "web" }),
      });
      setPunchState((prev) => ({ ...prev, punch: res.punch ?? prev.punch }));
      showToast(mode === "check-in" ? "Checked in successfully" : "Checked out successfully", "#0FA968");
      setReload((n) => n + 1);
    } catch (err) {
      setError(err.message || `Could not ${mode}.`);
    } finally {
      setPunchBusy(false);
    }
  }

  function exportCsv() {
    if (!filteredHistory.length) {
      showToast(`No attendance records to export for ${MONTHS[viewMonth]} ${viewYear}`, "#D97706");
      return;
    }
    const cols = ["date", "attendanceStatus", "approvalStatus", "teacherRemarks", "principalRemarks"];
    const quote = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const csv = [cols.join(","), ...filteredHistory.map((r) => cols.map((k) => quote(r[k])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `my-attendance-${monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported my-attendance-${monthKey}.csv`, "#0FA968");
  }

  function printPdf() {
    const bodyRows = filteredHistory
      .map(
        (r) => `<tr>
          <td>${escapePdfHtml(r.date)}</td>
          <td>${escapePdfHtml(STATUS_LABELS[r.attendanceStatus] || r.attendanceStatus)}</td>
          <td>${escapePdfHtml(r.approvalStatus)}</td>
          <td>${escapePdfHtml(r.principalRemarks || r.teacherRemarks || "—")}</td>
        </tr>`,
      )
      .join("");
    const html = buildPdfDocumentHtml({
      title: `My Attendance — ${profile?.fullName || "Teacher"}`,
      subtitle: `${MONTHS[viewMonth]} ${viewYear}${profile?.employeeCode ? ` · ${profile.employeeCode}` : ""}`,
      stats: [
        { label: "Submitted", value: stats.submitted },
        { label: "Present", value: stats.present, tone: "green" },
        { label: "Pending", value: stats.pending, tone: "gold" },
        { label: "Rate", value: `${stats.rate}%`, tone: "green" },
      ],
      bodyHtml: `<table><thead><tr><th>Date</th><th>Status</th><th>Approval</th><th>Remarks</th></tr></thead><tbody>${bodyRows || `<tr><td colspan="4" style="text-align:center;">No records</td></tr>`}</tbody></table>`,
      signatures: ["Teacher", "Principal"],
    });
    openAndPrintPdf(html, `My_Attendance_${monthKey}`);
  }

  function scrollToHistory() {
    document.getElementById("my-att-history")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const existingSelected = recordByDate.get(selectedDate) ?? null;
  const formLocked = existingSelected?.approvalStatus === "approved";
  const selectedDateObj = parseIso(selectedDate);
  const isSelectedWeekend = selectedDateObj.getDay() === 0;
  const monthLabel = `${MONTHS[viewMonth]} ${viewYear}`;
  const monthShort = `${MONTHS_SHORT[viewMonth]} ${viewYear}`;

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const calOffset = firstDay === 0 ? 6 : firstDay - 1;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const segs = [
    { val: stats.present, color: "#0FA968" },
    { val: stats.half, color: "#0B63F6" },
    { val: stats.absent, color: "#DC2626" },
    { val: stats.leave, color: "#64748B" },
  ];
  const hasHistFilter = Boolean(histSearch.trim() || histStatus !== "all" || histApproval !== "all");
  const detailRec = detailDate ? recordByDate.get(detailDate) ?? null : null;

  return (
    <div className="space-y-4.5">
      {/* Row 1: Compact Page Header Card */}
      <section className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white px-5.5 py-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-[#0B63F6]" />
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[1.45rem] leading-tight font-extrabold tracking-[-0.025em] text-[#08254F]">
              My attendance
            </h1>
            <span className="inline-flex items-center rounded-full bg-[#0B63F6] px-2.5 py-0.5 text-[11px] font-bold text-white">
              Personal attendance, shifts, and approvals
            </span>
          </div>
          <p className="mt-1 text-[13px] font-medium text-[#334866]">
            Log your daily attendance, review your monthly calendar, and track Principal approvals.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSpinning(true);
            setReload((n) => n + 1);
            setTimeout(() => setSpinning(false), 550);
            showToast("Attendance data refreshed", "#0FA968");
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 text-[12.5px] font-semibold text-[#334866] transition-colors hover:border-[#FDE68A] hover:bg-[#FFFBEB] hover:text-[#B45309]"
        >
          <RefreshCw size={14} className={cn("text-[#F59E0B]", spinning && "animate-spin")} aria-hidden="true" />
          Refresh
        </button>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Row 2: 4 Vibrant Gradient KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Attendance summary">
        <div className="group relative flex min-h-[122px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#0FA968] via-[#11B36F] to-[#22C581] p-4.5 text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]">
          <ShieldCheck size={82} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
          <div className="relative z-10 flex items-center gap-3">
            <span className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-white/20">
              <ShieldCheck size={20} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold tracking-[0.05em] text-white/90 uppercase">Attendance Rate</p>
              <p className="mt-1 text-[1.85rem] leading-none font-extrabold tabular-nums">{stats.rate}%</p>
            </div>
          </div>
          <p className="relative z-10 mt-3 text-xs font-medium text-white/92 tabular-nums">
            Based on {stats.submitted} submitted day{stats.submitted === 1 ? "" : "s"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setHistStatus("all");
            setHistApproval("all");
            scrollToHistory();
          }}
          className="group relative flex min-h-[122px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B63F6] via-[#1372F2] to-[#2594F5] p-4.5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
        >
          <CalendarDays size={82} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
          <div className="relative z-10 flex items-center gap-3">
            <span className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-white/20">
              <CalendarDays size={20} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold tracking-[0.05em] text-white/90 uppercase">Submitted Days</p>
              <p className="mt-1 text-[1.85rem] leading-none font-extrabold tabular-nums">{stats.submitted}</p>
            </div>
          </div>
          <p className="relative z-10 mt-3 truncate text-xs font-medium text-white/92 tabular-nums">
            {monthLabel} · {stats.present} present
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setHistStatus("all");
            setHistApproval("pending");
            scrollToHistory();
          }}
          className="group relative flex min-h-[122px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#F57C00] via-[#FB8C00] to-[#FFB300] p-4.5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
        >
          <Clock size={82} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
          <div className="relative z-10 flex items-center gap-3">
            <span className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-white/20">
              <Clock size={20} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold tracking-[0.05em] text-white/90 uppercase">Pending Approval</p>
              <p className="mt-1 text-[1.85rem] leading-none font-extrabold tabular-nums">{stats.pending}</p>
            </div>
          </div>
          <p className="relative z-10 mt-3 text-xs font-medium text-white/92">Needs Principal review</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setHistStatus("all");
            setHistApproval("approved");
            scrollToHistory();
          }}
          className="group relative flex min-h-[122px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#6C3CE9] via-[#7E43EE] to-[#9F5AF9] p-4.5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
        >
          <ShieldCheck size={82} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
          <div className="relative z-10 flex items-center gap-3">
            <span className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-white/20">
              <ShieldCheck size={20} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold tracking-[0.05em] text-white/90 uppercase">Approved Days</p>
              <p className="mt-1 text-[1.85rem] leading-none font-extrabold tabular-nums">{stats.approved}</p>
            </div>
          </div>
          <p className="relative z-10 mt-3 text-xs font-medium text-white/92 tabular-nums">
            {stats.approved} approved · {stats.rejected} rejected
          </p>
        </button>
      </section>

      {/* Row 3: Asymmetric 2-Column Workspace */}
      <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.52fr)_356px]">
        {/* LEFT COLUMN */}
        <div className="min-w-0 space-y-4.5">
          {/* Optional Shift Check-In Strip */}
          {punchState.enabled && (
            <article className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#C7DCFE] bg-[#EEF4FF]/70 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-4 text-[13px]">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#08254F]">
                  <Clock size={15} className="text-[#0B63F6]" aria-hidden="true" />
                  {punchState.shift ? `${punchState.shift.name} (${punchState.shift.startTime}–${punchState.shift.endTime})` : "Shift check-in"}
                </span>
                <span className="text-[#334866] tabular-nums">
                  In: <strong>{punchState.punch?.checkInAt ? new Date(punchState.punch.checkInAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</strong>
                </span>
                <span className="text-[#334866] tabular-nums">
                  Out: <strong>{punchState.punch?.checkOutAt ? new Date(punchState.punch.checkOutAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</strong>
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={punchBusy || Boolean(punchState.punch?.checkInAt)}
                  onClick={() => handlePunch("check-in")}
                  className="inline-flex h-8.5 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA] disabled:opacity-45"
                >
                  {punchState.punch?.checkInAt ? "Checked In" : "Check In"}
                </button>
                <button
                  type="button"
                  disabled={punchBusy || !punchState.punch?.checkInAt || Boolean(punchState.punch?.checkOutAt)}
                  onClick={() => handlePunch("check-out")}
                  className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F] disabled:opacity-45"
                >
                  {punchState.punch?.checkOutAt ? "Checked Out" : "Check Out"}
                </button>
              </div>
            </article>
          )}

          {/* 1. Mark my attendance */}
          <article className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FDE68A] px-5 py-4">
              <div className="flex items-stretch gap-2.5">
                <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full bg-[#08254F]" />
                <div>
                  <h2 className="text-[1rem] font-extrabold text-[#08254F]">Mark my attendance</h2>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Submit your daily attendance. It stays pending until approved by the Principal.
                  </p>
                </div>
              </div>
              {existingSelected ? (
                <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums", approvalPillClasses(existingSelected.approvalStatus).cls)}>
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: approvalPillClasses(existingSelected.approvalStatus).dot }} />
                  {fmtShortDate(selectedDate)} · {approvalPillClasses(existingSelected.approvalStatus).label}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#334866] tabular-nums">
                  {fmtShortDate(selectedDate)} · Not submitted
                </span>
              )}
            </header>

            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              <div className="grid items-start gap-4 md:grid-cols-[minmax(200px,240px)_minmax(0,1fr)]">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="my-att-date" className="text-[11px] font-bold tracking-[0.05em] text-[#0B63F6] uppercase">
                      Date
                    </label>
                    {selectedDate !== todayIso && (
                      <button
                        type="button"
                        onClick={() => selectDateIntoForm(todayIso, true)}
                        className="text-[11.5px] font-bold text-[#0B63F6] hover:underline"
                      >
                        Today
                      </button>
                    )}
                  </div>
                  <input
                    id="my-att-date"
                    type="date"
                    max={todayIso}
                    required
                    value={selectedDate}
                    onChange={(e) => e.target.value && selectDateIntoForm(e.target.value, true)}
                    className="h-[42px]! min-h-0! w-full rounded-[10px]! border border-[#E2E8F0] bg-white px-3! py-0! mt-0! text-[13.5px] font-semibold text-[#08254F] tabular-nums focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                  />
                  <p className={cn("text-[11.5px] tabular-nums", isSelectedWeekend ? "font-semibold text-[#B45309]" : "text-[#64748B]")}>
                    {fmtLongDate(selectedDate)}
                    {isSelectedWeekend ? " · Weekend (Sunday)" : ""}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold tracking-[0.05em] text-[#0B63F6] uppercase">
                    Status
                  </span>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Attendance status">
                    {[
                      { id: "present", label: "Present", dot: "#0FA968", idle: "border-[#A7F3D0] text-[#047857] hover:bg-[#ECFDF5]", active: "border-[#0FA968] bg-[#0FA968] text-white shadow-[0_4px_12px_rgba(15,169,104,0.28)]" },
                      { id: "half_day", label: "Half day", dot: "#0B63F6", idle: "border-[#BFDBFE] text-[#1D4ED8] hover:bg-[#EFF6FF]", active: "border-[#0B63F6] bg-[#0B63F6] text-white shadow-[0_4px_12px_rgba(11,99,246,0.28)]" },
                      { id: "absent", label: "Absent", dot: "#DC2626", idle: "border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]", active: "border-[#DC2626] bg-[#DC2626] text-white shadow-[0_4px_12px_rgba(220,38,38,0.28)]" },
                      { id: "leave", label: "Leave", dot: "#64748B", idle: "border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]", active: "border-[#475569] bg-[#475569] text-white shadow-[0_4px_12px_rgba(71,85,105,0.28)]" },
                    ].map((opt) => {
                      const on = selectedStatus === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          disabled={busy || formLocked}
                          onClick={() => setSelectedStatus(opt.id)}
                          className={cn(
                            "inline-flex h-[42px] items-center justify-center gap-2 rounded-full border-[1.5px] bg-white px-4 text-[13px] font-semibold transition-all disabled:opacity-50",
                            on ? opt.active : opt.idle,
                          )}
                        >
                          <span
                            className="size-2 rounded-full"
                            style={{ backgroundColor: on ? "#FFFFFF" : opt.dot }}
                            aria-hidden="true"
                          />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[220px] flex-1 space-y-1.5">
                  <label htmlFor="my-att-remarks" className="text-[11px] font-bold tracking-[0.05em] text-[#0B63F6] uppercase">
                    {selectedStatus === "present" ? "Remarks (Optional)" : "Remarks (Recommended)"}
                  </label>
                  <input
                    id="my-att-remarks"
                    type="text"
                    maxLength={500}
                    disabled={busy || formLocked}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Reason for leave, half day, or note…"
                    className="h-[42px]! min-h-0! w-full rounded-[10px]! border border-[#E2E8F0] bg-white px-3.5! py-0! mt-0! text-[13px] text-[#08254F] placeholder:text-[#94A3B8] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12 disabled:bg-[#F1F5F9]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || formLocked}
                  className="inline-flex h-[42px] shrink-0 items-center justify-center rounded-full bg-[#0B63F6] px-5 text-[13px] font-bold text-white shadow-[0_3px_10px_rgba(11,99,246,0.25)] transition-all hover:bg-[#0850CA] disabled:opacity-45"
                >
                  {busy
                    ? "Submitting…"
                    : formLocked
                      ? "Already Approved"
                      : existingSelected
                        ? "Update Entry"
                        : "Submit Attendance"}
                </button>
              </div>

              {formLocked && (
                <div className="flex items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-[#334866]">
                  <Lock size={14} aria-hidden="true" />
                  This entry is locked after Principal approval.
                </div>
              )}
            </form>
          </article>

          {/* 2. Monthly attendance calendar */}
          <article className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div className="flex items-stretch gap-2.5">
                <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full bg-[#08254F]" />
                <div>
                  <h2 className="text-[1rem] font-extrabold text-[#08254F]">Monthly attendance calendar</h2>
                  <p className="mt-0.5 text-xs text-[#64748B]">Click any date to mark or inspect attendance.</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex h-8.5 items-center overflow-hidden rounded-full border border-[#E2E8F0] bg-white">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => {
                      if (viewMonth === 0) {
                        setViewMonth(11);
                        setViewYear((y) => y - 1);
                      } else setViewMonth((m) => m - 1);
                    }}
                    className="grid h-full w-7.5 place-items-center text-[#334866] hover:bg-[#F1F5F9]"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="min-w-[120px] px-2.5 text-center text-[12.5px] font-bold text-[#08254F] tabular-nums">
                    {monthLabel}
                  </span>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => {
                      if (viewMonth === 11) {
                        setViewMonth(0);
                        setViewYear((y) => y + 1);
                      } else setViewMonth((m) => m + 1);
                    }}
                    className="grid h-full w-7.5 place-items-center text-[#334866] hover:bg-[#F1F5F9]"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => selectDateIntoForm(todayIso, true)}
                  className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#08254F] hover:bg-[#F8FAFC]"
                >
                  Today
                </button>
              </div>
            </header>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-2.5">
              {[
                { id: "approved-present", label: "Approved present", color: "#0FA968" },
                { id: "pending", label: "Pending", color: "#F59E0B" },
                { id: "halfday", label: "Half day", color: "#0B63F6" },
                { id: "absent", label: "Absent", color: "#DC2626" },
                { id: "leave", label: "Leave", color: "#64748B" },
                { id: "rejected", label: "Rejected", color: "#EA580C" },
              ].map((leg) => {
                const active = legendFilter === leg.id;
                return (
                  <button
                    key={leg.id}
                    type="button"
                    onClick={() => setLegendFilter(active ? null : leg.id)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors",
                      active
                        ? "border-[#08254F] bg-[#08254F] text-white"
                        : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1]",
                    )}
                  >
                    <span className="size-[7px] rounded-full" style={{ backgroundColor: leg.color }} />
                    {leg.label}
                  </button>
                );
              })}
              {legendFilter && (
                <button
                  type="button"
                  onClick={() => setLegendFilter(null)}
                  className="ml-auto rounded px-2 py-0.5 text-xs font-bold text-[#0B63F6] hover:bg-[#EEF4FF]"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="p-4 sm:p-4.5">
              <div className="mb-2 grid grid-cols-7 gap-2 text-center text-[11px] font-bold tracking-[0.05em] uppercase">
                {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d, i) => (
                  <div key={d} className={cn("py-1", i === 6 ? "text-[#9F6B74]" : "text-[#64748B]")}>
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-2 tabular-nums">
                {Array.from({ length: calOffset }, (_, i) => (
                  <div key={`sp-${i}`} className="min-h-[72px] rounded-xl bg-[#F8FAFC]/60" />
                ))}
                {Array.from({ length: daysInMonth }, (_, idx) => {
                  const d = idx + 1;
                  const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                  const dow = (calOffset + d - 1) % 7;
                  const isSun = dow === 6;
                  const isToday = iso === todayIso;
                  const isSel = iso === selectedDate;
                  const rec = recordByDate.get(iso);
                  const vKey = rec ? recordVisualKey(rec) : null;
                  const st = vKey ? CAL_STYLES[vKey] : null;
                  const dimmed = Boolean(legendFilter && vKey !== legendFilter);

                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => {
                        selectDateIntoForm(iso);
                        if (rec) setDetailDate(iso);
                      }}
                      className={cn(
                        "flex min-h-[72px] flex-col justify-between rounded-xl border p-2 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(15,35,66,0.05)]",
                        st ? st.box : isSun ? "border-[#E8EEF5] bg-[#F8FAFC]" : "border-[#E8EEF5] bg-white hover:border-[#CBD5E1]",
                        isSel && "border-[#0B63F6] shadow-[0_0_0_2px_#0B63F6,0_4px_14px_rgba(11,99,246,0.16)]",
                        dimmed && "opacity-28",
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className={cn("text-[13px] font-bold", isSun && !st ? "text-[#8A5A63]" : "text-[#08254F]")}>
                          {d}
                        </span>
                        {isToday && (
                          <span className="hidden rounded-full bg-[#0B63F6] px-1.5 py-0.5 text-[9.5px] font-bold text-white sm:inline">
                            Today
                          </span>
                        )}
                      </div>
                      {rec && st ? (
                        <div className="leading-tight">
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold" style={{ color: st.text }}>
                            <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: st.dot }} />
                            {STATUS_LABELS[rec.attendanceStatus] || rec.attendanceStatus}
                          </span>
                          <span className="block text-[9.5px] font-semibold capitalize text-[#64748B]">
                            {rec.approvalStatus}
                          </span>
                        </div>
                      ) : isSun ? (
                        <span className="text-[10px] font-medium text-[#94A3B8]">Weekend</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </article>

          {/* 3. Attendance history */}
          <article id="my-att-history" className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div className="flex items-stretch gap-2.5">
                <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full bg-[#08254F]" />
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[1rem] font-extrabold text-[#08254F]">Attendance history</h2>
                  <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-semibold text-[#334866] tabular-nums">
                    {filteredHistory.length} record{filteredHistory.length === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#08254F] hover:border-[#A7F3D0] hover:bg-[#ECFDF5] hover:text-[#047857]"
                >
                  <Download size={13} className="text-[#0FA968]" aria-hidden="true" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={printPdf}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#08254F] hover:border-[#C7DCFE] hover:bg-[#EEF4FF] hover:text-[#0B63F6]"
                >
                  <Printer size={13} className="text-[#0B63F6]" aria-hidden="true" />
                  Print / PDF
                </button>
              </div>
            </header>

            <div className="flex flex-wrap items-center gap-2 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <input
                type="month"
                aria-label="Filter by month"
                value={monthKey}
                onChange={(e) => {
                  if (!e.target.value) return;
                  const [y, m] = e.target.value.split("-").map(Number);
                  setViewYear(y);
                  setViewMonth(m - 1);
                }}
                className="h-9! min-h-0! rounded-[10px]! border border-[#E2E8F0] bg-white px-2.5! py-0! mt-0! text-xs font-semibold text-[#08254F] tabular-nums"
              />
              <div className="relative min-w-[160px] max-w-[240px] flex-1">
                <Search size={13} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]" aria-hidden="true" />
                <input
                  type="search"
                  value={histSearch}
                  onChange={(e) => setHistSearch(e.target.value)}
                  placeholder="Search remarks or date…"
                  className="h-9! min-h-0! w-full rounded-[10px]! border border-[#E2E8F0] bg-white pr-3! pl-8! py-0! mt-0! text-xs text-[#08254F]"
                />
              </div>
              <select
                aria-label="Filter by status"
                value={histStatus}
                onChange={(e) => setHistStatus(e.target.value)}
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#08254F]"
              >
                <option value="all">All statuses</option>
                <option value="present">Present</option>
                <option value="half_day">Half day</option>
                <option value="absent">Absent</option>
                <option value="leave">Leave</option>
              </select>
              <select
                aria-label="Filter by approval"
                value={histApproval}
                onChange={(e) => setHistApproval(e.target.value)}
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#08254F]"
              >
                <option value="all">All approvals</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
              {hasHistFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setHistSearch("");
                    setHistStatus("all");
                    setHistApproval("all");
                  }}
                  className="ml-auto rounded px-2 py-1 text-xs font-bold text-[#0B63F6] hover:bg-[#EEF4FF]"
                >
                  Reset
                </button>
              )}
            </div>

            {loading ? (
              <div className="px-5 py-10 text-center text-xs text-[#64748B]">Loading attendance history…</div>
            ) : filteredHistory.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-5 py-11 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-[#EEF4FF] text-[#0B63F6]">
                  <CalendarDays size={22} aria-hidden="true" />
                </span>
                <p className="text-[14.5px] font-bold text-[#08254F]">
                  No attendance records for {monthLabel}
                </p>
                <p className="max-w-[340px] text-[12.5px] text-[#64748B]">
                  Submit your daily entry above or select any date on the calendar.
                </p>
                {hasHistFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setHistSearch("");
                      setHistStatus("all");
                      setHistApproval("all");
                    }}
                    className="mt-1.5 inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-semibold text-[#08254F]"
                  >
                    Clear filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      selectDateIntoForm(todayIso, true);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="mt-1.5 inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-semibold text-[#08254F]"
                  >
                    Mark today ({fmtShortDate(todayIso)})
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F4F7FB] text-[11px] font-bold tracking-[0.04em] text-[#64748B] uppercase">
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Approval</th>
                      <th className="px-4 py-2.5">Remarks</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {filteredHistory.map((r) => {
                      const sp = statusPillClasses(r.attendanceStatus);
                      const ap = approvalPillClasses(r.approvalStatus);
                      return (
                        <tr
                          key={r.id || r.date}
                          onClick={() => setDetailDate(r.date)}
                          className="cursor-pointer transition-colors hover:bg-[#F8FAFD]"
                        >
                          <td className="px-4 py-2.5 font-semibold whitespace-nowrap text-[#08254F] tabular-nums">
                            {fmtMedDate(r.date)}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", sp.cls)}>
                              <span className="size-1.5 rounded-full" style={{ backgroundColor: sp.dot }} />
                              {STATUS_LABELS[r.attendanceStatus] || r.attendanceStatus}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", ap.cls)}>
                              <span className="size-1.5 rounded-full" style={{ backgroundColor: ap.dot }} />
                              {ap.label}
                            </span>
                          </td>
                          <td className="max-w-[200px] truncate px-4 py-2.5 text-[#334866]">
                            {r.principalRemarks || r.teacherRemarks || <span className="text-[#94A3B8]">—</span>}
                          </td>
                          <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                            {r.approvalStatus !== "approved" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  selectDateIntoForm(r.date, true);
                                  window.scrollTo({ top: 0, behavior: "smooth" });
                                }}
                                className="inline-flex h-6.5 items-center rounded-full border border-[#E2E8F0] bg-white px-2.5 text-[11px] font-semibold text-[#08254F] hover:bg-[#F1F5F9]"
                              >
                                Edit
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDetailDate(r.date)}
                                className="inline-flex h-6.5 items-center rounded-full px-2.5 text-[11px] font-semibold text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#08254F]"
                              >
                                View
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </div>

        {/* RIGHT STICKY COMPANION RAIL */}
        <aside className="space-y-4.5 xl:sticky xl:top-20" aria-label="Profile and summary">
          {/* 1. Staff Profile Card */}
          <article className="relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-[#0B63F6]" />
            <div className="flex items-center justify-between gap-3 border-b border-[#EEF2F6] bg-[#F4F8FF] p-4.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#0B63F6] text-[15px] font-extrabold text-white">
                  {initialsOf(profile?.fullName)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-extrabold text-[#08254F]">
                    {profile?.fullName || "Staff Member"}
                  </p>
                  <p className="truncate text-xs text-[#334866]">
                    Teacher{profile?.department ? ` · ${profile.department}` : ""}
                  </p>
                </div>
              </div>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#0FA968] text-white shadow-[0_3px_8px_rgba(15,169,104,0.28)]" title="Active">
                <ShieldCheck size={17} aria-hidden="true" />
              </span>
            </div>
            <div className="grid grid-cols-2 gap-px bg-[#EEF2F6] tabular-nums">
              <div className="bg-white px-4 py-3">
                <p className="text-[10.5px] font-semibold tracking-[0.04em] text-[#64748B] uppercase">Employee ID</p>
                <p className="mt-0.5 font-mono text-[13px] font-bold text-[#08254F]">{profile?.employeeCode || "—"}</p>
              </div>
              <div className="bg-white px-4 py-3">
                <p className="text-[10.5px] font-semibold tracking-[0.04em] text-[#64748B] uppercase">Department</p>
                <p className="mt-0.5 truncate text-[13px] font-bold text-[#08254F]">{profile?.department || "—"}</p>
              </div>
              <div className="bg-white px-4 py-3">
                <p className="text-[10.5px] font-semibold tracking-[0.04em] text-[#64748B] uppercase">Joined</p>
                <p className="mt-0.5 text-[13px] font-bold text-[#08254F]">{profile?.joiningDate || "—"}</p>
              </div>
              <div className="bg-white px-4 py-3">
                <p className="text-[10.5px] font-semibold tracking-[0.04em] text-[#64748B] uppercase">Schedule</p>
                <p className="mt-0.5 text-[13px] font-bold text-[#08254F]">Mon – Sat</p>
              </div>
            </div>
          </article>

          {/* 2. Period Summary Donut Card */}
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14.5px] font-extrabold text-[#08254F]">Period summary</h3>
              <span className="text-xs font-semibold text-[#64748B] tabular-nums">{monthShort}</span>
            </div>

            <div className="my-4 flex items-center gap-4">
              <div className="relative size-[104px] shrink-0">
                <svg className="size-full -rotate-90" viewBox="0 0 100 100" role="img" aria-label="Attendance rate chart">
                  <circle cx="50" cy="50" r="39" fill="none" stroke="#E8EFF8" strokeWidth="11" />
                  {segs.reduce((acc, s, i) => {
                    const dash = stats.submitted > 0 ? (s.val / stats.submitted) * CIRC : 0;
                    const offset = acc.offset;
                    acc.els.push(
                      <circle
                        key={i}
                        cx="50"
                        cy="50"
                        r="39"
                        fill="none"
                        stroke={s.color}
                        strokeWidth="11"
                        strokeDasharray={`${dash} ${CIRC}`}
                        strokeDashoffset={-offset}
                      />,
                    );
                    acc.offset += dash;
                    return acc;
                  }, { els: [], offset: 0 }).els}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[1.25rem] leading-none font-extrabold text-[#08254F] tabular-nums">
                    {stats.rate}%
                  </span>
                  <span className="mt-0.5 text-[9.5px] font-semibold text-[#64748B]">Attendance rate</span>
                </div>
              </div>
              <div className="text-[12.5px] leading-relaxed text-[#334866] tabular-nums">
                <div>
                  <strong className="text-[15px] text-[#08254F]">{stats.submitted}</strong> submitted days
                </div>
                <div className="text-[#64748B]">
                  {stats.approved} of {stats.submitted} approved
                </div>
              </div>
            </div>

            <p className="mb-1.5 text-[10.5px] font-bold tracking-[0.05em] text-[#64748B] uppercase">By status</p>
            {[
              { id: "present", label: "Present", val: stats.present, color: "#0FA968" },
              { id: "half_day", label: "Half day", val: stats.half, color: "#0B63F6" },
              { id: "absent", label: "Absent", val: stats.absent, color: "#DC2626" },
              { id: "leave", label: "Leave", val: stats.leave, color: "#64748B" },
            ].map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  setHistStatus(row.id);
                  setHistApproval("all");
                  scrollToHistory();
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-[#334866] hover:bg-[#F1F5F9] hover:text-[#08254F]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <span className="size-[7px] rounded-full" style={{ backgroundColor: row.color }} />
                  {row.label}
                </span>
                <span className="font-bold text-[#08254F] tabular-nums">{row.val}</span>
              </button>
            ))}

            <div className="my-3 h-px bg-[#EEF2F6]" />

            <p className="mb-1.5 text-[10.5px] font-bold tracking-[0.05em] text-[#64748B] uppercase">Approval status</p>
            {[
              { id: "pending", label: "Pending", val: stats.pending, color: "#F59E0B" },
              { id: "approved", label: "Approved", val: stats.approved, color: "#0FA968" },
              { id: "rejected", label: "Rejected", val: stats.rejected, color: "#EA580C" },
            ].map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  setHistApproval(row.id);
                  setHistStatus("all");
                  scrollToHistory();
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-[#334866] hover:bg-[#F1F5F9] hover:text-[#08254F]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <span className="size-[7px] rounded-full" style={{ backgroundColor: row.color }} />
                  {row.label}
                </span>
                <span className="font-bold text-[#08254F] tabular-nums">{row.val}</span>
              </button>
            ))}
          </article>

          {/* 3. Approval Workflow Card */}
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <h3 className="text-[14.5px] font-extrabold text-[#08254F]">Approval workflow</h3>
            <ul className="mt-3 space-y-2.5 text-[12.5px] leading-snug text-[#334866]">
              {[
                "Select your date and status to submit a daily check-in.",
                "New submissions stay Pending until reviewed by the Principal.",
                "Pending entries can be updated before approval.",
              ].map((txt, i) => (
                <li key={txt} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#EEF4FF] text-[10.5px] font-bold text-[#0B63F6]">
                    {i + 1}
                  </span>
                  <span>{txt}</span>
                </li>
              ))}
            </ul>
          </article>
        </aside>
      </section>

      {/* Day Detail Modal */}
      {detailRec && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Attendance details"
          onClick={() => setDetailDate(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1F3A]/45 p-4 backdrop-blur-[2px]"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[440px] overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]">
            <header className="flex items-center justify-between border-b border-[#EEF2F6] px-5 py-3.5">
              <h2 className="text-[15.5px] font-extrabold text-[#08254F]">{fmtLongDate(detailRec.date)}</h2>
              <button type="button" aria-label="Close" onClick={() => setDetailDate(null)} className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]">
                <X size={16} />
              </button>
            </header>
            <div className="space-y-3 p-5 text-[13px]">
              <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2.5">
                <span className="text-[#64748B]">Status</span>
                <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold", statusPillClasses(detailRec.attendanceStatus).cls)}>
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: statusPillClasses(detailRec.attendanceStatus).dot }} />
                  {STATUS_LABELS[detailRec.attendanceStatus] || detailRec.attendanceStatus}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2.5">
                <span className="text-[#64748B]">Approval</span>
                <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold", approvalPillClasses(detailRec.approvalStatus).cls)}>
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: approvalPillClasses(detailRec.approvalStatus).dot }} />
                  {approvalPillClasses(detailRec.approvalStatus).label}
                </span>
              </div>
              <div>
                <p className="mb-1 text-[11px] font-bold tracking-[0.04em] text-[#64748B] uppercase">Teacher remarks</p>
                <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-[#08254F]">
                  {detailRec.teacherRemarks || "No remarks provided."}
                </div>
              </div>
              {detailRec.principalRemarks && (
                <div>
                  <p className="mb-1 text-[11px] font-bold tracking-[0.04em] text-[#64748B] uppercase">Principal remarks</p>
                  <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-[#08254F]">
                    {detailRec.principalRemarks}
                  </div>
                </div>
              )}
            </div>
            <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <button
                type="button"
                onClick={() => setDetailDate(null)}
                className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F]"
              >
                Close
              </button>
              {detailRec.approvalStatus !== "approved" && (
                <button
                  type="button"
                  onClick={() => {
                    const d = detailRec.date;
                    setDetailDate(null);
                    selectDateIntoForm(d, true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="inline-flex h-8.5 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]"
                >
                  Edit entry
                </button>
              )}
            </footer>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-[200] print:hidden" role="status" aria-live="polite">
          <div className="inline-flex items-center gap-2.5 rounded-full bg-[#0F172A] px-4 py-2.5 text-xs font-medium text-white shadow-[0_12px_28px_rgba(15,23,42,0.24)]">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: toast.color }} />
            <span>{toast.msg}</span>
          </div>
        </div>
      )}
    </div>
  );
}
