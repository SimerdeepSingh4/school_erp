import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, CheckCircle2, Copy, Download, Pencil, RefreshCw, Sparkles, Trash2, Upload } from "lucide-react";
import {
  confirmOCRTask,
  createOCRTask,
  deleteAIConversation,
  fetchAIAnalytics,
  fetchAIContext,
  fetchAIConversations,
  fetchAIDashboard,
  fetchAISettings,
  fetchAIUsage,
  fetchEarlyWarnings,
  fetchOCRTasks,
  generateAIContent,
  generateTeacherTool,
  renameAIConversation,
  reviewEarlyWarning,
  reviewOCRTask,
  scanEarlyWarnings,
  updateAISettings,
} from "@/api/ai.api.js";
import { AIChatPanel } from "@/components/ai/AIChatPanel.jsx";
import { MarkdownPreview } from "@/components/ai/MarkdownPreview.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const formatInr = (n) => `₹${Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function downloadTextFile(filename, text) {
  const blob = new Blob([String(text || "")], { type: "text/plain;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadPdfFromHtml(title, bodyHtml) {
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) return;
  const safeTitle = String(title || "AI Document").replace(/[<>&"]/g, "");
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page { margin: 18mm 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111827;
      line-height: 1.55;
      font-size: 13px;
      margin: 0;
      padding: 20px;
    }
    p { margin: 0 0 10px; }
    strong { font-weight: 700; }
    em { font-style: italic; }
    ul, ol { margin: 0 0 10px 20px; padding: 0; }
    li { margin-bottom: 4px; }
    hr { border: 0; border-top: 1px solid #d1d5db; margin: 14px 0; }
    blockquote {
      margin: 10px 0;
      padding: 8px 12px;
      border-left: 3px solid #2563eb;
      background: #f3f4f6;
      color: #374151;
      font-style: italic;
    }
    pre {
      background: #f3f4f6;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      padding: 10px 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    code {
      background: #f3f4f6;
      padding: 1px 4px;
      border-radius: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 12px;
    }
    th, td {
      border: 1px solid #d1d5db;
      padding: 7px 10px;
      text-align: left;
    }
    th { background: #f3f4f6; font-weight: 700; }
    .text-lg { font-size: 20px; font-weight: 700; margin: 14px 0 8px; }
    .text-base { font-size: 16px; font-weight: 700; margin: 12px 0 6px; }
    .text-sm { font-size: 14px; font-weight: 700; margin: 10px 0 4px; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
}

export function AIIntelligencePage({ token, roles = [], defaultTab = "dashboard" }) {
  const queryClient = useQueryClient();
  const isAdmin = roles.includes("admin");
  const isPrincipal = roles.includes("principal");
  const isAccounts = roles.includes("accounts");
  const isTeacher = roles.some((r) => ["teacher", "class_teacher", "subject_teacher"].includes(r));
  const isStudent = roles.includes("student");
  const isParent = roles.includes("parent");

  const canSchoolAssistant = isAdmin || isPrincipal || isAccounts;
  const canTeacher = isAdmin || isPrincipal || isTeacher;
  const canContent = isAdmin || isPrincipal || isTeacher;
  const canOCR = isAdmin || isPrincipal || isAccounts;
  const canEarlyWarning = isAdmin || isPrincipal || isTeacher;
  const canAnalytics = isAdmin || isPrincipal || isAccounts;

  const [tab, setTab] = useState(defaultTab);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Teacher tool state
  const [teacherTool, setTeacherTool] = useState("lesson-plan");
  const [tClass, setTClass] = useState("Class 8");
  const [tSubject, setTSubject] = useState("Science");
  const [tChapters, setTChapters] = useState([{ chapter: "", topicList: [], topicDraft: "" }]);
  const [tMarks, setTMarks] = useState("40");
  const [tCount, setTCount] = useState("10");
  const [tLang, setTLang] = useState("English");
  const [tDiff, setTDiff] = useState("Medium");
  const [teacherOutput, setTeacherOutput] = useState("");
  const [teacherPreviewMode, setTeacherPreviewMode] = useState("preview");
  const teacherPreviewRef = useRef(null);
  const [contentPreviewMode, setContentPreviewMode] = useState("preview");

  // Student & Parent state
  const [studentLang, setStudentLang] = useState("English");
  const [parentChildId, setParentChildId] = useState("");

  // Content generator state
  const [cType, setCType] = useState("School Circular");
  const [cAudience, setCAudience] = useState("Parents");
  const [cLang, setCLang] = useState("English");
  const [cTone, setCTone] = useState("Formal");
  const [cDetails, setCDetails] = useState("");
  const [cDraft, setCDraft] = useState("");

  // OCR state
  const [ocrDocType, setOcrDocType] = useState("admission_form");
  const [ocrRawText, setOcrRawText] = useState("");
  const [ocrFile, setOcrFile] = useState(null);
  const [ocrEditId, setOcrEditId] = useState("");
  const [ocrEditJson, setOcrEditJson] = useState("");

  // History rename state
  const [convSearch, setConvSearch] = useState("");
  const [renameId, setRenameId] = useState("");
  const [renameText, setRenameText] = useState("");

  // Queries
  const dashQuery = useQuery({ queryKey: ["ai-dash", token], enabled: Boolean(token), queryFn: ({ signal }) => fetchAIDashboard(token, signal) });
  const ctxQuery = useQuery({ queryKey: ["ai-ctx", token, parentChildId], enabled: Boolean(token), queryFn: ({ signal }) => fetchAIContext(token, parentChildId, signal) });
  const analyticsQuery = useQuery({ queryKey: ["ai-analytics", token], enabled: Boolean(token && canAnalytics && tab === "analytics"), queryFn: ({ signal }) => fetchAIAnalytics(token, "", signal) });
  const ewQuery = useQuery({ queryKey: ["ai-ew", token], enabled: Boolean(token && canEarlyWarning && tab === "early-warning"), queryFn: ({ signal }) => fetchEarlyWarnings(token, {}, signal) });
  const ocrQuery = useQuery({ queryKey: ["ai-ocr", token], enabled: Boolean(token && canOCR && tab === "ocr"), queryFn: ({ signal }) => fetchOCRTasks(token, signal) });
  const convQuery = useQuery({ queryKey: ["ai-history", token, convSearch], enabled: Boolean(token && tab === "history"), queryFn: ({ signal }) => fetchAIConversations(token, { q: convSearch }, signal) });
  const usageQuery = useQuery({ queryKey: ["ai-usage", token], enabled: Boolean(token && isAdmin && tab === "usage"), queryFn: ({ signal }) => fetchAIUsage(token, {}, signal) });
  const settingsQuery = useQuery({ queryKey: ["ai-settings", token], enabled: Boolean(token && isAdmin && tab === "settings"), queryFn: ({ signal }) => fetchAISettings(token, signal) });

  const tabs = useMemo(() => [
    { id: "dashboard", label: "AI Dashboard", show: true },
    { id: "school", label: "School Assistant", show: canSchoolAssistant },
    { id: "teacher", label: "Teacher Assistant", show: canTeacher },
    { id: "student", label: "Student Learning", show: isStudent },
    { id: "parent", label: "Parent Assistant", show: isParent },
    { id: "content", label: "Content Generator", show: canContent },
    { id: "ocr", label: "Document OCR", show: canOCR },
    { id: "early-warning", label: "Early Warning", show: canEarlyWarning },
    { id: "analytics", label: "Analytics & Insights", show: canAnalytics },
    { id: "history", label: "Conversation History", show: true },
    { id: "usage", label: "Usage & Cost", show: isAdmin },
    { id: "settings", label: "AI Settings", show: isAdmin },
  ].filter((t) => t.show), [canSchoolAssistant, canTeacher, isStudent, isParent, canContent, canOCR, canEarlyWarning, canAnalytics, isAdmin]);

  async function runAction(fn, msg) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await fn();
      if (msg) setNotice(msg);
      await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] || "").startsWith("ai-") });
    } catch (err) {
      setError(err.message || "Operation failed.");
    } finally {
      setBusy(false);
    }
  }

  const status = dashQuery.data?.status ?? {};
  const metrics = dashQuery.data?.metrics ?? {};
  const parentChildren = ctxQuery.data?.context?.parent?.children ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI Intelligence"
        context={`${status.provider === "openai" ? "OpenAI" : "Gemini"} (${status.model || "gemini-3.5-flash-lite"})`}
        description="Permission-scoped School, Teacher, Student, Parent, OCR, Early Warning, and Analytics assistants."
      />

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="AI Intelligence sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => { setTab(t.id); setError(""); setNotice(""); }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!status.providerConfigured && dashQuery.isSuccess && (
        <div className="rounded-xl border border-warning bg-warm p-3 text-xs">
          <strong>AI API Key Not Configured:</strong> Add <code>GEMINI_API_KEY</code> (or <code>OPENAI_API_KEY</code>) in <code>Backend/.env</code> and restart the backend server to generate live AI responses. Analytics, Early Warning scans, Conversation History, Usage, and Settings remain operational.
        </div>
      )}

      {error && <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">{notice}</p>}

      {/* 1. AI DASHBOARD */}
      {tab === "dashboard" && (
        dashQuery.isPending ? <DataState kind="loading">Loading AI dashboard…</DataState> : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">AI Status</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusPill tone={status.aiEnabled && status.providerConfigured ? "success" : "warning"}>
                    {!status.aiEnabled ? "Disabled by Admin" : status.providerConfigured ? "Configured" : "Key Missing"}
                  </StatusPill>
                </div>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Today / Monthly Requests</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{metrics.todayRequests ?? 0} / {metrics.monthlyRequests ?? 0}</p>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Est. Monthly Cost (USD)</p>
                <p className="mt-1 text-xl font-bold tabular-nums">${Number(metrics.estimatedMonthlyCostUsd ?? 0).toFixed(4)}</p>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Open Early Warnings</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{metrics.openWarnings ?? 0}</p>
              </div>
            </div>
            <Panel title="Quick Actions">
              <div className="flex flex-wrap gap-2 p-4">
                {tabs.filter((t) => t.id !== "dashboard").map((t) => (
                  <Button key={t.id} type="button" size="sm" variant="outline" onClick={() => setTab(t.id)}>
                    <Sparkles size={13} /> {t.label}
                  </Button>
                ))}
              </div>
            </Panel>
          </div>
        )
      )}

      {/* 2. SCHOOL ASSISTANT */}
      {tab === "school" && (
        <AIChatPanel
          token={token}
          assistantType="school"
          title="AI School Assistant"
          description="Ask natural-language questions backed by live MongoDB school records."
          suggestedQuestions={[
            "How many students are currently enrolled?",
            "Show total fee collection and pending dues this month.",
            "Compare this month's income and expenses.",
            "Show inventory items below minimum stock.",
          ]}
        />
      )}

      {/* 3. TEACHER ASSISTANT */}
      {tab === "teacher" && (
        <div className="space-y-4">
          <Panel title="AI Teacher Tools" description="Generate lesson plans, question papers, MCQs, worksheets, notes, homework drafts, rubrics, and class insights.">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleanedChapters = tChapters
                  .map((c) => {
                    const list = [...(c.topicList || [])];
                    const draft = (c.topicDraft || "").trim();
                    if (draft) {
                      for (const part of draft.split(",")) {
                        const clean = part.trim();
                        if (clean && !list.includes(clean)) list.push(clean);
                      }
                    }
                    return { chapter: c.chapter.trim(), topics: list.join(", ") };
                  })
                  .filter((c) => c.chapter || c.topics);
                const requiresChapter = ["lesson-plan", "question-paper", "mcq", "worksheet", "notes", "homework"].includes(teacherTool);
                if (requiresChapter && cleanedChapters.length === 0) {
                  setError("Enter at least one chapter or topic so the AI can generate specific material.");
                  return;
                }
                const payload = {
                  className: tClass,
                  subject: tSubject,
                  chapter: cleanedChapters[0]?.chapter || "",
                  topic: cleanedChapters[0]?.topics || "",
                  chapters: cleanedChapters,
                  language: tLang,
                  difficulty: tDiff,
                };
                if (["question-paper", "worksheet", "homework"].includes(teacherTool)) {
                  payload.totalMarks = Number(tMarks || 40);
                }
                if (["question-paper", "mcq", "worksheet", "homework"].includes(teacherTool)) {
                  payload.count = Number(tCount || 10);
                }
                runAction(async () => {
                  const res = await generateTeacherTool(token, teacherTool, payload);
                  setTeacherOutput(res?.message?.content || "");
                });
              }}
              className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <select value={teacherTool} onChange={(e) => setTeacherTool(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="lesson-plan">Lesson Plan Generator</option>
                <option value="question-paper">Question Paper Generator</option>
                <option value="mcq">MCQ Generator</option>
                <option value="worksheet">Worksheet Generator</option>
                <option value="notes">Notes Generator</option>
                <option value="homework">Homework Draft Generator</option>
                <option value="rubric">Rubric Generator</option>
                <option value="class-insights">Class Performance Insights</option>
              </select>
              <input placeholder="Class (e.g. Class 8)" value={tClass} onChange={(e) => setTClass(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <input placeholder="Subject (e.g. Science)" value={tSubject} onChange={(e) => setTSubject(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <div className="flex gap-2">
                <select value={tLang} onChange={(e) => setTLang(e.target.value)} className="h-9 flex-1 rounded-md border bg-background px-2 text-sm">
                  <option value="English">English</option><option value="Hindi">Hindi</option>
                </select>
                <select value={tDiff} onChange={(e) => setTDiff(e.target.value)} className="h-9 flex-1 rounded-md border bg-background px-2 text-sm">
                  <option value="Easy">Easy</option><option value="Medium">Medium</option><option value="Hard">Hard</option>
                </select>
              </div>
              {["question-paper", "worksheet", "homework"].includes(teacherTool) && (
                <input type="number" min="1" placeholder="Total Marks" value={tMarks} onChange={(e) => setTMarks(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              )}
              {["question-paper", "mcq", "worksheet", "homework"].includes(teacherTool) && (
                <input type="number" min="1" placeholder="Question Count" value={tCount} onChange={(e) => setTCount(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              )}
              {teacherTool !== "class-insights" && (
              <div className="space-y-3 sm:col-span-2 lg:col-span-4">
                {tChapters.map((entry, idx) => {
                  const addTopic = () => {
                    const raw = (entry.topicDraft || "").trim();
                    if (!raw) return;
                    const newTopics = raw.split(",").map((t) => t.trim()).filter(Boolean);
                    if (!newTopics.length) return;
                    setTChapters((prev) =>
                      prev.map((row, i) => {
                        if (i !== idx) return row;
                        const merged = [...(row.topicList || [])];
                        for (const nt of newTopics) {
                          if (!merged.includes(nt)) merged.push(nt);
                        }
                        return { ...row, topicList: merged, topicDraft: "" };
                      }),
                    );
                  };
                  return (
                    <div key={idx} className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                      <div className="flex items-center gap-2">
                        <input
                          placeholder={`Chapter ${idx + 1} (e.g. Force and Pressure)`}
                          value={entry.chapter}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTChapters((prev) => prev.map((row, i) => (i === idx ? { ...row, chapter: val } : row)));
                          }}
                          className="h-9 flex-1 rounded-md border bg-background px-2.5 text-sm font-medium"
                        />
                        {tChapters.length > 1 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-label={`Remove chapter ${idx + 1}`}
                            onClick={() => setTChapters((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={14} />
                          </Button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(entry.topicList || []).map((topicName, ti) => (
                          <span
                            key={ti}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-xs"
                          >
                            {topicName}
                            <button
                              type="button"
                              aria-label={`Remove topic ${topicName}`}
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() =>
                                setTChapters((prev) =>
                                  prev.map((row, i) => {
                                    if (i !== idx) return row;
                                    const next = (row.topicList || []).filter((_, j) => j !== ti);
                                    return { ...row, topicList: next };
                                  }),
                                )
                              }
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        <div className="flex min-w-52 flex-1 items-center gap-1.5">
                          <input
                            placeholder="Add topic & press Enter…"
                            value={entry.topicDraft || ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setTChapters((prev) => prev.map((row, i) => (i === idx ? { ...row, topicDraft: val } : row)));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addTopic();
                              }
                            }}
                            className="h-8 flex-1 rounded-md border bg-background px-2 text-xs"
                          />
                          <Button type="button" size="sm" variant="outline" onClick={addTopic}>
                            Add
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setTChapters((prev) => [...prev, { chapter: "", topicList: [], topicDraft: "" }])}
                >
                  + Add another chapter
                </Button>
              </div>
              )}
              <Button type="submit" disabled={busy} className="sm:col-span-2 lg:col-span-4"><Bot size={14} /> {busy ? "Generating…" : "Generate Material"}</Button>
            </form>
          </Panel>
          {teacherOutput && (
            <Panel
              title="Editable Preview"
              action={
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={teacherPreviewMode === "preview" ? "default" : "outline"}
                    onClick={() => setTeacherPreviewMode("preview")}
                  >
                    Preview
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={teacherPreviewMode === "edit" ? "default" : "outline"}
                    onClick={() => setTeacherPreviewMode("edit")}
                  >
                    <Pencil size={13} /> Edit Markdown
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(teacherOutput)}><Copy size={13} /> Copy</Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const html = teacherPreviewRef.current?.innerHTML;
                      if (html) {
                        downloadPdfFromHtml(`${teacherTool}`, html);
                      } else {
                        setTeacherPreviewMode("preview");
                        setTimeout(() => {
                          if (teacherPreviewRef.current?.innerHTML) {
                            downloadPdfFromHtml(`${teacherTool}`, teacherPreviewRef.current.innerHTML);
                          }
                        }, 100);
                      }
                    }}
                  >
                    <Download size={13} /> PDF
                  </Button>
                </div>
              }
            >
              {teacherPreviewMode === "preview" ? (
                <div className="p-4" ref={teacherPreviewRef}>
                  <MarkdownPreview content={teacherOutput} />
                </div>
              ) : (
                <textarea rows={14} value={teacherOutput} onChange={(e) => setTeacherOutput(e.target.value)} className="w-full p-4 font-mono text-sm leading-relaxed" />
              )}
            </Panel>
          )}
        </div>
      )}

      {/* 4. STUDENT LEARNING ASSISTANT */}
      {tab === "student" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl border bg-card p-3 text-xs">
            <span className="font-semibold">Explanation Language:</span>
            <select value={studentLang} onChange={(e) => setStudentLang(e.target.value)} className="h-8 rounded-md border bg-background px-2">
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
            </select>
          </div>
          <AIChatPanel
            token={token}
            assistantType="student"
            title="AI Study Tutor"
            description="Personal study assistant scoped to your own subjects and class."
            language={studentLang}
            suggestedQuestions={[
              "Explain photosynthesis in simple Hindi.",
              "Teach me fractions step by step.",
              "Give me 10 practice MCQs from Science.",
              "Help me prepare a study plan for exams.",
            ]}
          />
        </div>
      )}

      {/* 5. PARENT ASSISTANT */}
      {tab === "parent" && (
        <div className="space-y-3">
          {parentChildren.length > 0 && (
            <div className="flex items-center gap-2 rounded-xl border bg-card p-3 text-xs">
              <span className="font-semibold">Select Linked Child:</span>
              <select value={parentChildId || parentChildren[0]?.id || ""} onChange={(e) => setParentChildId(e.target.value)} className="h-8 rounded-md border bg-background px-2">
                {parentChildren.map((c) => <option key={c.id} value={c.id}>{c.fullName} ({c.admissionNumber})</option>)}
              </select>
            </div>
          )}
          <AIChatPanel
            token={token}
            assistantType="parent"
            title="AI Parent Assistant"
            description="Ask about your linked child's attendance, homework, exam marks, fees, and announcements."
            extraContext={{ studentId: parentChildId || parentChildren[0]?.id || null }}
            suggestedQuestions={[
              "What is my child's recent attendance?",
              "Are there any pending fees?",
              "Show recent homework and announcements.",
              "Summarize my child's latest exam marks.",
            ]}
          />
        </div>
      )}

      {/* 6. CONTENT GENERATOR */}
      {tab === "content" && (
        <div className="space-y-4">
          <Panel title="AI School Content Generator" description="Draft circulars, notices, and parent announcements (never sent automatically).">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(async () => {
                  const res = await generateAIContent(token, { contentType: cType, audience: cAudience, language: cLang, tone: cTone, details: cDetails });
                  setCDraft(res?.message?.content || "");
                });
              }}
              className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <select value={cType} onChange={(e) => setCType(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                {["School Circular", "Holiday Notice", "Examination Notice", "Parent Announcement", "Fee Reminder", "Admission Advertisement", "Event Announcement", "PTM Message"].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <input placeholder="Audience (e.g. Parents)" value={cAudience} onChange={(e) => setCAudience(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <select value={cLang} onChange={(e) => setCLang(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="English">English</option><option value="Hindi">Hindi</option><option value="Bilingual Hindi + English">Bilingual</option>
              </select>
              <select value={cTone} onChange={(e) => setCTone(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="Formal">Formal</option><option value="Warm">Warm</option><option value="Urgent">Urgent</option>
              </select>
              <input required placeholder="Key details, dates, timings…" value={cDetails} onChange={(e) => setCDetails(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm sm:col-span-2 lg:col-span-3" />
              <Button type="submit" disabled={busy}>Generate Draft</Button>
            </form>
          </Panel>
          {cDraft && (
            <Panel
              title="Editable Draft"
              action={
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={contentPreviewMode === "preview" ? "default" : "outline"}
                    onClick={() => setContentPreviewMode("preview")}
                  >
                    Preview
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={contentPreviewMode === "edit" ? "default" : "outline"}
                    onClick={() => setContentPreviewMode("edit")}
                  >
                    <Pencil size={13} /> Edit Markdown
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      runAction(async () => {
                        const res = await generateAIContent(token, {
                          contentType: cType,
                          audience: cAudience,
                          language: cLang,
                          tone: cTone,
                          details: cDetails,
                          currentDraft: cDraft,
                          enhanceWithAI: true,
                        });
                        setCDraft(res?.message?.content || cDraft);
                      })
                    }
                  >
                    <Sparkles size={13} /> Enhance with AI
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(cDraft)}><Copy size={13} /> Copy</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => downloadTextFile("school-content-draft.md", cDraft)}><Download size={13} /> MD</Button>
                </div>
              }
            >
              {contentPreviewMode === "preview" ? (
                <div className="p-4">
                  <MarkdownPreview content={cDraft} />
                </div>
              ) : (
                <textarea rows={12} value={cDraft} onChange={(e) => setCDraft(e.target.value)} className="w-full p-4 font-mono text-sm leading-relaxed" />
              )}
            </Panel>
          )}
        </div>
      )}

      {/* 7. DOCUMENT OCR */}
      {tab === "ocr" && (
        <div className="space-y-4">
          <Panel title="AI Document OCR" description="Upload a document privately (PDF/JPG/PNG) or paste text, extract structured fields, and review before confirming.">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(async () => {
                  let contentBase64 = "";
                  let fileName = "pasted-text.txt";
                  let mimeType = "image/png";
                  if (ocrFile) {
                    fileName = ocrFile.name;
                    mimeType = ocrFile.type || "image/png";
                    contentBase64 = await new Promise((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(String(reader.result || ""));
                      reader.onerror = () => reject(new Error("Failed to read file."));
                      reader.readAsDataURL(ocrFile);
                    });
                  }
                  await createOCRTask(token, { documentType: ocrDocType, fileName, mimeType, contentBase64, rawText: ocrRawText });
                  setOcrFile(null); setOcrRawText("");
                }, "OCR task processed.");
              }}
              className="grid gap-3 p-4 sm:grid-cols-2"
            >
              <select value={ocrDocType} onChange={(e) => setOcrDocType(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="admission_form">Student Admission Form</option>
                <option value="birth_certificate">Birth Certificate</option>
                <option value="transfer_certificate">Transfer Certificate</option>
                <option value="marksheet">Marksheet</option>
                <option value="expense_bill">Expense Bill / Invoice</option>
              </select>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setOcrFile(e.target.files?.[0] || null)} className="h-9 rounded-md border bg-background px-2 py-1 text-xs" />
              <textarea rows={3} placeholder="Optional extracted text or notes (for PDFs or quick test)" value={ocrRawText} onChange={(e) => setOcrRawText(e.target.value)} className="rounded-md border bg-background p-2 text-sm sm:col-span-2" />
              <Button type="submit" disabled={busy || (!ocrFile && !ocrRawText.trim())}><Upload size={14} /> Upload & Extract</Button>
            </form>
          </Panel>
          <Panel title="OCR Tasks & Human Review">
            <WorkspaceTable caption="OCR tasks" columns={[{ label: "File" }, { label: "Type" }, { label: "Confidence" }, { label: "Status" }, { label: "Actions" }]} empty="No OCR tasks yet.">
              {(ocrQuery.data?.tasks ?? []).map((t) => (
                <tr key={t.id}>
                  <td className="font-semibold">{t.fileName}</td>
                  <td className="text-xs">{t.documentType}</td>
                  <td className="text-xs">{t.confidence !== null ? `${Math.round(t.confidence * 100)}%` : "—"}</td>
                  <td><StatusPill tone={t.status === "confirmed" ? "success" : t.status === "failed" ? "error" : "warning"}>{t.status}</StatusPill></td>
                  <td className="flex flex-wrap gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => { setOcrEditId(t.id); setOcrEditJson(JSON.stringify(t.extractedData || {}, null, 2)); }}>Review</Button>
                    {t.status !== "confirmed" && t.status !== "failed" && (
                      <Button type="button" size="sm" onClick={() => runAction(() => confirmOCRTask(token, t.id, t.extractedData), "OCR data confirmed.")}><CheckCircle2 size={13} /> Confirm</Button>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
            {ocrEditId && (
              <div className="space-y-2 border-t p-4">
                <p className="text-xs font-semibold">Edit Extracted JSON Fields before Confirming</p>
                <textarea rows={6} value={ocrEditJson} onChange={(e) => setOcrEditJson(e.target.value)} className="w-full rounded-md border bg-background p-2 font-mono text-xs" />
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={() => runAction(async () => { await reviewOCRTask(token, ocrEditId, JSON.parse(ocrEditJson)); setOcrEditId(""); }, "OCR fields saved.")}>Save Review</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setOcrEditId("")}>Cancel</Button>
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* 8. EARLY WARNING SYSTEM */}
      {tab === "early-warning" && (
        <div className="space-y-4">
          <Panel
            title="AI Early Warning System"
            description="Scans verified MongoDB attendance and exam records for supportive human review (never takes automatic disciplinary action)."
            action={<Button type="button" size="sm" disabled={busy} onClick={() => runAction(() => scanEarlyWarnings(token), "Early warning scan completed.")}><RefreshCw size={13} /> Run Scan</Button>}
          >
            <WorkspaceTable caption="Early warnings" columns={[{ label: "Student" }, { label: "Indicator" }, { label: "Severity" }, { label: "Explanation" }, { label: "Status" }, { label: "Review" }]} empty="No alerts found. Click Run Scan to check student records.">
              {(ewQuery.data?.warnings ?? []).map((w) => (
                <tr key={w.id}>
                  <td><div className="font-semibold">{w.studentName}</div><div className="text-xs text-muted-foreground">{w.className}</div></td>
                  <td className="text-xs">{w.warningType.replace(/_/g, " ")}</td>
                  <td><StatusPill tone={w.severity === "high" ? "error" : "warning"}>{w.severity}</StatusPill></td>
                  <td className="max-w-xs text-xs">{w.explanation}</td>
                  <td><StatusPill tone={w.status === "resolved" ? "success" : "warning"}>{w.status}</StatusPill></td>
                  <td className="flex flex-wrap gap-1">
                    {w.status === "open" && (
                      <>
                        <Button type="button" size="sm" onClick={() => runAction(() => reviewEarlyWarning(token, w.id, { status: "resolved", reviewRemarks: "Reviewed with student" }), "Marked resolved.")}>Resolve</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => runAction(() => reviewEarlyWarning(token, w.id, { status: "dismissed", reviewRemarks: "Dismissed" }), "Dismissed.")}>Dismiss</Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* 9. ANALYTICS */}
      {tab === "analytics" && (
        analyticsQuery.isPending ? <DataState kind="loading">Calculating live analytics…</DataState> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(() => {
              const m = analyticsQuery.data?.metrics ?? {};
              return [
                { label: "Total / Active Students", value: `${m.totalStudents ?? 0} / ${m.activeEnrolments ?? 0}` },
                { label: "Monthly Fee Collection", value: formatInr(m.feeCollectionThisMonthInr) },
                { label: "Pending Fee Dues", value: formatInr(m.feePendingTotalInr) },
                { label: "Monthly Expenses", value: formatInr(m.expensesThisMonthInr) },
                { label: "Net Monthly Balance", value: formatInr(m.netMonthlyBalanceInr) },
                { label: "Today Attendance Rate", value: m.attendanceToday?.attendanceRatePct !== null && m.attendanceToday?.attendanceRatePct !== undefined ? `${m.attendanceToday.attendanceRatePct}%` : "—" },
                { label: "Pending / Enrolled Admissions", value: `${m.admissionsPending ?? 0} / ${m.admissionsEnrolledThisMonth ?? 0}` },
                { label: "Low Stock Items", value: m.lowStockItemsCount ?? 0 },
              ].map((c) => (
                <div key={c.label} className="rounded-xl border bg-card p-4">
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">{c.label}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{c.value}</p>
                </div>
              ));
            })()}
          </div>
        )
      )}

      {/* 10. CONVERSATION HISTORY */}
      {tab === "history" && (
        <Panel title="My AI Conversation History">
          <div className="border-b p-3">
            <input placeholder="Search conversations…" value={convSearch} onChange={(e) => setConvSearch(e.target.value)} className="h-9 w-full max-w-sm rounded-md border bg-background px-3 text-sm" />
          </div>
          <WorkspaceTable caption="Conversations" columns={[{ label: "Title" }, { label: "Assistant" }, { label: "Last Active" }, { label: "Actions" }]} empty="No conversations yet.">
            {(convQuery.data?.conversations ?? []).map((c) => (
              <tr key={c.id}>
                <td className="font-semibold">
                  {renameId === c.id ? (
                    <div className="flex gap-1.5">
                      <input value={renameText} onChange={(e) => setRenameText(e.target.value)} className="h-8 rounded border bg-background px-2 text-xs" />
                      <Button type="button" size="sm" onClick={() => runAction(async () => { await renameAIConversation(token, c.id, renameText); setRenameId(""); }, "Renamed.")}>Save</Button>
                    </div>
                  ) : c.title}
                </td>
                <td className="text-xs capitalize">{c.assistantType.replace("_", " ")}</td>
                <td className="text-xs">{c.lastMessageAt ? new Date(c.lastMessageAt).toLocaleString() : "—"}</td>
                <td className="flex gap-1.5">
                  <Button type="button" size="sm" variant="outline" onClick={() => { setRenameId(c.id); setRenameText(c.title); }}><Pencil size={13} /></Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => runAction(() => deleteAIConversation(token, c.id), "Conversation deleted.")}><Trash2 size={13} /></Button>
                </td>
              </tr>
            ))}
          </WorkspaceTable>
        </Panel>
      )}

      {/* 11. USAGE & COST */}
      {tab === "usage" && (
        usageQuery.isPending ? <DataState kind="loading">Loading usage…</DataState> : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Total Requests", value: usageQuery.data?.summary?.totalRequests ?? 0 },
                { label: "Success / Failed", value: `${usageQuery.data?.summary?.successCount ?? 0} / ${usageQuery.data?.summary?.failedCount ?? 0}` },
                { label: "Total Tokens", value: (usageQuery.data?.summary?.totalTokens ?? 0).toLocaleString() },
                { label: "Estimated Cost (USD)", value: `$${Number(usageQuery.data?.summary?.estimatedCostUsd ?? 0).toFixed(4)}` },
              ].map((c) => (
                <div key={c.label} className="rounded-xl border bg-card p-4">
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">{c.label}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{c.value}</p>
                </div>
              ))}
            </div>
            <Panel title="Recent AI Usage Logs">
              <WorkspaceTable caption="Usage logs" columns={[{ label: "Time" }, { label: "Assistant" }, { label: "Model" }, { label: "Tokens" }, { label: "Status" }]} empty="No usage logged yet.">
                {(usageQuery.data?.logs ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="text-xs">{new Date(l.createdAt).toLocaleString()}</td>
                    <td className="text-xs capitalize">{l.assistantType}</td>
                    <td className="text-xs">{l.model || "—"}</td>
                    <td className="text-xs tabular-nums">{l.totalTokens}</td>
                    <td><StatusPill tone={l.status === "success" ? "success" : "error"}>{l.status} {l.errorCode || ""}</StatusPill></td>
                  </tr>
                ))}
              </WorkspaceTable>
            </Panel>
          </div>
        )
      )}

      {/* 12. AI SETTINGS */}
      {tab === "settings" && (
        settingsQuery.isPending ? <DataState kind="loading">Loading AI settings…</DataState> : (
          <Panel title="AI Settings (Admin)" description="API keys are managed only in Backend/.env and never stored in MongoDB.">
            <div className="space-y-3 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span>AI Enabled for School</span>
                <Button
                  type="button"
                  size="sm"
                  variant={settingsQuery.data?.settings?.aiEnabled ? "default" : "outline"}
                  onClick={() => runAction(() => updateAISettings(token, { aiEnabled: !settingsQuery.data?.settings?.aiEnabled }), "AI setting updated.")}
                >
                  {settingsQuery.data?.settings?.aiEnabled ? "Enabled (Click to Disable)" : "Disabled (Click to Enable)"}
                </Button>
              </div>
              <div className="flex items-center justify-between">
                <span>Monthly Request Limit</span>
                <strong>{settingsQuery.data?.settings?.monthlyRequestLimit ?? 1000}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Per-User Daily Limit</span>
                <strong>{settingsQuery.data?.settings?.perUserDailyLimit ?? 50}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Retention Days</span>
                <strong>{settingsQuery.data?.settings?.retentionDays ?? 90} days</strong>
              </div>
            </div>
          </Panel>
        )
      )}
    </div>
  );
}
