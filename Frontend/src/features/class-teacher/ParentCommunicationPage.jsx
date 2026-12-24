import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Calendar, CheckCircle2, Edit3, MessageSquare, Send } from "lucide-react";
import {
  createClassTeacherPtm,
  createStudentRemark,
  fetchClassTeacherFollowUps,
  fetchClassTeacherMessages,
  fetchClassTeacherPtms,
  fetchClassTeacherStudents,
  fetchStudentRemarks,
  sendParentMessage,
  updateClassTeacherPtm,
  updateStudentRemark,
} from "@/api/classTeacher.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const MESSAGE_CATEGORIES = [
  "Attendance Alert",
  "Academic Progress",
  "Behavior / Conduct",
  "Homework / Classwork",
  "General Information",
  "Meeting Request",
  "Urgent Communication",
];

const REMARK_CATEGORIES = [
  "Positive Behavior",
  "Discipline",
  "Classroom Participation",
  "Attendance",
  "Academic Concern",
  "Improvement Required",
  "Achievement",
  "General Observation",
];

const todayIso = () => new Date().toISOString().slice(0, 10);

export function ParentCommunicationPage({ token, session, initialTab = "messages", initialStudentId = "" }) {
  const [tab, setTab] = useState(
    ["messages", "remarks", "ptm", "follow-ups"].includes(initialTab) ? initialTab : "messages",
  );
  const [selectedStudentId, setSelectedStudentId] = useState(initialStudentId);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Messaging state
  const [msgCategory, setMsgCategory] = useState("General Information");
  const [msgText, setMsgText] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  // Remark state
  const [editingRemarkId, setEditingRemarkId] = useState("");
  const [remarkCategory, setRemarkCategory] = useState("General Observation");
  const [remarkTitle, setRemarkTitle] = useState("");
  const [remarkDesc, setRemarkDesc] = useState("");
  const [remarkDate, setRemarkDate] = useState(todayIso());
  const [remarkPriority, setRemarkPriority] = useState("normal");
  const [remarkVisibility, setRemarkVisibility] = useState("internal");
  const [followUpRequired, setFollowUpRequired] = useState(false);
  const [followUpDate, setFollowUpDate] = useState("");
  const [savingRemark, setSavingRemark] = useState(false);

  // PTM state
  const [ptmDate, setPtmDate] = useState(todayIso());
  const [ptmStart, setPtmStart] = useState("10:00");
  const [ptmEnd, setPtmEnd] = useState("10:30");
  const [ptmMode, setPtmMode] = useState("in-person");
  const [ptmLocation, setPtmLocation] = useState("");
  const [ptmLink, setPtmLink] = useState("");
  const [ptmAgenda, setPtmAgenda] = useState("");
  const [savingPtm, setSavingPtm] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);

  const studentsQuery = useQuery({
    queryKey: ["class-teacher-comm-students", token, session?.id ?? ""],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchClassTeacherStudents(token, { academicSessionId: session?.id }, signal),
  });

  const students = useMemo(() => studentsQuery.data?.students ?? [], [studentsQuery.data]);
  const activeStudentId = selectedStudentId || students[0]?.studentId || "";
  const activeStudent = useMemo(
    () => students.find((s) => s.studentId === activeStudentId) || null,
    [students, activeStudentId],
  );

  const messagesQuery = useQuery({
    queryKey: ["class-teacher-messages", token, activeStudentId],
    enabled: Boolean(token && tab === "messages"),
    queryFn: ({ signal }) => fetchClassTeacherMessages(token, "", signal),
  });

  const remarksQuery = useQuery({
    queryKey: ["class-teacher-remarks", token, activeStudentId],
    enabled: Boolean(token && activeStudentId && tab === "remarks"),
    queryFn: ({ signal }) => fetchStudentRemarks(token, activeStudentId, signal),
  });

  const ptmQuery = useQuery({
    queryKey: ["class-teacher-ptm", token],
    enabled: Boolean(token && tab === "ptm"),
    queryFn: ({ signal }) => fetchClassTeacherPtms(token, signal),
  });

  const followUpsQuery = useQuery({
    queryKey: ["class-teacher-follow-ups", token],
    enabled: Boolean(token && tab === "follow-ups"),
    queryFn: ({ signal }) => fetchClassTeacherFollowUps(token, signal),
  });

  async function handleSendMessage(event) {
    event.preventDefault();
    if (!activeStudentId || !msgText.trim()) return;
    setError("");
    setNotice("");
    setSendingMsg(true);
    try {
      await sendParentMessage(token, {
        studentId: activeStudentId,
        category: msgCategory,
        message: msgText.trim(),
      });
      setMsgText("");
      setNotice("Message sent to the parent’s in-app inbox.");
      await messagesQuery.refetch();
    } catch (err) {
      setError(err.message || "Could not send message.");
    } finally {
      setSendingMsg(false);
    }
  }

  function startEditRemark(r) {
    setEditingRemarkId(r.id);
    setRemarkCategory(r.category);
    setRemarkTitle(r.title);
    setRemarkDesc(r.description);
    setRemarkDate(r.remarkDate);
    setRemarkPriority(r.priority || "normal");
    setRemarkVisibility(r.visibility || "internal");
    setFollowUpRequired(Boolean(r.followUpRequired));
    setFollowUpDate(r.followUpDate || "");
  }

  function resetRemarkForm() {
    setEditingRemarkId("");
    setRemarkTitle("");
    setRemarkDesc("");
    setRemarkDate(todayIso());
    setRemarkPriority("normal");
    setRemarkVisibility("internal");
    setFollowUpRequired(false);
    setFollowUpDate("");
  }

  async function handleSaveRemark(event) {
    event.preventDefault();
    if (!activeStudentId) return;
    setError("");
    setNotice("");
    setSavingRemark(true);
    try {
      const payload = {
        category: remarkCategory,
        title: remarkTitle.trim(),
        description: remarkDesc.trim(),
        remarkDate,
        priority: remarkPriority,
        visibility: remarkVisibility,
        followUpRequired,
        ...(followUpRequired ? { followUpDate } : {}),
      };
      if (editingRemarkId) {
        await updateStudentRemark(token, editingRemarkId, payload);
        setNotice("Remark updated.");
      } else {
        await createStudentRemark(token, activeStudentId, payload);
        setNotice("Remark saved.");
      }
      resetRemarkForm();
      await remarksQuery.refetch();
    } catch (err) {
      setError(err.message || "Could not save remark.");
    } finally {
      setSavingRemark(false);
    }
  }

  async function handleMarkFollowUpDone(remarkId) {
    setError("");
    try {
      await updateStudentRemark(token, remarkId, { followUpStatus: "completed" });
      await followUpsQuery.refetch();
      if (tab === "remarks") await remarksQuery.refetch();
    } catch (err) {
      setError(err.message || "Could not update follow-up.");
    }
  }

  async function handleSavePtm(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSavingPtm(true);
    try {
      if (rescheduleTarget) {
        await updateClassTeacherPtm(token, rescheduleTarget.id, {
          meetingDate: ptmDate,
          startTime: ptmStart,
          endTime: ptmEnd,
          meetingMode: ptmMode,
          location: ptmLocation,
          meetingLink: ptmLink,
          agenda: ptmAgenda,
          status: "Rescheduled",
        });
        setNotice("PTM rescheduled and parent notified.");
        setRescheduleTarget(null);
      } else {
        await createClassTeacherPtm(token, {
          studentId: activeStudentId,
          meetingDate: ptmDate,
          startTime: ptmStart,
          endTime: ptmEnd,
          meetingMode: ptmMode,
          location: ptmLocation,
          meetingLink: ptmLink,
          agenda: ptmAgenda,
        });
        setNotice("PTM scheduled and invitation sent to parent.");
      }
      setPtmAgenda("");
      setPtmLocation("");
      setPtmLink("");
      await ptmQuery.refetch();
    } catch (err) {
      setError(err.message || "Could not schedule PTM.");
    } finally {
      setSavingPtm(false);
    }
  }

  async function handleCancelPtm(meetingId) {
    setError("");
    setNotice("");
    try {
      await updateClassTeacherPtm(token, meetingId, { status: "Cancelled" });
      setNotice("PTM cancelled and parent notified.");
      await ptmQuery.refetch();
    } catch (err) {
      setError(err.message || "Could not cancel PTM.");
    }
  }

  const tabs = [
    { id: "messages", label: "Direct Messaging" },
    { id: "remarks", label: "Conduct & Behavior Remarks" },
    { id: "ptm", label: "Schedule PTM" },
    { id: "follow-ups", label: "Follow-ups & Reminders" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Parent Communication"
        context={session?.name || "Class Teacher portal"}
        description="Send in-app messages to verified guardians, record student remarks, schedule PTMs, and track follow-ups."
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Parent communication sections">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => {
              setTab(item.id);
              setError("");
              setNotice("");
            }}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === item.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {studentsQuery.isError ? (
        <DataState kind="error" onRetry={studentsQuery.refetch}>
          {studentsQuery.error?.message || "Only assigned Class Teachers can access Parent Communication."}
        </DataState>
      ) : null}

      {error && (
        <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">
          {notice}
        </p>
      )}

      {tab !== "follow-ups" && students.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4">
          <label className="grid min-w-64 gap-1 text-sm font-semibold">
            Select student
            <select
              value={activeStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="h-10 rounded-md border bg-background px-2 font-normal"
            >
              {students.map((s) => (
                <option key={s.studentId} value={s.studentId}>
                  {s.fullName} ({s.admissionNumber}) · {s.className} {s.sectionName}
                </option>
              ))}
            </select>
          </label>
          {activeStudent && (
            <div className="text-xs text-muted-foreground">
              <div className="font-semibold text-foreground">
                Guardian: {activeStudent.guardianName || "—"}
              </div>
              <div>
                {activeStudent.guardianPhone || "No phone"}
                {activeStudent.guardianEmail ? ` · ${activeStudent.guardianEmail}` : ""}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: DIRECT MESSAGING */}
      {tab === "messages" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
          <Panel title="Send in-app message" description="Delivered to the parent’s in-app Parent Communication inbox.">
            <form onSubmit={handleSendMessage} className="space-y-3 p-4">
              <label className="grid gap-1 text-sm font-semibold">
                Message category
                <select
                  value={msgCategory}
                  onChange={(e) => setMsgCategory(e.target.value)}
                  className="h-10 rounded-md border bg-background px-2 font-normal"
                >
                  {MESSAGE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </label>

              <label className="grid gap-1 text-sm font-semibold">
                Message
                <textarea
                  required
                  rows={4}
                  maxLength={2000}
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Write a clear message for the parent or guardian…"
                  className="rounded-md border bg-background p-2 font-normal"
                />
              </label>

              <Button type="submit" disabled={sendingMsg || !activeStudentId}>
                <Send size={14} /> {sendingMsg ? "Sending…" : "Send message"}
              </Button>
            </form>
          </Panel>

          <Panel title="Message history" description="In-app messages sent for your assigned class students">
            {messagesQuery.isPending ? (
              <DataState kind="loading">Loading messages…</DataState>
            ) : (
              <div className="overflow-x-auto">
                <WorkspaceTable
                  caption="Sent parent messages"
                  columns={[
                    { label: "Student" },
                    { label: "Category" },
                    { label: "Message" },
                    { label: "Channel & status" },
                    { label: "Sent" },
                  ]}
                  empty="No messages sent yet."
                >
                  {(messagesQuery.data?.messages ?? []).map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="font-semibold">{m.studentName}</div>
                        <div className="text-xs text-muted-foreground">{m.recipientName}</div>
                      </td>
                      <td className="whitespace-nowrap text-xs">{m.category}</td>
                      <td className="max-w-xs break-words text-xs">{m.message}</td>
                      <td>
                        <StatusPill tone="info">In-app · {m.status}</StatusPill>
                      </td>
                      <td className="whitespace-nowrap text-xs text-muted-foreground">
                        {m.sentAt ? new Date(m.sentAt).toLocaleDateString() : "—"}
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 2: CONDUCT & BEHAVIOR REMARKS */}
      {tab === "remarks" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
          <Panel title={editingRemarkId ? "Edit remark" : "Add student remark"}>
            <form onSubmit={handleSaveRemark} className="space-y-3 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold">
                  Category
                  <select
                    value={remarkCategory}
                    onChange={(e) => setRemarkCategory(e.target.value)}
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  >
                    {REMARK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1 text-sm font-semibold">
                  Date
                  <input
                    type="date"
                    required
                    value={remarkDate}
                    onChange={(e) => setRemarkDate(e.target.value)}
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  />
                </label>
              </div>

              <label className="grid gap-1 text-sm font-semibold">
                Remark title
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={remarkTitle}
                  onChange={(e) => setRemarkTitle(e.target.value)}
                  placeholder="Short summary title"
                  className="h-10 rounded-md border bg-background px-2 font-normal"
                />
              </label>

              <label className="grid gap-1 text-sm font-semibold">
                Detailed observation
                <textarea
                  required
                  rows={3}
                  maxLength={2000}
                  value={remarkDesc}
                  onChange={(e) => setRemarkDesc(e.target.value)}
                  className="rounded-md border bg-background p-2 font-normal"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold">
                  Priority
                  <select
                    value={remarkPriority}
                    onChange={(e) => setRemarkPriority(e.target.value)}
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                  </select>
                </label>

                <label className="grid gap-1 text-sm font-semibold">
                  Visibility
                  <select
                    value={remarkVisibility}
                    onChange={(e) => setRemarkVisibility(e.target.value)}
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  >
                    <option value="internal">Internal teacher note (private)</option>
                    <option value="parent">Parent-visible remark</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={followUpRequired}
                    onChange={(e) => setFollowUpRequired(e.target.checked)}
                  />
                  Follow-up required
                </label>

                {followUpRequired && (
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    Follow-up date
                    <input
                      type="date"
                      required
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      className="h-9 rounded-md border bg-background px-2 font-normal"
                    />
                  </label>
                )}
              </div>

              <div className="flex gap-2">
                <Button type="submit" disabled={savingRemark || !activeStudentId}>
                  {savingRemark ? "Saving…" : editingRemarkId ? "Update remark" : "Save remark"}
                </Button>
                {editingRemarkId && (
                  <Button type="button" variant="outline" onClick={resetRemarkForm}>
                    Cancel edit
                  </Button>
                )}
              </div>
            </form>
          </Panel>

          <Panel title="Student remark history">
            {remarksQuery.isPending ? (
              <DataState kind="loading">Loading remarks…</DataState>
            ) : (
              <div className="space-y-2 p-4">
                {!(remarksQuery.data?.remarks ?? []).length ? (
                  <DataState>No remarks recorded for this student.</DataState>
                ) : (
                  remarksQuery.data.remarks.map((r) => (
                    <div key={r.id} className="rounded-lg border border-border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">{r.title}</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill tone={r.priority === "important" ? "warning" : "muted"}>
                            {r.category}
                          </StatusPill>
                          <StatusPill tone={r.visibility === "parent" ? "info" : "muted"}>
                            {r.visibility === "parent" ? "Parent-visible" : "Internal"}
                          </StatusPill>
                          <Button type="button" size="sm" variant="outline" onClick={() => startEditRemark(r)}>
                            <Edit3 size={13} /> Edit
                          </Button>
                        </div>
                      </div>
                      <p className="mt-1 text-xs">{r.description}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {r.remarkDate} · Created by {r.createdByName}
                        {r.followUpRequired ? ` · Follow-up (${r.followUpStatus}) due ${r.followUpDate}` : ""}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 3: SCHEDULE PTM */}
      {tab === "ptm" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <Panel title={rescheduleTarget ? "Reschedule PTM" : "Schedule PTM"}>
            <form onSubmit={handleSavePtm} className="space-y-3 p-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-sm font-semibold">
                  Meeting date
                  <input
                    type="date"
                    required
                    value={ptmDate}
                    onChange={(e) => setPtmDate(e.target.value)}
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Start time
                  <input
                    type="time"
                    required
                    value={ptmStart}
                    onChange={(e) => setPtmStart(e.target.value)}
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  End time
                  <input
                    type="time"
                    required
                    value={ptmEnd}
                    onChange={(e) => setPtmEnd(e.target.value)}
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  />
                </label>
              </div>

              <label className="grid gap-1 text-sm font-semibold">
                Meeting mode
                <select
                  value={ptmMode}
                  onChange={(e) => setPtmMode(e.target.value)}
                  className="h-10 rounded-md border bg-background px-2 font-normal"
                >
                  <option value="in-person">In-person</option>
                  <option value="online">Online</option>
                </select>
              </label>

              {ptmMode === "in-person" ? (
                <label className="grid gap-1 text-sm font-semibold">
                  Location
                  <input
                    type="text"
                    required
                    value={ptmLocation}
                    onChange={(e) => setPtmLocation(e.target.value)}
                    placeholder="e.g. Room 104 / Staff Room"
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  />
                </label>
              ) : (
                <label className="grid gap-1 text-sm font-semibold">
                  Online meeting link / details
                  <input
                    type="text"
                    required
                    value={ptmLink}
                    onChange={(e) => setPtmLink(e.target.value)}
                    placeholder="https://..."
                    className="h-10 rounded-md border bg-background px-2 font-normal"
                  />
                </label>
              )}

              <label className="grid gap-1 text-sm font-semibold">
                Agenda / remarks
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={ptmAgenda}
                  onChange={(e) => setPtmAgenda(e.target.value)}
                  placeholder="Discussion topics for the parent…"
                  className="rounded-md border bg-background p-2 font-normal"
                />
              </label>

              <div className="flex gap-2">
                <Button type="submit" disabled={savingPtm || !activeStudentId}>
                  <Calendar size={14} />{" "}
                  {savingPtm ? "Saving…" : rescheduleTarget ? "Save reschedule" : "Send PTM invite"}
                </Button>
                {rescheduleTarget && (
                  <Button type="button" variant="outline" onClick={() => setRescheduleTarget(null)}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </Panel>

          <Panel title="Scheduled PTMs" description="Overlapping teacher time slots are automatically blocked.">
            {ptmQuery.isPending ? (
              <DataState kind="loading">Loading PTMs…</DataState>
            ) : (
              <div className="overflow-x-auto">
                <WorkspaceTable
                  caption="Class teacher PTM schedule"
                  columns={[
                    { label: "Student" },
                    { label: "Date & time" },
                    { label: "Mode" },
                    { label: "Status" },
                    { label: "Actions" },
                  ]}
                  empty="No PTMs scheduled yet."
                >
                  {(ptmQuery.data?.meetings ?? []).map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="font-semibold">{m.studentName}</div>
                        <div className="text-xs text-muted-foreground">{m.guardianName}</div>
                      </td>
                      <td className="whitespace-nowrap tabular-nums text-xs">
                        <div>{m.meetingDate}</div>
                        <div className="text-muted-foreground">{m.startTime}–{m.endTime}</div>
                      </td>
                      <td className="text-xs capitalize">{m.meetingMode}</td>
                      <td>
                        <StatusPill tone={m.status === "Cancelled" ? "error" : m.status === "Confirmed" ? "success" : "warning"}>
                          {m.rescheduleRequested ? "Reschedule requested" : m.status}
                        </StatusPill>
                        {m.rescheduleReason && (
                          <div className="mt-1 text-[11px] text-muted-foreground">{m.rescheduleReason}</div>
                        )}
                      </td>
                      <td>
                        {!["Completed", "Cancelled"].includes(m.status) && (
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setRescheduleTarget(m);
                                setSelectedStudentId(m.studentId);
                                setPtmDate(m.meetingDate);
                                setPtmStart(m.startTime);
                                setPtmEnd(m.endTime);
                                setPtmMode(m.meetingMode);
                                setPtmLocation(m.location || "");
                                setPtmLink(m.meetingLink || "");
                                setPtmAgenda(m.agenda || "");
                              }}
                            >
                              Reschedule
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleCancelPtm(m.id)}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 4: FOLLOW-UPS & REMINDERS */}
      {tab === "follow-ups" && (
        followUpsQuery.isPending ? (
          <DataState kind="loading">Loading follow-ups and reminders…</DataState>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Overdue & pending follow-ups">
              <div className="space-y-2 p-4">
                {[...(followUpsQuery.data?.overdueFollowUps ?? []), ...(followUpsQuery.data?.pendingFollowUps ?? [])].length === 0 ? (
                  <DataState>No pending follow-ups.</DataState>
                ) : (
                  [...(followUpsQuery.data?.overdueFollowUps ?? []), ...(followUpsQuery.data?.pendingFollowUps ?? [])].map((item) => {
                    const isOverdue = followUpsQuery.data?.overdueFollowUps?.some((o) => o.id === item.id);
                    return (
                      <div key={item.id} className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm">
                        <div>
                          <div className="flex items-center gap-2 font-semibold">
                            <span>{item.studentName}</span>
                            <StatusPill tone={isOverdue ? "error" : "warning"}>
                              {isOverdue ? "Overdue" : "Pending"} · {item.followUpDate}
                            </StatusPill>
                          </div>
                          <p className="text-xs text-muted-foreground">{item.title}: {item.description}</p>
                        </div>
                        <Button type="button" size="sm" variant="outline" onClick={() => handleMarkFollowUpDone(item.id)}>
                          <CheckCircle2 size={13} /> Done
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            </Panel>

            <Panel title="Upcoming PTMs & parent responses">
              <div className="space-y-2 p-4">
                {(followUpsQuery.data?.upcomingPtms ?? []).length === 0 ? (
                  <DataState>No upcoming PTMs.</DataState>
                ) : (
                  followUpsQuery.data.upcomingPtms.map((m) => (
                    <div key={m.id} className="rounded-lg border p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <MessageSquare size={14} className="text-primary" /> {m.studentName}
                        </span>
                        <StatusPill tone={m.rescheduleRequested ? "warning" : m.status === "Confirmed" ? "success" : "info"}>
                          {m.rescheduleRequested ? "Reschedule requested" : m.status}
                        </StatusPill>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {m.meetingDate} · {m.startTime}–{m.endTime} ({m.meetingMode})
                      </p>
                      {m.parentResponseNote && (
                        <p className="mt-1 text-xs">Parent note: {m.parentResponseNote}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </Panel>
          </div>
        )
      )}
    </div>
  );
}
