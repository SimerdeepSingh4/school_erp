import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  DollarSign,
  Download,
  FileScan,
  FileText,
  GraduationCap,
  MessageSquare,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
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
  saveAIProviderBillingReport,
  scanEarlyWarnings,
  updateAISettings,
} from "@/api/ai.api.js";
import { AIChatPanel } from "@/components/ai/AIChatPanel.jsx";
import { MarkdownPreview } from "@/components/ai/MarkdownPreview.jsx";
import { buildPdfDocumentHtml, openAndPrintPdf } from "@/lib/pdfPrint.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

function AiRobotIllustration({ className = "h-28 w-28" }) {
  return (
    <svg viewBox="0 0 160 140" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="botBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#DCE6FF" />
        </linearGradient>
        <linearGradient id="botScreen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1B1948" />
          <stop offset="100%" stopColor="#0E1230" />
        </linearGradient>
      </defs>
      {/* Antenna */}
      <line x1="80" y1="16" x2="80" y2="32" stroke="#6D44C5" strokeWidth="4" strokeLinecap="round" />
      <circle cx="80" cy="14" r="6" fill="#7C5DFA" />
      {/* Ears */}
      <rect x="28" y="54" width="12" height="24" rx="6" fill="#6D44C5" />
      <rect x="120" y="54" width="12" height="24" rx="6" fill="#6D44C5" />
      {/* Head */}
      <rect x="38" y="30" width="84" height="68" rx="28" fill="url(#botBody)" stroke="#C7D2FE" strokeWidth="2.5" />
      {/* Visor screen */}
      <rect x="50" y="46" width="60" height="36" rx="14" fill="url(#botScreen)" />
      {/* Eyes */}
      <path d="M62 64 Q67 57 72 64" fill="none" stroke="#38BDF8" strokeWidth="4" strokeLinecap="round" />
      <path d="M88 64 Q93 57 98 64" fill="none" stroke="#38BDF8" strokeWidth="4" strokeLinecap="round" />
      {/* Smile */}
      <path d="M73 72 Q80 78 87 72" fill="none" stroke="#7DD3FC" strokeWidth="2.5" strokeLinecap="round" />
      {/* Body */}
      <rect x="48" y="102" width="64" height="34" rx="17" fill="url(#botBody)" stroke="#C7D2FE" strokeWidth="2.5" />
      <circle cx="80" cy="119" r="7" fill="#7C5DFA" opacity="0.85" />
      {/* Wave hand */}
      <circle cx="28" cy="108" r="10" fill="url(#botBody)" stroke="#C7D2FE" strokeWidth="2" />
      <circle cx="132" cy="112" r="9" fill="url(#botBody)" stroke="#C7D2FE" strokeWidth="2" />
    </svg>
  );
}

function formatLogDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatFeatureLabel(value) {
  return String(value || "assistant")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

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
  const safeTitle = String(title || "AI Document").replace(/[<>&"]/g, "");
  const html = buildPdfDocumentHtml({
    title: safeTitle,
    subtitle: "AI Intelligence Generated Document",
    bodyHtml,
    footerNote: "Generated via School ERP · AI Intelligence",
  });
  openAndPrintPdf(html, safeTitle);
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
  const [quickPrompt, setQuickPrompt] = useState("");
  const [pendingPrompt, setPendingPrompt] = useState("");
  const spendCapInputRef = useRef(null);
  const tokenCapInputRef = useRef(null);
  const billingProviderRef = useRef(null);
  const billingCostRef = useRef(null);
  const billingReferenceRef = useRef(null);
  const [billingMonth, setBillingMonth] = useState(() => new Date().toISOString().slice(0, 7));

  // Queries
  const dashQuery = useQuery({ queryKey: ["ai-dash", token], enabled: Boolean(token), queryFn: ({ signal }) => fetchAIDashboard(token, signal) });
  const ctxQuery = useQuery({ queryKey: ["ai-ctx", token, parentChildId], enabled: Boolean(token), queryFn: ({ signal }) => fetchAIContext(token, parentChildId, signal) });
  const analyticsQuery = useQuery({ queryKey: ["ai-analytics", token], enabled: Boolean(token && canAnalytics && tab === "analytics"), queryFn: ({ signal }) => fetchAIAnalytics(token, "", signal) });
  const ewQuery = useQuery({ queryKey: ["ai-ew", token], enabled: Boolean(token && canEarlyWarning && tab === "early-warning"), queryFn: ({ signal }) => fetchEarlyWarnings(token, {}, signal) });
  const ocrQuery = useQuery({ queryKey: ["ai-ocr", token], enabled: Boolean(token && canOCR && tab === "ocr"), queryFn: ({ signal }) => fetchOCRTasks(token, signal) });
  const convQuery = useQuery({ queryKey: ["ai-history", token, convSearch], enabled: Boolean(token && tab === "history"), queryFn: ({ signal }) => fetchAIConversations(token, { q: convSearch }, signal) });
  const usageQuery = useQuery({ queryKey: ["ai-usage", token, billingMonth], enabled: Boolean(token && isAdmin && tab === "usage"), queryFn: ({ signal }) => fetchAIUsage(token, { monthKey: billingMonth }, signal) });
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
  const recentLogs = dashQuery.data?.recentLogs ?? [];
  const parentChildren = ctxQuery.data?.context?.parent?.children ?? [];
  const primaryAssistantTab = canSchoolAssistant ? "school" : canTeacher ? "teacher" : isStudent ? "student" : isParent ? "parent" : "history";

  const quickActionMeta = {
    school: { title: "School Assistant", desc: "Get help with school tasks", icon: GraduationCap, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#069494] hover:bg-[#FFF8DB]", iconBg: "bg-[#069494] text-white" },
    teacher: { title: "Teacher Assistant", desc: "Support for teachers", icon: Sparkles, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#FCE883] hover:bg-[#FFF8DB]", iconBg: "bg-[#FCE883] text-[#142020]" },
    content: { title: "Content Generator", desc: "Create educational content", icon: FileText, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#B8860B] hover:bg-[#FFF8DB]", iconBg: "bg-[#B8860B] text-white" },
    ocr: { title: "Document OCR", desc: "Extract text from files", icon: FileScan, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#FFC0CB] hover:bg-[#FFF8DB]", iconBg: "bg-[#FFC0CB] text-[#142020]" },
    "early-warning": { title: "Early Warning", desc: "Detect issues early", icon: AlertTriangle, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#B8860B] hover:bg-[#FFF8DB]", iconBg: "bg-[#B8860B] text-white" },
    analytics: { title: "Analytics & Insights", desc: "Get smart insights", icon: BarChart3, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#069494] hover:bg-[#FFF8DB]", iconBg: "bg-[#069494] text-white" },
    history: { title: "Conversation History", desc: "View past chats", icon: MessageSquare, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#FCE883] hover:bg-[#FFF8DB]", iconBg: "bg-[#FCE883] text-[#142020]" },
    student: { title: "Student Learning", desc: "Ask study questions", icon: GraduationCap, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#069494] hover:bg-[#FFF8DB]", iconBg: "bg-[#069494] text-white" },
    parent: { title: "Parent Assistant", desc: "Child progress help", icon: Bot, bg: "bg-white border-[#d5e0e0] border-t-3 border-t-[#FCE883] hover:bg-[#FFF8DB]", iconBg: "bg-[#FCE883] text-[#142020]" },
  };
  const dashboardQuickTabs = tabs.filter((t) => quickActionMeta[t.id]).slice(0, 7);

  function handleQuickAsk(e) {
    e.preventDefault();
    const q = quickPrompt.trim();
    if (!q) {
      setTab(primaryAssistantTab);
      return;
    }
    setPendingPrompt(q);
    setQuickPrompt("");
    setTab(primaryAssistantTab);
  }

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border-b-4 border-[#FCE883] bg-[#069494] px-6 py-5 text-white shadow-xs">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-[#FCE883] text-[#142020] shadow-xs">
              <Cpu size={32} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  AI Intelligence
                </h1>
              </div>
              <p className="mt-1 text-sm font-medium text-white/85">
                Leverage the power of AI for smarter school management
              </p>
            </div>
          </div>
          <div className="hidden items-center gap-3 sm:flex">
            <AiRobotIllustration className="-my-4 h-28 w-32 drop-shadow-sm" />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#d5e0e0] bg-white p-2 shadow-2xs" role="tablist" aria-label="AI Intelligence sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => { setTab(t.id); setError(""); setNotice(""); }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
              tab === t.id
                ? "bg-[#069494] text-white shadow-xs"
                : "text-[#142020] hover:bg-[#FCE883]/45 hover:text-[#142020]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!status.providerConfigured && dashQuery.isSuccess && (
        <div className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]">
          Response generation is unavailable right now. Please contact your administrator.
        </div>
      )}

      {error && <p role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm font-semibold text-[#B91C1C]">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-sm font-semibold text-[#166534]">{notice}</p>}

      {/* 1. AI DASHBOARD */}
      {tab === "dashboard" && (
        dashQuery.isPending ? <DataState kind="loading">Loading AI dashboard…</DataState> : (
          <div className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => setTab(isAdmin ? "settings" : primaryAssistantTab)}
                className="group flex items-center justify-between gap-3 rounded-2xl bg-[#069494] p-4 text-left text-white shadow-xs transition-all hover:-translate-y-0.5 hover:brightness-105"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/20 text-white">
                    <BarChart3 size={22} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white/85">Assistant Status</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-base font-extrabold text-white">
                      <span className={`size-2 rounded-full ${status.aiEnabled && status.providerConfigured ? "bg-[#FCE883]" : "bg-white/60"}`} />
                      <span>
                        {!status.aiEnabled ? "Disabled" : status.providerConfigured ? "Available" : "Unavailable"}
                      </span>
                    </p>
                  </div>
                </div>
                <ArrowRight size={16} className="shrink-0 text-[#FCE883] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setTab(isAdmin ? "usage" : "history")}
                className="group flex items-center justify-between gap-3 rounded-2xl bg-[#FCE883] p-4 text-left text-[#142020] shadow-xs transition-all hover:-translate-y-0.5 hover:brightness-105"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/75 text-[#142020]">
                    <Calendar size={22} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#142020]/80">Today / Monthly Requests</p>
                    <p className="mt-0.5 text-xl font-extrabold tabular-nums text-[#142020]">
                      {metrics.todayRequests ?? 0} / {metrics.monthlyRequests ?? 0}
                    </p>
                  </div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-[#142020] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setTab(isAdmin ? "usage" : "analytics")}
                className="group flex items-center justify-between gap-3 rounded-2xl bg-[#B8860B] p-4 text-left text-white shadow-xs transition-all hover:-translate-y-0.5 hover:brightness-105"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/20 text-white">
                    <DollarSign size={22} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white/85">Est. Monthly Cost (USD)</p>
                    <p className="mt-0.5 text-xl font-extrabold tabular-nums text-white">
                      ${Number(metrics.estimatedMonthlyCostUsd ?? 0).toFixed(4)}
                    </p>
                  </div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-[#FCE883] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setTab(canEarlyWarning ? "early-warning" : "history")}
                className="group flex items-center justify-between gap-3 rounded-2xl bg-[#FFC0CB] p-4 text-left text-[#142020] shadow-xs transition-all hover:-translate-y-0.5 hover:brightness-105"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/20 text-white">
                    <AlertTriangle size={22} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white/85">Open Early Warnings</p>
                    <p className="mt-0.5 text-xl font-extrabold tabular-nums text-white">
                      {metrics.openWarnings ?? 0}
                    </p>
                  </div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-[#FCE883] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
            </div>

            <section className="rounded-2xl border border-[#E2DAFA] bg-white p-5 shadow-[0_2px_10px_rgba(109,68,197,0.06)]">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-[#F3F0FF] text-[#6D44C5]">
                    <Zap size={16} className="fill-[#6D44C5]" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-[#17163B]">Quick Actions</h2>
                    <p className="text-xs text-[#64748B]">Access AI features instantly</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTab(primaryAssistantTab)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#6D44C5] hover:underline"
                >
                  View All <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {dashboardQuickTabs.map((t) => {
                  const meta = quickActionMeta[t.id];
                  const Icon = meta.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`flex flex-col items-center rounded-2xl border p-3.5 text-center shadow-2xs transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm ${meta.bg}`}
                    >
                      <span className={`grid size-11 place-items-center rounded-2xl ${meta.iconBg}`}>
                        <Icon size={20} aria-hidden="true" />
                      </span>
                      <span className="mt-2.5 text-xs font-extrabold leading-tight text-[#17163B]">
                        {meta.title}
                      </span>
                      <span className="mt-0.5 text-[11px] leading-tight text-[#64748B]">
                        {meta.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(280px,1fr)]">
              <section className="overflow-hidden rounded-2xl border border-[#E2DAFA] bg-white shadow-[0_2px_10px_rgba(109,68,197,0.06)]">
                <div className="flex items-start gap-2.5 border-b border-[#F1ECFE] px-5 py-4">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-[#EDE9FE] text-[#6D44C5]">
                    <Clock size={16} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-[#17163B]">Recent Activity</h2>
                    <p className="text-xs text-[#64748B]">Latest AI interactions and system activity</p>
                  </div>
                </div>
                {recentLogs.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b-2 border-[#FCE883] bg-[#069494] text-white">
                          <th className="px-5 py-2.5 font-bold">Date & Time</th>
                          <th className="px-4 py-2.5 font-bold">Feature</th>
                          <th className="px-4 py-2.5 font-bold">Action</th>
                          <th className="px-5 py-2.5 text-right font-bold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {recentLogs.slice(0, 6).map((log) => {
                          const ok = log.status === "success";
                          return (
                            <tr key={log._id} className="hover:bg-[#FAF8FF]">
                              <td className="whitespace-nowrap px-5 py-3 text-[#475569] tabular-nums">
                                {formatLogDate(log.createdAt)}
                              </td>
                              <td className="px-4 py-3 font-semibold text-[#17163B]">
                                {formatFeatureLabel(log.feature || log.assistantType)}
                              </td>
                              <td className="px-4 py-3 text-[#475569]">
                                {ok ? "Response" : "Request"}
                                {log.totalTokens ? ` · ${log.totalTokens} tokens` : ""}
                              </td>
                              <td className="px-5 py-3 text-right">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                    ok
                                      ? "bg-[#E6F9EE] text-[#15803D]"
                                      : log.status === "error" || log.status === "failed"
                                        ? "bg-[#FEF2F2] text-[#B91C1C]"
                                        : "bg-[#EDE9FE] text-[#5B37B7]"
                                  }`}
                                >
                                  <span className={`size-1.5 rounded-full ${ok ? "bg-[#16A34A]" : log.status === "error" || log.status === "failed" ? "bg-[#DC2626]" : "bg-[#6D44C5]"}`} />
                                  {formatFeatureLabel(log.status || "info")}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-6 text-center text-sm text-[#64748B]">
                    No recent AI activity yet. Ask the AI Assistant on the right to get started.
                  </div>
                )}
              </section>

              <section className="flex flex-col justify-between overflow-hidden rounded-2xl border-t-4 border-[#FCE883] bg-[#069494] p-5 text-white shadow-xs">
                <div className="text-center">
                  <div className="inline-flex items-center gap-1.5 text-base font-extrabold text-white">
                    <Sparkles size={16} className="text-[#FCE883]" aria-hidden="true" />
                    AI Assistant
                  </div>
                  <p className="mt-1 text-xs text-white/85">
                    Ask anything about your school or get instant help!
                  </p>
                </div>

                <div className="my-5 flex items-center gap-3">
                  <div className="shrink-0">
                    <AiRobotIllustration className="h-20 w-20 drop-shadow-sm" />
                  </div>
                  <div className="rounded-2xl rounded-bl-sm bg-white px-4 py-2.5 text-xs font-bold text-[#142020] shadow-xs">
                    How can I help you today?
                  </div>
                </div>

                <form onSubmit={handleQuickAsk} className="flex items-center gap-2 rounded-2xl bg-white p-1.5 shadow-xs">
                  <input
                    type="text"
                    value={quickPrompt}
                    onChange={(e) => setQuickPrompt(e.target.value)}
                    placeholder="Type your question..."
                    className="h-9 min-w-0 flex-1 bg-transparent px-3 text-xs font-medium text-[#142020] placeholder:text-[#6b7f7f] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Ask AI Assistant"
                    className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#B8860B] text-white transition-colors hover:bg-[#FFC0CB]"
                  >
                    <Send size={15} aria-hidden="true" />
                  </button>
                </form>
              </section>
            </div>
          </div>
        )
      )}

      {/* 2. SCHOOL ASSISTANT */}
      {tab === "school" && (
        <AIChatPanel
          key={`school-${pendingPrompt ? "p" : "d"}`}
          token={token}
          assistantType="school"
          title="AI School Assistant"
          description="Ask natural-language questions backed by live MongoDB school records."
          initialPrompt={pendingPrompt}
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
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              {[
                { label: "Total Requests", value: usageQuery.data?.summary?.totalRequests ?? 0 },
                { label: "Success / Failed", value: `${usageQuery.data?.summary?.successCount ?? 0} / ${usageQuery.data?.summary?.failedCount ?? 0}` },
                { label: "Total Tokens", value: (usageQuery.data?.summary?.totalTokens ?? 0).toLocaleString() },
                { label: "Cached Input Tokens", value: (usageQuery.data?.summary?.cachedInputTokens ?? 0).toLocaleString() },
                { label: "Estimated Cost (USD)", value: `$${Number(usageQuery.data?.summary?.estimatedCostUsd ?? 0).toFixed(4)}` },
                { label: "Unpriced Requests", value: usageQuery.data?.summary?.unpricedRequests ?? 0 },
              ].map((c) => (
                <div key={c.label} className="rounded-xl border bg-card p-4">
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">{c.label}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{c.value}</p>
                </div>
              ))}
            </div>
            {usageQuery.data?.monthlySpend?.capUsd !== null && usageQuery.data?.monthlySpend?.capUsd !== undefined && (
              <div className={`rounded-xl border p-4 text-sm ${usageQuery.data.monthlySpend.alert ? "border-amber-300 bg-amber-50 text-amber-950" : "bg-card"}`}>
                <strong>Monthly AI spend cap</strong>
                <p className="mt-1">${Number(usageQuery.data.monthlySpend.spentUsd || 0).toFixed(4)} spent, ${Number(usageQuery.data.monthlySpend.reservedUsd || 0).toFixed(4)} reserved of ${Number(usageQuery.data.monthlySpend.capUsd).toFixed(2)} ({usageQuery.data.monthlySpend.percentUsed || 0}%).</p>
                {usageQuery.data.monthlySpend.alert && <p className="mt-1 font-medium">Usage has reached 80% of the cap.</p>}
              </div>
            )}
            <Panel title="Spend by AI feature">
              <WorkspaceTable caption="AI spend by feature" columns={[{ label: "Feature" }, { label: "Requests" }, { label: "Input tokens" }, { label: "Cached input" }, { label: "Output tokens" }, { label: "Estimated cost (USD)" }, { label: "Unpriced" }]} empty="No feature usage logged yet.">
                {(usageQuery.data?.byAssistant ?? []).map((item) => (
                  <tr key={item.assistantType}>
                    <td className="text-xs capitalize">{item.assistantType.replaceAll("_", " ")}</td>
                    <td className="text-xs tabular-nums">{item.count}</td>
                    <td className="text-xs tabular-nums">{Number(item.inputTokens || 0).toLocaleString()}</td>
                    <td className="text-xs tabular-nums">{Number(item.cachedInputTokens || 0).toLocaleString()}</td>
                    <td className="text-xs tabular-nums">{Number(item.outputTokens || 0).toLocaleString()}</td>
                    <td className="text-xs tabular-nums">${Number(item.estimatedCostUsd || 0).toFixed(4)}</td>
                    <td className="text-xs tabular-nums">{item.unpricedRequests || 0}</td>
                  </tr>
                ))}
              </WorkspaceTable>
            </Panel>
            <Panel title="Provider billing reconciliation" description="Enter the billed USD total from the provider report to compare it with logged estimates for the selected month.">
              <div className="space-y-3 p-4">
                <label className="flex max-w-xs flex-col gap-1 text-xs font-medium">
                  Report month
                  <input type="month" value={billingMonth} onChange={(event) => setBillingMonth(event.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <WorkspaceTable caption="Provider estimated and billed AI cost" columns={[{ label: "Provider" }, { label: "Estimated USD" }, { label: "Unpriced calls" }, { label: "Reported USD" }, { label: "Variance USD" }, { label: "Report reference" }]} empty="No provider costs for this month.">
                  {(usageQuery.data?.billingComparison ?? []).map((item) => (
                    <tr key={item.provider}>
                      <td className="text-xs capitalize">{item.provider}</td>
                      <td className="text-xs tabular-nums">${Number(item.estimatedCostUsd || 0).toFixed(4)}</td>
                      <td className="text-xs tabular-nums">{item.unpricedRequests}</td>
                      <td className="text-xs tabular-nums">{item.reportedCostUsd === null ? "Not entered" : `$${Number(item.reportedCostUsd).toFixed(4)}`}</td>
                      <td className="text-xs tabular-nums">{item.varianceUsd === null ? "—" : `${item.varianceUsd >= 0 ? "+" : "−"}$${Math.abs(Number(item.varianceUsd)).toFixed(4)}`}</td>
                      <td className="text-xs">{item.reportReference || "—"}</td>
                    </tr>
                  ))}
                </WorkspaceTable>
                <form
                  className="flex flex-wrap items-end gap-2 border-t pt-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const reportedCostUsd = Number(billingCostRef.current?.value);
                    runAction(() => saveAIProviderBillingReport(token, {
                      provider: billingProviderRef.current?.value,
                      monthKey: billingMonth,
                      reportedCostUsd,
                      reportReference: billingReferenceRef.current?.value || "",
                    }), "Provider billing report saved.");
                  }}
                >
                  <label className="flex flex-col gap-1 text-xs font-medium">Provider<select ref={billingProviderRef} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="gemini">Gemini</option><option value="openai">OpenAI</option></select></label>
                  <label className="flex flex-col gap-1 text-xs font-medium">Billed USD<input ref={billingCostRef} required type="number" min="0" max="1000000" step="0.0001" className="h-9 w-32 rounded-md border bg-background px-3 text-sm" /></label>
                  <label className="flex flex-col gap-1 text-xs font-medium">Invoice or report reference<input ref={billingReferenceRef} maxLength={160} className="h-9 w-56 rounded-md border bg-background px-3 text-sm" /></label>
                  <Button type="submit" size="sm" variant="outline">Save billed total</Button>
                </form>
              </div>
            </Panel>
            <Panel title="Recent AI Usage Logs">
              <WorkspaceTable caption="Usage logs" columns={[{ label: "Time" }, { label: "Assistant" }, { label: "Tokens" }, { label: "Cost" }, { label: "Status" }]} empty="No usage logged yet.">
                {(usageQuery.data?.logs ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="text-xs">{new Date(l.createdAt).toLocaleString()}</td>
                    <td className="text-xs capitalize">{l.assistantType}</td>
                    <td className="text-xs tabular-nums">{l.totalTokens}</td>
                    <td className="text-xs tabular-nums">{l.pricingStatus === "unpriced" ? "Unpriced" : l.pricingStatus === "not_billable" ? "$0" : `$${Number(l.estimatedCost || 0).toFixed(4)}`}</td>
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label htmlFor="ai-monthly-spend-cap">Monthly Spend Cap (USD)</label>
                <div className="flex items-center gap-2">
                  <input
                    id="ai-monthly-spend-cap"
                    ref={spendCapInputRef}
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    defaultValue={settingsQuery.data?.settings?.monthlySpendCapUsd ?? ""}
                    placeholder="No cap"
                    className="h-9 w-32 rounded-md border bg-background px-3"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const value = spendCapInputRef.current?.value ?? "";
                      runAction(() => updateAISettings(token, { monthlySpendCapUsd: value === "" ? null : Number(value) }), "Monthly AI spend cap updated.");
                    }}
                  >Save</Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Paid requests reserve an estimated cost before they start. Leave blank to disable the cap; usage alerts appear at 80%.</p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label htmlFor="ai-max-tokens">Maximum tokens per request</label>
                <div className="flex items-center gap-2">
                  <input
                    id="ai-max-tokens"
                    ref={tokenCapInputRef}
                    type="number"
                    min="100"
                    max="8000"
                    step="100"
                    defaultValue={settingsQuery.data?.settings?.maxTokensPerRequest ?? 1500}
                    className="h-9 w-32 rounded-md border bg-background px-3"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const value = Number(tokenCapInputRef.current?.value);
                      runAction(() => updateAISettings(token, { maxTokensPerRequest: value }), "Maximum tokens per request updated.");
                    }}
                  >Save</Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Short chats use smaller defaults. Lesson plans and papers can use larger defaults, always capped by this school setting.</p>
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
