import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Download, RefreshCw, ShieldCheck, X } from "lucide-react";
import { getMyTeacherAttendance, getSchoolTeacherAttendance, markStaffAttendance, reviewTeacherAttendance, bulkApproveTeacherAttendance, getTeacherAttendanceAudit } from "@/api/teacherAttendance.api.js";
import { Button } from "@/components/ui/button.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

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
  const popup = window.open("", "_blank", "width=900,height=700");
  if (!popup) return;
  const escape = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const rows = records.map((row) => `<tr><td>${escape(row.date)}</td><td>${escape(row.teacher)}</td><td>${escape(row.email)}</td><td>${escape(row.employeeCode)}</td><td>${escape(row.department)}</td><td>${escape(attendanceLabels[row.attendanceStatus])}</td><td>${escape(row.approvalStatus)}</td><td>${escape(row.principalRemarks)}</td></tr>`).join("");
  popup.document.write(`<html><head><title>Teacher attendance report</title><style>body{font:14px Arial;padding:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:8px;text-align:left}</style></head><body><h1>Teacher attendance report</h1><table><thead><tr><th>Date</th><th>Teacher</th><th>Email</th><th>Employee ID</th><th>Department</th><th>Attendance</th><th>Approval</th><th>Principal remarks</th></tr></thead><tbody>${rows}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
  popup.document.close();
}

function Stats({ summary, labels }) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{labels.map(([key, label], index) => <div key={key} className={`rounded-xl border border-border bg-card p-4 shadow-sm ${index === 0 ? "border-l-4 border-l-primary" : ""}`}><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{key === "attendancePercentage" ? `${summary?.[key] ?? 0}%` : summary?.[key] ?? 0}</p><p className="mt-1 text-xs text-muted-foreground">{key === "pendingApprovals" ? "Needs review" : key === "attendancePercentage" ? "Based on submitted days" : "This period"}</p></div>)}</div>;
}

export function TeacherAttendancePage({ token, role, permissions = [] }) {
  const has = (permission) => permissions.includes(permission);
  const canMarkStaff = role !== "teacher" && (has("attendance.staff.mark") || has("principal.overview") || has("school.admin.manage"));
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
  const [status, setStatus] = useState("");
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
  const [selected, setSelected] = useState([]);
  const [mark, setMark] = useState("present");
  const [markDate, setMarkDate] = useState(today);
  const [markTeacherId, setMarkTeacherId] = useState("");
  const [remarks, setRemarks] = useState("");
  const [rejectionId, setRejectionId] = useState("");
  const [rejectionRemarks, setRejectionRemarks] = useState("");
  const [reload, setReload] = useState(0);

  const load = useCallback(async (signal) => {
    setLoading(true); setError("");
    try {
      const params = { ...(!date ? { month } : { date }), ...(isTeacher ? { page, limit: 100 } : {}), ...(!isTeacher && selectedTeacherId ? { teacherId: selectedTeacherId } : {}), ...(status ? { status } : {}) };
      const result = isTeacher ? await getMyTeacherAttendance(token, params, signal) : await getSchoolTeacherAttendance(token, params, signal, canDecide ? "principal" : "admin");
      if (!signal?.aborted) { setRows(result.items ?? []); setSummary(result.summary ?? {}); setDailySummary(result.dailySummary ?? []); setProfile(result.teacher ?? null); setTeachers(result.teachers ?? []); setPages(result.pages ?? 1); setSelected([]); }
    } catch (failure) { if (!signal?.aborted) { setError(failure.message || "Attendance could not be loaded."); setRows([]); } }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [month, date, status, selectedTeacherId, isTeacher, canDecide, token, page]);
  useEffect(() => { const controller = new AbortController(); const timer = setTimeout(() => load(controller.signal), 0); return () => { clearTimeout(timer); controller.abort(); }; }, [load, reload]);

  const teacherStats = [["totalWorkingDays", "Submitted days"], ["presentDays", "Present"], ["absentDays", "Absent"], ["halfDays", "Half days"], ["leaveDays", "Leave"], ["pendingApprovals", "Pending"], ["approvedAttendance", "Approved"], ["rejectedAttendance", "Rejected"], ["attendancePercentage", "Attendance rate"]];
  const principalStats = [["totalTeachers", "Teachers"], ["presentDays", "Present"], ["absentDays", "Absent"], ["halfDays", "Half days"], ["leaveDays", "On leave"], ["pendingApprovals", "Pending"], ["approvedAttendance", "Approved"], ["rejectedAttendance", "Rejected"]];

  async function submitStaffMark(event) {
    event.preventDefault();
    if (!markTeacherId) { setError("Select a staff member to mark attendance."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await markStaffAttendance(token, { teacherId: markTeacherId, date: markDate, attendanceStatus: mark, remarks });
      setNotice("Staff attendance marked and saved.");
      setRemarks("");
      setReload((value) => value + 1);
    } catch (failure) { setError(failure.message || "Attendance could not be marked."); }
    finally { setBusy(false); }
  }
  async function decide(id, decision, text = "") {
    setBusy(true); setError(""); setNotice("");
    try { await reviewTeacherAttendance(token, id, decision, text); setRejectionId(""); setRejectionRemarks(""); setNotice(decision === "approve" ? "Attendance approved." : "Attendance rejected."); setReload((value) => value + 1); }
    catch (failure) { setError(failure.message || "Review could not be saved."); }
    finally { setBusy(false); }
  }
  async function bulkApprove() {
    setBusy(true); setError("");
    try { await bulkApproveTeacherAttendance(token, selected); setNotice(`${selected.length} attendance records approved.`); setReload((value) => value + 1); }
    catch (failure) { setError(failure.message || "Bulk approval failed."); }
    finally { setBusy(false); }
  }
  async function showAudit(id) {
    setAuditFor(id); setError("");
    try { const result = await getTeacherAttendanceAudit(token, id); setAuditRows(result.audit ?? []); }
    catch (failure) { setError(failure.message || "Attendance audit could not be loaded."); }
  }

  const visibleRows = useMemo(() => rows.filter((row) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${row.teacher ?? ""} ${row.email ?? ""} ${row.employeeCode ?? ""}`.toLowerCase().includes(query);
    const matchesDepartment = !department || row.department === department;
    return matchesSearch && matchesDepartment;
  }), [rows, search, department]);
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
    <PageHeader title={isTeacher ? "My teacher attendance" : "Teacher attendance"} context={isTeacher ? "Personal attendance and approvals" : canDecide ? "Principal review and school history" : "School reports"} actions={<Button type="button" variant="outline" onClick={() => setReload((value) => value + 1)} disabled={loading}><RefreshCw size={15} /> Refresh</Button>} />
    <Stats summary={summary} labels={isTeacher ? teacherStats : principalStats} />
    {isTeacher && profile && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Personal attendance</p><p className="mt-1 font-bold">{profile.fullName}</p><p className="text-sm text-muted-foreground">Employee ID {profile.employeeCode}{profile.department ? ` · ${profile.department}` : ""}{profile.joiningDate ? ` · Joined ${profile.joiningDate}` : ""}</p></div><ShieldCheck size={24} className="text-primary" /></div>}
    {!isTeacher && <Panel title="Teacher directory" description="Search by teacher name or employee ID, then select a teacher to filter their attendance below.">
      <div className="flex flex-wrap items-end gap-3 p-4">
        <label className="grid min-w-56 flex-1 gap-1 text-sm font-medium">Search teacher / employee ID<input className="h-11 rounded-md border border-input bg-background px-3" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or employee ID" /></label>
        <label className="grid min-w-48 gap-1 text-sm font-medium">Search by department<select value={department} onChange={(event) => setDepartment(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="">All departments</option>{departments.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        {selectedTeacherId && <Button type="button" variant="outline" onClick={() => setSelectedTeacherId("")}>Show all teachers</Button>}
      </div>
      {!visibleTeachers.length ? <DataState>No teachers match this search.</DataState> : <ul className="grid gap-2 px-4 pb-4 sm:grid-cols-2 xl:grid-cols-3">{visibleTeachers.map((item) => <li key={item.id}><button type="button" aria-pressed={selectedTeacherId === item.id} onClick={() => setSelectedTeacherId((current) => current === item.id ? "" : item.id)} className={`min-h-16 w-full rounded-lg border p-3 text-left focus-visible:outline-2 focus-visible:outline-ring ${selectedTeacherId === item.id ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted"}`}><span className="block font-semibold">{item.fullName}</span><span className="mt-0.5 block text-sm text-muted-foreground">{item.email}</span><span className="mt-0.5 block text-xs text-muted-foreground">{item.employeeCode}{item.department ? ` · ${item.department}` : ""}</span></button></li>)}</ul>}
    </Panel>}
    {canMarkStaff && <Panel title="Mark staff attendance" description="Record or update daily attendance for a staff member. Self-marking is disabled for teachers.">
      <form className="grid gap-4 rounded-lg bg-muted/20 p-4 sm:grid-cols-[1.5fr_1fr_1fr_auto] sm:items-end" onSubmit={submitStaffMark}>
        <label className="grid gap-1 text-sm font-semibold">Staff member
          <select className="h-11 rounded-md border border-input bg-background px-3 font-normal" value={markTeacherId} onChange={(event) => setMarkTeacherId(event.target.value)} required>
            <option value="">Select staff member</option>
            {teachers.map((item) => <option key={item.id} value={item.id}>{item.fullName} ({item.employeeCode}){item.department ? ` · ${item.department}` : ""}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Date<input type="date" max={today} className="h-11 rounded-md border border-input bg-background px-3 font-normal" value={markDate} onChange={(event) => setMarkDate(event.target.value)} required /></label>
        <label className="grid gap-1 text-sm font-semibold">Status<select className="h-11 rounded-md border border-input bg-background px-3 font-normal" value={mark} onChange={(event) => setMark(event.target.value)}>{Object.entries(attendanceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <Button type="submit" disabled={busy || !markTeacherId}>Mark attendance</Button>
        <label className="grid gap-1 text-sm font-semibold sm:col-span-4">Remarks (optional)<input className="h-10 rounded-md border border-input bg-background px-3 font-normal" maxLength={500} value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder="Optional note" /></label>
      </form>
    </Panel>}
    {isTeacher && <Panel title="Monthly attendance calendar" description="Green: approved present · red: absent · yellow: pending · blue: half day · grey: leave · orange: rejected">
      <div className="grid grid-cols-7 gap-1 rounded-lg bg-muted/20 p-3 sm:gap-2 sm:p-4">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span key={day} className="py-1 text-center text-[0.7rem] font-bold uppercase tracking-wide text-muted-foreground">{day}</span>)}
        {calendarDays.map((date, index) => {
          if (!date) return <span key={`padding-${index}`} aria-hidden="true" />;
          const row = rows.find((item) => item.date === date);
          return <button key={date} type="button" onClick={() => setSelectedDate(date)} aria-pressed={selectedDate === date} aria-label={`${date}: ${row ? `${attendanceLabels[row.attendanceStatus]}, ${row.approvalStatus}` : "not submitted"}`} className={`flex min-h-11 flex-col items-center justify-center rounded-lg text-sm font-semibold ${calendarClass(row)} ${selectedDate === date ? "ring-2 ring-primary" : ""}`}>{Number(date.slice(-2))}{row && <span className="text-[9px] capitalize">{row.approvalStatus}</span>}</button>;
        })}
      </div>
      {selectedRecord ? <div className="border-t border-border px-4 py-3 text-sm"><p className="font-semibold">{selectedRecord.date} · {attendanceLabels[selectedRecord.attendanceStatus]} · {selectedRecord.approvalStatus}</p><p className="text-muted-foreground">Submitted {new Date(selectedRecord.submittedAt).toLocaleString()}{selectedRecord.principalRemarks ? ` · Principal: ${selectedRecord.principalRemarks}` : ""}</p>{selectedRecord.approvedAt && <p className="text-muted-foreground">Approved {new Date(selectedRecord.approvedAt).toLocaleString()}</p>}{selectedRecord.rejectedAt && <p className="text-muted-foreground">Rejected {new Date(selectedRecord.rejectedAt).toLocaleString()}</p>}</div> : selectedDate && <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">No attendance was submitted for {selectedDate}.</p>}
    </Panel>}
    {!isTeacher && <Panel title="Date-wise teacher attendance" description="Approved present and absent counts are shown separately from submissions awaiting Principal review.">
      {!dailySummary.length ? <DataState>No attendance submitted for this period.</DataState> : <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[980px] table-fixed border-collapse text-sm"><caption className="sr-only">Date-wise teacher attendance summary</caption><colgroup><col className="w-32" />{Array.from({ length: 6 }, (_, index) => <col key={index} className="w-20" />)}<col /></colgroup><thead className="bg-muted/75 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3 text-left">Date</th><th className="px-3 py-3 text-right">Present</th><th className="px-3 py-3 text-right">Absent</th><th className="px-3 py-3 text-right">Pending</th><th className="px-3 py-3 text-right">Rejected</th><th className="px-3 py-3 text-right">Half day</th><th className="px-3 py-3 text-right">Leave</th><th className="px-4 py-3 text-left">Leave reasons</th></tr></thead><tbody className="divide-y divide-border">{dailySummary.map((day) => <tr key={day.date} className="align-top hover:bg-muted/30"><td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums">{day.date}</td><td className="px-3 py-3 text-right font-semibold tabular-nums text-success">{day.present}</td><td className="px-3 py-3 text-right font-semibold tabular-nums text-destructive">{day.absent}</td><td className="px-3 py-3 text-right font-semibold tabular-nums text-warning">{day.pending}</td><td className="px-3 py-3 text-right tabular-nums">{day.rejected}</td><td className="px-3 py-3 text-right tabular-nums">{day.halfDay}</td><td className="px-3 py-3 text-right tabular-nums">{day.leave}</td><td className="px-4 py-3">{day.leaveDetails?.length ? <ul className="space-y-3">{day.leaveDetails.map((leave, index) => <li key={`${leave.employeeCode}-${index}`} className="break-words"><div className="font-semibold">{leave.teacher}<span className="ml-2 text-xs font-normal text-muted-foreground">{leave.employeeCode}</span></div><p className="mt-0.5 text-muted-foreground">{leave.reason}</p><span className="text-xs capitalize text-muted-foreground">{leave.approvalStatus}</span></li>)}</ul> : <span className="text-muted-foreground">—</span>}</td></tr>)}</tbody></table></div>}
    </Panel>}
    <Panel title={isTeacher ? "Attendance history" : selectedTeacherId ? `Attendance records · ${teachers.find((item) => item.id === selectedTeacherId)?.fullName ?? "Teacher"}` : "Teacher attendance records"} description={canDecide ? "Review pending submissions or filter school history." : undefined}>
      <div className="flex flex-wrap items-end gap-3 p-4">
        <label className="grid gap-1 text-sm font-medium">Month<input type="month" value={month} max={today.slice(0, 7)} onChange={(event) => setMonth(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3" /></label>
        {!isTeacher && <label className="grid gap-1 text-sm font-medium">Exact date<input type="date" value={date} max={today} onChange={(event) => setDate(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3" /></label>}
        {!isTeacher && <label className="grid gap-1 text-sm font-medium">Approval<select value={status} onChange={(event) => setStatus(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>}
        <Button type="button" variant="outline" onClick={() => downloadCsv("teacher-attendance", visibleRows)}><Download size={15} /> Export Excel (CSV)</Button>
        <Button type="button" variant="outline" onClick={() => printReport(visibleRows)}><Download size={15} /> Print / PDF</Button>
        {canDecide && visibleRows.some((row) => row.approvalStatus === "pending") && <Button type="button" variant="outline" onClick={() => { const ids = visibleRows.filter((row) => row.approvalStatus === "pending").map((row) => row.id); setSelected((current) => current.length === ids.length ? [] : ids); }}>Select visible pending</Button>}
        {canDecide && selected.length > 0 && <Button type="button" disabled={busy} onClick={bulkApprove}>Approve selected ({selected.length})</Button>}
        {isTeacher && pages > 1 && <div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="text-sm">Page {page} of {pages}</span><Button type="button" variant="outline" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</Button></div>}
      </div>
      {notice && <p role="status" className="mx-4 mb-3 rounded-lg bg-success-surface p-3 text-sm text-success">{notice}</p>}
      {error && <p role="alert" className="mx-4 mb-3 rounded-lg bg-error-surface p-3 text-sm text-destructive">{error}</p>}
      {loading ? <DataState kind="loading">Loading teacher attendance…</DataState> : error && !rows.length ? <DataState kind="error" onRetry={() => setReload((value) => value + 1)}>{error}</DataState> : !rows.length ? <DataState>No teacher attendance records match these filters.</DataState> :
        <div className="overflow-x-auto rounded-lg border border-border"><table className={`w-full border-collapse text-sm ${isTeacher ? "min-w-[760px]" : "min-w-[1200px]"}`}><caption className="sr-only">Teacher attendance records</caption><thead className="bg-muted/75 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="whitespace-nowrap px-4 py-3 text-left">Date</th>{!isTeacher && <><th className="px-4 py-3 text-left">Teacher</th><th className="px-4 py-3 text-left">Email</th><th className="whitespace-nowrap px-4 py-3 text-left">Employee ID</th><th className="px-4 py-3 text-left">Department</th></>}<th className="px-4 py-3 text-left">Attendance</th><th className="px-4 py-3 text-left">Approval</th><th className="px-4 py-3 text-left">Timeline</th><th className="px-4 py-3 text-left">Remarks</th>{canDecide && <th className="px-4 py-3 text-left">Actions</th>}</tr></thead><tbody className="divide-y divide-border">{visibleRows.map((row) => <tr key={row.id} className="align-top hover:bg-muted/30"><td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums">{row.date}<span className="block text-xs text-muted-foreground">{row.day}</span></td>{!isTeacher && <><td className="px-4 py-3 font-semibold">{row.teacher}</td><td className="px-4 py-3">{row.email}</td><td className="whitespace-nowrap px-4 py-3">{row.employeeCode}</td><td className="px-4 py-3">{row.department}</td></>}<td className="px-4 py-3"><StatusPill tone={attendanceTone[row.attendanceStatus]}>{attendanceLabels[row.attendanceStatus]}</StatusPill></td><td className="px-4 py-3"><StatusPill tone={approvalTone[row.approvalStatus]}>{row.approvalStatus}</StatusPill></td><td className="whitespace-nowrap px-4 py-3 text-xs"><div>Submitted {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : "—"}</div>{row.approvedAt && <div className="mt-1">Approved {new Date(row.approvedAt).toLocaleString()}</div>}{row.rejectedAt && <div className="mt-1">Rejected {new Date(row.rejectedAt).toLocaleString()}</div>}</td><td className="max-w-64 whitespace-normal px-4 py-3"><div><span className="text-xs font-semibold uppercase text-muted-foreground">Teacher</span><p className="break-words">{row.teacherRemarks || "—"}</p></div>{row.principalRemarks && <div className="mt-2"><span className="text-xs font-semibold uppercase text-muted-foreground">Principal</span><p className="break-words">{row.principalRemarks}</p></div>}</td>{canDecide && <td className="min-w-56 px-4 py-3"><div className="flex flex-wrap gap-2">{row.approvalStatus === "pending" ? <><Button size="sm" disabled={busy} onClick={() => decide(row.id, "approve")}><Check size={14} /> Approve</Button>{rejectionId === row.id ? <div className="flex min-w-56 gap-1"><input aria-label="Rejection reason" className="h-9 min-w-0 rounded border border-input px-2" value={rejectionRemarks} onChange={(event) => setRejectionRemarks(event.target.value)} placeholder="Required reason" /><Button size="sm" variant="destructive" disabled={busy || !rejectionRemarks.trim()} onClick={() => decide(row.id, "reject", rejectionRemarks)}><X size={14} /> Reject</Button></div> : <Button size="sm" variant="outline" disabled={busy} onClick={() => setRejectionId(row.id)}>Reject</Button>}</> : "Reviewed"}<Button size="sm" variant="ghost" onClick={() => showAudit(row.id)}>Audit</Button></div></td>}</tr>)}</tbody></table></div>}
      {canDecide && auditFor && <div className="border-t border-border p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">Attendance audit · {auditFor}</h3><Button size="sm" variant="ghost" onClick={() => setAuditFor("")}>Close</Button></div>{!auditRows.length ? <p className="mt-2 text-sm text-muted-foreground">No audit actions found.</p> : <ul className="mt-2 divide-y divide-border">{auditRows.map((entry) => <li key={entry.id} className="py-2 text-sm"><strong className="capitalize">{entry.action}</strong> · {entry.performedByRole} · {new Date(entry.timestamp).toLocaleString()} · {entry.remarks || "No remarks"}</li>)}</ul>}</div>}
    </Panel>
  </div>;
}
