import { useEffect, useState } from "react";
import { fetchPortalAttendance } from "@/api/attendance.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { StudentAttendance } from "./StudentAttendance.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

const statusStyle = {
  present: "bg-success-surface text-success",
  absent: "bg-error-surface text-destructive",
  late: "bg-warning-surface text-warning",
  excused: "bg-info-surface text-info",
};

export function AttendancePortalPage({ token, role }) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [period, setPeriod] = useState("month");
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [records, setRecords] = useState([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [hasVerifiedLinks, setHasVerifiedLinks] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const selectedPeriod = period === "date" ? date : month;
  const validPeriod = period === "date"
    ? /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today
    : /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= today.slice(0, 7);
  const requestKey = `${role}:${token}:${period}:${selectedPeriod}:${attempt}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    if (role === "student" && !validPeriod) return;
    const controller = new AbortController();
    fetchPortalAttendance(token, { ...(period === "date" ? { date } : { month }), signal: controller.signal })
      .then(({ records: rows, hasVerifiedLinks: linked }) => {
        if (!controller.signal.aborted) {
          setRecords(rows);
          setHasVerifiedLinks(linked ?? true);
          setError("");
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setError(failure.message || "Attendance could not be loaded. Try again.");
          setRecords([]);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadedKey(requestKey); });
    return () => controller.abort();
  }, [token, period, date, month, attempt, requestKey, role, validPeriod]);

  if (role === "student") {
    return <StudentAttendance
      today={today} period={period} value={selectedPeriod} valid={validPeriod}
      onPeriod={(next) => {
        if (validPeriod && next !== period) {
          if (next === "month") setMonth(date.slice(0, 7));
          else if (!date.startsWith(month)) setDate(month === today.slice(0, 7) ? today : month + "-01");
        }
        setPeriod(next);
      }}
      onChange={period === "date" ? setDate : setMonth}
      onDay={(day) => { setDate(day); setPeriod("date"); }}
      records={loading ? [] : records} loading={loading} error={error}
      refresh={() => setAttempt((value) => value + 1)}
    />;
  }

  const emptyMessage = role === "parent" && hasVerifiedLinks === false
    ? "No verified Parent-Student links are available. Ask a school administrator to verify a link."
    : records.length === 0
      ? period === "date"
        ? `No attendance records were found for ${date}.`
        : `No attendance records were found for ${month}.`
      : "";

  return <div className="space-y-4">
    <PageHeader title="Attendance" context={role === "parent" ? "Linked children" : "My record"} />
    <Panel>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <label className="grid gap-1 text-sm font-medium">View
          <select value={period} onChange={(event) => setPeriod(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3"><option value="month">Monthly</option><option value="date">Daily</option></select>
        </label>
        <label className="grid gap-1 text-sm font-medium">{period === "date" ? "Date" : "Month"}
          {period === "date" ? <input type="date" max={today} value={date} onChange={(event) => setDate(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3" /> : <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className="h-11 rounded-md border border-input bg-background px-3" />}
        </label>
        <Button type="button" variant="outline" onClick={() => setAttempt((value) => value + 1)}>Refresh</Button>
      </div>
      {loading ? <DataState kind="loading">Loading attendance…</DataState> : error ? <DataState kind="error" onRetry={() => setAttempt((value) => value + 1)}>{error}</DataState> : records.length === 0 ? <DataState>{emptyMessage}</DataState> : (
        <WorkspaceTable
          caption="Attendance records"
          columns={[
            { label: "Date" },
            ...(role === "parent" ? [{ label: "Student" }] : []),
            { label: "Class" },
            { label: "Section" },
            { label: "Status" },
          ]}
        >
          {records.map((record, index) => (
            <tr key={`${record.studentId}-${record.date}-${index}`}>
              <td className="tabular-nums">{record.date}</td>
              {role === "parent" && <td className="font-semibold">{record.displayName}</td>}
              <td>{record.class}</td>
              <td>{record.section}</td>
              <td>
                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle[record.status] ?? "bg-muted text-muted-foreground"}`}>
                  {record.status}
                </span>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      )}
    </Panel>
  </div>;
}
