import { useEffect, useState } from "react";
import { BookOpen, CalendarDays, Pencil, Users } from "lucide-react";
import {
  downloadAcademicDocument, fetchAdminSubstitutions, fetchAdminSyllabi, fetchAdminTimetable, fetchStudentLessonMaterials, fetchStudentSyllabi, fetchStudentTimetable,
  fetchTeacherSyllabi,
  fetchTeacherWeeklyTimetableContext,
  fetchTeacherLessonMaterials, fetchTeacherLessonPlanHistory, fetchTeacherLessonPlans, fetchTeacherSyllabusHistory, fetchTeacherTimetable,
  revokeAdminSubstitution, saveAdminSubstitution,
  saveTeacherLessonPlan, setAdminSyllabusActive, uploadLessonMaterial, uploadTeacherSyllabus,
} from "@/api/timetable.api.js";
import { AdminWeeklyTimetableBuilder } from "@/features/timetable/AdminWeeklyTimetableBuilder.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

const inputClass = "h-11 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function isBreakPeriod(period) {
  const lower = String(period?.name ?? "").trim().toLowerCase();
  return lower.includes("lunch") || lower.includes("break") || lower.includes("recess");
}

function schoolToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function FormField({ label, children }) {
  return <label className="grid min-w-0 gap-1.5 text-sm font-semibold">{label}{children}</label>;
}

function EntryTable({ entries, empty, actions }) {
  return <WorkspaceTable caption="Timetable entries" columns={[{ label: "Day" }, { label: "Time" }, { label: "Class / section" }, { label: "Subject" }, { label: "Teacher / room" }, ...(actions ? [{ label: "Actions" }] : [])]} empty={empty}>
    {entries.map((entry) => <tr key={entry.id}>
      <td>{weekdays[entry.dayOfWeek - 1]}</td><td className="whitespace-nowrap">{entry.startsAt}–{entry.endsAt}</td>
      <td>{entry.className} · {entry.sectionName}</td><td>{entry.subjectName}</td>
      <td>{entry.teacherName}{entry.roomName ? ` · ${entry.roomName}` : ""}{entry.isSubstitution ? <span className="ml-2 rounded bg-muted px-2 py-0.5 text-xs">Substitution</span> : null}</td>
      {actions && <td><div className="flex flex-wrap gap-2">{actions(entry)}</div></td>}
    </tr>)}
  </WorkspaceTable>;
}

export function TimetablePage({ token, role, data, session, initialSectionId }) {
  if (role === "admin" || role === "principal") return <AdminTimetable token={token} data={data} session={session} />;
  if (role === "teacher") return <TeacherTimetable token={token} session={session} initialSectionId={initialSectionId} />;
  return <StudentTimetable token={token} />;
}

function AdminTimetable({ token, data = {}, session }) {
  const [entries, setEntries] = useState([]);
  const [substitutions, setSubstitutions] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminTab, setAdminTab] = useState("builder");
  const [subForm, setSubForm] = useState({ timetableEntryId: "", substituteStaffIdentityId: "", date: schoolToday(), startsAt: "09:00", endsAt: "09:45" });
  const sessionId = session?.id ?? "";
  const requestKey = token + ":" + sessionId + ":" + attempt;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchAdminTimetable(token, { academicSessionId: sessionId }, controller.signal),
      fetchAdminSubstitutions(token, sessionId, controller.signal),
      fetchAdminSyllabi(token, controller.signal),
    ]).then(([schedule, replacements, syllabusData]) => {
      if (!controller.signal.aborted) { setEntries(schedule.entries); setSubstitutions(replacements.substitutions); setSyllabi(syllabusData.syllabi); setError(""); }
    }).catch((failure) => { if (!controller.signal.aborted) { setError(failure.message); } });
    return () => controller.abort();
  }, [token, requestKey, sessionId]);

  async function submitSubstitution(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { await saveAdminSubstitution(token, subForm); setNotice("Teacher substitution saved."); setAttempt((n) => n + 1); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function revoke(id) {
    setBusy(true); setError("");
    try { await revokeAdminSubstitution(token, id); setNotice("Substitution revoked."); setAttempt((n) => n + 1); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function setSyllabusStatus(item) {
    setBusy(true); setError(""); setNotice("");
    try {
      await setAdminSyllabusActive(token, item.id, !item.isActive);
      setNotice(item.isActive ? "Syllabus disabled for student access." : "Syllabus restored.");
      setAttempt((n) => n + 1);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <div className="space-y-4">
    <PageHeader title="Timetable & lessons" context={session?.name} description="Configure school bell timings, build weekly class schedules, and manage substitutions and syllabi." />
    <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Timetable sections">
      {[
        { id: "builder", label: "Weekly timetable", icon: CalendarDays },
        { id: "substitutions", label: `Substitutions (${substitutions.length})`, icon: Users },
        { id: "syllabi", label: `Teacher syllabi (${syllabi.length})`, icon: BookOpen },
      ].map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={adminTab === id}
          onClick={() => setAdminTab(id)}
          className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
            adminTab === id
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <Icon size={15} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
    {error && <DataState kind="error" onRetry={() => setAttempt((n) => n + 1)}>{error}</DataState>}
    {notice && <p role="status" className="rounded-lg bg-success-surface px-4 py-3 text-sm text-success-foreground">{notice}</p>}
    {adminTab === "builder" && (
      <AdminWeeklyTimetableBuilder token={token} data={data} session={session} publishedEntries={entries} onPublished={() => setAttempt((n) => n + 1)} />
    )}
    {adminTab === "syllabi" && (
      <Panel title="Teacher syllabi" description="Private syllabus files for this school.">
        <WorkspaceTable caption="Teacher syllabi" columns={[{ label: "Session" }, { label: "Class / section" }, { label: "Subject" }, { label: "Teacher" }, { label: "Document" }, { label: "Uploaded" }, { label: "Actions" }]} empty="No syllabi have been uploaded.">
          {syllabi.map((item) => <tr key={item.id}><td>{item.sessionName}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.teacherName}</td><td>{item.fileName} · v{item.version} {item.isActive ? "" : "(disabled)"}</td><td>{new Date(item.uploadedAt).toLocaleDateString()}</td><td><div className="flex gap-2"><Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "syllabus", item.id, item.fileName)}>Download</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setSyllabusStatus(item)}>{item.isActive ? "Disable" : "Restore"}</Button></div></td></tr>)}
        </WorkspaceTable>
      </Panel>
    )}
    {adminTab === "substitutions" && (() => {
      const selectedEntry = entries.find((item) => item.id === subForm.timetableEntryId) ?? null;
      const rankedTeachers = (data.staff ?? [])
        .filter((item) => item.isActive && item.roles?.includes("teacher") && item.id !== selectedEntry?.staffIdentityId)
        .map((teacher) => {
          const isBusy = selectedEntry
            ? entries.some((e) => e.isActive !== false && e.staffIdentityId === teacher.id && e.dayOfWeek === selectedEntry.dayOfWeek && e.startsAt < selectedEntry.endsAt && e.endsAt > selectedEntry.startsAt)
            : false;
          const dailyLoad = selectedEntry
            ? entries.filter((e) => e.isActive !== false && e.staffIdentityId === teacher.id && e.dayOfWeek === selectedEntry.dayOfWeek).length
            : 0;
          const teachesSameSubject = selectedEntry
            ? (data.assignments ?? []).some((a) => a.isActive && a.staffIdentityId === teacher.id && a.subjectId === selectedEntry.subjectId)
            : false;
          return { teacher, isBusy, dailyLoad, teachesSameSubject };
        })
        .sort((a, b) => {
          if (a.isBusy !== b.isBusy) return a.isBusy ? 1 : -1;
          if (a.teachesSameSubject !== b.teachesSameSubject) return a.teachesSameSubject ? -1 : 1;
          if (a.dailyLoad !== b.dailyLoad) return a.dailyLoad - b.dailyLoad;
          return (a.teacher.fullName ?? a.teacher.name ?? "").localeCompare(b.teacher.fullName ?? b.teacher.name ?? "");
        });

      return (
        <Panel title="Teacher substitutions" description="Select a lesson to see ranked free cover teachers by subject familiarity and daily workload.">
          <form className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-6" onSubmit={submitSubstitution}>
            <FormField label="Schedule entry">
              <SelectField
                required
                value={subForm.timetableEntryId}
                onChange={(e) => {
                  const chosen = entries.find((item) => item.id === e.target.value);
                  setSubForm({
                    ...subForm,
                    timetableEntryId: e.target.value,
                    startsAt: chosen?.startsAt ?? subForm.startsAt,
                    endsAt: chosen?.endsAt ?? subForm.endsAt,
                  });
                }}
              >
                <option value="">Choose a schedule entry</option>
                {entries.map((item) => <option key={item.id} value={item.id}>{weekdays[item.dayOfWeek - 1]} {item.startsAt} · {item.className} {item.sectionName} · {item.subjectName}</option>)}
              </SelectField>
            </FormField>
            <FormField label="Substitute (ranked)">
              <SelectField required value={subForm.substituteStaffIdentityId} onChange={(e) => setSubForm({ ...subForm, substituteStaffIdentityId: e.target.value })}>
                <option value="">Choose a cover teacher</option>
                {rankedTeachers.map(({ teacher, isBusy, dailyLoad, teachesSameSubject }) => (
                  <option key={teacher.id} value={teacher.id} disabled={isBusy}>
                    {teacher.fullName ?? teacher.name}
                    {selectedEntry ? ` · ${isBusy ? "BUSY" : teachesSameSubject ? "Free · Same subject" : "Free"} (${dailyLoad} today)` : ""}
                  </option>
                ))}
              </SelectField>
            </FormField>
            <FormField label="Date"><input className={inputClass} type="date" min={session?.startDate} max={session?.endDate} required value={subForm.date} onChange={(e) => setSubForm({ ...subForm, date: e.target.value })} /></FormField>
            <FormField label="Starts"><input className={inputClass} type="time" required value={subForm.startsAt} onChange={(e) => setSubForm({ ...subForm, startsAt: e.target.value })} /></FormField>
            <FormField label="Ends"><input className={inputClass} type="time" required value={subForm.endsAt} onChange={(e) => setSubForm({ ...subForm, endsAt: e.target.value })} /></FormField>
            <div className="flex items-end"><Button type="submit" disabled={busy || !entries.length}>Save substitution</Button></div>
          </form>
          <WorkspaceTable caption="Teacher substitutions" columns={[{ label: "Date" }, { label: "Class / section" }, { label: "Subject" }, { label: "Teacher" }, { label: "Time" }, { label: "Status" }, { label: "Actions" }]} empty="No substitutions are recorded for this session.">
            {substitutions.map((item) => <tr key={item.id}><td>{item.substitutionDate}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.originalTeacherName} → {item.substituteTeacherName}</td><td>{item.startsAt}–{item.endsAt}</td><td>{item.status}</td><td>{item.status === "approved" && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => revoke(item.id)}>Revoke</Button>}</td></tr>)}
          </WorkspaceTable>
        </Panel>
      );
    })()}
  </div>;
}
function TeacherTimetable({ token, session, initialSectionId = "" }) {
  const [classTimetableLoad, setClassTimetableLoad] = useState({ sessionId: "", data: null, error: "" });
  const [classTimetableAttempt, setClassTimetableAttempt] = useState(0);
  const [date, setDate] = useState(schoolToday());
  const [schedule, setSchedule] = useState(null);
  const [plans, setPlans] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [planId, setPlanId] = useState("");
  const [form, setForm] = useState({ teacherAssignmentId: "", lessonDate: date, title: "", content: "", expectedVersion: 0 });
  const [history, setHistory] = useState(null);
  const [syllabusHistory, setSyllabusHistory] = useState(null);
  const [materialList, setMaterialList] = useState(null);
  const key = `${token}:${session?.id ?? ""}:${date}:${attempt}`;

  useEffect(() => {
    if (!session?.id) return undefined;
    const controller = new AbortController();
    fetchTeacherWeeklyTimetableContext(token, session.id, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setClassTimetableLoad({ sessionId: session.id, data: result, error: "" }); })
      .catch((failure) => { if (!controller.signal.aborted) setClassTimetableLoad({ sessionId: session.id, data: null, error: failure.message }); });
    return () => controller.abort();
  }, [token, session?.id, classTimetableAttempt]);

  useEffect(() => {
    if (!session?.id) return undefined;
    const controller = new AbortController();
    Promise.all([fetchTeacherTimetable(token, session?.id, date, controller.signal), fetchTeacherLessonPlans(token, date, controller.signal), fetchTeacherSyllabi(token, controller.signal)])
      .then(([result, saved, syllabusData]) => { if (!controller.signal.aborted) { setSchedule(result); setPlans(saved.plans); setSyllabi(syllabusData.syllabi); setLoadedKey(key); setError(""); } })
      .catch((failure) => { if (!controller.signal.aborted) { setLoadedKey(key); setError(failure.message); } });
    return () => controller.abort();
  }, [token, session?.id, date, key]);

  function editPlan(plan) {
    setPlanId(plan.id); setForm({ teacherAssignmentId: plan.teacherAssignmentId, lessonDate: plan.lessonDate, title: plan.title, content: plan.summary ?? plan.content ?? "", expectedVersion: plan.version }); setHistory(null);
  }
  async function savePlan(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const assignmentEntry = eligibleEntries.find((item) => item.teacherAssignmentId === form.teacherAssignmentId);
    if (!assignmentEntry) { setBusy(false); setError("Choose one of your assigned class and subject entries."); return; }
    const payload = {
      sessionId: assignmentEntry.sessionId ?? assignmentEntry.academicSessionId ?? session?.id,
      classId: assignmentEntry.classId,
      sectionId: assignmentEntry.sectionId,
      subjectId: assignmentEntry.subjectId,
      lessonDate: form.lessonDate,
      title: form.title,
      summary: form.content,
      expectedVersion: form.expectedVersion,
    };
    try { await saveTeacherLessonPlan(token, payload, planId || undefined); setNotice(planId ? "Lesson plan updated." : "Lesson plan saved."); setPlanId(""); setForm({ teacherAssignmentId: "", lessonDate: date, title: "", content: "", expectedVersion: 0 }); setAttempt((n) => n + 1); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function showHistory(id) {
    setError("");
    try { const result = await fetchTeacherLessonPlanHistory(token, id); setHistory(result.history); }
    catch (failure) { setError(failure.message); }
  }
  async function uploadSyllabus(assignmentId, file) {
    if (!file) return;
    setError(""); setNotice(""); setBusy(true);
    try { await uploadTeacherSyllabus(token, assignmentId, file); setNotice("Syllabus uploaded."); setAttempt((n) => n + 1); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function uploadMaterial(savedPlanId, file) {
    if (!file) return;
    setError(""); setNotice(""); setBusy(true);
    try { await uploadLessonMaterial(token, savedPlanId, file); setNotice("Lesson material uploaded."); setAttempt((n) => n + 1); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function showSyllabusHistory(assignmentId) {
    setError("");
    try { const result = await fetchTeacherSyllabusHistory(token, assignmentId); setSyllabusHistory(result.history); }
    catch (failure) { setError(failure.message); }
  }
  async function showMaterials(savedPlanId) {
    setError("");
    try { const result = await fetchTeacherLessonMaterials(token, savedPlanId); setMaterialList(result.materials); }
    catch (failure) { setError(failure.message); }
  }
  const entries = loadedKey === key ? schedule?.entries ?? [] : [];
  const substitutionsForDate = new Map((loadedKey === key ? schedule?.substitutions ?? [] : [])
    .filter((item) => item.substitutionDate === date && item.status === "approved")
    .map((item) => [item.timetableEntryId, item]));
  const displayedEntries = entries.map((entry) => {
    const substitution = substitutionsForDate.get(entry.id);
    return substitution ? { ...entry, teacherName: substitution.substituteTeacherName, isSubstitution: true } : entry;
  });
  const assignedEntryIds = new Set(entries.map((entry) => entry.id));
  for (const substitution of substitutionsForDate.values()) {
    if (assignedEntryIds.has(substitution.timetableEntryId)) continue;
    const substitutionDay = new Date(`${substitution.substitutionDate}T12:00:00+05:30`).getDay() || 7;
    displayedEntries.push({
      id: `substitution:${substitution.id}`,
      dayOfWeek: substitutionDay,
      startsAt: substitution.startsAt,
      endsAt: substitution.endsAt,
      className: substitution.className,
      sectionName: substitution.sectionName,
      subjectName: substitution.subjectName,
      teacherName: substitution.substituteTeacherName,
      isSubstitution: true,
    });
  }
  const eligibleEntries = entries.filter((item) => !item.isSubstitution || item.substitutionDate === date);
  const classTimetable = classTimetableLoad.sessionId === session?.id ? classTimetableLoad.data : null;
  const classTimetableError = classTimetableLoad.sessionId === session?.id ? classTimetableLoad.error : "";

  return <div className="space-y-4">
    <PageHeader title="Timetable & lessons" context={session?.name} description="View your assigned schedule and prepare lesson plans." />
    <Panel title="My class timetable" description="Create and publish the weekly timetable for your assigned Class Teacher sections. Your personal subject-teacher schedule stays separate.">
      {!session?.id ? <DataState kind="error">No academic session is available. Confirm the active session and Class Teacher assignment in MongoDB.</DataState>
        : classTimetableError ? <DataState kind="error" onRetry={() => setClassTimetableAttempt((value) => value + 1)}>{classTimetableError}</DataState>
        : !classTimetable ? <DataState kind="loading">Loading Class Teacher assignments…</DataState>
          : !classTimetable.classTeacherSections?.length ? <DataState>No Class Teacher assignments are available for this session.</DataState>
            : <AdminWeeklyTimetableBuilder key={`teacher-${session?.id ?? ""}-${initialSectionId}`} token={token} data={classTimetable} session={session} publishedEntries={classTimetable.publishedEntries} workflow="teacher" initialSectionId={initialSectionId} />}
    </Panel>
    {error && <DataState kind="error" onRetry={() => setAttempt((n) => n + 1)}>{error}</DataState>}{notice && <p role="status" className="rounded-lg bg-success-surface px-4 py-3 text-sm">{notice}</p>}
    <Panel title="My teaching schedule" description="Your own subject assignments and substitutions, separate from the class timetable you manage." action={<div className="flex items-center gap-2 text-sm"><CalendarDays size={16} /><input aria-label="Schedule date" className={`${inputClass} w-auto`} type="date" value={date} onChange={(e) => { setDate(e.target.value); setForm((current) => ({ ...current, lessonDate: e.target.value })); }} /></div>}>
      {!session?.id ? <DataState>No academic session is available.</DataState> : loadedKey !== key ? <DataState kind="loading">Loading your schedule…</DataState> : <EntryTable entries={displayedEntries} empty="No assigned timetable entries for this session." />}
    </Panel>
    <Panel title="My syllabi" description="Upload or replace a private PDF for each active subject assignment.">
      <WorkspaceTable caption="My syllabi" columns={[{ label: "Session" }, { label: "Class / section" }, { label: "Subject" }, { label: "Current document" }, { label: "Uploaded" }, { label: "Upload / replace" }]} empty="No active subject assignments are available.">
        {syllabi.map((item) => <tr key={item.teacherAssignmentId}><td>{item.sessionName}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.fileName ? `${item.fileName} · v${item.version}` : "No syllabus"}</td><td>{item.uploadedAt ? new Date(item.uploadedAt).toLocaleDateString() : "—"}</td><td><div className="flex flex-wrap gap-2"><input aria-label={`Upload syllabus for ${item.className} ${item.sectionName} ${item.subjectName}`} type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => { uploadSyllabus(item.teacherAssignmentId, event.target.files?.[0]); event.target.value = ""; }} />{item.syllabusId && <Button type="button" size="sm" variant="outline" onClick={() => showSyllabusHistory(item.teacherAssignmentId)}>History</Button>}</div></td></tr>)}
      </WorkspaceTable>
      {syllabusHistory && <ul className="space-y-2 border-t border-border p-4">{syllabusHistory.map((version) => <li key={version.versionId} className="text-sm">Version {version.version}: {version.fileName} · {new Date(version.uploadedAt).toLocaleString()}</li>)}</ul>}
    </Panel>
    <Panel title={planId ? "Edit lesson plan" : "Save a lesson plan"} description="Only your assignment or an active substitution interval can be used.">
      <form onSubmit={savePlan} className="grid gap-3 p-4 sm:grid-cols-2">
        <FormField label="Class and subject"><SelectField required value={form.teacherAssignmentId} onChange={(e) => setForm({ ...form, teacherAssignmentId: e.target.value })}><option value="">Choose a schedule entry</option>{eligibleEntries.map((item) => <option key={`${item.id}:${item.isSubstitution}`} value={item.teacherAssignmentId}>{item.className} · {item.sectionName} · {item.subjectName}{item.isSubstitution ? " · Substitution" : ""}</option>)}</SelectField></FormField>
        <FormField label="Lesson date"><input className={inputClass} type="date" required value={form.lessonDate} onChange={(e) => setForm({ ...form, lessonDate: e.target.value })} /></FormField>
        <FormField label="Lesson title"><input className={inputClass} maxLength={160} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></FormField>
        <FormField label="Lesson notes"><textarea className={`${inputClass} min-h-28 py-2`} maxLength={10000} required value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} /></FormField>
        <div className="flex items-center gap-2"><Button type="submit" disabled={busy || !eligibleEntries.length}>{busy ? "Saving…" : planId ? "Update plan" : "Save plan"}</Button>{planId && <Button type="button" variant="outline" onClick={() => { setPlanId(""); setForm({ teacherAssignmentId: "", lessonDate: date, title: "", content: "", expectedVersion: 0 }); }}>Cancel</Button>}</div>
      </form>
    </Panel>
    <Panel title="Saved lesson plans"><WorkspaceTable caption="Saved lesson plans" columns={[{ label: "Date" }, { label: "Class / section" }, { label: "Subject" }, { label: "Lesson" }, { label: "Version" }, { label: "Actions" }]} empty={loadedKey !== key ? "Loading lesson plans…" : "No lesson plans for this date."}>
      {plans.map((plan) => <tr key={plan.id}><td>{plan.lessonDate}</td><td>{plan.className} · {plan.sectionName}</td><td>{plan.subjectName}</td><td className="max-w-64 truncate">{plan.title}</td><td>{plan.version}</td><td><div className="flex flex-wrap gap-2">{plan.canEdit && <Button type="button" size="sm" variant="outline" onClick={() => editPlan(plan)}><Pencil size={14} />Edit</Button>}<Button type="button" size="sm" variant="outline" onClick={() => showHistory(plan.id)}>History</Button><Button type="button" size="sm" variant="outline" onClick={() => showMaterials(plan.id)}>Materials</Button>{plan.canEdit && <input aria-label={`Upload material for ${plan.title}`} type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => { uploadMaterial(plan.id, event.target.files?.[0]); event.target.value = ""; }} />}</div></td></tr>)}
    </WorkspaceTable>{materialList && <div className="border-t border-border p-4"><h3 className="mb-2 font-semibold">Lesson materials</h3><ul className="space-y-2">{materialList.map((item) => <li key={item.id} className="flex items-center justify-between text-sm">{item.fileName}<Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "material", item.id, item.fileName)}>Download</Button></li>)}</ul></div>}{history && <div className="border-t border-border p-4"><h3 className="mb-2 font-semibold">Version history</h3><ul className="space-y-2">{history.map((item) => <li key={item.version} className="rounded-md bg-muted p-3 text-sm"><span className="font-semibold">Version {item.version}</span> · {item.actorName} · {new Date(item.createdAt).toLocaleString()}<p className="mt-1">{item.snapshot.title}</p></li>)}</ul></div>}{syllabusHistory && <div className="border-t border-border p-4"><h3 className="mb-2 font-semibold">Syllabus history</h3><ul className="space-y-2">{syllabusHistory.map((item) => <li key={item.versionId} className="text-sm">Version {item.version}: {item.fileName}</li>)}</ul></div>}</Panel>
  </div>;
}

function StudentTimetable({ token }) {
  const [entries, setEntries] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [section, setSection] = useState(null);
  const [view, setView] = useState("week");
  const weekdayToday = new Date().getDay();
  const [selectedDay, setSelectedDay] = useState(weekdayToday >= 1 && weekdayToday <= 6 ? weekdayToday : 1);
  const [syllabi, setSyllabi] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const load = () => Promise.all([fetchStudentTimetable(token, controller.signal), fetchStudentSyllabi(token, controller.signal), fetchStudentLessonMaterials(token, controller.signal)])
      .then(([result, syllabusData, materialData]) => { if (!controller.signal.aborted) { setEntries(result.entries ?? []); setPeriods(result.periods ?? []); setSection(result.section ?? null); setSyllabi(syllabusData.syllabi); setMaterials(materialData.materials); setLoaded(true); setError(""); } })
      .catch((failure) => { if (!controller.signal.aborted) { setError(failure.message); setLoaded(true); } });
    load();
    const refreshOnFocus = () => { if (document.visibilityState === "visible") load(); };
    const refreshTimer = window.setInterval(load, 60000);
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => { controller.abort(); window.clearInterval(refreshTimer); window.removeEventListener("focus", refreshOnFocus); document.removeEventListener("visibilitychange", refreshOnFocus); };
  }, [token, attempt]);
  const week = weekdays.slice(0, 6);
  const orderedPeriods = [...periods].sort((left, right) => left.sortOrder - right.sortOrder);
  const entryFor = (periodId, day) => entries.find((entry) => entry.periodId === periodId && entry.dayOfWeek === day);
  return <div className="space-y-4"><PageHeader title="My timetable" description="Read-only schedule for your current class and section." />
    {error ? <DataState kind="error" onRetry={() => { setLoaded(false); setAttempt((n) => n + 1); }}>{error}</DataState> : !loaded ? <DataState kind="loading">Loading your timetable…</DataState> : <Panel title="My published timetable" description={section ? `${section.className} · ${section.name}${section.sessionName ? ` · ${section.sessionName}` : ""}` : "Your timetable follows your active class placement."}>
      <div className="flex flex-wrap items-end gap-3 border-b border-border p-4">
        <label className="grid gap-1 text-sm font-semibold">View<SelectField value={view} onChange={(event) => setView(event.target.value)}><option value="week">Weekly</option><option value="day">Daily</option></SelectField></label>
        {view === "day" && <label className="grid gap-1 text-sm font-semibold">Weekday<SelectField value={selectedDay} onChange={(event) => setSelectedDay(Number(event.target.value))}>{week.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}</SelectField></label>}
        <p className="text-sm text-muted-foreground">Published changes refresh when you return to this page and every minute while it is open.</p>
      </div>
      {!section ? <DataState>No active class placement was found for your account.</DataState>
        : !orderedPeriods.length ? <DataState>No timetable periods are configured for your class.</DataState>
          : view === "day" ? <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">{orderedPeriods.map((period) => {
            if (isBreakPeriod(period)) {
              return <article key={period.id} className="flex min-h-28 flex-col justify-center rounded-lg border border-warning/40 bg-warning-surface/80 p-4 text-warning-foreground"><p className="text-xs font-bold uppercase opacity-80">{period.startsAt}–{period.endsAt}</p><p className="mt-1.5 text-base font-bold">{period.name}</p></article>;
            }
            const entry = entryFor(period.id, selectedDay);
            return <article key={period.id} className="min-h-28 rounded-lg border border-border p-4"><p className="text-xs font-bold uppercase text-muted-foreground">{period.name} · {period.startsAt}–{period.endsAt}</p>{entry ? <><p className="mt-2 font-bold">{entry.subjectName}</p><p className="text-sm">{entry.teacherName}</p><p className="text-sm text-muted-foreground">{entry.roomName || "Room not assigned"}</p></> : <p className="mt-3 font-bold text-muted-foreground">FREE</p>}</article>;
          })}</div>
            : <div className="overflow-x-auto p-4"><div className="grid min-w-[54rem] grid-cols-[8rem_repeat(6,minmax(7rem,1fr))] gap-2"><div className="p-2 text-xs font-semibold uppercase text-muted-foreground">Period</div>{week.map((day) => <div key={day} className="p-2 text-sm font-bold">{day}</div>)}{orderedPeriods.map((period) => isBreakPeriod(period) ? <div key={period.id} className="col-span-full flex items-center justify-between rounded-md border border-warning/35 bg-warning-surface/80 px-3 py-2 text-xs font-semibold text-warning-foreground"><span>{period.name}</span><span className="tabular-nums opacity-85">{period.startsAt}–{period.endsAt} · Break across all days</span></div> : <div key={period.id} className="contents"><div className="rounded-md bg-muted p-2 text-xs"><p className="font-bold">{period.name}</p><p>{period.startsAt}–{period.endsAt}</p></div>{week.map((day, index) => { const entry = entryFor(period.id, index + 1); return <article key={`${period.id}:${day}`} className="min-h-24 rounded-lg border border-border p-2">{entry ? <><p className="font-bold">{entry.subjectName}</p><p className="mt-1 text-xs">{entry.teacherName}</p>{entry.roomName && <p className="text-xs text-muted-foreground">{entry.roomName}</p>}</> : <p className="mt-5 text-center text-xs font-bold text-muted-foreground">FREE</p>}</article>; })}</div>)}</div></div>}
    </Panel>}
    {loaded && !error && <>
      <Panel title="My syllabus"><WorkspaceTable caption="My syllabus documents" columns={[{ label: "Session" }, { label: "Class / section" }, { label: "Subject" }, { label: "Document" }, { label: "Uploaded" }, { label: "Actions" }]} empty="No syllabus is available for your placement.">
        {syllabi.map((item) => <tr key={item.id}><td>{item.sessionName}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.fileName}</td><td>{new Date(item.uploadedAt).toLocaleDateString()}</td><td><Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "syllabus", item.id, item.fileName, true)}>Download</Button></td></tr>)}
      </WorkspaceTable></Panel>
      <Panel title="Lesson materials"><WorkspaceTable caption="Lesson materials" columns={[{ label: "Lesson date" }, { label: "Lesson" }, { label: "Class / section" }, { label: "Subject" }, { label: "Document" }, { label: "Actions" }]} empty="No lesson materials are available for your placement.">
        {materials.map((item) => <tr key={item.id}><td>{item.lessonDate}</td><td>{item.lessonTitle}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.fileName}</td><td><Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "material", item.id, item.fileName, true)}>Download</Button></td></tr>)}
      </WorkspaceTable></Panel>
    </>}
  </div>;
}
