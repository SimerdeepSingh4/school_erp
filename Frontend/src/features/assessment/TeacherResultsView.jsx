import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Download,
  FileText,
  Lock,
  Pencil,
  Printer,
  Search,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  fetchPeriodicTestSuggestions,
  fetchTeacherResultTask,
  fetchTeacherResultTasks,
  saveTeacherResultDraft,
  submitTeacherResultMarks,
} from "@/api/assessment.api.js";
import { DataState } from "@/components/ui/workspace.jsx";
import { cn } from "@/lib/utils.js";

const GRADE_SCALE = [
  { g: "A1", min: 91, range: "91–100", color: "#059669", bg: "#ECFDF5", fg: "#047857" },
  { g: "A2", min: 81, range: "81–90", color: "#10B981", bg: "#ECFDF5", fg: "#065F46" },
  { g: "B1", min: 71, range: "71–80", color: "#0B63F6", bg: "#EEF4FF", fg: "#1D4ED8" },
  { g: "B2", min: 61, range: "61–70", color: "#3B82F6", bg: "#EFF6FF", fg: "#1E40AF" },
  { g: "C1", min: 51, range: "51–60", color: "#6C3CE9", bg: "#F5F3FF", fg: "#5B21B6" },
  { g: "C2", min: 41, range: "41–50", color: "#F59E0B", bg: "#FFFBEB", fg: "#B45309" },
  { g: "D", min: 33, range: "33–40", color: "#F57C00", bg: "#FFF7E6", fg: "#C2410C" },
  { g: "E", min: 0, range: "0–32", color: "#DC2626", bg: "#FEF2F2", fg: "#B91C1C" },
  { g: "AB", min: -1, range: "Absent", color: "#64748B", bg: "#F1F5F9", fg: "#475569" },
];

const WING_ORDER = ["Senior Secondary", "Secondary", "Middle", "Primary", "Pre-Primary"];
const WING_DOTS = {
  "Senior Secondary": "#6C3CE9",
  Secondary: "#0B63F6",
  Middle: "#0891B2",
  Primary: "#0FA968",
  "Pre-Primary": "#F59E0B",
};
const AV_COLORS = ["#0B63F6", "#0FA968", "#6C3CE9", "#F57C00", "#0891B2", "#0B1F3A", "#B45309"];

function classifyWing(className) {
  const s = String(className || "").toLowerCase();
  if (/(nursery|lkg|ukg|kg|pre)/.test(s)) return "Pre-Primary";
  const m = s.match(/(\d+)/);
  if (m) {
    const n = Number(m[1]);
    if (n <= 5) return "Primary";
    if (n <= 8) return "Middle";
    if (n <= 10) return "Secondary";
    return "Senior Secondary";
  }
  return "Primary";
}

function classRank(className, sectionName) {
  const s = String(className || "").toLowerCase();
  let base = 50;
  if (/nursery/.test(s)) base = -3;
  else if (/lkg/.test(s)) base = -2;
  else if (/ukg/.test(s)) base = -1;
  else {
    const m = s.match(/(\d+)/);
    if (m) base = Number(m[1]);
  }
  return base * 100 + String(sectionName || "").charCodeAt(0);
}

function shortCode(className, sectionName) {
  const s = String(className || "").trim();
  const num = s.match(/(\d+)/)?.[1];
  const sec = String(sectionName || "").replace(/^section\s+/i, "").trim().slice(0, 1).toUpperCase();
  if (num) return `${num}${sec}`;
  return `${s.slice(0, 1).toUpperCase()}${sec}`;
}

function initials(name) {
  return String(name || "S")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "S";
}

function getGradeInfo(pct, isAbsent) {
  if (isAbsent) return GRADE_SCALE[8];
  if (pct == null || !Number.isFinite(pct) || pct < 0 || pct > 100) return null;
  return GRADE_SCALE.find((x) => x.min >= 0 && pct >= x.min) || GRADE_SCALE[7];
}

function downloadCsvFile(filename, rows) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function parsePasteValues(raw) {
  return String(raw || "")
    .split(/[\n,\t]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function TeacherResultsView({ token, session }) {
  const [tasks, setTasks] = useState([]);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [mode, setMode] = useState("tasks"); // "tasks" | "workbench"
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState(null);
  const [entries, setEntries] = useState({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [reload, setReload] = useState(0);
  const [ptMode, setPtMode] = useState("average");

  // Mode A filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // all | pending | submitted
  const [wingFilter, setWingFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("high"); // high | low | progress
  const [groupBy, setGroupBy] = useState("status"); // status | wing
  const [layout, setLayout] = useState("rows"); // rows | grid
  const [collapsedGroups, setCollapsedGroups] = useState({});

  // Mode B queue filters
  const [queueSearch, setQueueSearch] = useState("");
  const [queueFilter, setQueueFilter] = useState("all");

  // Modals
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteRaw, setPasteRaw] = useState("");
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [pendingNavFn, setPendingNavFn] = useState(null);
  const markRefs = useRef([]);

  function showToast(msg, color = "#0B63F6") {
    setToast({ msg, color, id: globalThis.crypto.randomUUID() });
  }

  useEffect(() => {
    if (!toast) return undefined;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const controller = new AbortController();
    fetchTeacherResultTasks(token, session?.id, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setTasks(res.tasks ?? []);
        setLoadingTasks(false);
        setError("");
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message);
          setLoadingTasks(false);
        }
      });
    return () => controller.abort();
  }, [token, session?.id, reload]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const controller = new AbortController();
    fetchTeacherResultTask(token, selectedId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setDetail(res);
        setEntries(
          Object.fromEntries(
            (res.students ?? []).map((stu) => [
              stu.enrolmentId,
              {
                status: stu.status || "missing",
                scores: stu.scores ?? [],
                gradeValue: stu.gradeValue ?? "",
                marksObtained: stu.marksObtained ?? "",
                remarks: stu.remarks ?? "",
              },
            ]),
          ),
        );
        setDirty(false);
        setError("");
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [token, selectedId, reload]);

  const enrichedTasks = useMemo(
    () =>
      tasks.map((t) => ({
        ...t,
        wing: classifyWing(t.className),
        rank: classRank(t.className, t.sectionName),
        short: shortCode(t.className, t.sectionName),
        isLocked: t.status === "submitted",
        entered: Number(t.enteredCount ?? 0),
        totalStudents: Number(t.studentCount ?? 0),
      })),
    [tasks],
  );

  const counts = useMemo(() => {
    const submitted = enrichedTasks.filter((t) => t.isLocked).length;
    const drafts = enrichedTasks.filter((t) => !t.isLocked && t.entered > 0).length;
    const notStarted = enrichedTasks.filter((t) => !t.isLocked && t.entered === 0).length;
    const pending = drafts + notStarted;
    const pct = enrichedTasks.length ? Math.round((submitted / enrichedTasks.length) * 100) : 0;
    return { total: enrichedTasks.length, submitted, drafts, notStarted, pending, pct };
  }, [enrichedTasks]);

  const hasFilters = Boolean(search.trim() || statusFilter !== "all" || wingFilter !== "ALL");

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enrichedTasks.filter((t) => {
      if (statusFilter === "pending" && t.isLocked) return false;
      if (statusFilter === "submitted" && !t.isLocked) return false;
      if (wingFilter !== "ALL" && t.wing !== wingFilter) return false;
      if (q && !`${t.className} ${t.sectionName} ${t.subjectName} ${t.resultName} ${t.wing}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    list.sort((a, b) => {
      if (sortBy === "high") return b.rank - a.rank;
      if (sortBy === "low") return a.rank - b.rank;
      const pa = a.totalStudents ? a.entered / a.totalStudents : 0;
      const pb = b.totalStudents ? b.entered / b.totalStudents : 0;
      return pb - pa || b.rank - a.rank;
    });
    return list;
  }, [enrichedTasks, search, statusFilter, wingFilter, sortBy]);

  const taskGroups = useMemo(() => {
    const groups = [];
    if (groupBy === "status") {
      const pend = filteredTasks.filter((t) => !t.isLocked);
      const sub = filteredTasks.filter((t) => t.isLocked);
      if (pend.length) groups.push({ key: "Pending entry", dot: "#F59E0B", items: pend });
      if (sub.length) groups.push({ key: "Submitted", dot: "#0FA968", items: sub });
    } else {
      for (const w of WING_ORDER) {
        const items = filteredTasks.filter((t) => t.wing === w);
        if (items.length) groups.push({ key: w, dot: WING_DOTS[w] || "#0B63F6", items });
      }
    }
    return groups;
  }, [filteredTasks, groupBy]);

  const activeDetail = detail?.task?.resultSubjectId === selectedId ? detail : null;
  const activeTask = activeDetail?.task ?? null;
  const pattern = activeTask?.pattern;
  const gradeOnly = pattern?.mode === "grade";
  const partsMode = pattern?.mode === "parts";
  const maxMarks = Number(activeTask?.maximumMarks ?? 100);
  const passMarks = Number(activeTask?.passingMarks ?? 33);
  const editable = activeTask?.status === "draft" && activeTask?.isWindowOpen !== false;
  const allowRemarks = activeTask?.allowRemarks !== false;

  const activeStudents = activeDetail?.students;
  const patternParts = pattern?.parts;
  const liveStats = useMemo(() => {
    const students = activeStudents ?? [];
    let entered = 0;
    let absent = 0;
    let graded = 0;
    let sum = 0;
    let passed = 0;
    let highest = null;
    let lowest = null;
    const dist = {};
    for (const g of GRADE_SCALE) dist[g.g] = 0;

    for (const stu of students) {
      const e = entries[stu.enrolmentId];
      if (!e) continue;
      if (e.status === "absent") {
        entered += 1;
        absent += 1;
        dist.AB += 1;
        continue;
      }
      if (e.status === "marked") {
        if (gradeOnly) {
          if (e.gradeValue) {
            entered += 1;
            graded += 1;
            if (dist[e.gradeValue] != null) dist[e.gradeValue] += 1;
          }
          continue;
        }
        const raw = partsMode
          ? (patternParts ?? []).reduce((acc, p, idx) => {
              const v = e.scores?.[idx];
              if (v === "" || v == null) return acc;
              const num = Number(v);
              if (!Number.isFinite(num)) return acc;
              return acc + (p.rawMax ? (num * Number(p.max)) / Number(p.rawMax) : num);
            }, 0)
          : Number(e.marksObtained);
        const hasVal = partsMode
          ? (e.scores ?? []).some((v) => v !== "" && v != null)
          : e.marksObtained !== "" && e.marksObtained != null && Number.isFinite(raw);
        if (hasVal && raw >= 0 && raw <= maxMarks) {
          entered += 1;
          graded += 1;
          sum += raw;
          if (raw >= passMarks) passed += 1;
          if (highest === null || raw > highest) highest = raw;
          if (lowest === null || raw < lowest) lowest = raw;
          const gi = getGradeInfo((raw / maxMarks) * 100, false);
          if (gi) dist[gi.g] += 1;
        }
      }
    }

    return {
      total: students.length,
      entered,
      absent,
      graded,
      avg: graded && !gradeOnly ? ((sum / graded / maxMarks) * 100).toFixed(1) : null,
      highest: highest !== null ? Number(highest.toFixed(2)) : null,
      lowest: lowest !== null ? Number(lowest.toFixed(2)) : null,
      passRate: graded && !gradeOnly ? Math.round((passed / graded) * 100) : null,
      dist,
    };
  }, [activeStudents, entries, gradeOnly, partsMode, patternParts, maxMarks, passMarks]);

  function guardUnsaved(fn) {
    if (mode === "workbench" && dirty && editable) {
      setPendingNavFn(() => fn);
      return;
    }
    fn();
  }

  function openTask(taskId) {
    if (!taskId) return;
    guardUnsaved(() => {
      setSelectedId(taskId);
      setMode("workbench");
      setError("");
    });
  }

  function continuePending() {
    const next = enrichedTasks.find((t) => !t.isLocked);
    if (next) openTask(next.resultSubjectId);
  }

  function updateEntry(enrolmentId, patch) {
    setEntries((prev) => ({ ...prev, [enrolmentId]: { ...(prev[enrolmentId] || {}), ...patch } }));
    setDirty(true);
  }

  async function saveMarks(submit = false) {
    if (!activeDetail || !selectedId) return;
    setBusy(true);
    setError("");
    try {
      await saveTeacherResultDraft(
        token,
        selectedId,
        activeDetail.students.map((stu) => ({ enrolmentId: stu.enrolmentId, ...entries[stu.enrolmentId] })),
      );
      if (submit) await submitTeacherResultMarks(token, selectedId);
      setDirty(false);
      setSubmitModalOpen(false);
      showToast(submit ? "Marks submitted for Principal review" : "Draft saved", submit ? "#0FA968" : "#0B63F6");
      setReload((n) => n + 1);
      if (pendingNavFn) {
        const fn = pendingNavFn;
        setPendingNavFn(null);
        fn();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function exportSummaryCsv() {
    const rows = [["Exam", "Class", "Section", "Subject", "Wing", "Status", "Entered", "Max", "Pass"]];
    for (const t of enrichedTasks) {
      rows.push([
        t.resultName,
        t.className,
        t.sectionName,
        t.subjectName,
        t.wing,
        t.status,
        t.entered,
        t.maximumMarks ?? "",
        t.passingMarks ?? "",
      ]);
    }
    downloadCsvFile("teacher_marks_summary.csv", rows);
    showToast("Exported teacher_marks_summary.csv", "#0FA968");
  }

  function exportSheetCsv() {
    if (!activeDetail || !activeTask) return;
    const rows = [["Roll", "Admission No", "Student", "Status", "Marks", "Grade", "Remarks"]];
    for (const stu of activeDetail.students) {
      const e = entries[stu.enrolmentId];
      const pct = e?.status === "marked" && e.marksObtained !== "" ? (Number(e.marksObtained) / maxMarks) * 100 : null;
      const gi = gradeOnly ? { g: e?.gradeValue || "" } : getGradeInfo(pct, e?.status === "absent");
      rows.push([
        stu.rollNumber || "",
        stu.admissionNumber || "",
        stu.studentName,
        e?.status || "missing",
        e?.status === "absent" ? "AB" : e?.marksObtained ?? "",
        gi?.g || "",
        e?.remarks || "",
      ]);
    }
    const name = `${activeTask.className}_${activeTask.sectionName}_${activeTask.subjectName}_marks.csv`
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_");
    downloadCsvFile(name, rows);
    showToast(`Exported ${name}`, "#0FA968");
  }

  function printSheet() {
    if (!activeDetail || !activeTask) return;
    const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const title = `${activeTask.className} / ${activeTask.sectionName} — ${activeTask.subjectName}`;
    const subtitle = `${activeTask.resultName || "Exam"}${session?.name ? ` · Session ${session.name}` : ""} · ${gradeOnly ? "Grade only" : `Max ${maxMarks} · Pass ${passMarks}`} · Status: ${activeTask.status === "submitted" ? "Submitted" : "Draft"}`;

    const headerCols = [
      `<th class="c">Roll</th>`,
      `<th>Student</th>`,
      `<th>Admission No.</th>`,
      ...(gradeOnly
        ? [`<th class="c">Grade</th>`]
        : partsMode
          ? (patternParts ?? []).map((p) => {
              const label = p.rawMax && Number(p.rawMax) !== Number(p.max) ? `${p.name} (/${p.rawMax}→${p.max})` : `${p.name} (/${p.rawMax ?? p.max})`;
              return `<th class="c">${esc(label)}</th>`;
            })
          : [`<th class="c">Marks (/${maxMarks})</th>`]),
      ...(partsMode ? [`<th class="c">Total (/${maxMarks})</th>`] : []),
      ...(!gradeOnly ? [`<th class="c">Grade</th>`] : []),
      `<th class="c">Status</th>`,
      ...(allowRemarks ? [`<th>Remarks</th>`] : []),
    ].join("");

    const bodyRows = (activeDetail.students ?? []).map((stu) => {
      const e = entries[stu.enrolmentId] || { status: "missing", marksObtained: "", gradeValue: "", scores: [], remarks: "" };
      const isAbsent = e.status === "absent";
      let partsHasAny = false;
      let partsTotal = 0;
      if (partsMode && !isAbsent) {
        (patternParts ?? []).forEach((part, pIdx) => {
          const rawVal = e.scores?.[pIdx];
          if (rawVal === "" || rawVal == null) return;
          const num = Number(rawVal);
          if (!Number.isFinite(num)) return;
          partsHasAny = true;
          partsTotal += part.rawMax ? (num * Number(part.max)) / Number(part.rawMax) : num;
        });
      }
      const markNum = e.marksObtained === "" ? null : Number(e.marksObtained);
      const effective = partsMode ? (partsHasAny ? partsTotal : null) : markNum;
      const gi = isAbsent
        ? GRADE_SCALE[8]
        : effective != null && Number.isFinite(effective) && effective >= 0 && effective <= maxMarks
          ? getGradeInfo((effective / maxMarks) * 100, false)
          : null;

      const scoreCells = gradeOnly
        ? `<td class="c">${isAbsent ? "AB" : esc(e.gradeValue || "—")}</td>`
        : partsMode
          ? (patternParts ?? []).map((_, pIdx) => `<td class="c">${isAbsent ? "—" : esc(e.scores?.[pIdx] ?? "—")}</td>`).join("")
          : `<td class="c">${isAbsent ? "AB" : esc(e.marksObtained !== "" ? e.marksObtained : "—")}</td>`;

      return `<tr>
        <td class="c">${esc(stu.rollNumber || "—")}</td>
        <td><strong>${esc(stu.studentName)}</strong></td>
        <td class="mono">${esc(stu.admissionNumber || "—")}</td>
        ${scoreCells}
        ${partsMode ? `<td class="c"><strong>${isAbsent ? "AB" : partsHasAny ? Number(partsTotal.toFixed(1)) : "—"}</strong></td>` : ""}
        ${!gradeOnly ? `<td class="c">${gi ? esc(gi.g) : "—"}</td>` : ""}
        <td class="c">${isAbsent ? "AB" : "Present"}</td>
        ${allowRemarks ? `<td>${esc(e.remarks || "")}</td>` : ""}
      </tr>`;
    }).join("");

    const statsBar = [
      ["Entered", `${liveStats.entered} / ${liveStats.total}`],
      ["Absent", liveStats.absent],
      ["Class Avg", liveStats.avg !== null ? `${liveStats.avg}%` : "—"],
      ["Highest", liveStats.highest !== null ? liveStats.highest : "—"],
      ["Lowest", liveStats.lowest !== null ? liveStats.lowest : "—"],
      ["Pass Rate", liveStats.passRate !== null ? `${liveStats.passRate}%` : "—"],
    ].map(([k, v]) => `<div class="stat"><div class="sl">${esc(k)}</div><div class="sv">${esc(v)}</div></div>`).join("");

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>
        @page { size: A4 landscape; margin: 12mm; }
        * { box-sizing: border-box; }
        body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0F172A; margin: 0; font-size: 12px; }
        header { border-bottom: 2px solid #08254F; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
        h1 { font-size: 18px; margin: 0 0 3px 0; color: #08254F; }
        p { font-size: 11.5px; color: #475569; margin: 0; }
        .stats { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 12px; }
        .stat { border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px 8px; text-align: center; background: #F8FAFC; }
        .sl { font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #64748B; }
        .sv { font-size: 13px; font-weight: 800; color: #08254F; margin-top: 2px; }
        table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
        th, td { border: 1px solid #94A3B8; padding: 6px 8px; text-align: left; vertical-align: middle; }
        th { background: #F1F5F9; font-weight: 700; font-size: 10.5px; text-transform: uppercase; color: #334866; }
        .c { text-align: center; }
        .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; color: #475569; }
        .sigs { display: flex; justify-content: space-between; margin-top: 32px; padding-top: 10px; font-size: 11.5px; color: #334866; }
        .sig { border-top: 1px solid #64748B; width: 180px; text-align: center; padding-top: 4px; }
      </style></head><body>
      <header>
        <div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>
        <p>Printed ${esc(new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }))}</p>
      </header>
      <div class="stats">${statsBar}</div>
      <table><thead><tr>${headerCols}</tr></thead><tbody>${bodyRows}</tbody></table>
      <div class="sigs"><div class="sig">Subject Teacher</div><div class="sig">Class Teacher</div><div class="sig">Principal / Coordinator</div></div>
    </body></html>`;

    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      return;
    }
    const prevTitle = globalThis.document.title;
    globalThis.document.title = title.replace(/[^a-z0-9]+/gi, "_");
    doc.open();
    doc.write(html);
    doc.close();
    iframe.contentWindow.focus();
    setTimeout(() => {
      iframe.contentWindow?.print();
      setTimeout(() => {
        globalThis.document.title = prevTitle;
        iframe.remove();
      }, 1000);
    }, 150);
  }

  function applyPastedMarks() {
    if (!activeDetail?.students?.length) return;
    const vals = parsePasteValues(pasteRaw);
    setEntries((prev) => {
      const next = { ...prev };
      activeDetail.students.forEach((stu, i) => {
        const v = vals[i];
        if (v === undefined) return;
        if (v.toUpperCase() === "AB" || v.toLowerCase() === "absent") {
          next[stu.enrolmentId] = { ...next[stu.enrolmentId], status: "absent", marksObtained: "", gradeValue: "" };
        } else if (gradeOnly) {
          next[stu.enrolmentId] = { ...next[stu.enrolmentId], status: "marked", gradeValue: v };
        } else {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0 && n <= maxMarks) {
            next[stu.enrolmentId] = { ...next[stu.enrolmentId], status: "marked", marksObtained: String(n) };
          }
        }
      });
      return next;
    });
    setDirty(true);
    setPasteOpen(false);
    setPasteRaw("");
    showToast("Applied pasted marks — review and save draft", "#0FA968");
  }

  function handleCsvMarksUpload(file) {
    if (!file || !activeDetail?.students?.length) return;
    const reader = new FileReader();
    reader.onload = () => {
      const lines = String(reader.result || "").split(/\r?\n/).filter(Boolean);
      let matched = 0;
      setEntries((prev) => {
        const next = { ...prev };
        for (const line of lines) {
          const parts = line.split(/[,\t]/).map((v) => v?.replace(/^"|"$/g, "").trim() ?? "");
          const [rawId, rawMarkMaybeName, rawThird, rawFourth] = parts;
          if (!rawId || rawId.toLowerCase() === "admissionnumber") continue;
          const stu = activeDetail.students.find(
            (s) => s.admissionNumber?.toLowerCase() === rawId.toLowerCase() || s.rollNumber?.toLowerCase() === rawId.toLowerCase(),
          );
          if (!stu) continue;
          const hasNameCol =
            parts.length >= 3 &&
            rawMarkMaybeName.toLowerCase() !== "absent" &&
            rawMarkMaybeName.toUpperCase() !== "AB" &&
            !Number.isFinite(Number(rawMarkMaybeName));
          const rawMark = hasNameCol ? rawThird : rawMarkMaybeName;
          const rawNote = hasNameCol ? (rawFourth ?? "") : (rawThird ?? "");
          matched += 1;
          if (rawMark.toLowerCase() === "absent" || rawMark.toUpperCase() === "AB") {
            next[stu.enrolmentId] = { ...next[stu.enrolmentId], status: "absent", marksObtained: "", remarks: rawNote };
          } else if (rawMark !== "" && Number.isFinite(Number(rawMark))) {
            next[stu.enrolmentId] = { ...next[stu.enrolmentId], status: "marked", marksObtained: rawMark, remarks: rawNote };
          }
        }
        return next;
      });
      setDirty(true);
      showToast(`Loaded marks for ${matched} student(s) from CSV`, "#0FA968");
    };
    reader.readAsText(file);
  }

  async function handleAutoFillPT() {
    if (!selectedId || !activeDetail?.students?.length) return;
    const parts = partsMode ? pattern.parts : [];
    const ptIndex = parts.findIndex((p) => /periodic/i.test(p.name));
    const ptPart = ptIndex >= 0 ? parts[ptIndex] : null;
    const targetMax = ptPart ? Number(ptPart.rawMax ?? ptPart.max) : maxMarks;
    setBusy(true);
    setError("");
    try {
      const res = await fetchPeriodicTestSuggestions(token, selectedId, { mode: ptMode, targetMax });
      const suggestions = res.suggestionsByEnrolment ?? {};
      let filled = 0;
      setEntries((prev) => {
        const next = { ...prev };
        for (const stu of activeDetail.students) {
          const s = suggestions[stu.enrolmentId];
          if (!s) continue;
          if (s.status === "absent") {
            next[stu.enrolmentId] = { ...next[stu.enrolmentId], status: "absent", marksObtained: "" };
          } else if (s.status === "marked") {
            if (ptIndex >= 0) {
              const scores = [...(next[stu.enrolmentId]?.scores ?? parts.map(() => ""))];
              scores[ptIndex] = String(s.marksObtained);
              next[stu.enrolmentId] = { ...next[stu.enrolmentId], status: "marked", scores };
            } else {
              next[stu.enrolmentId] = { ...next[stu.enrolmentId], status: "marked", marksObtained: String(s.marksObtained) };
            }
            filled += 1;
          }
        }
        return next;
      });
      setDirty(true);
      showToast(
        res.sourceExams === 0
          ? "No prior periodic test marks found"
          : `Auto-filled ${filled} student(s) (${ptMode} of ${res.sourceExams} tests)`,
        "#0FA968",
      );
    } catch (err) {
      setError(err.message || "Could not fetch periodic test marks.");
    } finally {
      setBusy(false);
    }
  }

  const queueTasks = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return enrichedTasks.filter((t) => {
      if (queueFilter === "pending" && t.isLocked) return false;
      if (queueFilter === "done" && !t.isLocked) return false;
      if (q && !`${t.className} ${t.sectionName} ${t.subjectName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [enrichedTasks, queueSearch, queueFilter]);

  const currentIdx = enrichedTasks.findIndex((t) => t.resultSubjectId === selectedId);
  const circ = 2 * Math.PI * 40;
  const dash = (counts.pct / 100) * circ;
  const examNames = [...new Set(enrichedTasks.map((t) => t.resultName).filter(Boolean))];
  const windowOpen = enrichedTasks.some((t) => t.isWindowOpen !== false && !t.isLocked);

  return (
    <div className="space-y-4">
      {/* 1. Compact Header Card */}
      <section className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white px-5.5 py-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-[#0B63F6]" />
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[1.45rem] leading-tight font-extrabold tracking-[-0.025em] text-[#08254F]">
              Results &amp; marks entry
            </h1>
            <span className="inline-flex items-center rounded-full bg-[#0B63F6] px-2.5 py-0.5 text-[11px] font-bold text-white">
              Assigned subjects only
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                windowOpen
                  ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                  : "border-[#E2E8F0] bg-[#F1F5F9] text-[#334866]",
              )}
            >
              <span
                className={cn("size-1.5 rounded-full", windowOpen ? "bg-[#0FA968]" : "bg-[#94A3B8]")}
                aria-hidden="true"
              />
              {windowOpen ? "Result window open" : "Window closed"}
            </span>
          </div>
          <p className="mt-1 text-[13px] font-medium text-[#334866]">
            {examNames.length
              ? `${examNames.join(" · ")} · Marks lock automatically once submitted or when the Principal closes the window.`
              : "Marks entry unlocks when the Principal opens an exam result window."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex h-9 items-center rounded-full border border-[#DCE5F0] bg-[#E8EEF6] p-[3px]" role="tablist" aria-label="Workspace mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "tasks"}
              onClick={() => guardUnsaved(() => setMode("tasks"))}
              className={cn(
                "h-7.5 rounded-full px-3.5 text-xs font-semibold transition-all",
                mode === "tasks" ? "bg-white text-[#08254F] shadow-[0_1px_3px_rgba(15,35,66,0.1)]" : "text-[#334866]",
              )}
            >
              All tasks
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "workbench"}
              onClick={() => {
                if (selectedId) setMode("workbench");
                else if (enrichedTasks[0]) openTask(enrichedTasks[0].resultSubjectId);
              }}
              className={cn(
                "h-7.5 rounded-full px-3.5 text-xs font-semibold transition-all",
                mode === "workbench" ? "bg-white text-[#08254F] shadow-[0_1px_3px_rgba(15,35,66,0.1)]" : "text-[#334866]",
              )}
            >
              Workbench
            </button>
          </div>
          {enrichedTasks.length > 0 && (
            <button
              type="button"
              onClick={exportSummaryCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3.5 text-[12.5px] font-bold text-[#08254F] hover:bg-[#F8FAFC]"
            >
              <Download size={14} aria-hidden="true" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            disabled={counts.pending === 0}
            onClick={continuePending}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0B63F6] px-4 text-[12.5px] font-bold text-white shadow-[0_3px_10px_rgba(11,99,246,0.25)] hover:bg-[#0850CA] disabled:opacity-45"
          >
            {counts.pending === 0 ? "All submitted ✓" : "Continue pending →"}
          </button>
        </div>
      </section>

      {error && <DataState kind="error" onRetry={() => setReload((n) => n + 1)}>{error}</DataState>}

      {/* 2. Three Vibrant Gradient KPI Cards */}
      <section className="grid gap-4 md:grid-cols-3" aria-label="Marks entry metrics">
        <button
          type="button"
          onClick={() => guardUnsaved(() => { setMode("tasks"); setStatusFilter("all"); })}
          className="group relative flex min-h-[116px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B63F6] to-[#2594F5] p-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
        >
          <FileText size={80} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
          <div className="relative z-10 flex items-center gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20">
              <ClipboardList size={21} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold tracking-[0.04em] text-white/90 uppercase">Assigned tasks</p>
              <p className="mt-0.5 text-[1.9rem] leading-none font-extrabold tabular-nums">{counts.total}</p>
            </div>
          </div>
          <p className="relative z-10 mt-2.5 text-xs font-medium text-white/92 tabular-nums">
            {counts.pct}% complete · {counts.submitted} of {counts.total} submitted
          </p>
        </button>

        <button
          type="button"
          onClick={() => guardUnsaved(() => { setMode("tasks"); setStatusFilter("pending"); })}
          className="group relative flex min-h-[116px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#F57C00] to-[#FFB300] p-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
        >
          <Pencil size={80} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
          <div className="relative z-10 flex items-center gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20">
              <Pencil size={20} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold tracking-[0.04em] text-white/90 uppercase">Pending entry</p>
              <p className="mt-0.5 text-[1.9rem] leading-none font-extrabold tabular-nums">{counts.pending}</p>
            </div>
          </div>
          <p className="relative z-10 mt-2.5 text-xs font-medium text-white/92 tabular-nums">
            {counts.notStarted} not started · {counts.drafts} draft{counts.drafts === 1 ? "" : "s"} in progress
          </p>
        </button>

        <button
          type="button"
          onClick={() => guardUnsaved(() => { setMode("tasks"); setStatusFilter("submitted"); })}
          className="group relative flex min-h-[116px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#0FA968] to-[#22C581] p-5 text-left text-white shadow-[0_10px_24px_rgba(15,35,66,0.12)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,35,66,0.18)]"
        >
          <CheckCircle2 size={80} strokeWidth={1.4} aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-3 opacity-18 transition-transform group-hover:scale-105" />
          <div className="relative z-10 flex items-center gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20">
              <CheckCircle2 size={21} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold tracking-[0.04em] text-white/90 uppercase">Submitted</p>
              <p className="mt-0.5 text-[1.9rem] leading-none font-extrabold tabular-nums">{counts.submitted}</p>
            </div>
          </div>
          <p className="relative z-10 mt-2.5 text-xs font-medium text-white/92 tabular-nums">
            {counts.submitted > 0 ? "Locked for Principal review" : "No sheets submitted yet"}
          </p>
        </button>
      </section>

      {loadingTasks ? (
        <DataState kind="loading">Loading assigned result tasks…</DataState>
      ) : enrichedTasks.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-6 text-sm text-[#64748B] shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
          <Lock size={18} className="shrink-0 text-[#94A3B8]" aria-hidden="true" />
          <span>No active exam result window is open right now. Marks entry will unlock automatically once the Principal opens an exam window.</span>
        </div>
      ) : mode === "tasks" ? (
        /* ==================== MODE A: ALL TASKS OVERVIEW ==================== */
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_336px]">
          <article className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
              <div className="flex items-stretch gap-3">
                <span aria-hidden="true" className="w-[3.5px] shrink-0 rounded-full bg-[#08254F]" />
                <div>
                  <h2 className="text-[1.02rem] font-extrabold text-[#08254F]">Assigned result tasks</h2>
                  <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                    {filteredTasks.length} of {enrichedTasks.length} sections shown · Click any section to open the gradebook.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setGroupBy((g) => (g === "status" ? "wing" : "status"));
                    setCollapsedGroups({});
                  }}
                  className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                >
                  Group: {groupBy === "status" ? "Status" : "Wing"}
                </button>
                <div className="inline-flex h-8 items-center rounded-full border border-[#DCE5F0] bg-[#E8EEF6] p-[3px]">
                  <button
                    type="button"
                    onClick={() => setLayout("rows")}
                    className={cn("h-6.5 rounded-full px-2.5 text-xs font-semibold", layout === "rows" ? "bg-white text-[#08254F] shadow-2xs" : "text-[#334866]")}
                  >
                    Rows
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout("grid")}
                    className={cn("h-6.5 rounded-full px-2.5 text-xs font-semibold", layout === "grid" ? "bg-white text-[#08254F] shadow-2xs" : "text-[#334866]")}
                  >
                    Grid
                  </button>
                </div>
              </div>
            </header>

            <div className="flex flex-wrap items-center gap-2 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <div className="relative min-w-[180px] max-w-[240px] flex-1">
                <Search size={13} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search class, section, or subject…"
                  className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-white pr-3 pl-8 text-[12.5px] text-[#08254F] focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
                />
              </div>
              {[
                { id: "all", label: `All (${counts.total})` },
                { id: "pending", label: `Pending (${counts.pending})` },
                { id: "submitted", label: `Submitted (${counts.submitted})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={cn(
                    "h-9 rounded-[10px] border px-3 text-xs font-semibold tabular-nums transition-colors",
                    statusFilter === f.id
                      ? "border-[#08254F] bg-[#08254F] text-white"
                      : "border-[#E2E8F0] bg-white text-[#334866] hover:border-[#CBD5E1]",
                  )}
                >
                  {f.label}
                </button>
              ))}
              <select
                value={wingFilter}
                onChange={(e) => setWingFilter(e.target.value)}
                aria-label="Filter by wing"
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[12.5px] font-medium text-[#08254F]"
              >
                <option value="ALL">All wings</option>
                {WING_ORDER.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort tasks"
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[12.5px] font-medium text-[#08254F]"
              >
                <option value="high">Class (high → low)</option>
                <option value="low">Class (low → high)</option>
                <option value="progress">Progress</option>
              </select>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                    setWingFilter("ALL");
                  }}
                  className="ml-auto rounded-md px-2 py-1 text-xs font-bold text-[#0B63F6] hover:bg-[#EEF4FF]"
                >
                  Clear
                </button>
              )}
            </div>

            {filteredTasks.length === 0 ? (
              <div className="flex flex-col items-center gap-2.5 py-12 text-center text-[13px] text-[#64748B]">
                <strong>No result tasks match your filters.</strong>
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                    setWingFilter("ALL");
                  }}
                  className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F]"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div>
                {taskGroups.map((grp) => {
                  const collapsed = Boolean(collapsedGroups[grp.key]);
                  return (
                    <div key={grp.key}>
                      <button
                        type="button"
                        onClick={() => setCollapsedGroups((prev) => ({ ...prev, [grp.key]: !prev[grp.key] }))}
                        aria-expanded={!collapsed}
                        className="flex w-full items-center justify-between border-y border-[#EEF2F6] bg-[#F4F7FB] px-5 py-2.5 text-left text-[12.5px] font-extrabold text-[#08254F]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <span className="size-2 rounded-full" style={{ backgroundColor: grp.dot }} />
                          {grp.key}
                          <span className="rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10.5px] font-bold text-[#334866] tabular-nums">
                            {grp.items.length}
                          </span>
                        </span>
                        <ChevronDown size={15} className={cn("text-[#64748B] transition-transform", collapsed && "-rotate-90")} />
                      </button>

                      {!collapsed && (layout === "rows" ? (
                        <div className="divide-y divide-[#EEF2F6]">
                          {grp.items.map((t) => {
                            const pct = t.totalStudents ? Math.round((t.entered / t.totalStudents) * 100) : t.isLocked ? 100 : 0;
                            const isDraft = !t.isLocked && t.entered > 0;
                            return (
                              <div
                                key={t.resultSubjectId}
                                role="button"
                                tabIndex={0}
                                onClick={() => openTask(t.resultSubjectId)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    openTask(t.resultSubjectId);
                                  }
                                }}
                                className="grid cursor-pointer items-center gap-3 px-5 py-3 transition-colors hover:bg-[#F8FAFD] lg:grid-cols-[minmax(210px,1.4fr)_minmax(140px,1fr)_128px_124px]"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <span
                                    className={cn(
                                      "grid size-9 shrink-0 place-items-center rounded-[10px] text-[11.5px] font-extrabold",
                                      t.isLocked
                                        ? "bg-[#ECFDF5] text-[#047857]"
                                        : isDraft
                                          ? "bg-[#FFF7E6] text-[#B45309]"
                                          : "bg-[#EEF4FF] text-[#0B63F6]",
                                    )}
                                  >
                                    {t.short}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate text-[13.5px] font-extrabold text-[#08254F]">
                                      {t.className} / {t.sectionName}
                                    </p>
                                    <p className="truncate text-[11.5px] text-[#64748B]">
                                      {t.subjectName} · {t.resultName}
                                    </p>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <div className="h-1.5 overflow-hidden rounded-full bg-[#E2E8F0]">
                                    <div
                                      className="h-full rounded-full transition-all"
                                      style={{
                                        width: `${pct}%`,
                                        backgroundColor: t.isLocked ? "#0FA968" : isDraft ? "#F59E0B" : "#CBD5E1",
                                      }}
                                    />
                                  </div>
                                  <p className="text-[11.5px] font-semibold text-[#334866] tabular-nums">
                                    {t.totalStudents > 0 ? `${t.entered} / ${t.totalStudents} entered` : `${t.entered} entered`}
                                  </p>
                                </div>

                                <div>
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                                      t.isLocked
                                        ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                        : isDraft
                                          ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]"
                                          : "border-[#E2E8F0] bg-[#F1F5F9] text-[#334866]",
                                    )}
                                  >
                                    <span
                                      className="size-1.5 rounded-full"
                                      style={{ backgroundColor: t.isLocked ? "#0FA968" : isDraft ? "#F59E0B" : "#94A3B8" }}
                                    />
                                    {t.isLocked ? "Submitted" : isDraft ? "Draft" : "Not started"}
                                  </span>
                                </div>

                                <div className="flex lg:justify-end" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() => openTask(t.resultSubjectId)}
                                    className={cn(
                                      "inline-flex h-7.5 items-center rounded-full border px-3 text-xs font-bold",
                                      t.isLocked
                                        ? "border-[#E2E8F0] bg-white text-[#08254F] hover:bg-[#F8FAFC]"
                                        : isDraft
                                          ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309] hover:bg-[#FEF3C7]"
                                          : "border-[#BFDBFE] bg-[#EEF4FF] text-[#0B63F6] hover:bg-[#DCE8FF]",
                                    )}
                                  >
                                    {t.isLocked ? "View sheet" : isDraft ? "Resume →" : "Enter marks →"}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
                          {grp.items.map((t) => {
                            const pct = t.totalStudents ? Math.round((t.entered / t.totalStudents) * 100) : t.isLocked ? 100 : 0;
                            const isDraft = !t.isLocked && t.entered > 0;
                            return (
                              <div
                                key={t.resultSubjectId}
                                onClick={() => openTask(t.resultSubjectId)}
                                className="relative flex cursor-pointer flex-col justify-between gap-3 overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white p-3.5 transition-all hover:-translate-y-0.5 hover:border-[#BFDBFE] hover:shadow-[0_8px_18px_rgba(15,35,66,0.06)]"
                              >
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-x-0 top-0 h-[3px]"
                                  style={{ backgroundColor: t.isLocked ? "#0FA968" : isDraft ? "#F59E0B" : "#CBD5E1" }}
                                />
                                <div>
                                  <p className="text-[13.5px] font-extrabold text-[#08254F]">
                                    {t.className} / {t.sectionName}
                                  </p>
                                  <p className="mt-0.5 truncate text-[11.5px] text-[#64748B]">{t.subjectName}</p>
                                </div>
                                <div>
                                  <div className="mb-1 flex justify-between text-[11px] font-semibold text-[#64748B] tabular-nums">
                                    <span>{t.entered} entered</span>
                                    <span>{pct}%</span>
                                  </div>
                                  <div className="h-1.5 overflow-hidden rounded-full bg-[#E2E8F0]">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${pct}%`,
                                        backgroundColor: t.isLocked ? "#0FA968" : isDraft ? "#F59E0B" : "#CBD5E1",
                                      }}
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openTask(t.resultSubjectId);
                                    }}
                                    className={cn(
                                      "mt-2.5 inline-flex h-7.5 w-full items-center justify-center rounded-full border text-xs font-bold",
                                      t.isLocked
                                        ? "border-[#E2E8F0] bg-white text-[#08254F]"
                                        : isDraft
                                          ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]"
                                          : "border-[#BFDBFE] bg-[#EEF4FF] text-[#0B63F6]",
                                    )}
                                  >
                                    {t.isLocked ? "View sheet" : isDraft ? "Resume →" : "Enter marks →"}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </article>

          {/* Right Sticky Companion Rail */}
          <aside className="space-y-4 xl:sticky xl:top-20">
            <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
              <h3 className="text-sm font-extrabold text-[#08254F]">Submission progress</h3>
              <div className="my-3.5 flex items-center gap-4">
                <div className="relative size-[104px] shrink-0">
                  <svg className="size-full -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="40" fill="none" stroke="#E2E8F0" strokeWidth="10" />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="#0FA968"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${dash} ${circ}`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-[1.25rem] leading-none font-extrabold text-[#08254F] tabular-nums">
                      {counts.pct}%
                    </span>
                    <span className="mt-0.5 text-[10.5px] font-semibold text-[#64748B] tabular-nums">
                      {counts.submitted} of {counts.total}
                    </span>
                  </div>
                </div>
                <div className="flex-1 space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[#334866]"><span className="size-2 rounded-full bg-[#0FA968]" />Submitted</span>
                    <strong className="text-[#08254F]">{counts.submitted}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[#334866]"><span className="size-2 rounded-full bg-[#F59E0B]" />Drafts</span>
                    <strong className="text-[#08254F]">{counts.drafts}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[#334866]"><span className="size-2 rounded-full bg-[#CBD5E1]" />Not started</span>
                    <strong className="text-[#08254F]">{counts.notStarted}</strong>
                  </div>
                </div>
              </div>
              {counts.pending > 0 ? (
                <button
                  type="button"
                  onClick={continuePending}
                  className="inline-flex h-9 w-full items-center justify-center rounded-full bg-[#0B63F6] text-xs font-bold text-white hover:bg-[#0850CA]"
                >
                  Start next pending →
                </button>
              ) : (
                <div className="rounded-full bg-[#ECFDF5] py-2 text-center text-xs font-bold text-[#047857]">
                  ✓ All sections submitted
                </div>
              )}
            </article>

            <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
              <h3 className="text-sm font-extrabold text-[#08254F]">Progress by wing</h3>
              <div className="mt-3 space-y-1.5">
                {WING_ORDER.map((w) => {
                  const all = enrichedTasks.filter((t) => t.wing === w);
                  if (!all.length) return null;
                  const done = all.filter((t) => t.isLocked).length;
                  const pct = Math.round((done / all.length) * 100);
                  const active = wingFilter === w;
                  return (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWingFilter(active ? "ALL" : w)}
                      className={cn(
                        "flex w-full flex-col gap-1.5 rounded-[10px] border px-2.5 py-2 text-left transition-colors",
                        active ? "border-[#BFDBFE] bg-[#EEF4FF]" : "border-transparent hover:bg-[#F8FAFC]",
                      )}
                    >
                      <span className="flex justify-between text-xs font-semibold text-[#08254F] tabular-nums">
                        <span>{w}</span>
                        <span className="text-[#64748B]">{done}/{all.length}</span>
                      </span>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#E2E8F0]">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: pct === 100 ? "#0FA968" : "#0B63F6" }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </article>

            <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4.5 shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
              <h3 className="text-sm font-extrabold text-[#08254F]">Grading scale</h3>
              <div className="mt-3 grid grid-cols-3 gap-1.5 text-center tabular-nums">
                {GRADE_SCALE.map((gr) => (
                  <div key={gr.g} className="rounded-lg border border-[#EEF2F6] bg-[#F8FAFC] px-1 py-1.5 leading-tight">
                    <strong className="block text-[11.5px]" style={{ color: gr.fg }}>{gr.g}</strong>
                    <span className="text-[10.5px] text-[#64748B]">{gr.range}</span>
                  </div>
                ))}
              </div>
            </article>
          </aside>
        </div>
      ) : (
        /* ==================== MODE B: MARKS ENTRY WORKBENCH ==================== */
        <div className="grid items-start gap-4 xl:grid-cols-[228px_minmax(0,1fr)]">
          <aside className="flex max-h-[calc(100vh-110px)] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)] xl:sticky xl:top-20">
            <div className="flex items-center justify-between border-b border-[#EEF2F6] px-4 py-3.5">
              <strong className="text-[13.5px] font-extrabold text-[#08254F] tabular-nums">
                Task queue ({enrichedTasks.length})
              </strong>
              <button
                type="button"
                onClick={() => guardUnsaved(() => setMode("tasks"))}
                className="text-xs font-bold text-[#0B63F6] hover:underline"
              >
                ← All tasks
              </button>
            </div>
            <div className="space-y-2 border-b border-[#EEF2F6] bg-[#F8FAFC] p-3">
              <input
                type="search"
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Filter sections…"
                className="h-8 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#08254F]"
              />
              <div className="grid grid-cols-3 gap-1">
                {["all", "pending", "done"].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setQueueFilter(f)}
                    className={cn(
                      "h-6.5 rounded-[7px] text-[11px] font-bold capitalize",
                      queueFilter === f ? "bg-white text-[#08254F] shadow-2xs" : "bg-[#E8EEF6] text-[#64748B]",
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex-1 space-y-0.5 overflow-y-auto p-1.5">
              {queueTasks.map((t) => {
                const active = t.resultSubjectId === selectedId;
                const dot = t.isLocked ? "#0FA968" : t.entered > 0 ? "#F59E0B" : "#CBD5E1";
                return (
                  <button
                    key={t.resultSubjectId}
                    type="button"
                    onClick={() => openTask(t.resultSubjectId)}
                    className={cn(
                      "relative flex w-full items-center justify-between gap-2 rounded-[9px] py-2 pr-2.5 pl-3 text-left text-[12.5px] font-semibold transition-colors",
                      active ? "bg-[#EEF4FF] text-[#0B63F6]" : "text-[#334866] hover:bg-[#F8FAFC]",
                    )}
                  >
                    {active && <span aria-hidden="true" className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-[#0B63F6]" />}
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
                      <span className="truncate">{t.className} / {t.sectionName}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-[#64748B] tabular-nums">
                      {t.isLocked ? "✓" : t.entered}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="min-w-0 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_4px_18px_rgba(15,35,66,0.045)]">
            {!activeTask ? (
              <div className="p-8">
                <DataState kind="loading">Loading marks sheet…</DataState>
              </div>
            ) : (
              <>
                <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5.5 py-4.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[1.2rem] font-extrabold text-[#08254F]">
                        {activeTask.className} / {activeTask.sectionName}
                      </h2>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                          activeTask.status === "submitted"
                            ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                            : dirty
                              ? "border-[#FDE68A] bg-[#FFF7E6] text-[#B45309]"
                              : "border-[#E2E8F0] bg-[#F1F5F9] text-[#334866]",
                        )}
                      >
                        {activeTask.status === "submitted" ? "Submitted" : dirty ? "Unsaved" : "Draft"}
                      </span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-[#64748B] tabular-nums">
                      {activeTask.subjectName} · {activeTask.resultName} ·{" "}
                      {gradeOnly ? "Grade only" : `Max ${maxMarks} · Pass ${passMarks}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                    {editable && !partsMode && (
                      <button
                        type="button"
                        onClick={() => setPasteOpen(true)}
                        className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                      >
                        Paste marks
                      </button>
                    )}
                    {editable && !gradeOnly && (
                      <>
                        <select
                          aria-label="Periodic test mode"
                          value={ptMode}
                          onChange={(e) => setPtMode(e.target.value)}
                          className="h-8 rounded-full border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#334866]"
                        >
                          <option value="average">PT: Avg</option>
                          <option value="best">PT: Best</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleAutoFillPT}
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-[#BFDBFE] bg-[#EEF4FF] px-3 text-xs font-bold text-[#0B63F6] hover:bg-[#DCE8FF]"
                        >
                          <Sparkles size={12} aria-hidden="true" />
                          Auto-fill PT
                        </button>
                        <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]">
                          <Upload size={12} aria-hidden="true" />
                          Import CSV
                          <input
                            type="file"
                            accept=".csv,text/csv"
                            className="sr-only"
                            onChange={(e) => {
                              handleCsvMarksUpload(e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={exportSheetCsv}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                    >
                      <Download size={12} aria-hidden="true" />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={printSheet}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC]"
                    >
                      <Printer size={12} aria-hidden="true" />
                      Print
                    </button>
                  </div>
                </header>

                {/* 5-stat strip */}
                <div className="grid grid-cols-2 gap-2.5 border-b border-[#EEF2F6] bg-[#F8FAFC] px-5.5 py-3.5 tabular-nums sm:grid-cols-5">
                  {[
                    ["Entered", `${liveStats.entered} / ${liveStats.total}`],
                    ["Class Avg", liveStats.avg !== null ? `${liveStats.avg}%` : "—"],
                    ["Highest", liveStats.highest !== null ? liveStats.highest : "—"],
                    ["Lowest", liveStats.lowest !== null ? liveStats.lowest : "—"],
                    ["Pass Rate", liveStats.passRate !== null ? `${liveStats.passRate}%` : "—"],
                  ].map(([lbl, val]) => (
                    <div key={lbl} className="rounded-[11px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-center">
                      <p className="text-[10px] font-bold tracking-[0.04em] text-[#64748B] uppercase">{lbl}</p>
                      <p className="mt-0.5 text-[1.1rem] font-extrabold text-[#08254F]">{val}</p>
                    </div>
                  ))}
                </div>

                <div
                  className={cn(
                    "border-b border-[#EEF2F6] px-5.5 py-2.5 text-xs font-semibold",
                    activeTask.status === "submitted"
                      ? "bg-[#ECFDF5] text-[#047857]"
                      : !editable
                        ? "bg-[#FFF7E6] text-[#B45309]"
                        : "bg-[#EEF4FF] text-[#0B63F6]",
                  )}
                >
                  {activeTask.status === "submitted"
                    ? "✓ Submitted marks are locked for Principal review. Contact the Principal if corrections are needed."
                    : !editable
                      ? "Marks entry window is currently closed."
                      : "Press Enter or ↓ for next student · ↑ for previous · Click Present / AB to toggle absence."}
                </div>

                {/* Gradebook Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F4F7FB] text-[10px] font-bold tracking-[0.04em] text-[#64748B] uppercase">
                        <th className="w-10 px-2.5 py-2.5 text-center">Roll</th>
                        <th className="min-w-[156px] px-2.5 py-2.5">Student</th>
                        {gradeOnly ? (
                          <th className="px-2.5 py-2.5 text-center">Grade</th>
                        ) : partsMode ? (
                          (patternParts ?? []).map((part) => {
                            const shortName = String(part.name || "")
                              .replace(/notebook\s*\/\s*portfolio/i, "Notebook")
                              .replace(/subject\s*enrichment\s*\/\s*practical/i, "Enrich.")
                              .replace(/periodic\s*test/i, "Periodic");
                            return (
                              <th key={part.name} className="w-[70px] px-1.5 py-2 text-center whitespace-nowrap">
                                <span className="block text-[#334866]">{shortName}</span>
                                <span className="mt-0.5 block font-mono text-[9.5px] font-semibold tracking-normal text-[#64748B] normal-case">
                                  {part.rawMax && Number(part.rawMax) !== Number(part.max)
                                    ? `/${part.rawMax}→${part.max}`
                                    : `/${part.rawMax ?? part.max}`}
                                </span>
                              </th>
                            );
                          })
                        ) : (
                          <th className="w-24 px-2.5 py-2.5 text-center">Marks (/{maxMarks})</th>
                        )}
                        {partsMode && (
                          <th className="w-16 px-2 py-2 text-center whitespace-nowrap">
                            <span className="block text-[#334866]">Total</span>
                            <span className="mt-0.5 block font-mono text-[9.5px] font-semibold tracking-normal text-[#64748B] normal-case">
                              /{maxMarks}
                            </span>
                          </th>
                        )}
                        {!gradeOnly && <th className="w-14 px-1.5 py-2.5 text-center">Grade</th>}
                        <th className="w-20 px-1.5 py-2.5 text-center">Status</th>
                        {allowRemarks && <th className="min-w-[116px] px-2.5 py-2.5">Remarks</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F6]">
                      {(activeDetail?.students ?? []).map((stu, idx) => {
                        const e = entries[stu.enrolmentId] || { status: "missing", marksObtained: "", gradeValue: "", scores: [], remarks: "" };
                        const isAbsent = e.status === "absent";
                        const markNum = e.marksObtained === "" ? null : Number(e.marksObtained);
                        const invalidSingle = !isAbsent && !gradeOnly && !partsMode && markNum !== null && (!Number.isFinite(markNum) || markNum < 0 || markNum > maxMarks);

                        // Compute total credited score for multi-part mode
                        let partsHasAny = false;
                        let partsTotal = 0;
                        if (partsMode && !isAbsent) {
                          (patternParts ?? []).forEach((part, pIdx) => {
                            const rawVal = e.scores?.[pIdx];
                            if (rawVal === "" || rawVal == null) return;
                            const num = Number(rawVal);
                            if (!Number.isFinite(num)) return;
                            partsHasAny = true;
                            partsTotal += part.rawMax ? (num * Number(part.max)) / Number(part.rawMax) : num;
                          });
                        }
                        const effectiveScore = partsMode ? (partsHasAny ? partsTotal : null) : (invalidSingle ? null : markNum);
                        const gi = isAbsent
                          ? GRADE_SCALE[8]
                          : effectiveScore !== null && effectiveScore >= 0 && effectiveScore <= maxMarks
                            ? getGradeInfo((effectiveScore / maxMarks) * 100, false)
                            : null;

                        return (
                          <tr key={stu.enrolmentId} className="transition-colors hover:bg-[#FAFCFF]">
                            <td className="px-2.5 py-2.5 text-center text-xs font-bold text-[#64748B] tabular-nums">
                              {stu.rollNumber || "—"}
                            </td>
                            <td className="px-2.5 py-2.5">
                              <div className="flex items-center gap-2">
                                <span
                                  className="grid size-7.5 shrink-0 place-items-center rounded-full text-[10.5px] font-bold text-white"
                                  style={{ backgroundColor: AV_COLORS[idx % AV_COLORS.length] }}
                                >
                                  {initials(stu.studentName)}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate font-bold text-[#08254F]">{stu.studentName}</p>
                                  <p className="font-mono text-[10.5px] whitespace-nowrap text-[#64748B]">
                                    {stu.admissionNumber || "—"}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {gradeOnly ? (
                              <td className="px-2.5 py-2.5 text-center">
                                {isAbsent ? (
                                  <span className="text-xs font-bold text-[#64748B]">AB</span>
                                ) : (
                                  <select
                                    disabled={!editable || busy}
                                    value={e.gradeValue}
                                    onChange={(ev) => updateEntry(stu.enrolmentId, { status: ev.target.value ? "marked" : "missing", gradeValue: ev.target.value })}
                                    className="h-8.5 min-h-0! rounded-lg! border border-[#E2E8F0] bg-white px-2.5! py-0! text-xs font-bold text-[#08254F] focus:border-[#0B63F6] focus:outline-none"
                                  >
                                    <option value="">Select</option>
                                    {(pattern?.grades ?? []).map((g) => (
                                      <option key={g} value={g}>{g}</option>
                                    ))}
                                  </select>
                                )}
                              </td>
                            ) : partsMode ? (
                              (patternParts ?? []).map((part, pIdx) => {
                                const partMax = Number(part.rawMax ?? part.max);
                                const rawVal = e.scores?.[pIdx] ?? "";
                                const num = rawVal === "" ? null : Number(rawVal);
                                const partInvalid = !isAbsent && num !== null && (!Number.isFinite(num) || num < 0 || num > partMax);
                                const refKey = idx * 10 + pIdx;
                                return (
                                  <td key={part.name} className="px-1.5 py-2.5 text-center">
                                    {isAbsent ? (
                                      <span className="text-xs font-semibold text-[#CBD5E1]">—</span>
                                    ) : (
                                      <input
                                        ref={(el) => { markRefs.current[refKey] = el; }}
                                        type="text"
                                        inputMode="decimal"
                                        disabled={!editable || busy}
                                        value={rawVal}
                                        placeholder="—"
                                        title={`${part.name} (0–${partMax})`}
                                        onChange={(ev) => {
                                          const scores = [...(e.scores ?? [])];
                                          scores[pIdx] = ev.target.value;
                                          updateEntry(stu.enrolmentId, { status: "marked", scores });
                                        }}
                                        onKeyDown={(ev) => {
                                          if (ev.key === "Enter" || ev.key === "ArrowDown") {
                                            ev.preventDefault();
                                            markRefs.current[(idx + 1) * 10 + pIdx]?.focus();
                                          } else if (ev.key === "ArrowUp") {
                                            ev.preventDefault();
                                            markRefs.current[(idx - 1) * 10 + pIdx]?.focus();
                                          }
                                        }}
                                        className={cn(
                                          "h-8.5! min-h-0! w-[54px] rounded-lg! border px-1! py-0! mt-0! text-center text-[12.5px] font-bold tabular-nums transition-colors focus:outline-none focus:ring-2",
                                          partInvalid
                                            ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C] focus:ring-[#DC2626]/20"
                                            : "border-[#CBD5E1] bg-white text-[#08254F] focus:border-[#0B63F6] focus:ring-[#0B63F6]/15 disabled:bg-[#F1F5F9] disabled:text-[#64748B]",
                                        )}
                                      />
                                    )}
                                  </td>
                                );
                              })
                            ) : (
                              <td className="px-2.5 py-2.5 text-center">
                                {isAbsent ? (
                                  <span className="text-xs font-bold text-[#64748B]">AB</span>
                                ) : (
                                  <input
                                    ref={(el) => { markRefs.current[idx] = el; }}
                                    type="text"
                                    inputMode="decimal"
                                    disabled={!editable || busy}
                                    value={e.marksObtained ?? ""}
                                    placeholder="—"
                                    onChange={(ev) => {
                                      const raw = ev.target.value.trim();
                                      if (raw.toUpperCase() === "AB") {
                                        updateEntry(stu.enrolmentId, { status: "absent", marksObtained: "" });
                                      } else {
                                        updateEntry(stu.enrolmentId, { status: raw === "" ? "missing" : "marked", marksObtained: raw });
                                      }
                                    }}
                                    onKeyDown={(ev) => {
                                      if (ev.key === "Enter" || ev.key === "ArrowDown") {
                                        ev.preventDefault();
                                        markRefs.current[idx + 1]?.focus();
                                      } else if (ev.key === "ArrowUp") {
                                        ev.preventDefault();
                                        markRefs.current[idx - 1]?.focus();
                                      }
                                    }}
                                    className={cn(
                                      "h-8.5! min-h-0! w-[68px] rounded-lg! border px-1.5! py-0! mt-0! text-center text-[13px] font-bold tabular-nums focus:outline-none focus:ring-2",
                                      invalidSingle
                                        ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C] focus:ring-[#DC2626]/20"
                                        : "border-[#CBD5E1] bg-white text-[#08254F] focus:border-[#0B63F6] focus:ring-[#0B63F6]/15 disabled:bg-[#F1F5F9] disabled:text-[#64748B]",
                                    )}
                                  />
                                )}
                              </td>
                            )}

                            {partsMode && (
                              <td className="px-2 py-2.5 text-center">
                                {isAbsent ? (
                                  <span className="text-xs font-bold text-[#64748B]">AB</span>
                                ) : partsHasAny ? (
                                  <span className="inline-flex h-8 min-w-[42px] items-center justify-center rounded-lg bg-[#F1F5F9] px-1.5 text-[12.5px] font-extrabold text-[#08254F] tabular-nums">
                                    {Number(partsTotal.toFixed(1))}
                                  </span>
                                ) : (
                                  <span className="text-[#CBD5E1]">—</span>
                                )}
                              </td>
                            )}

                            {!gradeOnly && (
                              <td className="px-1.5 py-2.5 text-center">
                                {gi ? (
                                  <span
                                    className="inline-flex min-w-[32px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-bold"
                                    style={{ backgroundColor: gi.bg, color: gi.fg }}
                                  >
                                    {gi.g}
                                  </span>
                                ) : (
                                  <span className="text-[#CBD5E1]">—</span>
                                )}
                              </td>
                            )}

                            <td className="px-1.5 py-2.5 text-center">
                              <button
                                type="button"
                                disabled={!editable || busy}
                                onClick={() =>
                                  updateEntry(stu.enrolmentId, {
                                    status: isAbsent ? (partsHasAny || e.marksObtained ? "marked" : "missing") : "absent",
                                    marksObtained: isAbsent ? e.marksObtained : "",
                                  })
                                }
                                className={cn(
                                  "inline-flex h-7 items-center justify-center rounded-full border px-2.5 text-[11px] font-bold transition-colors disabled:opacity-60",
                                  isAbsent
                                    ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                                    : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
                                )}
                              >
                                {isAbsent ? "AB" : "Present"}
                              </button>
                            </td>

                            {allowRemarks && (
                              <td className="px-2.5 py-2.5">
                                <input
                                  type="text"
                                  maxLength={240}
                                  disabled={!editable || busy}
                                  value={e.remarks ?? ""}
                                  placeholder="Remark…"
                                  onChange={(ev) => updateEntry(stu.enrolmentId, { remarks: ev.target.value })}
                                  className="h-8.5! min-h-0! w-full min-w-[100px] rounded-lg! border border-[#E2E8F0] bg-white px-2.5! py-0! mt-0! text-xs text-[#08254F] placeholder:text-[#94A3B8] focus:border-[#0B63F6] focus:outline-none focus:ring-2 focus:ring-[#0B63F6]/12 disabled:bg-[#F1F5F9]"
                                />
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Grade Distribution Bar */}
                {(() => {
                  const total = Object.values(liveStats.dist).reduce((a, b) => a + b, 0);
                  if (!total) return null;
                  return (
                    <div className="border-t border-[#EEF2F6] bg-[#F8FAFC] px-5.5 py-3.5">
                      <p className="text-xs font-extrabold text-[#08254F]">Grade distribution</p>
                      <div className="my-2 flex h-2.5 gap-px overflow-hidden rounded-full bg-[#E2E8F0]">
                        {GRADE_SCALE.filter((g) => liveStats.dist[g.g] > 0).map((g) => (
                          <div
                            key={g.g}
                            style={{ width: `${(liveStats.dist[g.g] / total) * 100}%`, backgroundColor: g.color }}
                            title={`${g.g}: ${liveStats.dist[g.g]}`}
                          />
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-3 text-[11.5px] text-[#334866] tabular-nums">
                        {GRADE_SCALE.filter((g) => liveStats.dist[g.g] > 0).map((g) => (
                          <span key={g.g} className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-full" style={{ backgroundColor: g.color }} />
                            <strong>{g.g}</strong>: {liveStats.dist[g.g]}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Sticky Footer */}
                <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white/95 px-5.5 py-3 backdrop-blur-xs print:hidden">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentIdx <= 0}
                      onClick={() => currentIdx > 0 && openTask(enrichedTasks[currentIdx - 1].resultSubjectId)}
                      className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] disabled:opacity-45"
                    >
                      ← Prev
                    </button>
                    <button
                      type="button"
                      disabled={currentIdx < 0 || currentIdx >= enrichedTasks.length - 1}
                      onClick={() => currentIdx < enrichedTasks.length - 1 && openTask(enrichedTasks[currentIdx + 1].resultSubjectId)}
                      className="inline-flex h-8 items-center rounded-full border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#08254F] disabled:opacity-45"
                    >
                      Next →
                    </button>
                    <span className="ml-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
                      {dirty && <span className="size-2 rounded-full bg-[#F59E0B]" />}
                      {dirty ? "Unsaved changes" : "All changes saved"}
                    </span>
                  </div>

                  {editable && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy || !activeDetail?.students?.length}
                        onClick={() => saveMarks(false)}
                        className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F] hover:bg-[#F8FAFC] disabled:opacity-45"
                      >
                        {busy ? "Saving…" : "Save draft"}
                      </button>
                      <button
                        type="button"
                        disabled={busy || !activeDetail?.students?.length}
                        onClick={() => setSubmitModalOpen(true)}
                        className="inline-flex h-8.5 items-center rounded-full bg-[#0FA968] px-4 text-xs font-bold text-white shadow-[0_3px_10px_rgba(15,169,104,0.25)] hover:bg-[#0B8753] disabled:opacity-45"
                      >
                        Submit marks
                      </button>
                    </div>
                  )}
                </footer>
              </>
            )}
          </section>
        </div>
      )}

      {/* ==================== PASTE MARKS MODAL ==================== */}
      {pasteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Paste marks"
          onClick={() => setPasteOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1F3A]/45 p-4 backdrop-blur-[2px]"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[480px] overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]">
            <header className="flex items-center justify-between border-b border-[#EEF2F6] px-5 py-3.5">
              <h2 className="text-[15.5px] font-extrabold text-[#08254F]">Paste marks</h2>
              <button type="button" aria-label="Close" onClick={() => setPasteOpen(false)} className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]">
                <X size={16} />
              </button>
            </header>
            <div className="space-y-3 p-5">
              <p className="text-xs text-[#64748B]">Paste newline-, tab-, or comma-separated values (e.g. <code>85, 72, AB</code>) in roll-number order.</p>
              <textarea
                value={pasteRaw}
                onChange={(e) => setPasteRaw(e.target.value)}
                placeholder={"85\n72\nAB"}
                className="min-h-[110px] w-full rounded-[10px] border border-[#E2E8F0] p-3 text-[13px] tabular-nums focus:border-[#0B63F6] focus:outline-none focus:ring-3 focus:ring-[#0B63F6]/12"
              />
            </div>
            <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <button type="button" onClick={() => setPasteOpen(false)} className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F]">Cancel</button>
              <button type="button" onClick={applyPastedMarks} className="inline-flex h-8.5 items-center rounded-full bg-[#0B63F6] px-4 text-xs font-bold text-white hover:bg-[#0850CA]">Apply marks</button>
            </footer>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM SUBMIT MODAL ==================== */}
      {submitModalOpen && activeTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm marks submission"
          onClick={() => !busy && setSubmitModalOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1F3A]/45 p-4 backdrop-blur-[2px]"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[440px] overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]">
            <header className="flex items-center justify-between border-b border-[#EEF2F6] px-5 py-3.5">
              <h2 className="text-[15.5px] font-extrabold text-[#08254F]">Confirm marks submission</h2>
              <button type="button" aria-label="Close" disabled={busy} onClick={() => setSubmitModalOpen(false)} className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]">
                <X size={16} />
              </button>
            </header>
            <div className="space-y-3 p-5 text-[13px] text-[#334866]">
              <p>You are about to submit <strong>{activeTask.className} / {activeTask.sectionName} · {activeTask.subjectName}</strong>. Marks will lock for Principal review.</p>
              <div className="space-y-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs tabular-nums">
                <div className="flex justify-between"><span>Entered</span><strong>{liveStats.entered} / {liveStats.total}</strong></div>
                <div className="flex justify-between"><span>Absent (AB)</span><strong>{liveStats.absent}</strong></div>
                <div className="flex justify-between"><span>Class Average</span><strong>{liveStats.avg !== null ? `${liveStats.avg}%` : "—"}</strong></div>
                <div className="flex justify-between"><span>Pass Rate</span><strong>{liveStats.passRate !== null ? `${liveStats.passRate}%` : "—"}</strong></div>
              </div>
            </div>
            <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <button type="button" disabled={busy} onClick={() => setSubmitModalOpen(false)} className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#08254F]">Cancel</button>
              <button type="button" disabled={busy} onClick={() => saveMarks(true)} className="inline-flex h-8.5 items-center rounded-full bg-[#0FA968] px-4 text-xs font-bold text-white hover:bg-[#0B8753]">
                {busy ? "Submitting…" : "Confirm & submit"}
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* ==================== UNSAVED CHANGES MODAL ==================== */}
      {pendingNavFn && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved changes"
          onClick={() => setPendingNavFn(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1F3A]/45 p-4 backdrop-blur-[2px]"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[420px] overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_42px_-10px_rgba(15,35,66,0.22)]">
            <header className="flex items-center justify-between border-b border-[#EEF2F6] px-5 py-3.5">
              <h2 className="text-[15.5px] font-extrabold text-[#08254F]">Unsaved changes</h2>
              <button type="button" aria-label="Close" onClick={() => setPendingNavFn(null)} className="grid size-7.5 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]">
                <X size={16} />
              </button>
            </header>
            <div className="p-5 text-[13px] text-[#334866]">
              You have unsaved marks or remarks on this sheet. Save them as a draft before leaving?
            </div>
            <footer className="flex justify-end gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  const fn = pendingNavFn;
                  setDirty(false);
                  setPendingNavFn(null);
                  fn();
                }}
                className="inline-flex h-8.5 items-center rounded-full border border-[#FECACA] bg-[#FEF2F2] px-3.5 text-xs font-bold text-[#B91C1C]"
              >
                Discard
              </button>
              <button type="button" onClick={() => setPendingNavFn(null)} className="inline-flex h-8.5 items-center rounded-full border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#08254F]">Cancel</button>
              <button type="button" onClick={() => saveMarks(false)} className="inline-flex h-8.5 items-center rounded-full bg-[#0B63F6] px-3.5 text-xs font-bold text-white hover:bg-[#0850CA]">Save draft &amp; continue</button>
            </footer>
          </div>
        </div>
      )}

      {/* ==================== TOAST ==================== */}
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
