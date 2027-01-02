import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock, Download, RefreshCw, ShieldCheck, X } from "lucide-react";
import { getMyTeacherAttendance, getSchoolTeacherAttendance, markStaffAttendance, reviewTeacherAttendance, bulkApproveTeacherAttendance, getTeacherAttendanceAudit, submitMyTeacherAttendance } from "@/api/teacherAttendance.api.js";
import { apiRequest } from "@/api/client.js";
import { Button } from "@/components/ui/button.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";
import { buildPdfDocumentHtml, escapePdfHtml, openAndPrintPdf } from "@/lib/pdfPrint.js";
import { MyAttendanceView } from "./MyAttendanceView.jsx";

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const attendanceLabels = { present: "Present", absent: "Absent", half_day: "Half day", leave: "Leave" };
const approvalTone = { pending: "warning", approved: "success", rejected: "error" };
const attendanceTone = { present: "success", absent: "error", half_day: "info", leave: "muted" };

function downloadCsv(name, records) {
  const columns = [...(records.some((row) => row.teacher) ? ["teacher", "email", "employeeCode", "department"] : []), "date", "attendanceStatus", "approvalStatus", "submittedAt", "approvedAt", "rejectedAt", "teacherRemarks", "principalRemarks"];
  const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = [columns.join(","), ...records.map((row) => columns.map((key) => quote(row[key])).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${name}.csv`; anchor.click(); URL.revokeObjectURL(url);
}
function printReport(records) {
  const toneFor = (s) => (s === "present" || s === "approved" ? "badge-success" : s === "absent" || s === "rejected" ? "badge-error" : s === "half_day" || s === "pending" ? "badge-warning" : "badge-info");
  const rows = records
    .map(
      (row) => `<tr>
        <td>${escapePdfHtml(row.date)}</td>
        <td><strong>${escapePdfHtml(row.teacher)}</strong><br><small style="color:#64748B">${escapePdfHtml(row.email)}</small></td>
        <td>${escapePdfHtml(row.employeeCode)}</td>
        <td>${escapePdfHtml(row.department || "—")}</td>
        <td><span class="badge ${toneFor(row.attendanceStatus)}">${escapePdfHtml(attendanceLabels[row.attendanceStatus] || row.attendanceStatus)}</span></td>
        <td><span class="badge ${toneFor(row.approvalStatus)}">${escapePdfHtml(row.approvalStatus)}</span></td>
        <td>${escapePdfHtml(row.principalRemarks || row.teacherRemarks || "—")}</td>
      </tr>`,
    )
    .join("");
  const presentCount = records.filter((r) => r.attendanceStatus === "present").length;
  const absentCount = records.filter((r) => r.attendanceStatus === "absent").length;
  const pendingCount = records.filter((r) => r.approvalStatus === "pending").length;
  const html = buildPdfDocumentHtml({
    title: "Teacher & Staff Attendance Report",
    subtitle: "Attendance summary with approval status and remarks",
    stats: [
      { label: "Total Records", value: records.length },
      { label: "Present", value: presentCount, tone: "green" },
      { label: "Absent", value: absentCount, tone: "rose" },
      { label: "Pending", value: pendingCount, tone: "gold" },
    ],
    bodyHtml: `<table><thead><tr><th>Date</th><th>Staff Member</th><th>Employee ID</th><th>Department</th><th>Attendance</th><th>Approval</th><th>Remarks</th></tr></thead><tbody>${rows}</tbody></table>`,
    signatures: ["Verified By (HR / Admin)", "Principal"],
  });
  openAndPrintPdf(html, "Teacher_Attendance_Report");
}

function Stats({ summary, labels }) {
  const toneStyles = {
    totalWorkingDays: "border-[#1769E8]/30 bg-[#EAF2FF] text-[#1769E8]",
    totalTeachers: "border-[#1769E8]/30 bg-[#EAF2FF] text-[#1769E8]",
    presentDays: "border-[#08A66C]/30 bg-[#e6f5ef] text-[#14533C]",
    absentDays: "border-[#E5484D]/35 bg-[#fcebef] text-[#E5484D]",
    halfDays: "border-[#F08A16]/35 bg-[#fff6dc] text-[#C97A00]",
    leaveDays: "border-[#0B1F49]/30 bg-[#e8f0f6] text-[#0B1F49]",
    pendingApprovals: "border-[#C94F14]/35 bg-[#fef0e9] text-[#A6400F]",
    approvedAttendance: "border-[#08A66C]/30 bg-[#e6f5ef] text-[#14533C]",
    rejectedAttendance: "border-[#E5484D]/35 bg-[#fcebef] text-[#E5484D]",
    attendancePercentage: "border-[#08A66C] bg-[#08A66C] text-white",
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {labels.map(([key, label]) => {
        const isHero = key === "attendancePercentage";
        const style = toneStyles[key] ?? "border-[#E2E8F0] bg-white text-[#15264B]";
        return (
          <div key={key} className={`rounded-xl border border-l-4 p-4 shadow-2xs ${style}`}>
            <p className={`text-[11px] font-bold uppercase tracking-wider ${isHero ? "text-white/85" : "opacity-85"}`}>
              {label}
            </p>
            <p className={`mt-1 text-2xl font-extrabold tabular-nums ${isHero ? "text-white" : "text-[#15264B]"}`}>
              {key === "attendancePercentage" ? `${summary?.[key] ?? 0}%` : summary?.[key] ?? 0}
            </p>
            <p className={`mt-1 text-xs ${isHero ? "text-white/85" : "text-[#64748B]"}`}>
              {key === "pendingApprovals" ? "Needs review" : key === "attendancePercentage" ? "Based on submitted days" : "This period"}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function TeacherAttendancePage({ token, role, permissions = [] }) {
  const has = (permission) => permissions.includes(permission);
  const isAdmin = has("school.admin.manage");
  const canMarkStaff = role !== "teacher" && (has("attendance.staff.mark") || has("principal.overview") || isAdmin);
  const canDecide = role !== "teacher" && has("principal.overview");
  const isTeacher = role === "teacher" || (!canMarkStaff && !canDecide && (has("attendance.self") || has("teaching.manage")));
  if (isTeacher) {
    return <MyAttendanceView token={token} />;
  }
  return <StaffAttendanceManager token={token} role={role} permissions={permissions} />;
}

function StaffAttendanceManager({ token, role, permissions = [] }) {
  const has = (permission) => permissions.includes(permission);
  const isAdmin = has("school.admin.manage");
  const canMarkStaff = role !== "teacher" && (has("attendance.staff.mark") || has("principal.overview") || isAdmin);
  const canDecide = role !== "teacher" && has("principal.overview");
  const isTeacher = role === "teacher" || (!canMarkStaff && !canDecide && (has("attendance.self") || has("teaching.manage")));
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({});
  const [dailySummary, setDailySummary] = useState([]);
  const [profile, setProfile] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("pending");
  const [showAllApproved, setShowAllApproved] = useState(false);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [selectedDate, setSelectedDate] = useState("");
  const [auditFor, setAuditFor] = useState("");
  const [auditRows, setAuditRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [registerNotice, setRegisterNotice] = useState("");
  const [selected, setSelected] = useState([]);
  const [markDate, setMarkDate] = useState(today);
  const [selfDate, setSelfDate] = useState(today);
  const [selfStatus, setSelfStatus] = useState("present");
  const [selfRemarks, setSelfRemarks] = useState("");
  const [bulkDraft, setBulkDraft] = useState({});
  const [bulkRemarks, setBulkRemarks] = useState({});
  const [savingStaffId, setSavingStaffId] = useState("");
  const [punchState, setPunchState] = useState({ loaded: false, enabled: false, punch: null, shift: null, error: "" });
  const [shiftToggleBusy, setShiftToggleBusy] = useState(false);
  const [shiftCheckInEnabled, setShiftCheckInEnabled] = useState(false);
  const [punchBusy, setPunchBusy] = useState(false);
  const [rejectionId, setRejectionId] = useState("");
  const [rejectionRemarks, setRejectionRemarks] = useState("");
  const [reload, setReload] = useState(0);

  const load = useCallback(async (signal) => {
    setLoading(true); setError("");
    try {
      const params = { ...(!date ? { month } : { date }), ...(isTeacher ? { page, limit: 100 } : {}), ...(!isTeacher && selectedTeacherId ? { teacherId: selectedTeacherId } : {}) };
      const result = isTeacher ? await getMyTeacherAttendance(token, params, signal) : await getSchoolTeacherAttendance(token, params, signal, canDecide ? "principal" : "admin");
      if (!signal?.aborted) { setRows(result.items ?? []); setSummary(result.summary ?? {}); setDailySummary(result.dailySummary ?? []); setProfile(result.teacher ?? null); setTeachers(result.teachers ?? []); setPages(result.pages ?? 1); setSelected([]); }
    } catch (failure) { if (!signal?.aborted) { setError(failure.message || "Attendance could not be loaded."); setRows([]); } }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [month, date, selectedTeacherId, isTeacher, canDecide, token, page]);
  useEffect(() => { const controller = new AbortController(); const timer = setTimeout(() => load(controller.signal), 0); return () => { clearTimeout(timer); controller.abort(); }; }, [load, reload]);

  useEffect(() => {
    const controller = new AbortController();
    if (isTeacher) {
      apiRequest("/api/v1/hr/attendance/today", { token, signal: controller.signal })
        .then((res) => {
          if (!controller.signal.aborted) {
            setPunchState({ loaded: true, enabled: Boolean(res.enabled), punch: res.punch ?? null, shift: res.shift ?? null, error: "" });
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            setPunchState((prev) => ({ ...prev, loaded: true, enabled: false, error: err.message || "" }));
          }
        });
    } else if (isAdmin) {
      apiRequest("/api/v1/hr/attendance/settings", { token, signal: controller.signal })
        .then((res) => {
          if (!controller.signal.aborted) setShiftCheckInEnabled(Boolean(res.shiftCheckInEnabled));
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [isTeacher, isAdmin, token, reload]);

  async function toggleShiftCheckIn() {
    const next = !shiftCheckInEnabled;
    setShiftToggleBusy(true); setError(""); setNotice("");
    try {
      const res = await apiRequest("/api/v1/hr/attendance/settings", {
        method: "PUT",
        token,
        body: JSON.stringify({ shiftCheckInEnabled: next }),
      });
      setShiftCheckInEnabled(Boolean(res.shiftCheckInEnabled));
      setNotice(`Shift check-in/check-out ${res.shiftCheckInEnabled ? "enabled" : "disabled"} for staff.`);
    } catch (err) {
      setError(err.message || "Could not update shift check-in setting.");
    } finally {
      setShiftToggleBusy(false);
    }
  }

  const [registerFilter, setRegisterFilter] = useState("all");
  const savedForMarkDate = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      if (row.date === markDate && row.teacherId) map.set(row.teacherId, row);
    }
    return map;
  }, [rows, markDate]);
  const registerStats = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let rejected = 0;
    let unmarked = 0;
    for (const staff of teachers) {
      const rec = savedForMarkDate.get(staff.id);
      if (!rec) unmarked += 1;
      else if (rec.approvalStatus === "approved") approved += 1;
      else if (rec.approvalStatus === "pending") pending += 1;
      else if (rec.approvalStatus === "rejected") rejected += 1;
    }
    return { total: teachers.length, approved, pending, rejected, unmarked };
  }, [teachers, savedForMarkDate]);
  const filteredRegisterTeachers = useMemo(() => {
    if (registerFilter === "all") return teachers;
    return teachers.filter((staff) => {
      const rec = savedForMarkDate.get(staff.id);
      if (registerFilter === "unmarked") return !rec;
      return rec?.approvalStatus === registerFilter;
    });
  }, [teachers, savedForMarkDate, registerFilter]);
  const pendingRegisterIds = useMemo(() => teachers
    .filter((staff) => !staff.isCurrentUser && savedForMarkDate.get(staff.id)?.approvalStatus === "pending")
    .map((staff) => savedForMarkDate.get(staff.id).id), [teachers, savedForMarkDate]);
  const ownPendingRegisterCount = useMemo(() => teachers
    .filter((staff) => staff.isCurrentUser && savedForMarkDate.get(staff.id)?.approvalStatus === "pending")
    .length, [teachers, savedForMarkDate]);

  const markableTeachers = useMemo(
    () => (isAdmin
      ? teachers
      : teachers.filter((staff) => !staff.isCurrentUser && savedForMarkDate.get(staff.id)?.approvalStatus !== "approved")),
    [isAdmin, teachers, savedForMarkDate],
  );
  async function submitBulkRegister(event) {
    event.preventDefault();
    if (!markableTeachers.length) { setError("No active staff members available to mark."); return; }
    const entries = markableTeachers.map((staff) => ({
      teacherId: staff.id,
      attendanceStatus: bulkDraft[staff.id] ?? savedForMarkDate.get(staff.id)?.attendanceStatus ?? "present",
      remarks: bulkRemarks[staff.id] ?? "",
    }));
    setBusy(true); setError(""); setNotice(""); setRegisterNotice("");
    try {
      const res = await markStaffAttendance(token, { date: markDate, entries });
      setRegisterNotice(`Saved attendance for ${res?.count ?? entries.length} staff member(s).`);
      setBulkDraft({});
      setBulkRemarks({});
      setReload((value) => value + 1);
    } catch (failure) { setError(failure.message || "Attendance could not be saved."); }
    finally { setBusy(false); }
  }

  async function approveRegisterPending() {
    if (!pendingRegisterIds.length) return;
    setBusy(true); setError(""); setNotice(""); setRegisterNotice("");
    let approvedCount = 0;
    try {
      for (let start = 0; start < pendingRegisterIds.length; start += 100) {
        const batch = pendingRegisterIds.slice(start, start + 100);
        await bulkApproveTeacherAttendance(token, batch);
        approvedCount += batch.length;
      }
      setRegisterFilter("all");
      setBulkDraft({});
      setBulkRemarks({});
      setRegisterNotice(`Approved ${approvedCount} pending record(s) for ${markDate}.`);
    } catch (failure) {
      if (approvedCount) setRegisterNotice(`Approved ${approvedCount} record(s) before the remaining approval stopped.`);
      setError(failure.message || "Pending attendance could not be approved.");
    } finally {
      setReload((value) => value + 1);
      setBusy(false);
    }
  }

  async function handlePunch(mode) {
    setPunchBusy(true); setError(""); setNotice("");
    try {
      const res = await apiRequest(`/api/v1/hr/attendance/${mode}`, {
        method: "POST",
        token,
        body: JSON.stringify({ source: "web" }),
      });
      setPunchState((prev) => ({ ...prev, punch: res.punch ?? prev.punch, error: "" }));
      setNotice(mode === "check-in" ? "Checked in successfully." : "Checked out successfully.");
      setReload((value) => value + 1);
    } catch (err) {
      setError(err.message || `Could not ${mode}.`);
    } finally {
      setPunchBusy(false);
    }
  }
  const existingSelfRecord = useMemo(
    () => (isTeacher ? rows.find((row) => row.date === selfDate) ?? null : null),
    [isTeacher, rows, selfDate],
  );
  async function submitSelfAttendance(event) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      await submitMyTeacherAttendance(token, {
        date: selfDate,
        attendanceStatus: selfStatus,
        teacherRemarks: selfRemarks.trim(),
      });
      setNotice(`Attendance for ${selfDate} (${attendanceLabels[selfStatus]}) submitted for Principal approval.`);
      setSelfRemarks("");
      setReload((value) => value + 1);
    } catch (failure) {
      setError(failure.message || "Attendance could not be submitted.");
    } finally {
      setBusy(false);
    }
  }
  async function markOneStaff(staff, nextStatus) {
    if (!isAdmin && staff.isCurrentUser) return;
    const savedRow = savedForMarkDate.get(staff.id) ?? null;
    if (savedRow?.approvalStatus === "approved" && !isAdmin) return;
    if (savedRow && savedRow.attendanceStatus === nextStatus && savedRow.approvalStatus === "approved") {
      return;
    }
    setBulkDraft((prev) => ({ ...prev, [staff.id]: nextStatus }));
    setSavingStaffId(staff.id);
    setError("");
    setRegisterNotice("");
    try {
      const remark = (bulkRemarks[staff.id] ?? "").trim() || (savedRow && (savedRow.attendanceStatus !== nextStatus || markDate < today) ? "Updated in daily register" : "");
      await markStaffAttendance(token, {
        date: markDate,
        entries: [{ teacherId: staff.id, attendanceStatus: nextStatus, remarks: remark }],
      });
      setBulkDraft((prev) => {
        const next = { ...prev };
        delete next[staff.id];
        return next;
      });
      setBulkRemarks((prev) => {
        const next = { ...prev };
        delete next[staff.id];
        return next;
      });
      setRegisterNotice(`Updated ${staff.fullName} → ${attendanceLabels[nextStatus]} (Approved).`);
      setReload((value) => value + 1);
    } catch (failure) {
      setBulkDraft((prev) => {
        const next = { ...prev };
        delete next[staff.id];
        return next;
      });
      setError(failure.message || `Could not update attendance for ${staff.fullName}.`);
    } finally {
      setSavingStaffId("");
    }
  }

  async function decide(id, decision, text = "") {
    setBusy(true); setError(""); setNotice(""); setRegisterNotice("");
    try {
      const reviewedRow = rows.find((row) => row.id === id) ?? null;
      await reviewTeacherAttendance(token, id, decision, text);
      setRejectionId("");
      setRejectionRemarks("");
      setBulkDraft({});
      setBulkRemarks({});
      const statusLabel = reviewedRow ? ` (${attendanceLabels[reviewedRow.attendanceStatus]})` : "";
      const msg = decision === "approve"
        ? `Attendance approved${statusLabel}.`
        : "Attendance rejected.";
      setNotice(msg);
      if (reviewedRow?.date === markDate) setRegisterNotice(`${reviewedRow.teacher ?? "Staff"}: ${msg}`);
      setReload((value) => value + 1);
    }
    catch (failure) { setError(failure.message || "Review could not be saved."); }
    finally { setBusy(false); }
  }
  async function bulkApprove() {
    setBusy(true); setError(""); setRegisterNotice("");
    try {
      await bulkApproveTeacherAttendance(token, selected);
      setBulkDraft({});
      setBulkRemarks({});
      setNotice(`${selected.length} attendance records approved.`);
      setRegisterNotice(`${selected.length} pending record(s) approved.`);
      setReload((value) => value + 1);
    }
    catch (failure) { setError(failure.message || "Bulk approval failed."); }
    finally { setBusy(false); }
  }
  async function showAudit(id) {
    setAuditFor(id); setError("");
    try { const result = await getTeacherAttendanceAudit(token, id); setAuditRows(result.audit ?? []); }
    catch (failure) { setError(failure.message || "Attendance audit could not be loaded."); }
  }

  const pendingCount = useMemo(() => rows.filter((row) => row.approvalStatus === "pending").length, [rows]);
  const approvedCount = useMemo(() => rows.filter((row) => row.approvalStatus === "approved").length, [rows]);
  const rejectedCount = useMemo(() => rows.filter((row) => row.approvalStatus === "rejected").length, [rows]);
  const visibleRows = useMemo(() => rows.filter((row) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${row.teacher ?? ""} ${row.email ?? ""} ${row.employeeCode ?? ""}`.toLowerCase().includes(query);
    const matchesDepartment = !department || row.department === department;
    const matchesStatus = isTeacher || !status || row.approvalStatus === status;
    return matchesSearch && matchesDepartment && matchesStatus;
  }), [rows, search, department, isTeacher, status]);
  const hasSearchOrFilter = Boolean(search.trim() || selectedTeacherId || date || department);
  const needsApprovedSearch = !isTeacher && (status === "approved" || status === "") && !hasSearchOrFilter && !showAllApproved;
  const visibleTeachers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return teachers.filter((item) => {
      const matchesSearch = !query || `${item.fullName} ${item.email} ${item.employeeCode}`.toLowerCase().includes(query);
      return matchesSearch && (!department || item.department === department);
    });
  }, [teachers, search, department]);
  const departments = useMemo(() => [...new Set(teachers.map((item) => item.department).filter(Boolean))].sort(), [teachers]);
  const calendarDays = useMemo(() => {
    if (!isTeacher) return [];
    const [year, monthNumber] = month.split("-").map(Number);
    const offset = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    return [...Array(offset).fill(null), ...Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`)];
  }, [isTeacher, month]);
  const selectedRecord = rows.find((row) => row.date === selectedDate);
  const calendarClass = (row) => {
    if (!row) return "bg-muted text-muted-foreground";
    if (row.approvalStatus === "rejected") return "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200";
    if (row.approvalStatus === "pending") return "bg-warning-surface text-warning";
    return row.attendanceStatus === "present" ? "bg-success-surface text-success" : row.attendanceStatus === "absent" ? "bg-error-surface text-destructive" : row.attendanceStatus === "half_day" ? "bg-info-surface text-info" : "bg-muted text-muted-foreground";
  };
  return <div className="space-y-4">
    <PageHeader
      title={isTeacher ? "My attendance" : "Staff attendance"}
      context={isTeacher ? "Personal attendance, shifts, and approvals" : canDecide ? "Daily register, Principal review, and school history" : "Daily register and school reports"}
      actions={
        <Button
          type="button"
          size="sm"
          onClick={() => setReload((value) => value + 1)}
          disabled={loading}
          className="rounded-full border-0 bg-white px-4 font-bold text-[#C97A00] shadow-xs hover:bg-[#fff4d6]"
        >
          <RefreshCw size={15} /> Refresh
        </Button>
      }
    />
    <Stats summary={summary} labels={isTeacher ? [["totalWorkingDays", "Submitted days"], ["presentDays", "Present"], ["absentDays", "Absent"], ["halfDays", "Half days"], ["leaveDays", "Leave"], ["pendingApprovals", "Pending"], ["approvedAttendance", "Approved"], ["rejectedAttendance", "Rejected"], ["attendancePercentage", "Attendance rate"]] : [["totalTeachers", "Total staff"], ["presentDays", "Present"], ["absentDays", "Absent"], ["halfDays", "Half days"], ["leaveDays", "On leave"], ["pendingApprovals", "Pending"], ["approvedAttendance", "Approved"], ["rejectedAttendance", "Rejected"]]} />
    {!isTeacher && has("school.admin.manage") && (
      <Panel
        title="Biometric / Kiosk / GPS / QR check-in"
        description="Enable shift check-in/check-out only if your school uses biometric, kiosk, GPS, or QR tracking. When disabled, no shift check-in UI is visible to staff."
      >
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <StatusPill tone={shiftCheckInEnabled ? "success" : "muted"}>
            {shiftCheckInEnabled ? "Enabled for staff" : "Disabled (hidden from staff)"}
          </StatusPill>
          <Button type="button" variant={shiftCheckInEnabled ? "outline" : "default"} disabled={shiftToggleBusy} onClick={toggleShiftCheckIn}>
            {shiftCheckInEnabled ? "Disable Shift Check-in" : "Enable Shift Check-in"}
          </Button>
        </div>
      </Panel>
    )}
    {isTeacher && punchState.enabled && (
      <Panel
        title="Shift check-in / check-out"
        description={punchState.shift ? `Shift: ${punchState.shift.name} (${punchState.shift.startTime} – ${punchState.shift.endTime}, ${punchState.shift.graceMinutes ?? 15}m grace)` : "Record today's check-in and check-out times."}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Clock size={16} className="text-primary" />
              In: <strong>{punchState.punch?.checkInAt ? new Date(punchState.punch.checkInAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</strong>
            </span>
            <span>
              Out: <strong>{punchState.punch?.checkOutAt ? new Date(punchState.punch.checkOutAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</strong>
            </span>
            {punchState.punch?.lateMinutes > 0 && (
              <StatusPill tone="warning">{punchState.punch.lateMinutes}m late</StatusPill>
            )}
            {punchState.punch?.workedMinutes > 0 && (
              <StatusPill tone="info">{Math.floor(punchState.punch.workedMinutes / 60)}h {punchState.punch.workedMinutes % 60}m worked</StatusPill>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="button" disabled={punchBusy || Boolean(punchState.punch?.checkInAt)} onClick={() => handlePunch("check-in")}>
              {punchState.punch?.checkInAt ? "Checked In" : "Check In"}
            </Button>
            <Button type="button" variant="outline" disabled={punchBusy || !punchState.punch?.checkInAt || Boolean(punchState.punch?.checkOutAt)} onClick={() => handlePunch("check-out")}>
              {punchState.punch?.checkOutAt ? "Checked Out" : "Check Out"}
            </Button>
          </div>
        </div>
      </Panel>
    )}
    {isTeacher && (
      <Panel
        title="Mark my attendance"
        description="Submit your daily attendance. It stays pending until approved by the Principal."
      >
        <form onSubmit={submitSelfAttendance} className="space-y-4 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4 sm:p-5">
          {notice && <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">{notice}</p>}
          {error && <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">{error}</p>}
          <div className="grid gap-4 md:grid-cols-[180px_1fr]">
            <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1769E8]">
              Date
              <input
                type="date"
                max={today}
                required
                value={selfDate}
                onChange={(event) => setSelfDate(event.target.value || today)}
                className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-semibold normal-case text-[#15264B] focus:border-[#1769E8] focus:outline-none"
              />
            </label>
            <div className="grid gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wide text-[#1769E8]">Status</span>
              <div className="flex flex-wrap gap-2">
                {[
                  ["present", "Present", "bg-[#08A66C] border-[#08A66C] text-white", "border-[#08A66C]/40 bg-white text-[#08A66C] hover:bg-[#e6f5ef]"],
                  ["absent", "Absent", "bg-[#E5484D] border-[#E5484D] text-white", "border-[#E5484D]/40 bg-white text-[#E5484D] hover:bg-[#fcebef]"],
                  ["half_day", "Half day", "bg-[#F08A16] border-[#F08A16] text-white", "border-[#F08A16]/40 bg-white text-[#C97A00] hover:bg-[#fff6dc]"],
                  ["leave", "Leave", "bg-[#0B1F49] border-[#0B1F49] text-white", "border-[#0B1F49]/40 bg-white text-[#0B1F49] hover:bg-[#e8f0f6]"],
                ].map(([value, label, activeCls, idleCls]) => {
                  const active = selfStatus === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={busy || existingSelfRecord?.approvalStatus === "approved"}
                      onClick={() => setSelfStatus(value)}
                      className={`h-10 rounded-lg border px-4 text-sm font-bold transition-colors disabled:opacity-50 ${active ? activeCls : idleCls}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-60 flex-1 gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1769E8]">
              Remarks (optional)
              <input
                type="text"
                maxLength={500}
                value={selfRemarks}
                onChange={(event) => setSelfRemarks(event.target.value)}
                disabled={busy || existingSelfRecord?.approvalStatus === "approved"}
                placeholder="Reason for leave, half day, or note…"
                className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal normal-case text-[#15264B] focus:border-[#1769E8] focus:outline-none disabled:opacity-60"
              />
            </label>
            <Button
              type="submit"
              disabled={busy || existingSelfRecord?.approvalStatus === "approved"}
              className="h-10 rounded-lg border-0 bg-[#1769E8] px-5 font-bold text-white shadow-xs hover:bg-[#F08A16] disabled:opacity-50"
            >
              {busy ? "Submitting…" : existingSelfRecord ? (existingSelfRecord.approvalStatus === "approved" ? "Already Approved" : "Update Attendance") : "Submit Attendance"}
            </Button>
          </div>
          {existingSelfRecord && (
            <p className="text-xs text-[#64748B]">
              Saved for <strong>{selfDate}</strong>:{" "}
              <strong className="text-[#15264B]">{attendanceLabels[existingSelfRecord.attendanceStatus]}</strong>{" "}
              (<span className="capitalize font-semibold">{existingSelfRecord.approvalStatus}</span>)
              {existingSelfRecord.approvalStatus === "approved" ? " — approved attendance cannot be edited." : " — you can update and resubmit until approved."}
            </p>
          )}
        </form>
      </Panel>
    )}
    {isTeacher && profile && (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CBD5E1] border-l-4 border-l-[#1769E8] bg-[#EAF2FF] px-4 py-3 shadow-2xs">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#1769E8]">Personal attendance</p>
          <p className="mt-0.5 text-base font-bold text-[#15264B]">{profile.fullName}</p>
          <p className="text-xs text-[#64748B]">
            Employee ID <strong className="text-[#15264B]">{profile.employeeCode}</strong>
            {profile.department ? ` · ${profile.department}` : ""}
            {profile.joiningDate ? ` · Joined ${profile.joiningDate}` : ""}
          </p>
        </div>
        <span className="grid size-10 place-items-center rounded-xl bg-[#08A66C] text-white shadow-2xs">
          <ShieldCheck size={20} />
        </span>
      </div>
    )}
    {!isTeacher && <Panel title="Teacher directory" description="Search by teacher name or employee ID, then select a teacher to filter their attendance below.">
      <div className="flex flex-wrap items-end gap-3 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4">
        <label className="grid min-w-56 flex-1 gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1769E8]">Search teacher / employee ID<input className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal normal-case text-[#15264B] focus:border-[#1769E8] focus:outline-none" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or employee ID" /></label>
        <label className="grid min-w-48 gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1769E8]">Search by department<select value={department} onChange={(event) => setDepartment(event.target.value)} className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-semibold normal-case text-[#15264B] focus:border-[#1769E8] focus:outline-none"><option value="">All departments</option>{departments.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        {selectedTeacherId && <Button type="button" size="sm" className="h-10 border-0 bg-[#E5484D] font-semibold text-white hover:bg-[#E5484D]" onClick={() => setSelectedTeacherId("")}>Show all teachers</Button>}
      </div>
      {!visibleTeachers.length ? <DataState>No teachers match this search.</DataState> : <ul className="grid gap-2.5 bg-white p-4 sm:grid-cols-2 xl:grid-cols-3">{visibleTeachers.map((item) => <li key={item.id}><button type="button" aria-pressed={selectedTeacherId === item.id} onClick={() => setSelectedTeacherId((current) => current === item.id ? "" : item.id)} className={`min-h-16 w-full rounded-xl border border-l-4 p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring ${selectedTeacherId === item.id ? "border-[#1769E8] border-l-[#1769E8] bg-[#EAF2FF]" : "border-[#E2E8F0] border-l-[#F08A16] bg-white hover:bg-[#F8FAFC]"}`}><span className="block font-bold text-[#1769E8]">{item.fullName}</span><span className="mt-0.5 block text-xs text-[#64748B]">{item.email}</span><span className="mt-0.5 block text-xs font-semibold text-[#C97A00]">{item.employeeCode}{item.department ? ` · ${item.department}` : ""}</span></button></li>)}</ul>}
    </Panel>}
    {canMarkStaff && (
      <Panel
        title="Daily bulk staff register"
        description="Everyone defaults to Present (or their saved mark for the date). Flip exceptions and save once."
      >
        <form onSubmit={submitBulkRegister} className="space-y-3 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1769E8]">
              Register date
              <input
                type="date"
                max={today}
                className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-semibold normal-case text-[#15264B] focus:border-[#1769E8] focus:outline-none"
                value={markDate}
                onChange={(event) => {
                  setMarkDate(event.target.value);
                  setBulkDraft({});
                  setBulkRemarks({});
                  setRegisterNotice("");
                }}
                required
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={busy || !markableTeachers.length}
                className="h-10 border-0 bg-[#08A66C] font-bold text-white hover:bg-[#14533C]"
                onClick={() => {
                  const allPresent = {};
                  for (const s of markableTeachers) allPresent[s.id] = "present";
                  setBulkDraft(allPresent);
                }}
              >
                Mark all Present
              </Button>
              {canDecide && pendingRegisterIds.length > 0 && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={approveRegisterPending}
                  className="h-10 border-0 bg-[#F08A16] font-bold text-white hover:bg-[#C97A00]"
                >
                  {busy ? "Approving…" : `Approve pending (${pendingRegisterIds.length})`}
                </Button>
              )}
              <Button type="submit" disabled={busy || !markableTeachers.length} className="h-10 border-0 bg-[#1769E8] font-bold text-white hover:bg-[#F08A16]">
                {busy ? "Saving…" : `Save register (${markableTeachers.length})`}
              </Button>
            </div>
          </div>
          {canDecide && ownPendingRegisterCount > 0 && (
            <p className="rounded-lg border border-[#d8c37e] bg-[#F8FAFC] px-3 py-2 text-xs text-[#765700]">
              Your own pending attendance needs approval from another Principal.
            </p>
          )}
          {registerNotice && <p role="status" className="rounded-lg border border-[#b7d8c9] bg-[#e6f5ef] px-3 py-2 text-sm font-semibold text-[#14533C]">{registerNotice}</p>}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-[#1769E8]">
              {markDate}:
            </span>
            {[
              ["all", `All (${registerStats.total})`, "bg-[#1769E8] text-white", "bg-[#EAF2FF] text-[#1769E8] hover:bg-[#DCE9FF]"],
              ["approved", `✓ Approved (${registerStats.approved})`, "bg-[#08A66C] text-white", "bg-[#e6f5ef] text-[#14533C] hover:bg-[#d2ecdf]"],
              ["pending", `Pending (${registerStats.pending})`, "bg-[#C94F14] text-white", "bg-[#fef0e9] text-[#A6400F] hover:bg-[#fde1d2]"],
              ["unmarked", `Not marked (${registerStats.unmarked})`, "bg-[#0B1F49] text-white", "bg-[#eef3f6] text-[#0B1F49] hover:bg-[#dde8ee]"],
              ...(registerStats.rejected > 0 ? [["rejected", `Rejected (${registerStats.rejected})`, "bg-[#E5484D] text-white", "bg-[#fcebef] text-[#E5484D] hover:bg-[#f7d6de]"]] : []),
            ].map(([value, label, activeCls, idleCls]) => (
              <button
                key={value}
                type="button"
                onClick={() => setRegisterFilter(value)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${registerFilter === value ? activeCls : idleCls}`}
              >
                {label}
              </button>
            ))}
          </div>
          {!teachers.length ? (
            <DataState>No active staff profiles found.</DataState>
          ) : !filteredRegisterTeachers.length ? (
            <DataState>No staff members in this status filter for {markDate}.</DataState>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
              <table className="w-full min-w-[820px] border-collapse text-sm">
                <thead className="border-b-2 border-[#F08A16] bg-[#0B1F49] text-[0.7rem] font-bold uppercase tracking-wider text-white">
                  <tr>
                    <th className="px-4 py-3 text-left">Staff member</th>
                    <th className="px-4 py-3 text-left">Role / Dept</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Remark (optional)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredRegisterTeachers.map((staff) => {
                    const savedRow = savedForMarkDate.get(staff.id) ?? null;
                    const lockedSelf = !isAdmin && Boolean(staff.isCurrentUser);
                    const isFixedApproved = !isAdmin && savedRow?.approvalStatus === "approved";
                    const isRowLocked = lockedSelf || isFixedApproved;
                    const currentStatus = isFixedApproved ? savedRow.attendanceStatus : (bulkDraft[staff.id] ?? savedRow?.attendanceStatus ?? "present");
                    const hasDraft = Object.prototype.hasOwnProperty.call(bulkDraft, staff.id);
                    const btnPalette = {
                      present: ["bg-[#08A66C] border-[#08A66C] text-white", "border-[#08A66C]/40 bg-white text-[#08A66C] hover:bg-[#e6f5ef]"],
                      absent: ["bg-[#E5484D] border-[#E5484D] text-white", "border-[#E5484D]/40 bg-white text-[#E5484D] hover:bg-[#fcebef]"],
                      half_day: ["bg-[#F08A16] border-[#F08A16] text-white", "border-[#F08A16]/40 bg-white text-[#C97A00] hover:bg-[#fff6dc]"],
                      leave: ["bg-[#0B1F49] border-[#0B1F49] text-white", "border-[#0B1F49]/40 bg-white text-[#0B1F49] hover:bg-[#e8f0f6]"],
                    };
                    const rowBg = !savedRow
                      ? "hover:bg-[#EAF2FF]/45"
                      : savedRow.approvalStatus === "approved"
                        ? "bg-[#e6f5ef]/50 hover:bg-[#e6f5ef]/80"
                        : savedRow.approvalStatus === "pending"
                          ? "bg-[#fff6dc]/60 hover:bg-[#fff6dc]"
                          : "bg-[#fcebef]/50 hover:bg-[#fcebef]/80";
                    return (
                      <tr key={staff.id} className={rowBg}>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[#1769E8]">{staff.fullName}</span>
                            {staff.isCurrentUser && (
                              <span className="rounded bg-[#0B1F49]/12 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#0B1F49]">You</span>
                            )}
                          </div>
                          <span className="block text-xs text-muted-foreground">{staff.employeeCode}</span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">
                          {staff.roles?.length ? staff.roles.join(", ") : "—"}
                          {staff.department ? ` · ${staff.department}` : ""}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isFixedApproved ? (
                              <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${btnPalette[savedRow.attendanceStatus]?.[0] ?? "bg-[#08A66C] text-white"}`}>
                                <Check size={12} /> Approved · {attendanceLabels[savedRow.attendanceStatus]}
                              </span>
                            ) : Object.entries(attendanceLabels).map(([value, label]) => (
                              <button
                                key={value}
                                type="button"
                                disabled={isRowLocked || savingStaffId === staff.id}
                                title={lockedSelf ? "Only Admin can mark your own attendance" : `Set ${label} (auto-saves as Approved)`}
                                aria-pressed={currentStatus === value}
                                onClick={() => markOneStaff(staff, value)}
                                className={`rounded-md border px-2.5 py-1 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${currentStatus === value ? btnPalette[value][0] : btnPalette[value][1]}`}
                              >
                                {label}
                              </button>
                            ))}
                            {canDecide && !isRowLocked && savedRow?.approvalStatus === "pending" && (
                              <button
                                type="button"
                                disabled={busy || savingStaffId === staff.id}
                                onClick={() => decide(savedRow.id, "approve")}
                                className="inline-flex items-center gap-1 rounded-md bg-[#08A66C] px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-[#14533C] disabled:opacity-50"
                              >
                                <Check size={12} /> Approve
                              </button>
                            )}
                          </div>
                          <p className="mt-1.5 text-[10px] font-medium text-[#526767]">
                            {lockedSelf ? (
                              "Admin marks your attendance"
                            ) : isFixedApproved ? (
                              "Approved attendance cannot be changed"
                            ) : savingStaffId === staff.id ? (
                              "Updating status…"
                            ) : (
                              <>
                                Selected: <strong className="text-[#0B1F49]">{attendanceLabels[currentStatus]}</strong>
                                <span className="mx-1.5 text-[#CBD5E1]">·</span>
                                {hasDraft && (!savedRow || bulkDraft[staff.id] !== savedRow.attendanceStatus)
                                  ? "Unsaved change"
                                  : savedRow
                                    ? `Saved · ${savedRow.approvalStatus}`
                                    : "Not marked yet"}
                              </>
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            className="h-9 w-full min-w-36 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs focus:border-[#1769E8] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                            placeholder={lockedSelf ? "Admin marks" : isFixedApproved ? "—" : "Optional note"}
                            maxLength={500}
                            disabled={isRowLocked}
                            value={isFixedApproved ? (savedRow?.principalRemarks || savedRow?.teacherRemarks || "") : (bulkRemarks[staff.id] ?? "")}
                            onChange={(event) => setBulkRemarks((prev) => ({ ...prev, [staff.id]: event.target.value }))}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </form>
      </Panel>
    )}
    {isTeacher && <Panel title="Monthly attendance calendar" description="Green: approved present · red: absent · yellow: pending · blue: half day · grey: leave · orange: rejected">
      <div className="grid grid-cols-7 gap-1.5 border-t-2 border-[#F08A16] bg-[#F8FAFC] p-3 sm:gap-2 sm:p-4">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span key={day} className="rounded-md bg-[#1769E8] py-1.5 text-center text-[0.7rem] font-bold uppercase tracking-wider text-white">{day}</span>)}
        {calendarDays.map((date, index) => {
          if (!date) return <span key={`padding-${index}`} aria-hidden="true" />;
          const row = rows.find((item) => item.date === date);
          return <button key={date} type="button" onClick={() => setSelectedDate(date)} aria-pressed={selectedDate === date} aria-label={`${date}: ${row ? `${attendanceLabels[row.attendanceStatus]}, ${row.approvalStatus}` : "not submitted"}`} className={`flex min-h-11 flex-col items-center justify-center rounded-lg border border-[#E2E8F0]/70 text-sm font-semibold ${calendarClass(row)} ${selectedDate === date ? "ring-2 ring-[#1769E8]" : ""}`}>{Number(date.slice(-2))}{row && <span className="text-[9px] capitalize">{row.approvalStatus}</span>}</button>;
        })}
      </div>
      {selectedRecord ? <div className="border-t border-border bg-white px-4 py-3 text-sm"><p className="font-semibold text-[#1769E8]">{selectedRecord.date} · {attendanceLabels[selectedRecord.attendanceStatus]} · {selectedRecord.approvalStatus}</p><p className="text-muted-foreground">Submitted {new Date(selectedRecord.submittedAt).toLocaleString()}{selectedRecord.principalRemarks ? ` · Principal: ${selectedRecord.principalRemarks}` : ""}</p>{selectedRecord.approvedAt && <p className="text-muted-foreground">Approved {new Date(selectedRecord.approvedAt).toLocaleString()}</p>}{selectedRecord.rejectedAt && <p className="text-muted-foreground">Rejected {new Date(selectedRecord.rejectedAt).toLocaleString()}</p>}</div> : selectedDate && <p className="border-t border-border bg-white px-4 py-3 text-sm text-muted-foreground">No attendance was submitted for {selectedDate}.</p>}
    </Panel>}
    {!isTeacher && <Panel title="Date-wise teacher attendance" description="Approved present and absent counts are shown separately from submissions awaiting Principal review.">
      {!dailySummary.length ? <DataState>No attendance submitted for this period.</DataState> : <div className="overflow-x-auto border-t-2 border-[#F08A16]"><table className="w-full min-w-[980px] table-fixed border-collapse text-sm"><caption className="sr-only">Date-wise teacher attendance summary</caption><colgroup><col className="w-32" />{Array.from({ length: 6 }, (_, index) => <col key={index} className="w-20" />)}<col /></colgroup><thead className="border-b-2 border-[#F08A16] bg-[#1769E8] text-[0.7rem] font-bold uppercase tracking-wider text-white"><tr><th className="px-4 py-3 text-left">Date</th><th className="px-3 py-3 text-right">Present</th><th className="px-3 py-3 text-right">Absent</th><th className="px-3 py-3 text-right">Pending</th><th className="px-3 py-3 text-right">Rejected</th><th className="px-3 py-3 text-right">Half day</th><th className="px-3 py-3 text-right">Leave</th><th className="px-4 py-3 text-left">Leave reasons</th></tr></thead><tbody className="divide-y divide-border">{dailySummary.map((day) => <tr key={day.date} className="align-top hover:bg-[#EAF2FF]/45"><td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-[#1769E8]">{day.date}</td><td className="px-3 py-3 text-right font-bold tabular-nums text-[#08A66C]">{day.present}</td><td className="px-3 py-3 text-right font-bold tabular-nums text-[#E5484D]">{day.absent}</td><td className="px-3 py-3 text-right font-bold tabular-nums text-[#C94F14]">{day.pending}</td><td className="px-3 py-3 text-right tabular-nums">{day.rejected}</td><td className="px-3 py-3 text-right tabular-nums text-[#C97A00]">{day.halfDay}</td><td className="px-3 py-3 text-right tabular-nums text-[#0B1F49]">{day.leave}</td><td className="px-4 py-3">{day.leaveDetails?.length ? <ul className="space-y-3">{day.leaveDetails.map((leave, index) => <li key={`${leave.employeeCode}-${index}`} className="break-words"><div className="font-semibold">{leave.teacher}<span className="ml-2 text-xs font-normal text-muted-foreground">{leave.employeeCode}</span></div><p className="mt-0.5 text-muted-foreground">{leave.reason}</p><span className="text-xs capitalize text-muted-foreground">{leave.approvalStatus}</span></li>)}</ul> : <span className="text-muted-foreground">—</span>}</td></tr>)}</tbody></table></div>}
    </Panel>}
    <Panel title={isTeacher ? "Attendance history" : selectedTeacherId ? `Attendance records · ${teachers.find((item) => item.id === selectedTeacherId)?.fullName ?? "Teacher"}` : "Pending approvals & history"} description={canDecide ? "Shows pending approvals by default. Search a teacher or choose Approved to view past records." : undefined}>
      {!isTeacher && (
        <div className="flex flex-wrap items-center gap-2 border-t-2 border-[#F08A16] bg-white px-4 pt-3 pb-1">
          {[
            ["pending", `Pending (${pendingCount})`, "bg-[#C94F14] text-white", "bg-[#fef0e9] text-[#A6400F] hover:bg-[#fde1d2]"],
            ["approved", `Approved (${approvedCount})`, "bg-[#08A66C] text-white", "bg-[#e6f5ef] text-[#14533C] hover:bg-[#d2ecdf]"],
            ["rejected", `Rejected (${rejectedCount})`, "bg-[#E5484D] text-white", "bg-[#fcebef] text-[#E5484D] hover:bg-[#f7d6de]"],
            ["", "All", "bg-[#1769E8] text-white", "bg-[#EAF2FF] text-[#1769E8] hover:bg-[#DCE9FF]"],
          ].map(([value, label, activeCls, idleCls]) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                setStatus(value);
                if (value !== "approved") setShowAllApproved(false);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${status === value ? activeCls : idleCls}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3 bg-[#F8FAFC] p-4">
        {!isTeacher && (
          <label className="grid min-w-52 flex-1 gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1769E8]">
            Search teacher / ID
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name or employee ID…"
              className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal normal-case text-[#15264B] focus:border-[#1769E8] focus:outline-none"
            />
          </label>
        )}
        <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1769E8]">Month<input type="month" value={month} max={today.slice(0, 7)} onChange={(event) => setMonth(event.target.value)} className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-semibold normal-case text-[#15264B] focus:border-[#1769E8] focus:outline-none" /></label>
        {!isTeacher && <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1769E8]">Exact date<input type="date" value={date} max={today} onChange={(event) => setDate(event.target.value)} className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-semibold normal-case text-[#15264B] focus:border-[#1769E8] focus:outline-none" /></label>}
        <Button type="button" className="h-10 border-0 bg-[#08A66C] font-semibold text-white hover:bg-[#14533C]" onClick={() => downloadCsv("teacher-attendance", visibleRows)}><Download size={15} /> Export Excel (CSV)</Button>
        <Button type="button" className="h-10 border-0 bg-[#1769E8] font-semibold text-white hover:bg-[#0B1F49]" onClick={() => printReport(visibleRows)}><Download size={15} /> Print / PDF</Button>
        {canDecide && visibleRows.some((row) => row.approvalStatus === "pending") && <Button type="button" className="h-10 border-0 bg-[#F08A16] font-semibold text-white hover:bg-[#D96D00]" onClick={() => { const ids = visibleRows.filter((row) => row.approvalStatus === "pending").map((row) => row.id); setSelected((current) => current.length === ids.length ? [] : ids); }}>Select visible pending</Button>}
        {canDecide && selected.length > 0 && <Button type="button" className="h-10 border-0 bg-[#08A66C] font-bold text-white hover:bg-[#14533C]" disabled={busy} onClick={bulkApprove}>Approve selected ({selected.length})</Button>}
        {isTeacher && pages > 1 && <div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="rounded-full bg-[#1769E8] px-3 py-1 text-xs font-bold text-white">Page {page} of {pages}</span><Button type="button" variant="outline" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</Button></div>}
      </div>
      {notice && <p role="status" className="mx-4 my-3 rounded-lg bg-success-surface p-3 text-sm text-success">{notice}</p>}
      {error && <p role="alert" className="mx-4 my-3 rounded-lg bg-error-surface p-3 text-sm text-destructive">{error}</p>}
      {loading ? <DataState kind="loading">Loading teacher attendance…</DataState> : error && !rows.length ? <DataState kind="error" onRetry={() => setReload((value) => value + 1)}>{error}</DataState> : needsApprovedSearch ? (
        <DataState
          action={
            <Button type="button" size="sm" variant="outline" onClick={() => setShowAllApproved(true)}>
              Show all ({visibleRows.length})
            </Button>
          }
        >
          Search by teacher name, employee ID, or select a date/department to view approved records.
        </DataState>
      ) : !visibleRows.length ? <DataState>{status === "pending" && !isTeacher ? "No pending approvals — all submitted attendance is reviewed!" : "No teacher attendance records match these filters."}</DataState> :
        <div className="overflow-x-auto"><table className={`w-full border-collapse text-sm ${isTeacher ? "min-w-[760px]" : "min-w-[1200px]"}`}><caption className="sr-only">Teacher attendance records</caption><thead className="border-b-2 border-[#F08A16] bg-[#1769E8] text-[0.7rem] font-bold uppercase tracking-wider text-white"><tr><th className="whitespace-nowrap px-4 py-3 text-left">Date</th>{!isTeacher && <><th className="px-4 py-3 text-left">Teacher</th><th className="px-4 py-3 text-left">Email</th><th className="whitespace-nowrap px-4 py-3 text-left">Employee ID</th><th className="px-4 py-3 text-left">Department</th></>}<th className="px-4 py-3 text-left">Attendance</th><th className="px-4 py-3 text-left">Approval</th><th className="px-4 py-3 text-left">Timeline</th><th className="px-4 py-3 text-left">Remarks</th>{canDecide && <th className="px-4 py-3 text-left">Actions</th>}</tr></thead><tbody className="divide-y divide-border">{visibleRows.map((row) => <tr key={row.id} className="align-top hover:bg-[#EAF2FF]/45"><td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-[#1769E8]">{row.date}<span className="block text-xs font-normal text-muted-foreground">{row.day}</span></td>{!isTeacher && <><td className="px-4 py-3 font-bold text-[#15264B]">{row.teacher}</td><td className="px-4 py-3 text-muted-foreground">{row.email}</td><td className="whitespace-nowrap px-4 py-3">{row.employeeCode}</td><td className="px-4 py-3">{row.department}</td></>}<td className="px-4 py-3"><StatusPill tone={attendanceTone[row.attendanceStatus]}>{attendanceLabels[row.attendanceStatus]}</StatusPill></td><td className="px-4 py-3"><StatusPill tone={approvalTone[row.approvalStatus]}>{row.approvalStatus}</StatusPill></td><td className="whitespace-nowrap px-4 py-3 text-xs"><div>Submitted {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : "—"}</div>{row.approvedAt && <div className="mt-1">Approved {new Date(row.approvedAt).toLocaleString()}</div>}{row.rejectedAt && <div className="mt-1">Rejected {new Date(row.rejectedAt).toLocaleString()}</div>}</td><td className="max-w-64 whitespace-normal px-4 py-3"><div><span className="text-xs font-semibold uppercase text-muted-foreground">Teacher</span><p className="break-words">{row.teacherRemarks || "—"}</p></div>{row.principalRemarks && <div className="mt-2"><span className="text-xs font-semibold uppercase text-muted-foreground">Principal</span><p className="break-words">{row.principalRemarks}</p></div>}</td>{canDecide && <td className="min-w-56 px-4 py-3"><div className="flex flex-wrap gap-2">{row.approvalStatus === "pending" ? <><Button size="sm" className="border-0 bg-[#08A66C] font-semibold text-white hover:bg-[#14533C]" disabled={busy} onClick={() => decide(row.id, "approve")}><Check size={14} /> Approve</Button>{rejectionId === row.id ? <div className="flex min-w-56 gap-1"><input aria-label="Rejection reason" className="h-9 min-w-0 rounded border border-input px-2" value={rejectionRemarks} onChange={(event) => setRejectionRemarks(event.target.value)} placeholder="Required reason" /><Button size="sm" variant="destructive" disabled={busy || !rejectionRemarks.trim()} onClick={() => decide(row.id, "reject", rejectionRemarks)}><X size={14} /> Reject</Button></div> : <Button size="sm" className="border-0 bg-[#E5484D] font-semibold text-white hover:bg-[#E5484D]" disabled={busy} onClick={() => setRejectionId(row.id)}>Reject</Button>}</> : <span className="text-xs font-semibold text-muted-foreground">Reviewed</span>}<Button size="sm" variant="outline" onClick={() => showAudit(row.id)}>Audit</Button></div></td>}</tr>)}</tbody></table></div>}
      {canDecide && auditFor && <div className="border-t border-border bg-[#F8FAFC] p-4"><div className="flex items-center justify-between"><h3 className="font-bold text-[#1769E8]">Attendance audit · {auditFor}</h3><Button size="sm" variant="outline" onClick={() => setAuditFor("")}>Close</Button></div>{!auditRows.length ? <p className="mt-2 text-sm text-muted-foreground">No audit actions found.</p> : <ul className="mt-2 divide-y divide-border">{auditRows.map((entry) => <li key={entry.id} className="py-2 text-sm"><strong className="capitalize text-[#1769E8]">{entry.action}</strong> · {entry.performedByRole} · {new Date(entry.timestamp).toLocaleString()} · {entry.remarks || "No remarks"}</li>)}</ul>}</div>}
    </Panel>
  </div>;
}
