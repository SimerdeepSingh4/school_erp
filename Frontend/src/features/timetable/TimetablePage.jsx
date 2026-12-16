import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Pencil, Plus, Trash2 } from "lucide-react";
import {
  downloadAcademicDocument, fetchAdminSubstitutions, fetchAdminSyllabi, fetchAdminTimetable, fetchStudentLessonMaterials, fetchStudentSyllabi, fetchStudentTimetable,
  fetchTeacherSyllabi,
  fetchTeacherLessonMaterials, fetchTeacherLessonPlanHistory, fetchTeacherLessonPlans, fetchTeacherSyllabusHistory, fetchTeacherTimetable,
  removeAdminTimetableEntry, revokeAdminSubstitution, saveAdminSubstitution,
  saveAdminTimetableEntry, saveTeacherLessonPlan, setAdminSyllabusActive, uploadLessonMaterial, uploadTeacherSyllabus,
} from "@/api/timetable.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

const inputClass = "h-11 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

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

export function TimetablePage({ token, role, data, session }) {
  if (role === "admin") return <AdminTimetable token={token} data={data} session={session} />;
  if (role === "teacher") return <TeacherTimetable token={token} session={session} />;
  return <StudentTimetable token={token} />;
}

function AdminTimetable({ token, data = {}, session }) {
  const [entries, setEntries] = useState([]);
  const [substitutions, setSubstitutions] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [entryForm, setEntryForm] = useState({ classId: "", sectionId: "", subjectId: "", staffIdentityId: "", roomId: "", dayOfWeek: "1", startsAt: "09:00", endsAt: "09:45" });
  const [subForm, setSubForm] = useState({ timetableEntryId: "", substituteStaffIdentityId: "", date: schoolToday(), startsAt: "09:00", endsAt: "09:45" });
  const [filters, setFilters] = useState({ classId: "", sectionId: "", staffIdentityId: "" });
  const sessionId = session?.id ?? "";
  const requestKey = `${token}:${sessionId}:${filters.classId}:${filters.sectionId}:${filters.staffIdentityId}:${attempt}`;
  const assignments = useMemo(() => (data.assignments ?? []).filter((item) => item.isActive && item.academicSessionId === sessionId && item.subjectId), [data.assignments, sessionId]);
  const scopedSections = (data.sections ?? []).filter((item) => !sessionId || item.academicSessionId === sessionId);
  const entrySections = scopedSections;
  const entryClasses = data.classes ?? [];
  const entryAssignments = assignments.filter((item) => (!entryForm.classId || item.classId === entryForm.classId) && (!entryForm.sectionId || item.sectionId === entryForm.sectionId));
  const activeEntryForm = {
    ...entryForm,
    academicSessionId: sessionId,
  };
  const classSubjectIds = (data.classSubjects ?? [])
    .filter((item) => item.sessionId === sessionId && item.classId === entryForm.classId)
    .flatMap((item) => item.subjectIds ?? []);
  const entrySubjects = Array.from(new Set([...classSubjectIds, ...entryAssignments.map((item) => item.subjectId)]))
    .map((id) => [id, data.subjects?.find((subject) => subject.id === id)?.name ?? entryAssignments.find((item) => item.subjectId === id)?.subjectName ?? `Subject ${id}`]);
  const entryTeachers = entryAssignments.filter((item) => item.subjectId === entryForm.subjectId);
  const teacherOptions = (data.staff ?? [])
    .filter((person) => person.isActive && person.isAccountActive !== false && person.roles?.includes("teacher"))
    .map((person) => ({
      ...person,
    }));
  const visibleEntries = loadedKey === requestKey ? entries : [];

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchAdminTimetable(token, { academicSessionId: sessionId, ...filters }, controller.signal),
      fetchAdminSubstitutions(token, sessionId, controller.signal),
      fetchAdminSyllabi(token, controller.signal),
    ]).then(([schedule, replacements, syllabusData]) => {
      if (!controller.signal.aborted) { setEntries(schedule.entries); setSubstitutions(replacements.substitutions); setSyllabi(syllabusData.syllabi); setError(""); setLoadedKey(requestKey); }
    }).catch((failure) => { if (!controller.signal.aborted) { setError(failure.message); setLoadedKey(requestKey); } });
    return () => controller.abort();
  }, [token, requestKey, sessionId, filters]);

  function startEdit(entry) {
    setEditing(entry.id);
    setEntryForm({ classId: entry.classId, sectionId: entry.sectionId, subjectId: entry.subjectId, staffIdentityId: entry.staffIdentityId, roomId: entry.roomId ?? "", dayOfWeek: String(entry.dayOfWeek), startsAt: entry.startsAt, endsAt: entry.endsAt });
  }
  function resetEntryForm() {
    setEditing(null);
    setEntryForm({ classId: "", sectionId: "", subjectId: "", staffIdentityId: "", roomId: "", dayOfWeek: "1", startsAt: "09:00", endsAt: "09:45" });
  }
  async function submitEntry(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { await saveAdminTimetableEntry(token, { ...activeEntryForm, dayOfWeek: Number(entryForm.dayOfWeek) }, editing); setNotice(editing ? "Timetable entry updated." : "Timetable entry saved."); resetEntryForm(); setAttempt((n) => n + 1); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function removeEntry(entry) {
    setBusy(true); setError(""); setNotice("");
    try { await removeAdminTimetableEntry(token, entry.id); setNotice("Timetable entry removed."); setAttempt((n) => n + 1); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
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
    <PageHeader title="Timetable" context={session?.name} description="Manage weekly class schedules and date-specific teacher substitutions." />
    {error && <DataState kind="error" onRetry={() => setAttempt((n) => n + 1)}>{error}</DataState>}
    {notice && <p role="status" className="rounded-lg bg-success-surface px-4 py-3 text-sm text-success-foreground">{notice}</p>}
    <Panel title={editing ? "Edit timetable entry" : "Add timetable entry"} description="Choose the class, section, subject and teacher assignment, then set the weekday and period time. The academic session is selected in the top bar.">
      <form className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-6" onSubmit={submitEntry}>
        <FormField label="Class"><SelectField required value={entryForm.classId} onChange={(e) => setEntryForm({ ...entryForm, classId: e.target.value, sectionId: "", subjectId: "", staffIdentityId: "" })}><option value="">Choose a class</option>{entryClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</SelectField></FormField>
        <FormField label="Section"><SelectField required value={entryForm.sectionId} onChange={(e) => setEntryForm({ ...entryForm, sectionId: e.target.value, subjectId: "", staffIdentityId: "" })}><option value="">Choose a section</option>{entrySections.filter((item) => !entryForm.classId || item.classId === entryForm.classId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</SelectField></FormField>
        <FormField label="Subject"><SelectField required disabled={!entryForm.sectionId} value={entryForm.subjectId} onChange={(e) => setEntryForm({ ...entryForm, subjectId: e.target.value, staffIdentityId: "" })}><option value="">{entryForm.sectionId && !entrySubjects.length ? "No subjects configured" : "Choose a subject"}</option>{entrySubjects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</SelectField></FormField>
        <FormField label="Teacher"><SelectField required disabled={!entryForm.subjectId} value={entryForm.staffIdentityId} onChange={(e) => setEntryForm({ ...entryForm, staffIdentityId: e.target.value })}><option value="">{entryForm.subjectId && !teacherOptions.length ? "No teachers created" : "Choose a teacher"}</option>{teacherOptions.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</SelectField></FormField>
        <FormField label="Weekday"><SelectField value={entryForm.dayOfWeek} onChange={(e) => setEntryForm({ ...entryForm, dayOfWeek: e.target.value })}>{weekdays.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}</SelectField></FormField>
        <FormField label="Starts"><input className={inputClass} type="time" required value={entryForm.startsAt} onChange={(e) => setEntryForm({ ...entryForm, startsAt: e.target.value })} /></FormField>
        <FormField label="Ends"><input className={inputClass} type="time" required value={entryForm.endsAt} onChange={(e) => setEntryForm({ ...entryForm, endsAt: e.target.value })} /></FormField>
        <FormField label="Room (optional)"><SelectField value={entryForm.roomId} onChange={(e) => setEntryForm({ ...entryForm, roomId: e.target.value })}><option value="">No room</option>{(data.rooms ?? []).map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</SelectField></FormField>
        <div className="flex items-end gap-2"><Button type="submit" disabled={busy || !activeEntryForm.classId || !activeEntryForm.sectionId || !activeEntryForm.subjectId || !activeEntryForm.staffIdentityId}><Plus size={16} />{editing ? "Save" : "Add"}</Button>{editing && <Button type="button" variant="outline" onClick={resetEntryForm}>Cancel</Button>}</div>
      </form>
      {!entryClasses.length && <p className="px-4 pb-4 text-sm text-muted-foreground">No classes are set up for this school. Create them under School setup → Classes &amp; sections first.</p>}
      {!!entryClasses.length && !assignments.length && <p className="px-4 pb-4 text-sm text-muted-foreground">Classes and sections are available, but no active teacher subject assignments were found for this academic session. Add them under School setup → Teacher assignments first, then return here to allocate periods.</p>}
      {!!entryForm.sectionId && !entrySubjects.length && <p className="px-4 pb-4 text-sm text-muted-foreground">No subjects are configured for this class in the selected session. Add them under School setup → Subjects first.</p>}
      {!!entryForm.subjectId && !teacherOptions.length && <p className="px-4 pb-4 text-sm text-muted-foreground">No active staff with the Teacher role are set up yet. Add or activate a teacher under School setup → Staff.</p>}
      {!!entryForm.subjectId && !!teacherOptions.length && !entryTeachers.length && <p className="px-4 pb-4 text-sm text-muted-foreground">Choose a teacher and save the timetable entry. The system will create the class, section and subject assignment along with the period.</p>}
    </Panel>
    <Panel title="Weekly schedule" description="Filter by the current academic session.">
      <div className="grid gap-3 p-4 sm:grid-cols-3">
        <FormField label="Class"><SelectField value={filters.classId} onChange={(e) => setFilters({ classId: e.target.value, sectionId: "", staffIdentityId: filters.staffIdentityId })}><option value="">All classes</option>{(data.classes ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</SelectField></FormField>
        <FormField label="Section"><SelectField value={filters.sectionId} onChange={(e) => setFilters({ ...filters, sectionId: e.target.value })}><option value="">All sections</option>{scopedSections.filter((item) => !filters.classId || item.classId === filters.classId).map((item) => <option key={item.id} value={item.id}>{item.className} · {item.name}</option>)}</SelectField></FormField>
        <FormField label="Teacher"><SelectField value={filters.staffIdentityId} onChange={(e) => setFilters({ ...filters, staffIdentityId: e.target.value })}><option value="">All teachers</option>{(data.staff ?? []).filter((item) => item.isActive && item.roles?.includes("teacher")).map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</SelectField></FormField>
      </div>
      {loadedKey !== requestKey ? <DataState kind="loading">Loading timetable…</DataState> : <EntryTable entries={visibleEntries} empty="No timetable entries match these filters." actions={(entry) => <><Button type="button" size="sm" variant="outline" onClick={() => startEdit(entry)}><Pencil size={14} />Edit</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => removeEntry(entry)}><Trash2 size={14} />Remove</Button></>} />}
    </Panel>
    <Panel title="Teacher syllabi" description="Private syllabus files for this school.">
      <WorkspaceTable caption="Teacher syllabi" columns={[{ label: "Session" }, { label: "Class / section" }, { label: "Subject" }, { label: "Teacher" }, { label: "Document" }, { label: "Uploaded" }, { label: "Actions" }]} empty="No syllabi have been uploaded.">
        {syllabi.map((item) => <tr key={item.id}><td>{item.sessionName}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.teacherName}</td><td>{item.fileName} · v{item.version} {item.isActive ? "" : "(disabled)"}</td><td>{new Date(item.uploadedAt).toLocaleDateString()}</td><td><div className="flex gap-2"><Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "syllabus", item.id, item.fileName)}>Download</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setSyllabusStatus(item)}>{item.isActive ? "Disable" : "Restore"}</Button></div></td></tr>)}
      </WorkspaceTable>
    </Panel>
    <Panel title="Teacher substitutions" description="Grant a substitute access only for the scheduled date and interval.">
      <form className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-6" onSubmit={submitSubstitution}>
        <FormField label="Schedule entry"><SelectField required value={subForm.timetableEntryId} onChange={(e) => setSubForm({ ...subForm, timetableEntryId: e.target.value })}><option value="">Choose a schedule entry</option>{entries.map((item) => <option key={item.id} value={item.id}>{weekdays[item.dayOfWeek - 1]} {item.startsAt} · {item.className} {item.sectionName} · {item.subjectName}</option>)}</SelectField></FormField>
        <FormField label="Substitute"><SelectField required value={subForm.substituteStaffIdentityId} onChange={(e) => setSubForm({ ...subForm, substituteStaffIdentityId: e.target.value })}><option value="">Choose a teacher</option>{(data.staff ?? []).filter((item) => item.isActive && item.roles?.includes("teacher")).map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</SelectField></FormField>
        <FormField label="Date"><input className={inputClass} type="date" min={session?.startDate} max={session?.endDate} required value={subForm.date} onChange={(e) => setSubForm({ ...subForm, date: e.target.value })} /></FormField>
        <FormField label="Starts"><input className={inputClass} type="time" required value={subForm.startsAt} onChange={(e) => setSubForm({ ...subForm, startsAt: e.target.value })} /></FormField>
        <FormField label="Ends"><input className={inputClass} type="time" required value={subForm.endsAt} onChange={(e) => setSubForm({ ...subForm, endsAt: e.target.value })} /></FormField>
        <div className="flex items-end"><Button type="submit" disabled={busy || !entries.length}>Save substitution</Button></div>
      </form>
      <WorkspaceTable caption="Teacher substitutions" columns={[{ label: "Date" }, { label: "Class / section" }, { label: "Subject" }, { label: "Teacher" }, { label: "Time" }, { label: "Status" }, { label: "Actions" }]} empty="No substitutions are recorded for this session.">
        {substitutions.map((item) => <tr key={item.id}><td>{item.substitutionDate}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.originalTeacherName} → {item.substituteTeacherName}</td><td>{item.startsAt}–{item.endsAt}</td><td>{item.status}</td><td>{item.status === "approved" && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => revoke(item.id)}>Revoke</Button>}</td></tr>)}
      </WorkspaceTable>
    </Panel>
  </div>;
}

function TeacherTimetable({ token, session }) {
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
    const controller = new AbortController();
    Promise.all([fetchTeacherTimetable(token, session?.id, date, controller.signal), fetchTeacherLessonPlans(token, date, controller.signal), fetchTeacherSyllabi(token, controller.signal)])
      .then(([result, saved, syllabusData]) => { if (!controller.signal.aborted) { setSchedule(result); setPlans(saved.plans); setSyllabi(syllabusData.syllabi); setLoadedKey(key); setError(""); } })
      .catch((failure) => { if (!controller.signal.aborted) { setLoadedKey(key); setError(failure.message); } });
    return () => controller.abort();
  }, [token, session?.id, date, key]);

  function editPlan(plan) {
    setPlanId(plan.id); setForm({ teacherAssignmentId: plan.teacherAssignmentId, lessonDate: plan.lessonDate, title: plan.title, content: plan.content, expectedVersion: plan.version }); setHistory(null);
  }
  async function savePlan(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { await saveTeacherLessonPlan(token, form, planId || undefined); setNotice(planId ? "Lesson plan updated." : "Lesson plan saved."); setPlanId(""); setForm({ teacherAssignmentId: "", lessonDate: date, title: "", content: "", expectedVersion: 0 }); setAttempt((n) => n + 1); }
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
  const eligibleEntries = entries.filter((item) => !item.isSubstitution || item.substitutionDate === date);

  return <div className="space-y-4">
    <PageHeader title="Timetable & lessons" context={session?.name} description="View your assigned schedule and prepare lesson plans." />
    {error && <DataState kind="error" onRetry={() => setAttempt((n) => n + 1)}>{error}</DataState>}{notice && <p role="status" className="rounded-lg bg-success-surface px-4 py-3 text-sm">{notice}</p>}
    <Panel title="My schedule" description="Substitution entries are available only on their assigned date." action={<div className="flex items-center gap-2 text-sm"><CalendarDays size={16} /><input aria-label="Schedule date" className={`${inputClass} w-auto`} type="date" value={date} onChange={(e) => { setDate(e.target.value); setForm((current) => ({ ...current, lessonDate: e.target.value })); }} /></div>}>
      {loadedKey !== key ? <DataState kind="loading">Loading your schedule…</DataState> : <EntryTable entries={entries} empty="No assigned timetable entries for this session." />}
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
  const [syllabi, setSyllabi] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchStudentTimetable(token, controller.signal), fetchStudentSyllabi(token, controller.signal), fetchStudentLessonMaterials(token, controller.signal)])
      .then(([result, syllabusData, materialData]) => { if (!controller.signal.aborted) { setEntries(result.entries); setSyllabi(syllabusData.syllabi); setMaterials(materialData.materials); setLoaded(true); setError(""); } })
      .catch((failure) => { if (!controller.signal.aborted) { setError(failure.message); setLoaded(true); } });
    return () => controller.abort();
  }, [token, attempt]);
  return <div className="space-y-4"><PageHeader title="My timetable" description="Read-only schedule for your current class and section." />
    {error ? <DataState kind="error" onRetry={() => { setLoaded(false); setAttempt((n) => n + 1); }}>{error}</DataState> : !loaded ? <DataState kind="loading">Loading your timetable…</DataState> : <Panel title="Weekly schedule"><EntryTable entries={entries} empty="No timetable is available for your current placement." /></Panel>}
    {loaded && !error && <>
      <Panel title="My syllabus"><WorkspaceTable caption="My syllabus documents" columns={[{ label: "Session" }, { label: "Class / section" }, { label: "Subject" }, { label: "Document" }, { label: "Uploaded" }, { label: "Actions" }]} empty="No syllabus is available for your placement.">
        {syllabi.map((item) => <tr key={item.id}><td>{item.sessionName}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.fileName}</td><td>{new Date(item.uploadedAt).toLocaleDateString()}</td><td><Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "syllabus", item.id, item.fileName)}>Download</Button></td></tr>)}
      </WorkspaceTable></Panel>
      <Panel title="Lesson materials"><WorkspaceTable caption="Lesson materials" columns={[{ label: "Lesson date" }, { label: "Lesson" }, { label: "Class / section" }, { label: "Subject" }, { label: "Document" }, { label: "Actions" }]} empty="No lesson materials are available for your placement.">
        {materials.map((item) => <tr key={item.id}><td>{item.lessonDate}</td><td>{item.lessonTitle}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.fileName}</td><td><Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "material", item.id, item.fileName)}>Download</Button></td></tr>)}
      </WorkspaceTable></Panel>
    </>}
  </div>;
}
