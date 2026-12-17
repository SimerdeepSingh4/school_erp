import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Eye, GripVertical, Plus, Save, Search, Trash2, X } from "lucide-react";
import {
  fetchAdminTimetablePeriods,
  fetchAdminWeeklyTimetable,
  fetchTeacherWeeklyTimetable,
  publishAdminWeeklyTimetable,
  publishTeacherWeeklyTimetable,
  saveAdminTimetablePeriods,
  saveAdminWeeklyDraft,
  saveTeacherWeeklyDraft,
} from "@/api/timetable.api.js";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import {
  copyTimetableDay,
  copyTimetableWeek,
  timetableCompletion,
  timetableConflict,
  timetableWeekdays,
} from "./timetableBuilder.js";

const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
const dragType = "application/x-school-timetable";

function makeLocalId() {
  return `local-${crypto.randomUUID()}`;
}

function normalizeScheduleEntry(entry, periods, sectionId) {
  const matchedPeriod = entry.periodId
    ? periods.find((period) => period.id === entry.periodId)
    : periods.find((period) => period.startsAt === entry.startsAt && period.endsAt === entry.endsAt);
  return {
    ...entry,
    id: entry.id ?? makeLocalId(),
    sectionId: entry.sectionId ?? sectionId,
    periodId: entry.periodId ?? matchedPeriod?.id ?? "",
    status: entry.status ?? "published",
  };
}

function periodForEntry(entry, periods) {
  return periods.find((period) => period.id === entry.periodId) ?? periods.find((period) => period.startsAt === entry.startsAt && period.endsAt === entry.endsAt);
}

function moveErrorForTarget(entries, entryId, dayOfWeek, periodId, periods, sectionId) {
  const period = periods.find((item) => item.id === periodId);
  if (!period) return "Select a configured period.";
  const occupied = entries.find((entry) => entry.id !== entryId && entry.dayOfWeek === dayOfWeek && periodForEntry(entry, periods)?.id === periodId);
  if (occupied) return "This section already has an assignment in that period. Remove or move it first.";
  const moving = entries.find((entry) => entry.id === entryId);
  if (!moving) return "This timetable entry is no longer available.";
  return timetableConflict(entries, { ...moving, dayOfWeek, periodId, startsAt: period.startsAt, endsAt: period.endsAt }, { ignoreId: entryId, sectionId })?.message ?? "";
}

export function AdminWeeklyTimetableBuilder({ token, data, session, publishedEntries = [], onPublished, workflow = "admin", initialSectionId = "" }) {
  const sessionId = session?.id ?? "";
  const availableSections = (workflow === "teacher" ? data.classTeacherSections ?? [] : data.sections ?? [])
    .filter((section) => (section.academicSessionId ?? section.sessionId) === sessionId);
  const [classId, setClassId] = useState(availableSections[0]?.classId ?? "");
  const [sectionId, setSectionId] = useState(initialSectionId && availableSections.some((section) => section.id === initialSectionId) ? initialSectionId : availableSections[0]?.id ?? "");
  const [periods, setPeriods] = useState([]);
  const [periodDrafts, setPeriodDrafts] = useState([]);
  const [entries, setEntries] = useState([]);
  const [search, setSearch] = useState("");
  const [targetSlot, setTargetSlot] = useState({ dayOfWeek: 1, periodId: "" });
  const [dialog, setDialog] = useState(null);
  const [copySourceDay, setCopySourceDay] = useState(1);
  const [copyTargetDay, setCopyTargetDay] = useState(2);
  const [copySourceSection, setCopySourceSection] = useState("");
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  const sectionsForClass = availableSections.filter((section) => section.classId === classId);
  const selectedSection = availableSections.find((section) => section.id === sectionId);
  const classSubjectIds = (data.classSubjects ?? [])
    .filter((item) => (item.sessionId ?? item.academicSessionId) === sessionId && item.classId === classId)
    .flatMap((item) => item.subjectIds ?? []);
  const subjects =
    classSubjectIds.length > 0
      ? (data.subjects ?? []).filter((subject) => classSubjectIds.includes(subject.id))
      : (data.subjects ?? []);
  const classNameById = new Map((data.classes ?? []).map((item) => [item.id, item.name]));
  const sectionNameById = new Map((data.sections ?? []).map((item) => [item.id, item.name]));
  const selectedClassName = selectedSection?.className ?? classNameById.get(classId) ?? "";
  const selectedSectionName = selectedSection?.name ?? sectionNameById.get(sectionId) ?? "";
  const activeTeachers = (data.staff ?? []).filter((person) => person.isActive && person.isAccountActive !== false && person.roles?.includes("teacher"));
  const assignmentRows = (data.assignments ?? []).filter((assignment) => assignment.isActive && assignment.academicSessionId === sessionId);
  const rooms = data.rooms ?? [];
  const externalEntries = publishedEntries
    .filter((entry) => entry.sessionId === sessionId && entry.sectionId !== sectionId && entry.isActive !== false)
    .map((entry) => ({ ...normalizeScheduleEntry(entry, periods, entry.sectionId),
      className: entry.className ?? classNameById.get(entry.classId) ?? "",
      sectionName: entry.sectionName ?? sectionNameById.get(entry.sectionId) ?? "",
    }));
  const completion = timetableCompletion(periods, entries.filter((entry) => entry.isActive !== false));

  useEffect(() => {
    if (!sessionId || !sectionId) return undefined;
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return null;
      setLoading(true);
      setError("");
      const periodsRequest = workflow === "teacher"
        ? Promise.resolve({ periods: data.periods ?? [] })
        : fetchAdminTimetablePeriods(token, sessionId, controller.signal);
      const weeklyRequest = workflow === "teacher"
        ? fetchTeacherWeeklyTimetable(token, sessionId, sectionId, controller.signal)
        : fetchAdminWeeklyTimetable(token, sessionId, sectionId, controller.signal);
      return Promise.all([periodsRequest, weeklyRequest]);
    }).then((result) => {
      if (!result) return;
      const [periodResult, weekly] = result;
      if (controller.signal.aborted) return;
      const nextPeriods = periodResult.periods ?? [];
      setPeriods(nextPeriods);
      setPeriodDrafts(nextPeriods.map((period) => ({ ...period })));
      const initial = weekly.draft?.status === "draft" ? weekly.draft.entries : weekly.entries;
      setEntries((initial ?? []).map((entry) => ({ ...normalizeScheduleEntry(entry, nextPeriods, sectionId),
        className: selectedClassName, sectionName: selectedSectionName,
      })));
      setDraftSaved(weekly.draft?.status === "draft");
      setDirty(false);
      setTargetSlot((current) => ({ dayOfWeek: current.dayOfWeek, periodId: nextPeriods.some((period) => period.id === current.periodId) ? current.periodId : nextPeriods[0]?.id ?? "" }));
      setLoading(false);
    }).catch((failure) => {
      if (!controller.signal.aborted) { setError(failure.message); setLoading(false); }
    });
    return () => controller.abort();
  }, [token, sessionId, sectionId, attempt, workflow, data.periods, selectedClassName, selectedSectionName]);

  const searchResults = useMemo(() => {
    const term = search.trim().toLowerCase();
    return activeTeachers.filter((teacher) => {
      const expertise = assignmentRows.filter((item) => item.staffIdentityId === teacher.id)
        .map((item) => data.subjects?.find((subject) => subject.id === item.subjectId)?.name ?? "")
        .join(" ");
      return !term || `${teacher.fullName} ${teacher.employeeCode} ${expertise}`.toLowerCase().includes(term);
    });
  }, [activeTeachers, assignmentRows, data.subjects, search]);

  function expertiseFor(teacher) {
    return [...new Set(assignmentRows.filter((item) => item.staffIdentityId === teacher.id && item.subjectId)
      .map((item) => data.subjects?.find((subject) => subject.id === item.subjectId)?.name).filter(Boolean))];
  }

  function isTeacherEligible(teacherId, subjectId) {
    return assignmentRows.some((assignment) => assignment.staffIdentityId === teacherId &&
      assignment.classId === classId && assignment.sectionId === sectionId &&
      (workflow === "teacher" ? assignment.subjectId === subjectId : (!assignment.subjectId || assignment.subjectId === subjectId)));
  }

  function isTeacherAssignedToSection(teacherId) {
    return assignmentRows.some((assignment) => assignment.staffIdentityId === teacherId &&
      assignment.classId === classId && assignment.sectionId === sectionId &&
      (workflow !== "teacher" || (assignment.subjectId && classSubjectIds.includes(assignment.subjectId))));
  }

  function availabilityFor(teacherId, dayOfWeek, periodId) {
    const period = periods.find((item) => item.id === periodId);
    if (!period) return null;
    return [...externalEntries, ...entries.filter((entry) => entry.isActive !== false)].find((entry) =>
      entry.staffIdentityId === teacherId && entry.dayOfWeek === dayOfWeek &&
      entry.startsAt < period.endsAt && entry.endsAt > period.startsAt);
  }

  function openAssignment({ teacherId, dayOfWeek, periodId, entryId = null, replacing = false }) {
    const period = periods.find((item) => item.id === periodId);
    if (!period) { setError("Configure school period timings before assigning teachers."); return; }
    const existing = entryId ? entries.find((entry) => entry.id === entryId) : null;
    const teacherIdForDialog = teacherId ?? existing?.staffIdentityId ?? "";
    const teacherSubjects = subjects.filter((subject) => isTeacherEligible(teacherIdForDialog, subject.id));
    const nextSubject = teacherSubjects.some((subject) => subject.id === existing?.subjectId)
      ? existing.subjectId
      : teacherSubjects[0]?.id ?? "";
    setDialog({
      entryId, replacing, teacherId: teacherIdForDialog, dayOfWeek, periodId,
      subjectId: nextSubject, roomId: existing?.roomId ?? "",
    });
    setError("");
  }

  function onDrop(event, dayOfWeek, periodId) {
    event.preventDefault();
    event.stopPropagation();
    setTargetSlot({ dayOfWeek, periodId });
    let payload;
    try { payload = JSON.parse(event.dataTransfer.getData(dragType)); }
    catch { setError("Could not read the dragged timetable item. Use the Assign or Move button instead."); return; }
    if (payload.type === "teacher") {
      const conflict = availabilityFor(payload.id, dayOfWeek, periodId);
      if (conflict) { setError(`Teacher is busy in ${conflict.className ?? "another class"} · ${conflict.sectionName ?? "another section"}, ${conflict.startsAt}–${conflict.endsAt}.`); return; }
      const occupied = entries.find((entry) => entry.dayOfWeek === dayOfWeek && periodForEntry(entry, periods)?.id === periodId && entry.isActive !== false);
      if (occupied && !window.confirm("Replace the current period assignment? The change will remain a draft until saved and published.")) return;
      openAssignment({ teacherId: payload.id, dayOfWeek, periodId, entryId: occupied?.id ?? null, replacing: Boolean(occupied) });
    } else if (payload.type === "entry") {
      const message = moveErrorForTarget([...entries, ...externalEntries], payload.id, dayOfWeek, periodId, periods, sectionId);
      if (message) { setError(message); return; }
      openAssignment({ dayOfWeek, periodId, entryId: payload.id });
    }
  }

  const dialogPeriod = dialog && periods.find((period) => period.id === dialog.periodId);
  const dialogSubjectOptions = dialog ? subjects.filter((subject) => isTeacherEligible(dialog.teacherId, subject.id)) : [];
  const dialogCandidate = dialog && dialogPeriod ? {
    sectionId, staffIdentityId: dialog.teacherId, subjectId: dialog.subjectId,
    roomId: dialog.roomId || null, dayOfWeek: Number(dialog.dayOfWeek), periodId: dialog.periodId,
    startsAt: dialogPeriod.startsAt, endsAt: dialogPeriod.endsAt,
  } : null;
  const dialogConflict = dialogCandidate
    ? timetableConflict([...entries, ...externalEntries], dialogCandidate, { ignoreId: dialog.entryId, sectionId })
    : null;

  function saveDialog(event) {
    event.preventDefault();
    if (!dialog || !dialogPeriod) return;
    if (!dialogSubjectOptions.some((subject) => subject.id === dialog.subjectId)) {
      setError("This teacher is not assigned to the selected class, section and subject."); return;
    }
    if (dialogConflict) { setError(dialogConflict.message); return; }
    const candidate = {
      id: dialog.entryId ?? makeLocalId(),
      sectionId, periodId: dialog.periodId, dayOfWeek: Number(dialog.dayOfWeek),
      startsAt: dialogPeriod.startsAt, endsAt: dialogPeriod.endsAt,
      staffIdentityId: dialog.teacherId, subjectId: dialog.subjectId,
      roomId: dialog.roomId || null, isActive: true, isDraft: true,
      className: selectedClassName, sectionName: selectedSectionName,
    };
    setEntries((current) => dialog.entryId
      ? current.map((entry) => entry.id === dialog.entryId ? candidate : entry)
      : [...current, candidate]);
    setDirty(true);
    setDraftSaved(false);
    setDialog(null);
    setError("");
    setNotice("Assignment added to the weekly draft.");
  }

  function savePeriodConfiguration(event) {
    event.preventDefault();
    if (dirty) { setError("Save or publish the timetable draft before changing period timings."); return; }
    setSaving(true); setError(""); setNotice("");
    saveAdminTimetablePeriods(token, sessionId, periodDrafts.map((period, index) => ({
      ...period, sortOrder: index + 1,
    }))).then((result) => {
      setPeriods(result.periods);
      setPeriodDrafts(result.periods.map((period) => ({ ...period })));
      setNotice("School period timings saved.");
      setAttempt((value) => value + 1);
    }).catch((failure) => setError(failure.message)).finally(() => setSaving(false));
  }

  function payloadForDraft() {
    return {
      academicSessionId: sessionId, classId, sectionId,
      entries: entries.filter((entry) => entry.isActive !== false).map(({ periodId, dayOfWeek, subjectId, staffIdentityId, roomId }) => ({
        periodId, dayOfWeek, subjectId, staffIdentityId, roomId: roomId || null,
      })),
    };
  }

  async function saveDraft() {
    setSaving(true); setError(""); setNotice("");
    try {
      const result = workflow === "teacher"
        ? await saveTeacherWeeklyDraft(token, payloadForDraft())
        : await saveAdminWeeklyDraft(token, payloadForDraft());
      const saved = (result.draft?.entries ?? []).map((entry) => normalizeScheduleEntry(entry, periods, sectionId));
      setEntries(saved); setDirty(false); setDraftSaved(true);
      setNotice("Timetable draft saved. Teachers and students still see the last published timetable.");
    } catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  }

  async function publishWeek() {
    setSaving(true); setError(""); setNotice("");
    try {
      if (dirty || !draftSaved) {
        if (workflow === "teacher") await saveTeacherWeeklyDraft(token, payloadForDraft());
        else await saveAdminWeeklyDraft(token, payloadForDraft());
      }
      const publish = workflow === "teacher" ? publishTeacherWeeklyTimetable : publishAdminWeeklyTimetable;
      const result = await publish(token, { academicSessionId: sessionId, classId, sectionId });
      setEntries((result.entries ?? []).map((entry) => normalizeScheduleEntry(entry, periods, sectionId)));
      setDirty(false); setDraftSaved(false);
      setNotice("Weekly timetable published.");
      onPublished?.();
      setAttempt((value) => value + 1);
    } catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  }

  function removeEntry(id) {
    if (!window.confirm("Remove this assignment from the timetable draft? Students will keep seeing the published timetable until you publish the change.")) return;
    setEntries((current) => current.filter((entry) => entry.id !== id));
    setDirty(true); setDraftSaved(false); setNotice("Assignment removed from the draft. Save Draft to persist this change.");
  }

  function copyDay() {
    if (entries.some((entry) => entry.dayOfWeek === copyTargetDay) &&
        !window.confirm(`Replace the existing ${timetableWeekdays[copyTargetDay - 1].name} assignments in this draft?`)) return;
    setEntries((current) => copyTimetableDay(current, copySourceDay, copyTargetDay, makeLocalId));
    setDirty(true); setDraftSaved(false); setNotice(`${timetableWeekdays[copySourceDay - 1].name} copied to ${timetableWeekdays[copyTargetDay - 1].name}. Save Draft to persist.`);
  }

  function copyWeekToCurrentSection() {
    if (entries.length && !window.confirm("Replace the full current weekly draft with the selected section's published timetable?")) return;
    const source = publishedEntries.filter((entry) => entry.sessionId === sessionId && entry.sectionId === copySourceSection && entry.isActive !== false)
      .map((entry) => normalizeScheduleEntry(entry, periods, copySourceSection));
    const copies = copyTimetableWeek(source, sectionId, makeLocalId).map((entry) => {
      const matching = periods.find((period) => period.id === entry.periodId || (period.startsAt === entry.startsAt && period.endsAt === entry.endsAt));
      return { ...entry, periodId: matching?.id ?? "" };
    });
    setEntries(copies); setDirty(true); setDraftSaved(false);
    setNotice(`Full week copied into ${selectedSection?.className ?? "this class"} ${selectedSection?.name ?? "section"}. Save Draft to validate and persist it.`);
  }

  const completionText = `${completion.assigned}/${completion.total} periods filled · ${completion.free} FREE`;

  return <div className="space-y-4">
    <Panel title="Weekly timetable builder" description="Drag a teacher into a free period or use Assign for keyboard access. Drafts stay private until published." action={
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-muted px-3 py-1 text-sm font-semibold" aria-live="polite">{completion.percentage}% complete · {completionText}</span>
        <Button type="button" variant="outline" onClick={() => setPreview(true)} disabled={!periods.length}><Eye size={15} />Preview entire week</Button>
        <Button type="button" variant="outline" disabled={saving || !dirty} onClick={saveDraft}><Save size={15} />Save Draft</Button>
        <Button type="button" disabled={saving || (!dirty && !draftSaved)} onClick={publishWeek}><Check size={15} />Publish</Button>
      </div>
    }>
      {error && <p role="alert" className="mx-4 mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mx-4 mt-4 rounded-md bg-success-surface p-3 text-sm text-success-foreground">{notice}</p>}
      <div className="grid gap-3 p-4 md:grid-cols-3">
        <label className="grid gap-1 text-sm font-semibold">Class
          <SelectField value={classId} onChange={(event) => {
            if (dirty) { setError("Save or publish this timetable draft before switching classes."); return; }
            const nextClassId = event.target.value;
            const firstSection = availableSections.find((section) => section.classId === nextClassId);
            setClassId(nextClassId); setSectionId(firstSection?.id ?? ""); setDirty(false); setDraftSaved(false);
          }}>
            <option value="">Choose a class</option>
            {(data.classes ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </SelectField>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Section
          <SelectField value={sectionId} onChange={(event) => {
            if (dirty) { setError("Save or publish this timetable draft before switching sections."); return; }
            setSectionId(event.target.value); setDraftSaved(false);
          }}>
            <option value="">Choose a section</option>
            {sectionsForClass.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
          </SelectField>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-sm font-semibold">Keyboard target day
            <SelectField value={targetSlot.dayOfWeek} onChange={(event) => setTargetSlot((current) => ({ ...current, dayOfWeek: Number(event.target.value) }))}>
              {timetableWeekdays.map((day) => <option key={day.id} value={day.id}>{day.name}</option>)}
            </SelectField>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Keyboard target period
            <SelectField value={targetSlot.periodId} onChange={(event) => setTargetSlot((current) => ({ ...current, periodId: event.target.value }))}>
              <option value="">Choose period</option>{periods.map((period) => <option key={period.id} value={period.id}>{period.name} · {period.startsAt}–{period.endsAt}</option>)}
            </SelectField>
          </label>
        </div>
      </div>

      <div className="grid gap-4 border-t border-border p-4 xl:grid-cols-[17rem_minmax(0,1fr)]">
        <aside aria-label="Active teachers" className="space-y-3">
          <div className="flex items-center gap-2 rounded-md border border-input px-3">
            <Search size={16} aria-hidden="true" className="text-muted-foreground" />
            <input className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search teachers or subject" aria-label="Search teachers or subject expertise" />
          </div>
          <ul className="max-h-[34rem] space-y-2 overflow-auto">
            {searchResults.map((teacher) => {
              const conflict = availabilityFor(teacher.id, targetSlot.dayOfWeek, targetSlot.periodId);
              const isBusy = Boolean(conflict);
              const isEligible = isTeacherAssignedToSection(teacher.id);
              const expertise = expertiseFor(teacher);
              const assignedSections = [...new Set(assignmentRows.filter((item) => item.staffIdentityId === teacher.id && item.className && item.sectionName)
                .map((item) => `${item.className} · ${item.sectionName}`))];
              return <li key={teacher.id}>
                <article draggable={!isBusy && isEligible && Boolean(targetSlot.periodId)} onDragStart={(event) => {
                  event.dataTransfer.setData(dragType, JSON.stringify({ type: "teacher", id: teacher.id }));
                  event.dataTransfer.effectAllowed = "copy";
                }} className={`rounded-lg border p-3 ${isBusy ? "border-warning/40 bg-warning-surface" : "border-border bg-card"} ${!isEligible ? "opacity-70" : ""}`}>
                  <div className="flex items-start gap-2"><GripVertical size={16} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" /><div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{teacher.fullName}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{expertise.length ? expertise.join(", ") : teacher.jobTitle || "Subject expertise not assigned"}</p>
                    {assignedSections.length > 0 && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">Assigned: {assignedSections.join(", ")}</p>}
                    <p className={`mt-1 text-xs font-bold ${isBusy ? "text-warning-foreground" : "text-success-foreground"}`} aria-live="polite">{isBusy ? "BUSY" : "FREE"} · {timetableWeekdays[targetSlot.dayOfWeek - 1]?.name} {periods.find((item) => item.id === targetSlot.periodId)?.name ?? "period"}</p>
                    {isBusy && <p className="mt-1 text-xs text-warning-foreground">{conflict.className ?? "Class"} · {conflict.sectionName ?? "Section"} · {conflict.startsAt}–{conflict.endsAt}</p>}
                    {!isEligible && workflow === "teacher" && <p className="mt-1 text-xs text-muted-foreground">No subject assignment for this class and section.</p>}
                  </div></div>
                  <Button type="button" size="sm" variant="outline" className="mt-2 w-full" disabled={!targetSlot.periodId || isBusy || !isEligible} onClick={() => openAssignment({ teacherId: teacher.id, ...targetSlot })}>Assign to selected period</Button>
                </article>
              </li>;
            })}
            {!searchResults.length && <li className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">No active teachers match this search.</li>}
          </ul>
        </aside>

        <section aria-label="Monday to Saturday timetable" className="min-w-0 overflow-x-auto">
          {!periods.length ? <div className="rounded-lg border border-dashed p-6 text-center">
            <p className="font-semibold">Configure the school period timings to start.</p>
            <p className="mt-1 text-sm text-muted-foreground">Enter the actual bell times your school uses. The weekly grid will use these period slots.</p>
          </div> : loading ? <DataState kind="loading">Loading the weekly timetable…</DataState> : (
            <div className="min-w-[56rem]">
              <div className="grid grid-cols-[8rem_repeat(6,minmax(7rem,1fr))] gap-2">
                <div className="p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Period</div>
                {timetableWeekdays.map((day) => <div key={day.id} className="p-2 text-sm font-bold">{day.name}</div>)}
                {periods.map((period) => <div key={period.id} className="contents">
                  <div className="rounded-md bg-muted p-2 text-xs"><p className="font-bold">{period.name}</p><p>{period.startsAt}–{period.endsAt}</p></div>
                  {timetableWeekdays.map((day) => {
                    const entry = entries.find((item) => item.dayOfWeek === day.id && periodForEntry(item, periods)?.id === period.id && item.isActive !== false);
                    const highlighted = targetSlot.dayOfWeek === day.id && targetSlot.periodId === period.id;
                    const teacher = entry && data.staff?.find((person) => person.id === entry.staffIdentityId);
                    const subject = entry && data.subjects?.find((item) => item.id === entry.subjectId);
                    const room = entry && rooms.find((item) => item.id === entry.roomId);
                    return <div key={`${period.id}:${day.id}`} onPointerEnter={() => setTargetSlot({ dayOfWeek: day.id, periodId: period.id })}
                      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; setTargetSlot({ dayOfWeek: day.id, periodId: period.id }); }}
                      onDrop={(event) => onDrop(event, day.id, period.id)}
                      className={`min-h-32 rounded-lg border p-2 transition-colors ${highlighted ? "border-primary bg-primary/5" : "border-border"}`}>
                      {entry ? <article draggable onDragStart={(event) => {
                        event.dataTransfer.setData(dragType, JSON.stringify({ type: "entry", id: entry.id }));
                        event.dataTransfer.effectAllowed = "move";
                      }} className="h-full rounded-md border border-primary/30 bg-card p-2 shadow-sm">
                        <div className="flex items-start justify-between gap-1"><p className="text-sm font-bold">{subject?.name ?? entry.subjectName ?? "Subject"}</p><GripVertical size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" /></div>
                        <p className="mt-1 text-xs">{teacher?.fullName ?? entry.teacherName ?? "Teacher"}</p>
                        {room && <p className="text-xs text-muted-foreground">{room.name}</p>}
                        {(entry.isDraft || draftSaved) && <p className="mt-1 text-[10px] font-bold uppercase text-warning-foreground">Draft</p>}
                        <div className="mt-2 flex gap-1"><Button type="button" size="sm" variant="outline" className="h-8 flex-1 px-2" onClick={() => openAssignment({ dayOfWeek: day.id, periodId: period.id, entryId: entry.id })}>Move</Button><Button type="button" size="sm" variant="outline" className="h-8 px-2" aria-label={`Remove ${subject?.name ?? "lesson"} from ${day.name} ${period.name}`} onClick={() => removeEntry(entry.id)}><Trash2 size={14} /></Button></div>
                      </article> : <div className="flex h-full min-h-28 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border/80 bg-muted/20 p-2 text-center">
                        <span className="text-xs font-bold tracking-wide text-muted-foreground">FREE</span>
                        <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => openAssignment({ dayOfWeek: day.id, periodId: period.id, teacherId: "" })}><Plus size={13} />Assign</Button>
                      </div>}
                    </div>;
                  })}
                </div>)}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-3 border-t border-border p-4 lg:grid-cols-2">
        <Panel title="Copy one day" description="Replace the target day in this section's draft with a copy of the source day.">
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 p-3">
            <SelectField value={copySourceDay} onChange={(event) => setCopySourceDay(Number(event.target.value))}>{timetableWeekdays.map((day) => <option key={day.id} value={day.id}>{day.name}</option>)}</SelectField>
            <SelectField value={copyTargetDay} onChange={(event) => setCopyTargetDay(Number(event.target.value))}>{timetableWeekdays.map((day) => <option key={day.id} value={day.id}>{day.name}</option>)}</SelectField>
            <Button type="button" variant="outline" disabled={copySourceDay === copyTargetDay || !periods.length} onClick={copyDay}><Copy size={14} />Copy day</Button>
          </div>
        </Panel>
        <Panel title="Copy complete class timetable" description="Copy a source section's full week into this selected section. Teacher eligibility is checked again when you save.">
          <div className="grid grid-cols-[1fr_auto] gap-2 p-3">
            <SelectField value={copySourceSection} onChange={(event) => setCopySourceSection(event.target.value)}>
              <option value="">Choose source class and section</option>
              {availableSections.filter((section) => section.id !== sectionId).map((section) => <option key={section.id} value={section.id}>{section.className} · {section.name}</option>)}
            </SelectField>
            <Button type="button" variant="outline" disabled={!copySourceSection} onClick={copyWeekToCurrentSection}><Copy size={14} />Copy full week</Button>
          </div>
        </Panel>
      </div>
    </Panel>

    {workflow === "admin" && <Panel title="Configure school periods" description={`Set the actual bell times for ${session?.name ?? "this session"}. Period times are shared across its weekly grid.`}>
      <form className="space-y-2 p-4" onSubmit={savePeriodConfiguration}>
        {periodDrafts.map((period, index) => <div className="grid grid-cols-[minmax(7rem,1fr)_minmax(7rem,1fr)_minmax(7rem,1fr)_2.5rem] items-end gap-2" key={period.id ?? period.clientId}>
          <label className="grid gap-1 text-xs font-semibold">Period name<input className={fieldClass} required maxLength={40} value={period.name} onChange={(event) => setPeriodDrafts((current) => current.map((item, row) => row === index ? { ...item, name: event.target.value } : item))} /></label>
          <label className="grid gap-1 text-xs font-semibold">Starts<input className={fieldClass} type="time" required value={period.startsAt} onChange={(event) => setPeriodDrafts((current) => current.map((item, row) => row === index ? { ...item, startsAt: event.target.value } : item))} /></label>
          <label className="grid gap-1 text-xs font-semibold">Ends<input className={fieldClass} type="time" required value={period.endsAt} onChange={(event) => setPeriodDrafts((current) => current.map((item, row) => row === index ? { ...item, endsAt: event.target.value } : item))} /></label>
          <Button type="button" variant="outline" size="icon" aria-label={`Remove ${period.name}`} onClick={() => setPeriodDrafts((current) => current.filter((_, row) => row !== index))}><X size={15} /></Button>
        </div>)}
        <div className="flex flex-wrap gap-2 pt-2"><Button type="button" variant="outline" disabled={periodDrafts.length >= 16} onClick={() => setPeriodDrafts((current) => [...current, { clientId: makeLocalId(), name: `Period ${current.length + 1}`, sortOrder: current.length + 1, startsAt: "", endsAt: "" }])}><Plus size={15} />Add period</Button><Button type="submit" disabled={saving || dirty}>{saving ? "Saving…" : "Save period timings"}</Button>{dirty && <span className="self-center text-xs text-muted-foreground">Save or publish the timetable draft first.</span>}</div>
      </form>
    </Panel>}

    {dialog && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="timetable-assignment-title" className="w-full max-w-lg space-y-4 rounded-xl border border-border bg-background p-5 shadow-xl">
        <div><div className="flex items-start justify-between gap-3"><div><h2 id="timetable-assignment-title" className="text-lg font-bold">{dialog.replacing ? "Replace period assignment" : dialog.entryId ? "Move timetable assignment" : "Assign teacher to period"}</h2><p className="text-sm text-muted-foreground">{selectedSection?.className} · {selectedSection?.name} · {timetableWeekdays[dialog.dayOfWeek - 1]?.name} · {dialogPeriod?.name} {dialogPeriod && `(${dialogPeriod.startsAt}–${dialogPeriod.endsAt})`}</p></div><Button type="button" size="icon" variant="ghost" aria-label="Close assignment dialog" onClick={() => setDialog(null)}><X size={17} /></Button></div></div>
        <form className="space-y-3" onSubmit={saveDialog}>
          <label className="grid gap-1 text-sm font-semibold">Day<SelectField value={dialog.dayOfWeek} onChange={(event) => setDialog({ ...dialog, dayOfWeek: Number(event.target.value) })}>{timetableWeekdays.map((day) => <option key={day.id} value={day.id}>{day.name}</option>)}</SelectField></label>
          <label className="grid gap-1 text-sm font-semibold">Period<SelectField value={dialog.periodId} onChange={(event) => setDialog({ ...dialog, periodId: event.target.value })}>{periods.map((period) => <option key={period.id} value={period.id}>{period.name} · {period.startsAt}–{period.endsAt}</option>)}</SelectField></label>
          <label className="grid gap-1 text-sm font-semibold">Teacher<SelectField required value={dialog.teacherId} onChange={(event) => {
            const teacherId = event.target.value;
            const firstSubject = subjects.find((subject) => isTeacherEligible(teacherId, subject.id));
            setDialog({ ...dialog, teacherId, subjectId: firstSubject?.id ?? "" });
          }}><option value="">Choose an eligible teacher</option>{activeTeachers.filter((teacher) => isTeacherAssignedToSection(teacher.id)).map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>)}</SelectField></label>
          <label className="grid gap-1 text-sm font-semibold">Subject<SelectField required value={dialog.subjectId} onChange={(event) => setDialog({ ...dialog, subjectId: event.target.value })}><option value="">Choose eligible subject</option>{dialogSubjectOptions.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</SelectField></label>
          <label className="grid gap-1 text-sm font-semibold">Special room / lab (optional)<SelectField value={dialog.roomId} onChange={(event) => setDialog({ ...dialog, roomId: event.target.value })}><option value="">Homeroom (default)</option>{rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</SelectField></label>
          {!dialogSubjectOptions.length && <p role="alert" className="rounded-md bg-warning-surface p-3 text-sm">This teacher has no active assignment for the selected class and section. Assign the teacher in School Setup before scheduling.</p>}
          {dialogConflict && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{dialogConflict.message}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button type="submit" disabled={!dialogSubjectOptions.length || Boolean(dialogConflict)}>{dialog.entryId ? "Move assignment" : "Add assignment"}</Button></div>
        </form>
      </section>
    </div>}

    {preview && <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreview(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="week-preview-title" className="max-h-[90vh] w-full max-w-7xl overflow-auto rounded-xl border border-border bg-background p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between"><div><h2 id="week-preview-title" className="text-lg font-bold">Full week preview</h2><p className="text-sm text-muted-foreground">{selectedSection?.className} · {selectedSection?.name} · {draftSaved || dirty ? "Draft preview" : "Published schedule"}</p></div><Button type="button" variant="outline" onClick={() => setPreview(false)}>Close preview</Button></div>
        <div className="grid min-w-[56rem] grid-cols-[8rem_repeat(6,minmax(7rem,1fr))] gap-2"><div>Period</div>{timetableWeekdays.map((day) => <div key={day.id} className="font-bold">{day.name}</div>)}{periods.map((period) => <div key={period.id} className="contents"><div className="rounded bg-muted p-2 text-xs font-bold">{period.name}<br />{period.startsAt}–{period.endsAt}</div>{timetableWeekdays.map((day) => { const item = entries.find((entry) => entry.dayOfWeek === day.id && periodForEntry(entry, periods)?.id === period.id); const subject = data.subjects?.find((row) => row.id === item?.subjectId); const teacher = data.staff?.find((row) => row.id === item?.staffIdentityId); return <div key={`${day.id}:${period.id}`} className="min-h-20 rounded border p-2 text-xs">{item ? <><strong>{subject?.name ?? item.subjectName}</strong><p>{teacher?.fullName ?? item.teacherName}</p></> : <span className="font-semibold text-muted-foreground">FREE</span>}</div>; })}</div>)}</div>
      </section>
    </div>}
  </div>;
}
