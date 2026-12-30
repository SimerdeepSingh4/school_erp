import { useEffect, useMemo, useState } from "react";
import {
  fetchDailyAttendanceReport,
  fetchMonthlyStudentReport,
} from "@/api/attendance.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { buildPdfDocumentHtml, escapePdfHtml, openAndPrintPdf } from "@/lib/pdfPrint.js";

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

function printPdf(title, headers, rows, subtitle = "") {
  const numericCols = new Set(headers.map((h, i) => (/present|absent|total/i.test(h) ? i : -1)).filter((i) => i >= 0));
  const thead = `<tr>${headers.map((h, i) => `<th class="${numericCols.has(i) ? "num" : ""}">${escapePdfHtml(h)}</th>`).join("")}</tr>`;
  const tbody = rows
    .map(
      (row) =>
        `<tr>${row.map((val, i) => `<td class="${numericCols.has(i) ? "num" : ""}">${escapePdfHtml(val)}</td>`).join("")}</tr>`,
    )
    .join("");
  const html = buildPdfDocumentHtml({
    title,
    subtitle,
    stats: [{ label: "Total Records", value: rows.length, tone: "" }],
    bodyHtml: `<table><thead>${thead}</thead><tbody>${tbody}</tbody></table>`,
    signatures: ["Class Teacher", "Principal"],
  });
  openAndPrintPdf(html, title);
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
  const dailyColumns = [
    { label: "Class" },
    { label: "Section" },
    { label: "Date" },
    { label: "Present", numeric: true },
    { label: "Absent", numeric: true },
    { label: "Total", numeric: true },
  ];
  const monthlyColumns = [
    { label: "Student" },
    { label: "Admission no." },
    { label: "Roll no." },
    { label: "Present", numeric: true },
    { label: "Absent", numeric: true },
    { label: "Total", numeric: true },
  ];
  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let total = 0;
    for (const row of rows) {
      present += Number(row.presentRatio) || 0;
      absent += Number(row.absentRatio) || 0;
      total += Number(mode === "daily" ? row.totalCount : row.totalDays) || 0;
    }
    const rate = total > 0 ? Math.round((present / total) * 100) : 0;
    return { count: rows.length, present, absent, total, rate };
  }, [mode, rows]);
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
      printPdf(title, headers, exportRows, session?.name ? `Academic Session ${session.name}` : "");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Attendance reports" context={session?.name} />

      <Panel title="Report filters">
        <div className="grid gap-4 border-t-2 border-[#B8860B] bg-[#f8fbfb] p-4 sm:grid-cols-2 lg:grid-cols-5 sm:p-5">
          <label className="grid gap-1.5 text-xs font-bold tracking-wide uppercase text-[#057878]">
            Report
            <SelectField value={mode} onChange={(event) => setMode(event.target.value)} className="border-[#b9cfcf] bg-white font-semibold normal-case text-foreground">
              <option value="daily">Date-wise</option>
              <option value="monthly">Monthly student-wise</option>
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-xs font-bold tracking-wide uppercase text-[#057878]">
            Academic session
            <SelectField value={sessionId} onChange={(event) => setSessionId(event.target.value)} className="border-[#b9cfcf] bg-white font-semibold normal-case text-foreground">
              {data.sessions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-xs font-bold tracking-wide uppercase text-[#057878]">
            Class
            <SelectField
              value={classId}
              onChange={(event) => {
                setClassId(event.target.value);
                setSectionId("");
              }}
              className="border-[#b9cfcf] bg-white font-semibold normal-case text-foreground"
            >
              <option value="">All classes</option>
              {data.classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-xs font-bold tracking-wide uppercase text-[#057878]">
            Section
            <SelectField value={sectionId} onChange={(event) => setSectionId(event.target.value)} className="border-[#b9cfcf] bg-white font-semibold normal-case text-foreground">
              <option value="">All sections</option>
              {sectionOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          {mode === "daily" ? (
            <label className="grid gap-1.5 text-xs font-bold tracking-wide uppercase text-[#057878]">
              Date
              <input
                type="date"
                value={date}
                max={today}
                onChange={(event) => setDate(event.target.value || today)}
                className="h-11 w-full rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-semibold normal-case text-foreground focus:border-[#057878] focus:outline-none"
              />
            </label>
          ) : (
            <label className="grid gap-1.5 text-xs font-bold tracking-wide uppercase text-[#057878]">
              Month
              <input
                type="month"
                value={month}
                max={today.slice(0, 7)}
                onChange={(event) => setMonth(event.target.value || today.slice(0, 7))}
                className="h-11 w-full rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-semibold normal-case text-foreground focus:border-[#057878] focus:outline-none"
              />
            </label>
          )}
        </div>
      </Panel>

      {!loading && !error && rows.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-[#057878] px-4 py-3 text-white shadow-xs">
            <p className="text-[11px] font-bold tracking-wider uppercase text-white/80">
              {mode === "daily" ? "Sections reported" : "Students reported"}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.count}</p>
          </div>
          <div className="rounded-xl bg-[#1B6B4F] px-4 py-3 text-white shadow-xs">
            <p className="text-[11px] font-bold tracking-wider uppercase text-white/80">Present</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.present}</p>
          </div>
          <div className="rounded-xl bg-[#B0435F] px-4 py-3 text-white shadow-xs">
            <p className="text-[11px] font-bold tracking-wider uppercase text-white/80">Absent</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.absent}</p>
          </div>
          <div className="rounded-xl bg-[#B8860B] px-4 py-3 text-white shadow-xs">
            <p className="text-[11px] font-bold tracking-wider uppercase text-white/80">Attendance rate</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.rate}%</p>
          </div>
        </div>
      )}

      <Panel
        title={mode === "daily" ? "Date-wise attendance" : "Monthly student-wise attendance"}
        action={
          rows.length > 0 && (
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                className="border-0 bg-[#1B6B4F] font-semibold text-white hover:bg-[#15553f]"
                onClick={() => exportRows("excel")}
              >
                Excel
              </Button>
              <Button
                type="button"
                size="sm"
                className="border-0 bg-[#057878] font-semibold text-white hover:bg-[#046060]"
                onClick={() => exportRows("pdf")}
              >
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
          <WorkspaceTable caption="Daily attendance report" columns={dailyColumns}>
            {rows.map((row) => (
              <tr key={row.registerId}>
                <td className="font-semibold text-[#057878]">{row.className}</td>
                <td>
                  <span className="inline-flex rounded-full bg-[#e4f2f2] px-2.5 py-0.5 text-xs font-semibold text-[#057878]">
                    {row.sectionName}
                  </span>
                </td>
                <td className="tabular-nums text-muted-foreground">{row.attendanceDate}</td>
                <td className="text-right tabular-nums">
                  <span className="inline-flex min-w-8 justify-center rounded-full bg-[#1B6B4F]/12 px-2.5 py-0.5 text-xs font-bold text-[#1B6B4F]">
                    {row.presentRatio}
                  </span>
                </td>
                <td className="text-right tabular-nums">
                  <span className="inline-flex min-w-8 justify-center rounded-full bg-[#B0435F]/12 px-2.5 py-0.5 text-xs font-bold text-[#B0435F]">
                    {row.absentRatio}
                  </span>
                </td>
                <td className="text-right font-bold tabular-nums text-[#142020]">{row.totalCount}</td>
              </tr>
            ))}
          </WorkspaceTable>
        ) : (
          <WorkspaceTable caption="Monthly attendance report" columns={monthlyColumns}>
            {rows.map((student) => (
              <tr key={student.studentId}>
                <td>
                  <button
                    type="button"
                    className="font-semibold text-[#057878] underline-offset-2 hover:underline"
                    onClick={() => setSelectedStudentId(student.studentId)}
                  >
                    {student.displayName}
                  </button>
                </td>
                <td className="tabular-nums text-muted-foreground">{student.admissionNumber}</td>
                <td className="tabular-nums">{student.rollNumber ?? "—"}</td>
                <td className="text-right tabular-nums">
                  <span className="inline-flex min-w-8 justify-center rounded-full bg-[#1B6B4F]/12 px-2.5 py-0.5 text-xs font-bold text-[#1B6B4F]">
                    {student.presentRatio}
                  </span>
                </td>
                <td className="text-right tabular-nums">
                  <span className="inline-flex min-w-8 justify-center rounded-full bg-[#B0435F]/12 px-2.5 py-0.5 text-xs font-bold text-[#B0435F]">
                    {student.absentRatio}
                  </span>
                </td>
                <td className="text-right font-bold tabular-nums text-[#142020]">{student.totalDays}</td>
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
