import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ClipboardList, LayoutTemplate, Plus, Printer } from "lucide-react";
import { generateSchemeExams, getExams, getPresets, getSheets, getStaffSheets } from "@/api/exams.api.js";
import { toggleAdminResultWindow } from "@/api/assessment.api.js";
import { Button } from "@/components/ui/button.jsx";
import { Panel, DataState, StatusPill } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { ClassDateSheetArticle, DateSheet, ExamPrint, PaperList } from "./DateSheet.jsx";
import { SeatingPlan, SeatingPrint } from "./SeatingPlan.jsx";
import { ExamForm, SchemeForm } from "./ExamForm.jsx";
import { TwoTerms } from "./TwoTerms.jsx";
import { percent, monthName } from "./termPatterns.js";
import "./exams.css";

function AllClassSheets({ token, session, embedded = false }) {
  const [pickedSessionId, setPickedSessionId] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("all");
  const [seatingExamId, setSeatingExamId] = useState("");
  const activeSessionId = pickedSessionId || session?.id || "";

  const query = useQuery({
    queryKey: ["staff-sheets", token, activeSessionId],
    gcTime: 0,
    queryFn: ({ signal }) => getStaffSheets(token, activeSessionId, signal),
  });

  if (seatingExamId) {
    return <SeatingPrint token={token} examId={seatingExamId} back={() => setSeatingExamId("")} />;
  }

  const sessions = query.data?.sessions ?? [];
  const exams = query.data?.exams ?? [];
  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0];
  const classPages = activeExam?.classes ?? [];
  const visibleClassPages =
    selectedClassId === "all"
      ? classPages
      : classPages.filter((c) => c.classId === selectedClassId);

  function handlePrint() {
    if (!activeExam || !visibleClassPages.length) return;
    const previousTitle = globalThis.document.title;
    const suffix =
      selectedClassId === "all"
        ? "All_Classes_DateSheet"
        : `${(visibleClassPages[0]?.className || "Class").replace(/\s+/g, "_")}_DateSheet`;
    globalThis.document.title = `${(activeExam.name || "Exam").replace(/\s+/g, "_")}_${suffix}`;
    window.print();
    setTimeout(() => {
      globalThis.document.title = previousTitle;
    }, 500);
  }

  return (
    <div className="space-y-4">
      {!embedded && (
        <PageHeader
          title="Exam date sheets"
          context={query.data?.school || query.data?.session?.name}
          actions={
            visibleClassPages.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {activeExam?.seatingPublished && (
                  <Button variant="outline" onClick={() => setSeatingExamId(activeExam.id)}>
                    <Printer size={15} /> Seating plan PDF
                  </Button>
                )}
                <Button onClick={handlePrint}>
                  <Printer size={15} /> {selectedClassId === "all" ? "Download all classes PDF" : "Print / Save PDF"}
                </Button>
              </div>
            )
          }
        />
      )}

      {(sessions.length > 1 || exams.length > 1 || classPages.length > 1 || (embedded && visibleClassPages.length > 0)) && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
          {sessions.length > 1 && (
            <label className="grid gap-1 text-xs font-semibold">
              Academic session
              <select
                value={query.data?.session?.id || activeSessionId}
                onChange={(e) => {
                  setPickedSessionId(e.target.value);
                  setSelectedExamId("");
                  setSelectedClassId("all");
                }}
                className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {exams.length > 1 && (
            <label className="grid gap-1 text-xs font-semibold">
              Exam
              <select
                value={activeExam?.id || ""}
                onChange={(e) => {
                  setSelectedExamId(e.target.value);
                  setSelectedClassId("all");
                }}
                className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
              >
                {exams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {classPages.length > 1 && (
            <label className="grid gap-1 text-xs font-semibold">
              Class
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
              >
                <option value="all">All classes (1 class per page · {classPages.length} pages)</option>
                {classPages.map((cls) => (
                  <option key={cls.classId} value={cls.classId}>
                    {cls.className}
                  </option>
                ))}
              </select>
            </label>
          )}

          {embedded && visibleClassPages.length > 0 && (
            <div className="ml-auto flex flex-wrap gap-2">
              {activeExam?.seatingPublished && (
                <Button variant="outline" onClick={() => setSeatingExamId(activeExam.id)}>
                  <Printer size={15} /> Seating plan PDF
                </Button>
              )}
              <Button onClick={handlePrint}>
                <Printer size={15} /> {selectedClassId === "all" ? "Download all classes PDF" : "Print / Save PDF"}
              </Button>
            </div>
          )}
        </div>
      )}

      {query.isError ? (
        <DataState kind="error" onRetry={query.refetch}>
          Could not load published date sheets.
        </DataState>
      ) : query.isPending ? (
        <DataState kind="loading">Loading date sheets…</DataState>
      ) : !activeExam || !visibleClassPages.length ? (
        <DataState>No published date sheets yet for this session.</DataState>
      ) : (
        <div className="exam-print space-y-6">
          {visibleClassPages.map((clsPage) => (
            <ClassDateSheetArticle
              key={clsPage.classId}
              school={query.data?.school}
              examTitle={activeExam.name}
              className={clsPage.className}
              sessionName={query.data?.session?.name}
              rows={clsPage.rows}
              notice={activeExam.notice}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Published({ token, role, session }) {
  const [view, setView] = useState("mine");
  const isTeacher = role === "teacher";
  const query = useQuery({ queryKey: ["sheets", token, role, session?.id], gcTime: 0,
    enabled: !isTeacher || view === "mine",
    queryFn: ({ signal }) => getSheets(token, role, session?.id, signal) });
  return <div className="space-y-4">
    <PageHeader title="Exam date sheets" context={query.data?.school} actions={(!isTeacher || view === "mine") && query.data?.exams.length > 0 &&
      <Button variant="outline" onClick={() => window.print()}><Printer /> Print / Save PDF</Button>} />
    {isTeacher && (
      <nav aria-label="Date sheet views" className="flex flex-wrap gap-2 border-b pb-3">
        <Button variant={view === "mine" ? "default" : "ghost"} aria-current={view === "mine" ? "page" : undefined} onClick={() => setView("mine")}>
          My schedule &amp; duties
        </Button>
        <Button variant={view === "all" ? "default" : "ghost"} aria-current={view === "all" ? "page" : undefined} onClick={() => setView("all")}>
          All classes (PDF)
        </Button>
      </nav>
    )}
    {isTeacher && view === "all" ? (
      <AllClassSheets token={token} session={session} embedded />
    ) : query.isError ? <DataState kind="error" onRetry={query.refetch}>Could not load exams.</DataState> :
      query.isPending ? <DataState kind="loading">Loading exams…</DataState> :
        !query.data.exams.length ? <DataState>No date sheets published yet.</DataState> :
          <div className="exam-print space-y-4">{query.data.exams.map(exam => <Panel key={exam.id} title={exam.name} description={query.data.school}>
            {exam.mySeat && (
              <div className="mx-4 mt-3 rounded-lg border border-primary/30 bg-accent/40 px-3 py-2 text-sm">
                <strong>Your exam seat:</strong> {exam.mySeat.roomName} ({exam.mySeat.roomCode}) · Bench {exam.mySeat.benchLabel} · Seat #{exam.mySeat.seatNumber}
              </div>
            )}
            <div className="px-4"><PaperList rows={exam.rows} /></div>
            {exam.notice && <div className="mx-4 mb-4 rounded-md border border-border bg-muted/20 p-3 text-xs"><p className="font-bold uppercase tracking-wide">Important Notice / Instructions</p><p className="mt-1 whitespace-pre-line">{exam.notice}</p></div>}
          </Panel>)}</div>}
  </div>;
}

function PrincipalExams({ token, session, data, school }) {
  const [tab, setTab] = useState("Exams");
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState("");
  const source = tab === "History" && past ? past : session.id;
  const exams = useQuery({ queryKey: ["exams", token, source], gcTime: 0, queryFn: ({ signal }) => getExams(token, source, signal) });
  const library = useQuery({ queryKey: ["exam-presets", token], gcTime: 0, queryFn: ({ signal }) => getPresets(token, signal) });
  const templates = library.data?.items.filter(p => p.kind === "template") ?? [];
  const schemes = library.data?.items.filter(p => p.kind === "scheme") ?? [];
  const list = exams.data?.exams ?? [];
  const open = next => { setNotice(""); setError(""); setEditor(next); window.scrollTo(0, 0); };
  const cancel = () => open(null);
  async function run(action, message, next = tab) {
    setBusy(true); setNotice(""); setError("");
    try {
      await action();
      await Promise.all([exams.refetch(), library.refetch()]);
      setTab(next); setEditor(null); setNotice(message);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); window.scrollTo(0, 0); }
  }
  const common = { token, data, session, editor, run, busy, cancel };
  const actionLabel = { Exams: "Create exam", Templates: "New template", "Annual planner": "New scheme" };
  return <div className="space-y-4 text-sm">
    <PageHeader title="Exams" context={session.name} actions={!editor && actionLabel[tab] &&
      <Button onClick={() => open({ kind: tab === "Exams" ? "exam" : tab === "Templates" ? "template" : "scheme" })}><Plus />{actionLabel[tab]}</Button>} />
    {!editor && <nav aria-label="Exam management" className="flex flex-wrap gap-2 border-b pb-3">
      {["Exams", "Templates", "Annual planner", "History"].map(name => <Button key={name} variant={name === tab ? "default" : "ghost"}
        aria-current={name === tab ? "page" : undefined} onClick={() => { cancel(); setTab(name); }}>{name}</Button>)}
    </nav>}
    {error && <DataState kind="error">{error}</DataState>}
    {notice && <p role="status" className="rounded-lg bg-success-surface p-3 text-success">{notice}</p>}
    {editor ? editor.kind === "twoTerms" ? <TwoTerms {...common} /> : editor.kind === "scheme" ? <SchemeForm {...common} templates={templates} scheme={editor.scheme} /> :
      editor.kind === "sheet" ? <DateSheet {...common} exam={editor.exam} back={cancel} /> :
        editor.kind === "seating" ? <SeatingPlan exam={editor.exam} token={token} back={cancel} /> :
          editor.kind === "print" ? <ExamPrint {...common} school={exams.data?.school || school} exam={editor.exam} cards={editor.cards} back={cancel} /> :
            <ExamForm {...common} /> :
      exams.isError || library.isError ? <DataState kind="error" onRetry={() => { exams.refetch(); library.refetch(); }}>Could not load exam plans.</DataState> :
        exams.isPending || library.isPending ? <DataState kind="loading">Loading exams…</DataState> :
          <>
            {tab === "Exams" && <>
              <div className="grid gap-3 sm:grid-cols-3">
                {[[ClipboardList,"Exams",list.length],[CalendarDays,"Published date sheets",list.filter(e => e.publishedSheet).length],
                  [LayoutTemplate,"Reusable templates",templates.length]].map(([Icon, label, count], i) =>
                  <div key={label} className={`flex items-center justify-between rounded-xl border p-4 ${i === 0 ? "bg-rail text-rail-foreground" : i === 1 ? "bg-card" : "bg-warm"}`}>
                    <div><p className="font-semibold">{label}</p><strong className="text-3xl tabular-nums">{count}</strong></div>
                    <Icon className={i === 0 ? "text-lime" : "text-primary"} />
                  </div>)}
              </div>
              <Panel title="Plan the school year" description="Half-Yearly and Annual · 50% each · Automatic subject splits"
                action={<Button variant="outline" onClick={() => open({ kind: "twoTerms" })}>Set up two terms</Button>} />
              <Panel title="Start from a template" action={<Button variant="ghost" onClick={() => open({ kind: "template" })}><Plus /> New template</Button>}>
                {templates.length ? <div className="flex flex-wrap gap-2 p-4">{templates.map(t => <Button variant="outline" key={t._id}
                  onClick={() => open({ kind: "exam", template: t })}>{t.config.name}</Button>)}</div> :
                  <DataState>Save the classes, marking rules and exam options once, then reuse them each session.</DataState>}
              </Panel>
            </>}
            {tab === "History" && <label className="flex items-center gap-2">Academic session<select className="rounded-lg border p-2" value={source} onChange={e => setPast(e.target.value)}>
              {data.sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            {["Exams", "History"].includes(tab) && <Panel title={tab === "History" ? "Exam history" : "Session exams"}>
              {!list.length && <DataState>No exams in this session.</DataState>}
              <div className="divide-y">{list.map(exam => {
                const dates = exam.publishedSheet?.map(r => r.date).sort() ?? [];
                const stage = !dates.length ? (exam.status === "released" ? "Completed" : "Unscheduled") :
                  dates.at(-1) < data.today ? "Completed" : dates[0] > data.today ? "Scheduled" : "Ongoing";
                return <article key={exam.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold">{exam.title}</h3>
                      <StatusPill tone={dates.length ? "success" : "muted"}>{stage}</StatusPill>
                      {exam.seatingPublished && <StatusPill tone="success">Seating published</StatusPill>}
                      {exam.sheet && JSON.stringify(exam.sheet) !== JSON.stringify(exam.publishedSheet) && <StatusPill tone="warning">Schedule draft</StatusPill>}
                    </div>
                    <p className="mt-1 text-muted-foreground">{exam.tasks.length} {exam.tasks.length === 1 ? "paper" : "papers"} · Result date {exam.resultDate ?? "unset"} · Marks entry {exam.isWindowOpen !== false && exam.status !== "released" ? "open" : "closed"}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {tab === "History" ? <Button variant="outline" onClick={() => open({ kind: "exam", prior: exam })}>Copy to {session.name}</Button> : <>
                      {exam.plan?.schedule && <Button variant="outline" onClick={() => open({ kind: "sheet", exam })}>Date sheet</Button>}
                      <Button variant="outline" onClick={() => open({ kind: "seating", exam })}>Seating plan</Button>
                      {exam.status !== "released" && <Button variant="outline" disabled={busy} onClick={() => run(() =>
                        toggleAdminResultWindow(token, exam.id, exam.isWindowOpen === false), "Marks entry updated.")}>
                        {exam.isWindowOpen === false ? "Open" : "Close"} marks entry</Button>}
                    </>}
                    {exam.publishedSheet && <Button variant="ghost" onClick={() => open({ kind: "print", exam, cards: false })}>Print schedule</Button>}
                    {exam.plan?.cards && (!exam.plan.schedule || exam.publishedSheet) &&
                      <Button variant="ghost" onClick={() => open({ kind: "print", exam, cards: true })}>Admit cards</Button>}
                  </div>
                </article>;
              })}</div>
            </Panel>}
            {tab === "Templates" && <Panel title="School templates">
              {!templates.length && <DataState>No templates yet. Create a template for a test you repeat.</DataState>}
              {templates.map(t => <div key={t._id} className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
                <div><strong>{t.config.name}</strong><p>{data.classes.filter(c => t.config.classIds.includes(c.id)).map(c => c.name).join(", ")}</p></div>
                <div className="flex gap-2"><Button variant="outline" onClick={() => open({ kind: "template", template: t })}>Edit</Button>
                  <Button onClick={() => {
                    const parentScheme = schemes.find(s => s.config?.items?.some(i => i.templateId === t._id));
                    open({ kind: "exam", template: t, scheme: parentScheme });
                  }}>Use template</Button></div>
              </div>)}
            </Panel>}
            {tab === "Annual planner" && <>
              <Panel title="Two-term system" description="Generate both templates and review suggested splits for each class."
                action={<Button onClick={() => open({ kind: "twoTerms" })}>Set up two terms</Button>} />
              {!schemes.length && <DataState>Choose two terms or create a custom scheme. Every exam in a new plan counts equally.</DataState>}
              {schemes.map(scheme => <Panel key={scheme._id} title={scheme.config.name} action={
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => open({ kind: "scheme", scheme })}>Edit scheme</Button>
                  <Button disabled={busy} onClick={() => run(async () => {
                    const res = await generateSchemeExams(token, scheme._id, { academicSessionId: session.id, isWindowOpen: true });
                    if (res.createdCount === 0) throw new Error("All term exams for this scheme already exist in this session.");
                  }, "Generated term examinations for this session.", "Exams")}>Generate all term exams</Button>
                </div>
              }>
                {scheme.config.items.map(item => {
                  const template = templates.find(t => t._id === item.templateId);
                  const alreadyCreated = list.some(e => e.plan?.schemeId === scheme._id && e.plan?.templateId === item.templateId);
                  return <div key={item.templateId} className="flex flex-wrap items-center gap-4 border-b p-4">
                    <span className="w-24">{monthName(item.month)}</span>
                    <strong>{template?.config.name}</strong><span>{percent(item.weight)}</span>
                    {alreadyCreated ? (
                      <StatusPill className="ml-auto" tone="success">Created</StatusPill>
                    ) : (
                      <Button className="ml-auto" variant="outline" disabled={!template} onClick={() => open({ kind: "exam", template, scheme })}>Create exam</Button>
                    )}
                  </div>;
                })}
              </Panel>)}
            </>}
          </>}
  </div>;
}

export default function ExamsPage(props) {
  if (props.role === "student") return <Published {...props} />;
  if (props.role === "staff") return <AllClassSheets {...props} />;
  if (!props.session) return <DataState>Select an academic session to see exams.</DataState>;
  return props.role === "principal" ? <PrincipalExams key={props.session.id} {...props} /> : <Published {...props} />;
}
