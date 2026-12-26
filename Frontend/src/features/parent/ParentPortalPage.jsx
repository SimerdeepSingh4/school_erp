import { useState } from "react";
import { useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Calendar, CheckCircle2, Clock, CreditCard, LayoutDashboard, MessageSquare, Sparkles } from "lucide-react";
import { fetchParentMessages, fetchParentPtms, respondParentPtm } from "@/api/classTeacher.api.js";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import StudentDashboard from "@/features/students/StudentDashboard.jsx";
import { FamilySummaryPage } from "./FamilySummaryPage.jsx";
import { ParentProvider } from "./ParentContext.jsx";
import { useParent } from "./parentContext.js";
import { ParentFeesPage } from "./ParentFeesPage.jsx";
import { AIIntelligencePage } from "@/features/ai/AIIntelligencePage.jsx";

function ptmTone(status, requested) {
  if (requested) return "warning";
  if (["Confirmed", "Completed"].includes(status)) return "success";
  if (status === "Cancelled") return "error";
  if (status === "Rescheduled") return "info";
  return "warning";
}

function ParentMessagesAndPtmView({ token }) {
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const messagesQuery = useQuery({ queryKey: ["parent-portal-messages", token], enabled: Boolean(token), queryFn: ({ signal }) => fetchParentMessages(token, signal) });
  const ptmQuery = useQuery({ queryKey: ["parent-portal-ptm", token], enabled: Boolean(token), queryFn: ({ signal }) => fetchParentPtms(token, signal) });
  async function respond(meetingId, action) {
    const note = (notes[meetingId] || "").trim();
    if (action === "request_reschedule" && !note) { setError("Please enter a reason or preferred time before requesting a reschedule."); return; }
    setBusyId(meetingId); setError(""); setFeedback("");
    try { await respondParentPtm(token, meetingId, { action, note }); setNotes((current) => ({ ...current, [meetingId]: "" })); setFeedback(action === "confirm" ? "PTM attendance confirmed." : "Reschedule request sent to the Class Teacher."); await ptmQuery.refetch(); }
    catch (failure) { setError(failure.message || "Could not update PTM response."); }
    finally { setBusyId(""); }
  }
  const messages = messagesQuery.data?.messages ?? [];
  const remarks = messagesQuery.data?.remarks ?? [];
  const meetings = ptmQuery.data?.meetings ?? [];
  return <div className="space-y-5">
    <PageHeader title="Parent Communication & PTM" description="View messages from your child’s Class Teacher, parent-visible remarks, and scheduled Parent-Teacher Meetings." />
    {error && <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">{error}</p>}
    {feedback && <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">{feedback}</p>}
    <Panel title="Scheduled PTMs" description="Confirm your attendance or request a reschedule for upcoming meetings.">
      {ptmQuery.isError ? <DataState kind="error" onRetry={ptmQuery.refetch}>{ptmQuery.error?.message || "Could not load PTM schedule."}</DataState> : ptmQuery.isPending ? <DataState kind="loading">Loading PTM schedule…</DataState> : <div className="overflow-x-auto"><WorkspaceTable caption="Scheduled PTMs for your children" columns={[{ label: "Student" }, { label: "Date & time" }, { label: "Mode & details" }, { label: "Agenda" }, { label: "Status" }, { label: "Response" }]} empty="No Parent-Teacher Meetings are scheduled.">
        {meetings.map((meeting) => { const canRespond = !["Completed", "Cancelled"].includes(meeting.status); return <tr key={meeting.id}>
          <td className="font-semibold">{meeting.studentName || "Student"}</td><td className="whitespace-nowrap"><div className="flex items-center gap-1 font-medium tabular-nums"><Calendar size={13} /> {meeting.meetingDate}</div><div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums"><Clock size={12} /> {meeting.startTime}–{meeting.endTime}</div></td>
          <td className="text-xs"><span className="font-semibold capitalize">{meeting.meetingMode}</span>{meeting.meetingMode === "online" && meeting.meetingLink && <div className="break-all text-primary">{meeting.meetingLink}</div>}{meeting.meetingMode === "in-person" && meeting.location && <div className="text-muted-foreground">{meeting.location}</div>}</td><td className="max-w-xs text-xs">{meeting.agenda || "—"}</td><td><StatusPill tone={ptmTone(meeting.status, meeting.rescheduleRequested)}>{meeting.rescheduleRequested ? "Reschedule requested" : meeting.status}</StatusPill></td>
          <td>{canRespond ? <div className="grid min-w-52 gap-2"><input maxLength={500} value={notes[meeting.id] || ""} onChange={(event) => setNotes((current) => ({ ...current, [meeting.id]: event.target.value }))} placeholder="Note or preferred reschedule time" className="h-8 rounded-md border bg-background px-2 text-xs" /><div className="flex flex-wrap gap-1.5">{meeting.status !== "Confirmed" && <Button type="button" size="sm" disabled={busyId === meeting.id} onClick={() => respond(meeting.id, "confirm")}><CheckCircle2 size={13} /> Confirm</Button>}<Button type="button" size="sm" variant="outline" disabled={busyId === meeting.id} onClick={() => respond(meeting.id, "request_reschedule")}>Request reschedule</Button></div></div> : <span className="text-xs text-muted-foreground">—</span>}</td>
        </tr>; })}
      </WorkspaceTable></div>}
    </Panel>
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Messages from Class Teacher" description="In-app parent inbox">{messagesQuery.isError ? <DataState kind="error" onRetry={messagesQuery.refetch}>{messagesQuery.error?.message || "Could not load messages."}</DataState> : messagesQuery.isPending ? <DataState kind="loading">Loading messages…</DataState> : !messages.length ? <DataState>No messages from teachers yet.</DataState> : <ul className="divide-y divide-border">{messages.map((message) => <li key={message.id} className="space-y-1 p-4 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-1.5 font-semibold"><MessageSquare size={14} className="text-primary" />{message.studentName} · {message.category}</span><span className="text-xs text-muted-foreground">{message.sentAt ? new Date(message.sentAt).toLocaleString() : ""}</span></div><p>{message.message}</p><p className="text-xs text-muted-foreground">From {message.senderName || "Class Teacher"}</p></li>)}</ul>}</Panel>
      <Panel title="Teacher Remarks" description="Parent-visible behavior and academic remarks">{messagesQuery.isPending ? <DataState kind="loading">Loading remarks…</DataState> : !remarks.length ? <DataState>No parent-visible remarks recorded.</DataState> : <ul className="divide-y divide-border">{remarks.map((remark) => <li key={remark.id} className="space-y-1 p-4 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{remark.studentName} · {remark.title}</span><StatusPill tone={remark.priority === "important" ? "warning" : "muted"}>{remark.category}</StatusPill></div><p>{remark.description}</p><p className="text-xs text-muted-foreground">{remark.remarkDate} · By {remark.createdByName || "Class Teacher"}</p></li>)}</ul>}</Panel>
    </div>
  </div>;
}

function ParentPortalContent({ user, token, initialSchool, onSignOut }) {
  const [view, setView] = useState("summary");
  const [focusStudentId, setFocusStudentId] = useState(null);
  const parent = useParent();
  const navigate = useNavigate();
  const parentUser = user ?? { fullName: "Parent", email: "", roles: ["parent"] };
  const navItems = [
    { id: "summary", label: "Family overview", icon: LayoutDashboard, destination: { page: "summary" } },
    { id: "fees", label: "Family fees", icon: CreditCard, destination: { page: "fees" } },
    { id: "messages", label: "Messages & PTM", icon: MessageSquare, destination: { page: "messages" } },
    { id: "ai-assistant", label: "AI Assistant", icon: Sparkles, destination: { page: "ai-assistant" } },
  ];
  function openStudentPortal(studentId) { parent.selectChild(studentId); setView("student"); navigate("/student/dashboard"); }
  if (view === "student" && parent.activeChild) return <StudentDashboard user={{ id: parent.activeChild.studentId, fullName: parent.activeChild.fullName, email: user?.email || "", roles: ["student"] }} token={token} initialSchool={initialSchool} onSignOut={onSignOut} parentControls={<Button type="button" variant="outline" onClick={() => { setView("summary"); navigate("/"); }}>Back to parent portal</Button>} />;
  const handleNavigate = ({ page }) => { setView(["fees", "messages", "ai-assistant"].includes(page) ? page : "summary"); navigate("/"); };
  return <AppShell schoolName={initialSchool?.name || "School ERP"} user={parentUser} items={navItems} group={view} title={navItems.find((item) => item.id === view)?.label || "Parent portal"} onNavigate={handleNavigate} onSignOut={onSignOut}>
    {view === "fees" ? <ParentFeesPage token={token} focusStudentId={focusStudentId} onPaid={() => parent.refreshChildren()} /> : view === "messages" ? <ParentMessagesAndPtmView token={token} /> : view === "ai-assistant" ? <AIIntelligencePage token={token} roles={["parent"]} defaultTab="parent" /> : <FamilySummaryPage childrenList={parent.childrenList} date={parent.date} highlightedCount={parent.highlightedCount} loading={parent.loading} error={parent.error} onRetry={() => parent.refreshChildren()} onOpenChild={openStudentPortal} onOpenFees={(studentId) => { setFocusStudentId(studentId); setView("fees"); navigate("/"); }} />}
  </AppShell>;
}

export function ParentPortalPage({ user, token, initialSchool, onSignOut }) {
  return <ParentProvider token={token}><ParentPortalContent user={user} token={token} initialSchool={initialSchool} onSignOut={onSignOut} /></ParentProvider>;
}

export default ParentPortalPage;
