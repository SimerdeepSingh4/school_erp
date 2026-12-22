import { useEffect, useMemo, useState } from "react";
import {
  fetchDailyAttendanceReport,
  fetchMonthlyStudentReport,
} from "@/api/attendance.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

const schoolDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getSchoolToday() {
  return schoolDateFormatter.format(new Date());
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function downloadExcel(title, headers, rows) {
  const tableRows = [
    `<tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr>`,
    ...rows.map(
      (row) =>
        `<tr>${row.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`,
    ),
  ].join("");
  const html = `<html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body><table>${tableRows}</table></body></html>`;
  const blob = new Blob([html], {
    type: "application/vnd.ms-excel;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${title.replaceAll(/[^a-z0-9]+/gi, "-").toLowerCase()}.xls`;
  link.click();
  URL.revokeObjectURL(url);
}

function printPdf(title, headers, rows) {
  const printWindow = window.open("", "_blank", "noopener,noreferrer");
  if (!printWindow) return;
  const tableRows = [
    `<tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr>`,
    ...rows.map(
      (row) =>
        `<tr>${row.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`,
    ),
  ].join("");
  printWindow.document.write(
    `<html><head><title>${escapeHtml(title)}</title><style>body{font-family:Arial,sans-serif;padding:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #777;padding:8px;text-align:left}th{background:#eee}</style></head><body><h1>${escapeHtml(title)}</h1><table>${tableRows}</table></body></html>`,
  );
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

export function AttendanceReportsPage({ token, data, session }) {
  const today = getSchoolToday();
  const [mode, setMode] = useState("daily");
  const [sessionId, setSessionId] = useState(session?.id ?? data.sessions[0]?.id ?? "");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedStudentId, setSelectedStudentId] = useState("");

  const sectionOptions = useMemo(
    () =>
      data.sections.filter(
        (section) =>
          section.sessionId === sessionId &&
          (!classId || section.classId === classId),
      ),
    [classId, data.sections, sessionId],
  );

  useEffect(() => {
    if (session?.id) setSessionId(session.id);
  }, [session?.id]);

  useEffect(() => {
    if (sectionId && sectionOptions.some((section) => section.id === sectionId)) {
      return;
    }
    setSectionId(mode === "monthly" ? (sectionOptions[0]?.id ?? "") : "");
  }, [mode, sectionId, sectionOptions]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setSelectedStudentId("");
    const request =
      mode === "daily"
        ? fetchDailyAttendanceReport(token, {
            academicSessionId: sessionId,
            classId: classId || undefined,
            sectionId: sectionId || undefined,
            date,
            signal: controller.signal,
          })
        : sectionId
          ? fetchMonthlyStudentReport(token, {
              academicSessionId: sessionId,
              sectionId,
              month,
              signal: controller.signal,
            })
          : Promise.resolve({ students: [] });

    request
      .then((result) => {
        if (!controller.signal.aborted) {
          setRows(mode === "daily" ? result.rows ?? [] : result.students ?? []);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setRows([]);
          setError(failure.message || "Unable to load attendance report.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [
    classId,
    date,
    mode,
    month,
    reloadKey,
    sectionId,
    sessionId,
    token,
  ]);

  const selectedStudent = rows.find(
    (student) => student.studentId === selectedStudentId,
  );
  const dailyHeaders = [
    "Class",
    "Section",
    "Date",
    "Present",
    "Absent",
    "Total",
  ];
  const monthlyHeaders = [
    "Student",
    "Admission no.",
    "Roll no.",
    "Present",
    "Absent",
    "Total",
  ];
  const dailyExportRows = rows.map((row) => [
    row.className,
    row.sectionName,
    row.attendanceDate,
    row.presentRatio,
    row.absentRatio,
    row.totalCount,
  ]);
  const monthlyExportRows = rows.map((row) => [
    row.displayName,
    row.admissionNumber,
    row.rollNumber ?? "",
    row.presentRatio,
    row.absentRatio,
    row.totalDays,
  ]);

  function exportRows(format) {
    const title =
      mode === "daily"
        ? `Daily attendance ${date}`
        : `Monthly attendance ${month}`;
    const headers = mode === "daily" ? dailyHeaders : monthlyHeaders;
    const exportRows =
      mode === "daily" ? dailyExportRows : monthlyExportRows;
    if (format === "excel") {
      downloadExcel(title, headers, exportRows);
    } else {
      printPdf(title, headers, exportRows);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Attendance reports" context={session?.name} />

      <Panel title="Report filters">
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5 sm:p-5">
          <label className="grid gap-1.5 text-sm font-semibold">
            Report
            <SelectField value={mode} onChange={(event) => setMode(event.target.value)}>
              <option value="daily">Date-wise</option>
              <option value="monthly">Monthly student-wise</option>
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Academic session
            <SelectField value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
              {data.sessions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Class
            <SelectField
              value={classId}
              onChange={(event) => {
                setClassId(event.target.value);
                setSectionId("");
              }}
            >
              <option value="">All classes</option>
              {data.classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Section
            <SelectField value={sectionId} onChange={(event) => setSectionId(event.target.value)}>
              <option value="">All sections</option>
              {sectionOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          {mode === "daily" ? (
            <label className="grid gap-1.5 text-sm font-semibold">
              Date
              <input
                type="date"
                value={date}
                max={today}
                onChange={(event) => setDate(event.target.value || today)}
                className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base"
              />
            </label>
          ) : (
            <label className="grid gap-1.5 text-sm font-semibold">
              Month
              <input
                type="month"
                value={month}
                max={today.slice(0, 7)}
                onChange={(event) => setMonth(event.target.value || today.slice(0, 7))}
                className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base"
              />
            </label>
          )}
        </div>
      </Panel>

      <Panel
        title={mode === "daily" ? "Date-wise attendance" : "Monthly student-wise attendance"}
        action={
          rows.length > 0 && (
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => exportRows("excel")}>
                Excel
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => exportRows("pdf")}>
                Print / PDF
              </Button>
            </div>
          )
        }
      >
        {loading ? (
          <DataState kind="loading">Loading report…</DataState>
        ) : error ? (
          <DataState kind="error" onRetry={() => setReloadKey((value) => value + 1)}>
            {error}
          </DataState>
        ) : !rows.length ? (
          <DataState>No attendance records match these filters.</DataState>
        ) : mode === "daily" ? (
          <WorkspaceTable caption="Daily attendance report" columns={dailyHeaders.map((label) => ({ label }))}>
            {rows.map((row) => (
              <tr key={row.registerId}>
                <td className="font-semibold">{row.className}</td>
                <td>{row.sectionName}</td>
                <td>{row.attendanceDate}</td>
                <td className="text-right tabular-nums">{row.presentRatio}</td>
                <td className="text-right tabular-nums">{row.absentRatio}</td>
                <td className="text-right tabular-nums">{row.totalCount}</td>
              </tr>
            ))}
          </WorkspaceTable>
        ) : (
          <WorkspaceTable caption="Monthly attendance report" columns={monthlyHeaders.map((label) => ({ label }))}>
            {rows.map((student) => (
              <tr key={student.studentId}>
                <td>
                  <button
                    type="button"
                    className="font-semibold text-primary underline-offset-2 hover:underline"
                    onClick={() => setSelectedStudentId(student.studentId)}
                  >
                    {student.displayName}
                  </button>
                </td>
                <td>{student.admissionNumber}</td>
                <td>{student.rollNumber ?? "—"}</td>
                <td className="text-right tabular-nums">{student.presentRatio}</td>
                <td className="text-right tabular-nums">{student.absentRatio}</td>
                <td className="text-right tabular-nums">{student.totalDays}</td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>

      {selectedStudent && (
        <Panel title={`${selectedStudent.displayName} · daily attendance`}>
          <div className="grid gap-2 p-4 text-sm sm:grid-cols-2 sm:p-5">
            {Object.entries(selectedStudent.days)
              .sort(([left], [right]) => left.localeCompare(right))
              .map(([day, status]) => (
                <p
                  key={day}
                  className={`rounded-lg border px-3 py-2 ${status === "P" ? "border-success/30 bg-success-surface text-success" : "border-destructive/30 bg-error-surface text-destructive"}`}
                >
                  <span className="font-semibold">{day}</span> · {status === "P" ? "Present" : "Absent"}
                </p>
              ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
