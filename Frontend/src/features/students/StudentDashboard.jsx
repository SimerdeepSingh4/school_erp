import { annualResults } from "@/features/assessment/annualResults.js";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  Award,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Download,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Library,
  LogOut,
  Printer,
} from "lucide-react";
import { apiRequest } from "@/api/client.js";
import {
  downloadAcademicDocument,
  fetchStudentLessonMaterials,
  fetchStudentSyllabi,
} from "@/api/timetable.api.js";
import { AcademicPublicationsPage } from "@/features/academics/AcademicPublicationsPage.jsx";
import { AttendancePortalPage } from "@/features/attendance/AttendancePortalPage.jsx";
import ExamsPage from "@/features/assessment/ExamsPage.jsx";
import { TimetablePage } from "@/features/timetable/TimetablePage.jsx";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

import { StudentOverview } from "./StudentOverview.jsx";

const STUDENT_TABS = [
  { id: "dashboard", label: "Overview", icon: LayoutDashboard },
  { id: "timetable", label: "Timetable", icon: CalendarDays },
  { id: "homework", label: "Homework & notices", icon: FileText },
  { id: "attendance", label: "Attendance", icon: ClipboardCheck },
  { id: "materials", label: "Study materials", icon: BookOpen },
  { id: "exams", label: "Exams", icon: CalendarDays },
  { id: "results", label: "Results & report card", icon: GraduationCap },
  { id: "library", label: "Library & certificates", icon: Library },
];

function setPrintTitle(nextTitle) {
  globalThis.document.title = nextTitle;
}

function printReportCard({ student, result, attendanceSummary }) {
  const esc = (val) => String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  const marks = result.marks ?? [];
  const totalObtained = marks.reduce((sum, m) => sum + (m.isAbsent ? 0 : Number(m.marksObtained ?? 0)), 0);
  const totalMax = marks.reduce((sum, m) => sum + Number(m.maximumMarks ?? 100), 0);
  const percentageNum = totalMax > 0 ? (totalObtained / totalMax) * 100 : 0;
  const percentage = percentageNum.toFixed(1);
  const overallGrade = !totalMax ? "—" : percentageNum >= 90 ? "A+" : percentageNum >= 80 ? "A" : percentageNum >= 70 ? "B+" : percentageNum >= 60 ? "B" : percentageNum >= 50 ? "C" : percentageNum >= 33 ? "D" : "F";
  const allPassed = marks.length > 0 && !marks.some((m) => m.passed === false || m.isAbsent);
  const attendanceLine = attendanceSummary?.total > 0
    ? ` · Attendance: ${attendanceSummary.present} / ${attendanceSummary.total} days (${attendanceSummary.pct}%)`
    : "";

  const rows = marks.map((m) => `
    <tr>
      <td>${esc(m.subjectName || m.subjectId)}${(m.components ?? []).map(p =>
        `<br><small>${esc(p.name)} ${esc(p.score)} / ${esc(p.maximum)}</small>`).join("")}</td>
      <td class="num">${esc(m.maximumMarks === 0 ? "—" : m.maximumMarks ?? 100)}</td>
      <td class="num">${esc(m.maximumMarks === 0 ? "—" : m.passingMarks ?? Math.round((m.maximumMarks ?? 100) * 0.33))}</td>
      <td class="num">${m.isAbsent ? "Absent" : esc(m.marksObtained ?? "—")}</td>
      <td class="num">${esc(m.grade || "—")}</td>
      <td>${esc(m.isAbsent ? "Absent" : m.maximumMarks === 0 ? "Graded" : m.passed === false ? "Below Pass" : "Pass")}</td>
      <td>${esc(m.remarks || "—")}</td>
    </tr>
  `).join("");

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(student.fullName)}_${esc(result.title || result.name)}_Report_Card</title>
    <style>
      @page { size: A4 portrait; margin: 14mm; }
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #111; margin: 0; }
      header { border-bottom: 2px solid #222; padding-bottom: 10px; margin-bottom: 14px; }
      h1 { font-size: 20px; margin: 0 0 4px 0; }
      .meta { font-size: 12.5px; color: #444; line-height: 1.5; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
      th, td { border: 1px solid #999; padding: 7px 9px; text-align: left; }
      th { background: #f2f2f2; font-weight: 700; text-transform: uppercase; font-size: 10.5px; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      tfoot td { font-weight: 700; background: #f8f8f8; }
      .summary { margin-top: 14px; display: flex; justify-content: space-between; font-size: 12.5px; border: 1px solid #bbb; padding: 10px 12px; background: #fafafa; }
      .signatures { margin-top: 48px; display: flex; justify-content: space-between; font-size: 12px; }
      .sig { width: 180px; border-top: 1px solid #333; padding-top: 6px; text-align: center; font-weight: 600; }
    </style></head><body>
    <header>
      <h1>${esc(student.school)} — Report Card</h1>
      <div class="meta">
        <strong>${esc(student.fullName)}</strong> · Admission no. ${esc(student.admissionNumber)}<br/>
        ${esc(student.class)} · Section ${esc(student.section)} · Session ${esc(student.session)}${esc(attendanceLine)}<br/>
        Examination: <strong>${esc(result.title || result.name)}</strong>
      </div>
    </header>
    <table>
      <thead><tr><th>Subject</th><th class="num">Max</th><th class="num">Pass</th><th class="num">Obtained</th><th class="num">Grade</th><th>Status</th><th>Teacher Note</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${totalMax || "—"}</td><td class="num">—</td><td class="num">${totalMax ? totalObtained : "—"}</td><td class="num">${overallGrade}</td><td>${!totalMax ? "Grade only" : allPassed ? "PASS" : "NEEDS IMPROVEMENT"}</td><td>${totalMax ? percentage + "%" : "—"}</td></tr></tfoot>
    </table>
    <div class="summary">
      <span><strong>Percentage:</strong> ${totalMax ? percentage + "%" : "—"}</span>
      <span><strong>Overall Grade:</strong> ${overallGrade}</span>
      <span><strong>Result:</strong> ${!totalMax ? "Grade only" : allPassed ? "PASS" : "NEEDS IMPROVEMENT"}</span>
    </div>
    <div class="signatures">
      <div class="sig">Class Teacher</div>
      <div class="sig">Principal</div>
    </div>
  </body></html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  const previousTitle = globalThis.document.title;
  setPrintTitle(`${student.fullName}_${result.title || result.name}_report_card`);
  doc.open();
  doc.write(html);
  doc.close();
  iframe.contentWindow.focus();
  setTimeout(() => {
    iframe.contentWindow?.print();
    setTimeout(() => {
      setPrintTitle(previousTitle);
      iframe.remove();
    }, 1000);
  }, 150);
}

function StudentMaterialsTab({ token }) {
  const [syllabi, setSyllabi] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchStudentSyllabi(token, controller.signal),
      fetchStudentLessonMaterials(token, controller.signal),
    ])
      .then(([syl, mat]) => {
        if (controller.signal.aborted) return;
        setSyllabi(syl.syllabi ?? []);
        setMaterials(mat.materials ?? []);
        setError("");
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message || "Could not load study materials.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  const subjectNames = useMemo(() => {
    const set = new Set([...syllabi.map((s) => s.subjectName), ...materials.map((m) => m.subjectName)].filter(Boolean));
    return [...set].sort();
  }, [syllabi, materials]);

  const visibleSyllabi = subjectFilter === "all" ? syllabi : syllabi.filter((s) => s.subjectName === subjectFilter);
  const visibleMaterials = subjectFilter === "all" ? materials : materials.filter((m) => m.subjectName === subjectFilter);

  if (loading) return <DataState kind="loading">Loading syllabi and lesson materials…</DataState>;
  if (error) return <DataState kind="error" onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }}>{error}</DataState>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by subject">
          <button
            type="button"
            onClick={() => setSubjectFilter("all")}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${subjectFilter === "all" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted"}`}
          >
            All subjects
          </button>
          {subjectNames.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setSubjectFilter(name)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${subjectFilter === name ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted"}`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <Panel title="Subject syllabi" description="Course outlines uploaded for your class and section.">
        <WorkspaceTable
          caption="My syllabi"
          columns={[{ label: "Subject" }, { label: "Session" }, { label: "Document" }, { label: "Uploaded" }, { label: "Download" }]}
          empty="No syllabi are uploaded for your class yet."
        >
          {visibleSyllabi.map((item) => (
            <tr key={item.id}>
              <td className="font-semibold">{item.subjectName}</td>
              <td>{item.sessionName}</td>
              <td>{item.fileName}</td>
              <td>{new Date(item.uploadedAt).toLocaleDateString()}</td>
              <td>
                <Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "syllabus", item.id, item.fileName, true)}>
                  <Download size={14} aria-hidden="true" /> Download
                </Button>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>

      <Panel title="Lesson materials" description="Notes, worksheets, and attachments shared by your teachers.">
        <WorkspaceTable
          caption="Lesson materials"
          columns={[{ label: "Date" }, { label: "Subject" }, { label: "Lesson" }, { label: "Document" }, { label: "Download" }]}
          empty="No lesson materials have been shared yet."
        >
          {visibleMaterials.map((item) => (
            <tr key={item.id}>
              <td className="whitespace-nowrap">{item.lessonDate}</td>
              <td className="font-semibold">{item.subjectName}</td>
              <td>{item.lessonTitle}</td>
              <td>{item.fileName}</td>
              <td>
                <Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "material", item.id, item.fileName, true)}>
                  <Download size={14} aria-hidden="true" /> Download
                </Button>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    </div>
  );
}

export function StudentResultsTab({ token, student, attendanceSummary }) {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/results", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setResults(res.results ?? []);
          setError("");
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message || "Could not load exam results.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  if (loading) return <DataState kind="loading">Loading released exam results…</DataState>;
  if (error) return <DataState kind="error" onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }}>{error}</DataState>;
  if (!results.length) {
    return (
      <Panel title="Exam results & report cards" description="Released results for your active placement.">
        <DataState>No exam results have been released yet.</DataState>
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      {annualResults(results).map(item => <Panel key={item.key} title={[item.name, item.session].filter(Boolean).join(" · ")}>
        <p className="p-4 font-semibold">{item.score === null ? "Waiting for complete weighted results." : item.score + "%"}</p>
      </Panel>)}
      {results.map((result) => {
        const marks = result.marks ?? [];
        const totalObtained = marks.reduce((sum, m) => sum + (m.isAbsent ? 0 : Number(m.marksObtained ?? 0)), 0);
        const totalMax = marks.reduce((sum, m) => sum + Number(m.maximumMarks ?? 100), 0);
        const pct = totalMax > 0 ? ((totalObtained / totalMax) * 100).toFixed(1) : "0.0";
        return (
          <Panel
            key={result.id}
            title={result.title || result.name || "Examination Result"}
            description={totalMax ? `Total: ${totalObtained} / ${totalMax} (${pct}%)` : "Grade only"}
            action={
              student && (
                <Button type="button" size="sm" variant="outline" onClick={() => printReportCard({ student, result, attendanceSummary })}>
                  <Printer size={14} aria-hidden="true" /> Print report card
                </Button>
              )
            }
          >
            <WorkspaceTable
              caption={result.title || "Exam marks"}
              columns={[{ label: "Subject" }, { label: "Max" }, { label: "Pass" }, { label: "Obtained" }, { label: "Grade" }, { label: "Status" }, { label: "Note" }]}
              empty="No subject marks found."
            >
              {marks.map((m) => (
                <tr key={m.id}>
                  <td className="font-semibold">{m.subjectName || m.subjectId}
                    {m.components?.map(p => <p key={p.name} className="text-xs font-normal text-muted-foreground">{p.name} {p.score} / {p.maximum}</p>)}
                  </td>
                  <td className="tabular-nums">{m.maximumMarks === 0 ? "—" : m.maximumMarks ?? 100}</td>
                  <td className="tabular-nums text-muted-foreground">{m.maximumMarks === 0 ? "—" : m.passingMarks ?? 33}</td>
                  <td className="font-semibold tabular-nums">
                    {m.isAbsent || !m.maximumMarks ? "—" : m.marksObtained}
                  </td>
                  <td className="font-semibold">{m.grade || "—"}</td>
                  <td>
                    {m.isAbsent ? (
                      <StatusPill tone="error">Absent</StatusPill>
                    ) : m.maximumMarks === 0 ? <StatusPill tone="info">Graded</StatusPill> : m.passed === false ? (
                      <StatusPill tone="warning">Below pass</StatusPill>
                    ) : (
                      <StatusPill tone="success">Pass</StatusPill>
                    )}
                  </td>
                  <td className="text-xs text-muted-foreground">{m.remarks || "—"}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        );
      })}
    </div>
  );
}

function StudentLibraryTab({ token }) {
  const [services, setServices] = useState({ loans: [], certificates: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/services", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setServices({ loans: res.loans ?? [], certificates: res.certificates ?? [] });
          setError("");
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message || "Could not load library and certificate records.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, attempt]);

  if (loading) return <DataState kind="loading">Loading library loans and certificates…</DataState>;
  if (error) return <DataState kind="error" onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }}>{error}</DataState>;

  return (
    <div className="space-y-4">
      <Panel title="Library books & loans" description="Books currently issued to you and past returns.">
        <WorkspaceTable
          caption="Library loans"
          columns={[{ label: "Book" }, { label: "Accession" }, { label: "Due date" }, { label: "Status" }]}
          empty="No library books have been issued to your account."
        >
          {services.loans.map((loan) => (
            <tr key={loan.id}>
              <td>
                <div className="font-semibold">{loan.title}</div>
                {loan.author && <div className="text-xs text-muted-foreground">{loan.author}</div>}
              </td>
              <td className="tabular-nums">{loan.accession || "—"}</td>
              <td className="whitespace-nowrap">{loan.dueOn}</td>
              <td>
                <StatusPill tone={loan.returnedAt ? "success" : "warning"}>
                  {loan.returnedAt ? "Returned" : "On loan"}
                </StatusPill>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>

      <Panel title="Issued certificates" description="Official school certificates issued for your record." action={<Award size={18} className="text-primary" aria-hidden="true" />}>
        <WorkspaceTable
          caption="Issued certificates"
          columns={[{ label: "Certificate" }, { label: "Issued on" }, { label: "Details" }]}
          empty="No certificates have been issued yet."
        >
          {services.certificates.map((cert) => (
            <tr key={cert.id}>
              <td className="font-semibold capitalize">{cert.kind} certificate</td>
              <td className="whitespace-nowrap">{new Date(cert.issuedAt).toLocaleDateString()}</td>
              <td className="text-xs text-muted-foreground">
                {cert.snapshot ? `${cert.snapshot.session ?? ""} · ${cert.snapshot.class ?? ""} ${cert.snapshot.section ?? ""}`.trim() : `Record #${cert.id}`}
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    </div>
  );
}

export default function StudentDashboard({ token, onSignOut }) {
  const routerLocation = useLocation();
  const routerNavigate = useNavigate();
  const pathSegment = routerLocation.pathname.replace(/^\/+|\/+$/g, "").split("/").pop();
  const activeTab = STUDENT_TABS.some((t) => t.id === pathSegment) ? pathSegment : "dashboard";

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  function reload() {
    setData(null);
    setError("");
    setRefresh((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/dashboard", { token, signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setData(response);
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    function onVisible() {
      if (document.visibilityState === "visible") reload();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, refresh]);

  const activeTabMeta = STUDENT_TABS.find((t) => t.id === activeTab) ?? STUDENT_TABS[0];
  const attendanceRows = data?.attendance ?? [];
  const presentDays = attendanceRows.filter((d) => d.mark === "present").length;
  const absentDays = attendanceRows.filter((d) => d.mark === "absent").length;
  const totalAttendanceDays = presentDays + absentDays;
  const attendanceSummary = {
    present: presentDays,
    absent: absentDays,
    total: totalAttendanceDays,
    pct: totalAttendanceDays > 0 ? Math.round((presentDays / totalAttendanceDays) * 100) : null,
  };

  return (
    <div className="min-h-svh bg-background text-foreground">
      <a href="#student-main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">Skip to content</a>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <SchoolBrandMark />
          <div className="flex items-center gap-2">
            {data?.student && (
              <span className="hidden text-xs font-semibold text-muted-foreground sm:inline">
                {data.student.fullName} · {data.student.class} {data.student.section}
              </span>
            )}
            <Button type="button" variant="outline" size="sm" onClick={onSignOut}>
              <LogOut size={15} /> Sign out
            </Button>
          </div>
        </div>
        <nav aria-label="Student portal navigation" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 sm:px-8">
          {STUDENT_TABS.map(({ id, label, icon: Icon }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => routerNavigate(`/student/${id}`)}
                aria-current={selected ? "page" : undefined}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </nav>
      </header>

      <main id="student-main" tabIndex={-1} className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-8 sm:py-8">
        {activeTab !== "dashboard" && !["homework", "attendance", "timetable", "exams"].includes(activeTab) && (
          <h1 className="text-2xl font-bold">{activeTabMeta.label}</h1>
        )}
        {activeTab === "timetable" && <TimetablePage token={token} role="student" />}
        {activeTab === "homework" && <AcademicPublicationsPage token={token} teacher={false} />}
        {activeTab === "attendance" && <AttendancePortalPage token={token} role="student" />}
        {activeTab === "materials" && <StudentMaterialsTab token={token} />}
        {activeTab === "exams" && <ExamsPage token={token} role="student" />}
        {activeTab === "results" && <StudentResultsTab token={token} student={data?.student} attendanceSummary={attendanceSummary} />}
        {activeTab === "library" && <StudentLibraryTab token={token} />}

        {activeTab === "dashboard" && (
          error ? <DataState kind="error" onRetry={reload}>{error}</DataState> :
            !data ? <DataState kind="loading">Loading your school records?</DataState> :
              <StudentOverview token={token} user={data.student} dashboard={data} onRefresh={reload}
                onNavigate={({ page }) => {
                  const tab = { "academic-content": "homework", "portal-attendance": "attendance" }[page] ?? page;
                  routerNavigate("/student/" + tab);
                }} />
        )}
      </main>
    </div>
  );
}
