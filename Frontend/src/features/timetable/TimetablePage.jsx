import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { BookOpen, CalendarDays, FileText, LayoutGrid, Pencil, Printer, Users } from "lucide-react";
import {
  downloadAcademicDocument, fetchAdminSubstitutions, fetchAdminSyllabi, fetchAdminTimetable, fetchStudentTimetable,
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

const STUDENT_SUBJECT_TONES = [
  "border-l-emerald-600 bg-emerald-50/75 text-emerald-950",
  "border-l-sky-600 bg-sky-50/75 text-sky-950",
  "border-l-amber-600 bg-amber-50/75 text-amber-950",
  "border-l-violet-600 bg-violet-50/75 text-violet-950",
  "border-l-rose-600 bg-rose-50/75 text-rose-950",
  "border-l-indigo-600 bg-indigo-50/75 text-indigo-950",
  "border-l-teal-600 bg-teal-50/75 text-teal-950",
  "border-l-orange-600 bg-orange-50/75 text-orange-950",
];

function studentSubjectTone(label) {
  const text = String(label ?? "Subject");
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return STUDENT_SUBJECT_TONES[hash % STUDENT_SUBJECT_TONES.length];
}

function setStudentPrintTitle(nextTitle) {
  globalThis.document.title = nextTitle;
}

function schoolToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function FormField({ label, children }) {
  return <label className="grid min-w-0 gap-1.5 text-sm font-semibold">{label}{children}</label>;
}

function TeacherScheduleGrid({ entries, periods = [] }) {
  if (!entries.length) {
    return <DataState>No assigned timetable entries for this session.</DataState>;
  }
  const week = weekdays.slice(0, 6);
  const slotMap = new Map();
  for (const period of periods) {
    const key = `${period.startsAt}-${period.endsAt}`;
    slotMap.set(key, {
      id: period.id ?? key,
      name: period.name,
      startsAt: period.startsAt,
      endsAt: period.endsAt,
      isBreak: isBreakPeriod(period),
    });
  }
  for (const entry of entries) {
    const key = `${entry.startsAt}-${entry.endsAt}`;
    if (!slotMap.has(key)) {
      slotMap.set(key, {
        id: entry.periodId ?? key,
        name: entry.periodName || `${entry.startsAt}–${entry.endsAt}`,
        startsAt: entry.startsAt,
        endsAt: entry.endsAt,
        isBreak: false,
      });
    }
  }
  const slots = [...slotMap.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.endsAt.localeCompare(b.endsAt));

  return (
    <div className="overflow-x-auto p-4">
      <div className="grid min-w-[54rem] grid-cols-[7.5rem_repeat(6,minmax(7.5rem,1fr))] gap-1.5">
        <div className="rounded-md bg-muted/70 px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Period</div>
        {week.map((day) => (
          <div key={day} className="rounded-md bg-muted/70 px-2.5 py-2 text-xs font-bold text-foreground">{day}</div>
        ))}
        {slots.map((slot) => slot.isBreak ? (
          <div key={slot.id} className="col-span-full flex items-center justify-between rounded-md border border-warning/35 bg-warning-surface/80 px-3 py-1.5 text-xs font-semibold text-warning-foreground">
            <span>{slot.name}</span>
            <span className="tabular-nums opacity-85">{slot.startsAt}–{slot.endsAt} · Break across all days</span>
          </div>
        ) : (
          <div key={slot.id} className="contents">
            <div className="flex flex-col justify-center rounded-md border border-border/60 bg-muted/50 px-2.5 py-2 text-xs">
              <p className="font-bold text-foreground">{slot.name}</p>
              <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">{slot.startsAt}–{slot.endsAt}</p>
            </div>
            {week.map((day, idx) => {
              const dayId = idx + 1;
              const matched = entries.filter(
                (entry) => Number(entry.dayOfWeek) === dayId && entry.startsAt === slot.startsAt && entry.endsAt === slot.endsAt,
              );
              return (
                <div key={`${slot.id}:${day}`} className="min-h-[4.5rem] rounded-lg">
                  {matched.length ? (
                    <div className="flex h-full flex-col gap-1">
                      {matched.map((entry) => (
                        <article
                          key={entry.id}
                          className={`flex flex-1 flex-col justify-between rounded-lg border px-2.5 py-2 text-xs ${
                            entry.isSubstitution
                              ? "border-warning/50 bg-warning-surface/70 text-warning-foreground"
                              : "border-primary/25 bg-accent/35 text-foreground"
                          }`}
                        >
                          <p className="font-bold leading-snug">{entry.subjectName}</p>
                          <div className="mt-1">
                            <p className="text-[11px] font-semibold opacity-85">{entry.className} · {entry.sectionName}</p>
                            {entry.roomName && <p className="text-[10px] opacity-75">{entry.roomName}</p>}
                            {entry.isSubstitution && <span className="mt-1 inline-block rounded bg-warning/20 px-1.5 py-0.5 text-[9px] font-bold uppercase">Substitution</span>}
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="flex h-full min-h-[4.5rem] items-center justify-center rounded-lg border border-dashed border-border/75 bg-muted/15 text-[11px] font-semibold text-muted-foreground/75">
                      FREE
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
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
  const [searchParams, setSearchParams] = useSearchParams();
  const hasClassTeacherSections = Boolean(classTimetable?.classTeacherSections?.length);
  const teacherTabs = [
    { id: "schedule", label: "My teaching schedule", icon: CalendarDays },
    ...(hasClassTeacherSections || initialSectionId ? [{ id: "class-timetable", label: "My class timetable", icon: LayoutGrid }] : []),
    { id: "syllabi", label: `My syllabi (${syllabi.length})`, icon: BookOpen },
    { id: "lessons", label: `Lesson plans (${plans.length})`, icon: FileText },
  ];
  const requestedTab = searchParams.get("tab") || (initialSectionId ? "class-timetable" : "schedule");
  const activeTab = teacherTabs.some((t) => t.id === requestedTab) ? requestedTab : "schedule";

  function selectTab(tabId) {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tabId);
    setSearchParams(next);
  }

  return <div className="space-y-4">
    <PageHeader title="Timetable & lessons" context={session?.name} description="View your assigned schedule, manage your class timetable, and prepare syllabi and lesson plans." />
    <div className="grid grid-cols-2 gap-2 border-b border-border pb-3 sm:flex sm:flex-wrap" role="tablist" aria-label="Teacher timetable sections">
      {teacherTabs.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={activeTab === id}
          onClick={() => selectTab(id)}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 sm:px-3.5 sm:text-sm ${
            activeTab === id
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <Icon size={15} aria-hidden="true" className="hidden sm:inline" />
          {label}
        </button>
      ))}
    </div>
    {error && <DataState kind="error" onRetry={() => setAttempt((n) => n + 1)}>{error}</DataState>}
    {notice && <p role="status" className="rounded-lg bg-success-surface px-4 py-3 text-sm">{notice}</p>}

    {activeTab === "class-timetable" && (
      <section aria-label="My class timetable">
        {!session?.id ? <DataState kind="error">Choose an academic session to view your class timetable.</DataState>
          : classTimetableError ? <DataState kind="error" onRetry={() => setClassTimetableAttempt((value) => value + 1)}>{classTimetableError}</DataState>
          : !classTimetable ? <DataState kind="loading">Loading Class Teacher assignments…</DataState>
            : !classTimetable.classTeacherSections?.length ? <DataState>No Class Teacher assignments are available for this session.</DataState>
              : <AdminWeeklyTimetableBuilder key={`teacher-${session?.id ?? ""}-${initialSectionId}`} token={token} data={classTimetable} session={session} publishedEntries={classTimetable.publishedEntries} workflow="teacher" initialSectionId={initialSectionId} />}
      </section>
    )}

    {activeTab === "schedule" && (
      <Panel title="My teaching schedule" description="Your own subject assignments and substitutions, separate from the class timetable you manage." action={<div className="flex items-center gap-2 text-sm"><CalendarDays size={16} /><input aria-label="Schedule date" className={`${inputClass} w-auto`} type="date" value={date} onChange={(e) => { setDate(e.target.value); setForm((current) => ({ ...current, lessonDate: e.target.value })); }} /></div>}>
        {!session?.id ? <DataState>No academic session is available.</DataState> : loadedKey !== key ? <DataState kind="loading">Loading your schedule…</DataState> : <TeacherScheduleGrid entries={displayedEntries} periods={classTimetable?.periods ?? []} />}
      </Panel>
    )}

    {activeTab === "syllabi" && (
      <Panel title="My syllabi" description="Upload or replace a private PDF for each active subject assignment.">
        <WorkspaceTable caption="My syllabi" columns={[{ label: "Session" }, { label: "Class / section" }, { label: "Subject" }, { label: "Current document" }, { label: "Uploaded" }, { label: "Upload / replace" }]} empty="No active subject assignments are available.">
          {syllabi.map((item) => <tr key={item.teacherAssignmentId}><td>{item.sessionName}</td><td>{item.className} · {item.sectionName}</td><td>{item.subjectName}</td><td>{item.fileName ? `${item.fileName} · v${item.version}` : "No syllabus"}</td><td>{item.uploadedAt ? new Date(item.uploadedAt).toLocaleDateString() : "—"}</td><td><div className="flex flex-wrap gap-2"><input aria-label={`Upload syllabus for ${item.className} ${item.sectionName} ${item.subjectName}`} type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => { uploadSyllabus(item.teacherAssignmentId, event.target.files?.[0]); event.target.value = ""; }} />{item.syllabusId && <Button type="button" size="sm" variant="outline" onClick={() => showSyllabusHistory(item.teacherAssignmentId)}>History</Button>}</div></td></tr>)}
        </WorkspaceTable>
        {syllabusHistory && <ul className="space-y-2 border-t border-border p-4">{syllabusHistory.map((version) => <li key={version.versionId} className="text-sm">Version {version.version}: {version.fileName} · {new Date(version.uploadedAt).toLocaleString()}</li>)}</ul>}
      </Panel>
    )}

    {activeTab === "lessons" && (
      <div className="space-y-4">
        <Panel title={planId ? "Edit lesson plan" : "Save a lesson plan"} description="Only your assignment or an active substitution interval can be used.">
          <form onSubmit={savePlan} className="grid gap-3 p-4 sm:grid-cols-2">
            <FormField label="Class and subject"><SelectField required value={form.teacherAssignmentId} onChange={(e) => setForm({ ...form, teacherAssignmentId: e.target.value })}><option value="">Choose a schedule entry</option>{eligibleEntries.map((item) => <option key={`${item.id}:${item.isSubstitution}`} value={item.teacherAssignmentId}>{item.className} · {item.sectionName} · {item.subjectName}{item.isSubstitution ? " · Substitution" : ""}</option>)}</SelectField></FormField>
            <FormField label="Lesson date"><input className={inputClass} type="date" required value={form.lessonDate} onChange={(e) => setForm({ ...form, lessonDate: e.target.value })} /></FormField>
            <FormField label="Lesson title"><input className={inputClass} maxLength={160} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></FormField>
            <FormField label="Lesson notes"><textarea className={`${inputClass} min-h-28 py-2`} maxLength={10000} required value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} /></FormField>
            <div className="flex items-center gap-2"><Button type="submit" disabled={busy || !eligibleEntries.length}>{busy ? "Saving…" : planId ? "Update plan" : "Save plan"}</Button>{planId && <Button type="button" variant="outline" onClick={() => { setPlanId(""); setForm({ teacherAssignmentId: "", lessonDate: date, title: "", content: "", expectedVersion: 0 }); }}>Cancel</Button>}</div>
          </form>
        </Panel>
        <Panel title="Saved lesson plans">
          <WorkspaceTable caption="Saved lesson plans" columns={[{ label: "Date" }, { label: "Class / section" }, { label: "Subject" }, { label: "Lesson" }, { label: "Version" }, { label: "Actions" }]} empty={loadedKey !== key ? "Loading lesson plans…" : "No lesson plans for this date."}>
            {plans.map((plan) => <tr key={plan.id}><td>{plan.lessonDate}</td><td>{plan.className} · {plan.sectionName}</td><td>{plan.subjectName}</td><td className="max-w-64 truncate">{plan.title}</td><td>{plan.version}</td><td><div className="flex flex-wrap gap-2">{plan.canEdit && <Button type="button" size="sm" variant="outline" onClick={() => editPlan(plan)}><Pencil size={14} />Edit</Button>}<Button type="button" size="sm" variant="outline" onClick={() => showHistory(plan.id)}>History</Button><Button type="button" size="sm" variant="outline" onClick={() => showMaterials(plan.id)}>Materials</Button>{plan.canEdit && <input aria-label={`Upload material for ${plan.title}`} type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => { uploadMaterial(plan.id, event.target.files?.[0]); event.target.value = ""; }} />}</div></td></tr>)}
          </WorkspaceTable>
          {materialList && <div className="border-t border-border p-4"><h3 className="mb-2 font-semibold">Lesson materials</h3><ul className="space-y-2">{materialList.map((item) => <li key={item.id} className="flex items-center justify-between text-sm">{item.fileName}<Button type="button" size="sm" variant="outline" onClick={() => downloadAcademicDocument(token, "material", item.id, item.fileName)}>Download</Button></li>)}</ul></div>}
          {history && <div className="border-t border-border p-4"><h3 className="mb-2 font-semibold">Version history</h3><ul className="space-y-2">{history.map((item) => <li key={item.version ?? item.id} className="rounded-md bg-muted p-3 text-sm"><span className="font-semibold">Version {item.version ?? 1}</span> · {item.actorName || "Teacher"} · {new Date(item.createdAt ?? item.updatedAt).toLocaleString()}<p className="mt-1">{item.snapshot?.title ?? item.title ?? "Untitled"}</p></li>)}</ul></div>}
        </Panel>
      </div>
    )}
  </div>;
}

function StudentTimetable({ token }) {
  const [entries, setEntries] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [holidayRanges, setHolidayRanges] = useState([]);
  const [section, setSection] = useState(null);
  const [view, setView] = useState(() => window.matchMedia("(max-width: 767px)").matches ? "day" : "week");
  const weekdayToday = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())).getUTCDay();
  const todayDayId = weekdayToday >= 1 && weekdayToday <= 6 ? weekdayToday : 1;
  const [selectedDay, setSelectedDay] = useState(todayDayId);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetchStudentTimetable(token, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setEntries(result.entries ?? []);
          setPeriods(result.periods ?? []);
          setHolidayRanges(result.holidayRanges ?? []);
          setSection(result.section ?? null);
          setLoaded(true);
          setError("");
        }
      })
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
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Calcutta" }).format(new Date());
  const todayDate = new Date(`${todayIso}T12:00:00Z`);
  const todayIndex = (todayDate.getUTCDay() + 6) % 7;
  const weekDates = week.map((_, index) => {
    const date = new Date(todayDate);
    date.setUTCDate(date.getUTCDate() + index - todayIndex);
    return date.toISOString().slice(0, 10);
  });
  const isHolidayDay = (day) => {
    const date = weekDates[day - 1];
    return holidayRanges.some((holiday) => holiday.eventDate <= date && (holiday.endDate ? holiday.endDate >= date : holiday.eventDate === date));
  };
  const entryFor = (periodId, day) => isHolidayDay(day) ? undefined : entries.find((entry) => entry.periodId === periodId && entry.dayOfWeek === day);

  function daySchedule(day) {
    if (isHolidayDay(day)) return <DataState>School holiday — no classes scheduled.</DataState>;
    return (
      <ol className="divide-y divide-border [overflow-wrap:anywhere]">
        {orderedPeriods.map((period) => {
          const pause = isBreakPeriod(period);
          const entry = pause ? null : entryFor(period.id, day);
          return (
            <li key={period.id} className={`grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-3 px-4 py-3 ${pause ? "bg-warm" : ""}`}>
              <div className="grid text-sm font-semibold tabular-nums">
                <time>{period.startsAt}</time>
                <time className="text-xs font-normal text-muted-foreground">{period.endsAt}</time>
              </div>
              <div className={`rounded-lg border-l-4 px-3 py-2 ${entry ? studentSubjectTone(entry.subjectName) : "border-border"}`}>
                {!pause && <p className="text-xs font-semibold">{period.name}</p>}
                <p className="font-bold">{pause ? period.name : entry?.subjectName ?? "Free period"}</p>
                {entry && <p className="mt-0.5 text-sm">{[entry.teacherName, entry.roomName].filter(Boolean).join(" · ")}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  function printStudentWeek() {
    if (!orderedPeriods.length) return;
    const esc = (val) => String(val ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const title = section ? `${section.className} · ${section.name} — Weekly Timetable` : "My Weekly Timetable";
    const subtitle = `${section?.sessionName ? `Academic Session: ${section.sessionName} · ` : ""}${orderedPeriods.filter((p) => !isBreakPeriod(p)).length} periods/day`;
    const bodyRows = orderedPeriods.map((period) => {
      if (isBreakPeriod(period)) {
        return `<tr class="break-row"><td class="period-cell"><strong>${esc(period.name)}</strong><div class="time">${esc(period.startsAt)}–${esc(period.endsAt)}</div></td><td colspan="${week.length}" class="break-cell">${esc(period.name)} (${esc(period.startsAt)}–${esc(period.endsAt)})</td></tr>`;
      }
      const cells = week.map((day, idx) => {
        const item = entryFor(period.id, idx + 1);
        if (!item) return `<td class="empty-cell">—</td>`;
        return `<td><div class="subj">${esc(item.subjectName)}</div><div class="sub">${esc(item.teacherName)}</div>${item.roomName ? `<div class="room">${esc(item.roomName)}</div>` : ""}</td>`;
      }).join("");
      return `<tr><td class="period-cell"><strong>${esc(period.name)}</strong><div class="time">${esc(period.startsAt)}–${esc(period.endsAt)}</div></td>${cells}</tr>`;
    }).join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        * { box-sizing: border-box; }
        html, body { height: 100%; margin: 0; padding: 0; }
        body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #111; display: flex; flex-direction: column; min-height: 186mm; }
        header { border-bottom: 2px solid #222; padding-bottom: 8px; margin-bottom: 10px; }
        h1 { font-size: 20px; margin: 0 0 3px 0; }
        p { font-size: 12.5px; color: #555; margin: 0; }
        table { width: 100%; flex: 1; height: 100%; border-collapse: collapse; table-layout: fixed; font-size: 12.5px; }
        th, td { border: 1px solid #999; padding: 9px 10px; vertical-align: middle; text-align: left; }
        th { background: #f2f2f2; font-weight: 700; text-transform: uppercase; font-size: 12px; height: 36px; }
        .period-cell { width: 108px; background: #f8f8f8; }
        .time { font-size: 11px; color: #555; margin-top: 2px; }
        .break-row { background: #f5f5f5; height: 34px; }
        .break-cell { text-align: center; font-weight: 600; text-transform: uppercase; color: #333; }
        .subj { font-weight: 700; font-size: 13px; }
        .sub { font-size: 11.5px; color: #444; margin-top: 3px; }
        .room { font-size: 10.5px; color: #666; margin-top: 2px; }
        .empty-cell { color: #888; text-align: center; }
      </style></head><body>
      <header><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></header>
      <table><thead><tr><th class="period-cell">Period</th>${week.map((d) => `<th>${esc(d)}</th>`).join("")}</tr></thead><tbody>${bodyRows}</tbody></table>
    </body></html>`;
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) { iframe.remove(); return; }
    const prev = globalThis.document.title;
    setStudentPrintTitle(section ? `${section.className}_${section.name}_timetable` : "student_timetable");
    doc.open(); doc.write(html); doc.close();
    iframe.contentWindow.focus();
    setTimeout(() => {
      iframe.contentWindow?.print();
      setTimeout(() => { setStudentPrintTitle(prev); iframe.remove(); }, 1000);
    }, 150);
  }

  return <div className="@container min-w-0 space-y-4 [overflow-wrap:anywhere]">
    {error ? <DataState kind="error" onRetry={() => { setLoaded(false); setAttempt((n) => n + 1); }}>{error}</DataState> : !loaded ? <DataState kind="loading">Loading your timetable…</DataState> : (
      <Panel
        title="My timetable"
        description={section ? `${section.className} · ${section.name}${section.sessionName ? ` · ${section.sessionName}` : ""}` : "Your timetable follows your active class placement."}
        action={
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5" role="group" aria-label="Timetable view">
              {[{ id: "week", label: "Weekly" }, { id: "day", label: "Daily" }].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setView(m.id)}
                  aria-pressed={view === m.id}
                  className={`min-h-11 rounded-md px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-ring sm:min-h-8 font-semibold transition-colors ${view === m.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {orderedPeriods.length > 0 && (
              <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-8" aria-label="Print weekly timetable" onClick={printStudentWeek}>
                <Printer size={14} aria-hidden="true" /> Print
              </Button>
            )}
          </div>
        }
      >
        {!section ? <DataState>No active class placement was found for your account.</DataState>
          : !orderedPeriods.length ? <DataState>No timetable periods are configured for your class.</DataState>
            : view === "day" ? (
              <>
                <div className="grid grid-cols-6 gap-1 border-b border-border p-2 max-[360px]:grid-cols-3" role="group" aria-label="Select weekday">
                  {week.map((day, index) => {
                    const dayNum = index + 1;
                    const selected = selectedDay === dayNum;
                    return (
                      <button key={day} type="button" aria-label={day} aria-pressed={selected}
                        aria-current={dayNum === weekdayToday ? "date" : undefined}
                        onClick={() => setSelectedDay(dayNum)}
                        className={`min-h-11 rounded-lg text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring ${
                          selected ? "bg-rail text-lime" : dayNum === weekdayToday ? "bg-accent text-primary" : "hover:bg-muted"
                        }`}>
                        <span className="@min-[42rem]:hidden">{day.slice(0, 3)}</span>
                        <span className="hidden @min-[42rem]:inline">{day}</span>
                      </button>
                    );
                  })}
                </div>
                <h3 className="bg-muted px-4 py-2 text-sm font-bold" aria-live="polite">
                  {week[selectedDay - 1]}{selectedDay === weekdayToday && " · Today"}
                </h3>
                {daySchedule(selectedDay)}
              </>
            ) : (
              <>
              <div className="divide-y divide-border @min-[60rem]:hidden">
                {week.map((day, index) => {
                  const dayNum = index + 1;
                  const count = orderedPeriods.filter(period => !isBreakPeriod(period) && entryFor(period.id, dayNum)).length;
                  return (
                    <details key={day} open={selectedDay === dayNum}>
                      <summary className="min-h-12 cursor-pointer bg-muted px-4 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                        {day}{dayNum === weekdayToday && " · Today"}
                        <span className="float-right font-normal text-muted-foreground">{count} {count === 1 ? "class" : "classes"}</span>
                      </summary>
                      {daySchedule(dayNum)}
                    </details>
                  );
                })}
              </div>
              <div className="hidden overflow-x-auto p-4 @min-[60rem]:block">
                <div className="grid min-w-[54rem] grid-cols-[7rem_repeat(6,minmax(7.5rem,1fr))] gap-1.5">
                  <div className="sticky top-0 z-10 rounded-md bg-muted/70 px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Period</div>
                  {week.map((day, idx) => {
                    const isToday = idx + 1 === weekdayToday;
                    return (
                      <div key={day} className={`sticky top-0 z-10 flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-bold ${isToday ? "bg-accent text-accent-foreground ring-1 ring-primary/30" : "bg-muted/70 text-foreground"}`}>
                        <span>{day}</span>
                        {isToday && <span className="rounded bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary-foreground">Today</span>}
                      </div>
                    );
                  })}
                  {orderedPeriods.map((period) => isBreakPeriod(period) ? (
                    <div key={period.id} className="col-span-full flex items-center justify-between rounded-md border border-warning/35 bg-warning-surface/80 px-3 py-1.5 text-xs font-semibold text-warning-foreground">
                      <span>{period.name}</span>
                      <span className="tabular-nums opacity-85">{period.startsAt}–{period.endsAt} · Break across all days</span>
                    </div>
                  ) : (
                    <div key={period.id} className="contents">
                      <div className="flex flex-col justify-center rounded-md border border-border/60 bg-muted/50 px-2.5 py-2 text-xs">
                        <p className="font-bold text-foreground">{period.name}</p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">{period.startsAt}–{period.endsAt}</p>
                      </div>
                      {week.map((day, index) => {
                        const entry = entryFor(period.id, index + 1);
                        return (
                          <div key={`${period.id}:${day}`} className="min-h-[4.5rem] rounded-lg">
                            {entry ? (
                              <article className={`flex h-full flex-col justify-between rounded-lg border border-border/80 border-l-4 px-2.5 py-2 text-xs shadow-xs ${studentSubjectTone(entry.subjectName)}`}>
                                <p className="font-bold leading-snug">{entry.subjectName}</p>
                                <div className="mt-1">
                                  <p className="truncate text-[11px] font-medium opacity-80">{entry.teacherName}</p>
                                  {entry.roomName && <p className="truncate text-[10px] opacity-70">{entry.roomName}</p>}
                                </div>
                              </article>
                            ) : (
                              <div className="flex h-full min-h-[4.5rem] items-center justify-center rounded-lg border border-dashed border-border/75 bg-muted/15 text-[11px] font-semibold text-muted-foreground/75">
                                FREE
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
              </>
            )}
      </Panel>
    )}
  </div>;
}
