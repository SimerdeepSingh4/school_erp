import { useState } from "react";
<<<<<<< HEAD
import { useQuery } from "@tanstack/react-query";
import { Calendar, CheckCircle2, Clock, CreditCard, MessageSquare, UsersRound } from "lucide-react";
import { fetchParentMessages, fetchParentPtms, respondParentPtm } from "@/api/classTeacher.api.js";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { FamilySummaryPage } from "./FamilySummaryPage.jsx";
import { ParentProvider } from "./ParentContext.jsx";
import { useParent } from "./parentContext.js";
import { ParentFeesPage } from "./ParentFeesPage.jsx";

function ptmTone(status, rescheduleRequested) {
  if (rescheduleRequested) return "warning";
  if (status === "Confirmed" || status === "Completed") return "success";
  if (status === "Cancelled") return "error";
  if (status === "Rescheduled") return "info";
  return "warning";
}

function ParentMessagesAndPtmView({ token }) {
  const [rescheduleNotes, setRescheduleNotes] = useState({});
  const [busyId, setBusyId] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const messagesQuery = useQuery({
    queryKey: ["parent-portal-messages", token],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchParentMessages(token, signal),
  });

  const ptmQuery = useQuery({
    queryKey: ["parent-portal-ptm", token],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchParentPtms(token, signal),
  });

  async function handlePtmAction(meetingId, action) {
    setError("");
    setFeedback("");
    const note = (rescheduleNotes[meetingId] || "").trim();
    if (action === "request_reschedule" && !note) {
      setError("Please enter a reason or preferred time before requesting a reschedule.");
      return;
    }
    setBusyId(meetingId);
    try {
      await respondParentPtm(token, meetingId, { action, note });
      setRescheduleNotes((prev) => {
        const next = { ...prev };
        delete next[meetingId];
        return next;
      });
      setFeedback(action === "confirm" ? "PTM attendance confirmed." : "Reschedule request sent to the Class Teacher.");
      await ptmQuery.refetch();
    } catch (err) {
      setError(err.message || "Could not update PTM response.");
    } finally {
      setBusyId("");
    }
  }

  const messages = messagesQuery.data?.messages ?? [];
  const remarks = messagesQuery.data?.remarks ?? [];
  const meetings = ptmQuery.data?.meetings ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Parent Communication & PTM"
        description="View messages from your child’s Class Teacher, parent-visible remarks, and scheduled Parent-Teacher Meetings."
      />

      {error && (
        <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {feedback && (
        <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">
          {feedback}
        </p>
      )}

      <Panel
        title="Scheduled PTMs"
        description="Confirm your attendance or request a reschedule for upcoming meetings."
      >
        {ptmQuery.isError ? (
          <DataState kind="error" onRetry={ptmQuery.refetch}>
            {ptmQuery.error?.message || "Could not load PTM schedule."}
          </DataState>
        ) : ptmQuery.isPending ? (
          <DataState kind="loading">Loading PTM schedule…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <WorkspaceTable
              caption="Scheduled PTMs for your children"
              columns={[
                { label: "Student" },
                { label: "Date & time" },
                { label: "Mode & details" },
                { label: "Agenda" },
                { label: "Status" },
                { label: "Response" },
              ]}
              empty="No Parent-Teacher Meetings are scheduled."
            >
              {meetings.map((m) => {
                const canRespond = !["Completed", "Cancelled"].includes(m.status);
                return (
                  <tr key={m.id}>
                    <td className="font-semibold">{m.studentName || "Student"}</td>
                    <td className="whitespace-nowrap">
                      <div className="flex items-center gap-1 font-medium tabular-nums">
                        <Calendar size={13} /> {m.meetingDate}
                      </div>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                        <Clock size={12} /> {m.startTime}–{m.endTime}
                      </div>
                    </td>
                    <td className="text-xs">
                      <span className="font-semibold capitalize">{m.meetingMode}</span>
                      {m.meetingMode === "online" && m.meetingLink && (
                        <div className="break-all text-primary">{m.meetingLink}</div>
                      )}
                      {m.meetingMode === "in-person" && m.location && (
                        <div className="text-muted-foreground">{m.location}</div>
                      )}
                    </td>
                    <td className="max-w-xs text-xs">{m.agenda || "—"}</td>
                    <td>
                      <StatusPill tone={ptmTone(m.status, m.rescheduleRequested)}>
                        {m.rescheduleRequested ? "Reschedule requested" : m.status}
                      </StatusPill>
                    </td>
                    <td>
                      {canRespond ? (
                        <div className="grid min-w-52 gap-2">
                          <input
                            type="text"
                            maxLength={500}
                            value={rescheduleNotes[m.id] || ""}
                            onChange={(e) =>
                              setRescheduleNotes((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                            placeholder="Note or preferred reschedule time"
                            className="h-8 rounded-md border bg-background px-2 text-xs"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {m.status !== "Confirmed" && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyId === m.id}
                                onClick={() => handlePtmAction(m.id, "confirm")}
                              >
                                <CheckCircle2 size={13} /> Confirm
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === m.id}
                              onClick={() => handlePtmAction(m.id, "request_reschedule")}
                            >
                              Request reschedule
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </WorkspaceTable>
          </div>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Messages from Class Teacher" description="In-app parent inbox">
          {messagesQuery.isError ? (
            <DataState kind="error" onRetry={messagesQuery.refetch}>
              {messagesQuery.error?.message || "Could not load messages."}
            </DataState>
          ) : messagesQuery.isPending ? (
            <DataState kind="loading">Loading messages…</DataState>
          ) : !messages.length ? (
            <DataState>No messages from teachers yet.</DataState>
          ) : (
            <ul className="divide-y divide-border">
              {messages.map((msg) => (
                <li key={msg.id} className="space-y-1 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <MessageSquare size={14} className="text-primary" />
                      {msg.studentName} · {msg.category}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {msg.sentAt ? new Date(msg.sentAt).toLocaleString() : ""}
                    </span>
                  </div>
                  <p className="text-foreground">{msg.message}</p>
                  <p className="text-xs text-muted-foreground">From {msg.senderName || "Class Teacher"}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Teacher Remarks" description="Parent-visible behavior and academic remarks">
          {messagesQuery.isPending ? (
            <DataState kind="loading">Loading remarks…</DataState>
          ) : !remarks.length ? (
            <DataState>No parent-visible remarks recorded.</DataState>
          ) : (
            <ul className="divide-y divide-border">
              {remarks.map((r) => (
                <li key={r.id} className="space-y-1 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{r.studentName} · {r.title}</span>
                    <StatusPill tone={r.priority === "important" ? "warning" : "muted"}>
                      {r.category}
                    </StatusPill>
                  </div>
                  <p className="text-foreground">{r.description}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.remarkDate} · By {r.createdByName || "Class Teacher"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function StandaloneParentShell({ user, token, initialSchool, onSignOut }) {
  const { childrenList, date, highlightedCount, loading, error, selectChild, refreshChildren } = useParent();
  const [section, setSection] = useState("children");
  const [focusStudentId, setFocusStudentId] = useState(null);

  const navItems = [
    { id: "children", label: "All children", icon: UsersRound, destination: { page: "children" } },
    { id: "fees", label: "Family fees", icon: CreditCard, destination: { page: "fees" } },
    { id: "messages", label: "Messages & PTM", icon: MessageSquare, destination: { page: "messages" } },
  ];

  const handleNavigate = (dest) => {
    const page = dest?.page || "children";
    setSection(page);
    if (dest?.studentId !== undefined) setFocusStudentId(dest.studentId);
  };

  return (
    <AppShell
      schoolName={initialSchool?.name || "School ERP"}
      user={user}
      items={navItems}
      group={section}
      title={navItems.find((item) => item.id === section)?.label || "Parent portal"}
      onNavigate={handleNavigate}
      onSignOut={onSignOut}
    >
      {section === "fees" ? (
        <ParentFeesPage
          token={token}
          focusStudentId={focusStudentId}
          onPaid={() => refreshChildren()}
        />
      ) : section === "messages" ? (
        <ParentMessagesAndPtmView token={token} />
      ) : (
        <FamilySummaryPage
          childrenList={childrenList}
          date={date}
          highlightedCount={highlightedCount}
          loading={loading}
          error={error}
          onRetry={() => refreshChildren()}
          onOpenChild={(studentId) => {
            selectChild(studentId);
            setFocusStudentId(studentId);
            setSection("messages");
          }}
          onOpenFees={(studentId) => {
            setFocusStudentId(studentId || null);
            setSection("fees");
=======
import { useNavigate } from "react-router";
import { CreditCard, LayoutDashboard } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { Button } from "@/components/ui/button.jsx";
import StudentDashboard from "@/features/students/StudentDashboard.jsx";
import { ParentProvider, useParent } from "./ParentContext.jsx";
import { FamilySummaryPage } from "./FamilySummaryPage.jsx";
import { ParentFeesPage } from "./ParentFeesPage.jsx";

const PARENT_NAV = [
  { id: "summary", label: "Family overview", icon: LayoutDashboard, destination: { page: "summary" } },
  { id: "fees", label: "Family fees", icon: CreditCard, destination: { page: "fees" } },
];

function ParentPortalContent({ user, token, initialSchool, onSignOut }) {
  const [view, setView] = useState("summary");
  const [focusStudentId, setFocusStudentId] = useState(null);
  const parent = useParent();
  const navigate = useNavigate();

  function openStudentPortal(studentId) {
    parent.selectChild(studentId);
    setView("student");
    navigate("/student/dashboard");
  }

  if (view === "student" && parent.activeChild) {
    return (
      <StudentDashboard
        user={{
          id: parent.activeChild.studentId,
          fullName: parent.activeChild.fullName,
          email: user?.email || "",
          roles: ["student"],
        }}
        token={token}
        initialSchool={initialSchool}
        onSignOut={onSignOut}
        parentControls={
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setView("summary");
              navigate("/");
            }}
          >
            Back to parent portal
          </Button>
        }
      />
    );
  }

  const showFees = view === "fees";
  const handleParentNavigate = ({ page }) => {
    setView(page === "fees" ? "fees" : "summary");
    navigate("/");
  };

  const parentUser = user ?? { fullName: "Parent", email: "", roles: ["parent"] };

  return (
    <AppShell
      schoolName={initialSchool?.name || "School ERP"}
      user={parentUser}
      items={PARENT_NAV}
      group={showFees ? "fees" : "summary"}
      title={showFees ? "Family fees" : "Family overview"}
      searchEntries={PARENT_NAV.map(({ id, label, destination }) => ({
        id,
        title: label,
        context: "Parent portal",
        destination,
      }))}
      quickActions={[]}
      onNavigate={handleParentNavigate}
      onSignOut={onSignOut}
    >
      {showFees ? (
        <ParentFeesPage
          token={token}
          focusStudentId={focusStudentId}
          onPaid={() => parent.refreshChildren()}
        />
      ) : (
        <FamilySummaryPage
          childrenList={parent.childrenList}
          date={parent.date}
          highlightedCount={parent.highlightedCount}
          loading={parent.loading}
          error={parent.error}
          onRetry={() => parent.refreshChildren()}
          onOpenChild={openStudentPortal}
          onOpenFees={(studentId) => {
            setFocusStudentId(studentId);
            setView("fees");
            navigate("/");
>>>>>>> 342991ad2eee5fda2f42362a43ef399db67ce0c9
          }}
        />
      )}
    </AppShell>
  );
}

<<<<<<< HEAD
export function ParentPortalPage({ token, user, initialSchool, onSignOut }) {
  if (user && onSignOut) {
    return (
      <ParentProvider token={token}>
        <StandaloneParentShell
          user={user}
          token={token}
          initialSchool={initialSchool}
          onSignOut={onSignOut}
        />
      </ParentProvider>
    );
  }
  return <ParentMessagesAndPtmView token={token} />;
=======
export function ParentPortalPage({ user, token, initialSchool, onSignOut }) {
  return (
    <ParentProvider token={token}>
      <ParentPortalContent user={user} token={token} initialSchool={initialSchool} onSignOut={onSignOut} />
    </ParentProvider>
  );
>>>>>>> 342991ad2eee5fda2f42362a43ef399db67ce0c9
}

export default ParentPortalPage;
