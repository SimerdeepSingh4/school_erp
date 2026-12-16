import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  DoorOpen,
  GraduationCap,
  LayoutGrid,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { ClassesAndSections } from "./ClassesAndSections.jsx";
import { RoomsSetup } from "./RoomsSetup.jsx";
import { compareSchoolClasses } from "./schoolGradePresets.js";
import { SetupDialog } from "./SetupDialog.jsx";
import { SubjectsSetup } from "./SubjectsSetup.jsx";
import { nextLocalDate, useLocalDate } from "./useLocalDate.js";
import {
  createSchoolUser,
  grantSchoolUserRole,
  revokeSchoolUserRole,
  updateSchoolUserStatus,
} from "@/api/admin.api.js";
import {
  loadSchoolSetup,
  setupCode,
  writeSchoolSetup,
} from "@/api/setup.api.js";

const StaffRolesSelect = lazy(() => import("./StaffRolesSelect.jsx"));

const staffRoles = [
  { value: "admin", label: "Administrator" },
  { value: "teacher", label: "Teacher" },
  { value: "admissions", label: "Admissions" },
  { value: "accounts", label: "Accounts" },
];

const tabs = [
  { id: "classes", label: "Classes & sections", icon: LayoutGrid },
  { id: "sessions", label: "Sessions", icon: CalendarDays },
  { id: "subjects", label: "Subjects", icon: BookOpen },
  { id: "rooms", label: "Rooms", icon: DoorOpen },
  { id: "staff", label: "Staff", icon: Users },
  { id: "assignments", label: "Assignments", icon: GraduationCap },
];

const inputStyle =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const labelStyle = "grid gap-1.5 text-sm font-semibold";
const cardStyle =
  "overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(25,39,34,0.05)]";

function Field({ label, children }) {
  return (
    <label className={labelStyle}>
      {label}
      {children}
    </label>
  );
}

function Panel({ title, description, action, children }) {
  return (
    <section className={cardStyle}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 border-b border-border bg-muted/55 px-5 py-3.5 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-foreground">{title}</h2>
          {description && (
            <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {action}
      </div>
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  );
}

function AddButton({ children, disabled }) {
  return (
    <Button type="submit" disabled={disabled} className="h-11 gap-2">
      <Plus size={16} aria-hidden="true" />
      {children}
    </Button>
  );
}

function Empty({ children }) {
  return <p className="py-5 text-sm text-muted-foreground">{children}</p>;
}

export function SchoolSetupPage({
  token, schoolName, data, setData, sessionId, setSessionId, busy, setBusy,
  initialTab = "classes", initialClassId, create = false, campus = false,
}) {
  const defaultSectionCapacity = data.defaultSectionCapacity ?? 60;
  const browserDate = useLocalDate();
  const today = data.today ?? browserDate;
  const lastBrowserDate = useRef(browserDate);
  const currentSession = data.sessions.find((session) => session.isCurrent);
  const [refreshError, setRefreshError] = useState("");
  const writing = useRef(false);
  const [staffAccountId, setStaffAccountId] = useState("");
  const [tab, setTab] = useState(initialTab);
  const [classCreationRequested, setClassCreationRequested] = useState(create && initialTab === "classes");
  const [schedulingSession, setSchedulingSession] = useState(false);
  const sessionNameRef = useRef(null);
  const staffAccountRef = useRef(null);
  const [classId, setClassId] = useState(initialClassId ?? data.classes[0]?.id ?? "");
  const [subjectDrafts, setSubjectDrafts] = useState({});
  const [assignmentSection, setAssignmentSection] = useState("");
  const [selectedStaffRoles, setSelectedStaffRoles] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmClearSetup, setConfirmClearSetup] = useState(false);
  const [clearSetupError, setClearSetupError] = useState("");
  const [previousSessionId, setPreviousSessionId] = useState(sessionId);
  if (previousSessionId !== sessionId) {
    setPreviousSessionId(sessionId);
    setAssignmentSection("");
  }
  const viewedSession = data.sessions.find(
    (session) => session.id === sessionId,
  );
  const sections = data.sections.filter(
    (section) => section.sessionId === sessionId,
  );
  const orderedClasses = [...data.classes].sort(compareSchoolClasses);
  const subjectScope = `${sessionId}:${classId}`;
  const savedSubjects =
    data.classSubjects.find(
      (entry) => entry.sessionId === sessionId && entry.classId === classId,
    )?.subjectIds || [];
  const selectedSubjects = subjectDrafts[subjectScope] ?? savedSubjects;
  const sectionName = (section) =>
    `${data.classes.find((item) => item.id === section.classId)?.name || "Class"} ${section.name}`;
  const subjectName = (id) =>
    data.subjects.find((subject) => subject.id === id)?.name;
  const staffName = (id) => data.staff.find((person) => person.id === id)?.name;
  const teachers = data.staff.filter(
    (person) =>
      person.isActive &&
      person.isAccountActive &&
      person.roles.includes("teacher"),
  );
  const sectionForAssignment = sections.find(
    (section) => section.id === assignmentSection,
  );
  const assignmentSubjectIds =
    data.classSubjects.find(
      (entry) =>
        entry.sessionId === sessionId &&
        entry.classId === sectionForAssignment?.classId,
    )?.subjectIds || [];

  const changeTab = (nextTab) => {
    if (tab === "staff" && nextTab !== tab) setSelectedStaffRoles([]);
    if (tab === "sessions" && nextTab !== tab) setSchedulingSession(false);
    if (tab === "classes" && nextTab !== tab) setClassCreationRequested(false);
    setTab(nextTab);
    setError("");
    setNotice("");
  };

  useEffect(() => {
    if (create && initialTab === "sessions") sessionNameRef.current?.focus();
    if (create && initialTab === "staff") staffAccountRef.current?.focus();
  }, [create, initialTab]);

  useEffect(() => {
    if (lastBrowserDate.current === browserDate || busy) return;
    lastBrowserDate.current = browserDate;
    const controller = new AbortController();
    loadSchoolSetup(token, false, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setData(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setRefreshError("Could not refresh the school calendar.");
      });
    return () => controller.abort();
  }, [browserDate, busy, setData, token]);

  const reload = async () => {
    setBusy(true);
    try {
      setData(await loadSchoolSetup(token, false));
      setRefreshError("");
    } catch {
      setRefreshError("Could not reload school setup.");
    } finally {
      setBusy(false);
    }
  };

  const write = async (path, body, message, { method, onSuccess, refresh = true } = {}) => {
    if (writing.current || refreshError)
      return "Wait for school setup to finish refreshing before saving.";
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await writeSchoolSetup(token, path, body, method);
      onSuccess?.(result);
      setNotice(typeof message === "function" ? message(result) : message);
      if (!refresh) return;
      try {
        setData(await loadSchoolSetup(token, false));
      } catch {
        setRefreshError(
          "Your change was saved. Reload school setup to see it.",
        );
      }
    } catch (error) {
      const message = error.fields?.[0]?.message || error.message;
      setError(message);
      return message;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  const adminWrite = async (action, message) => {
    if (writing.current || refreshError)
      return "Wait for school setup to finish refreshing before saving.";
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(message);
      try {
        setData(await loadSchoolSetup(token, false));
      } catch {
        setRefreshError(
          "Your change was saved. Reload school setup to see it.",
        );
      }
    } catch (error) {
      const message = error.fields?.[0]?.message || error.message;
      setError(message);
      return message;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  const submit = async (event, update) => {
    event.preventDefault();
    setError("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const result = await update(Object.fromEntries(formData), formData);
    if (result) {
      setError(result);
      return;
    }
    form.reset();
    setAssignmentSection("");
  };

  const addRooms = (names) =>
    write(
      "/rooms/bulk",
      {
        rooms: names.map((name) => ({ name, code: setupCode(name) })),
      },
      names.length === 1 ? "Room added." : names.length + " rooms added.",
    );

  const updateSubjectDraft = (ids) => {
    setSubjectDrafts((previous) => ({ ...previous, [subjectScope]: ids }));
    setNotice("");
  };

  const addSubject = (name) =>
    write(
      "/subjects",
      { name, code: setupCode(name) },
      name +
        " added to the selection. Save subjects to apply it to this class.",
      {
        onSuccess: ({ subject }) =>
          updateSubjectDraft([...selectedSubjects, subject.id]),
      },
    );

  const saveSubjectPreset = ({ id, name, subjectIds }) =>
    write(
      id ? "/subject-presets/" + id : "/subject-presets",
      { name, subjectIds },
      "Preset saved.",
      { method: id ? "PATCH" : "POST" },
    );

  const addCommonPreset = () =>
    write("/subject-presets/starter", {}, "Common subjects preset saved.");

  const saveClassSubjects = () =>
    write(
      "/classes/" + classId + "/subjects",
      { academicSessionId: sessionId, subjectIds: selectedSubjects },
      "Class subjects saved.",
      {
        method: "PUT",
        onSuccess: () =>
          setSubjectDrafts((previous) => {
            const next = { ...previous };
            delete next[subjectScope];
            return next;
          }),
      },
    );

  const addSections = (targetClassId, batch) =>
    write(
      "/class-setup",
      {
        academicSessionId: sessionId,
        classes: [
          {
            classId: targetClassId,
            sections: batch.map((section) => ({
              ...section,
              code: section.name.toUpperCase(),
            })),
          },
        ],
      },
      batch.length === 1 ? "Section added." : batch.length + " sections added.",
    );

  const addClasses = (additions, capacity, namingFormat) =>
    write(
      "/class-setup",
      {
        academicSessionId: sessionId,
        ...(capacity !== defaultSectionCapacity ? { defaultSectionCapacity: capacity } : {}),
        classes: additions.map((row) => ({
          ...(row.classId
            ? { classId: row.classId }
            : { name: row.name, code: setupCode(row.name) }),
          ...(row.sections.length ? { sections: row.sections.map((section) => ({
            ...section, code: section.name, capacity, namingFormat,
          })) } : {}),
        })),
      },
      ({ createdClasses, sectionCount }) => {
        const added = [];
        if (createdClasses.length) {
          added.push(`${createdClasses.length} ${createdClasses.length === 1 ? "class" : "classes"}`);
        }
        if (sectionCount) added.push(`${sectionCount} ${sectionCount === 1 ? "section" : "sections"}`);
        return `Added ${added.join(" and ")}.`;
      },
      {
        onSuccess: ({ createdClasses }) =>
          setClassId(createdClasses[0]?.id ?? additions[0].classId),
      },
    );

  const editSectionCapacity = (sectionId, plan) =>
    write(
      "/sections/" + sectionId,
      plan,
      "Section capacity updated.",
      { method: "PATCH" },
    );

  const deleteClass = (targetId) =>
    write(`/classes/${targetId}`, undefined, "Class deleted.", {
      method: "DELETE",
      refresh: false,
      onSuccess: () => {
        setData((current) => ({ ...current, classes: current.classes.filter(({ id }) => id !== targetId) }));
        setClassId((selectedId) =>
          selectedId === targetId
            ? orderedClasses.find(({ id }) => id !== targetId)?.id ?? ""
            : selectedId,
        );
        if (sectionForAssignment?.classId === targetId) setAssignmentSection("");
      },
    });

  const deleteSection = (targetId) =>
    write(`/sections/${targetId}`, undefined, "Section deleted.", {
      method: "DELETE",
      refresh: false,
      onSuccess: () => {
        setData((current) => ({ ...current, sections: current.sections.filter(({ id }) => id !== targetId) }));
        setAssignmentSection((selectedId) => selectedId === targetId ? "" : selectedId);
      },
    });

  const clearSetup = async () => {
    setClearSetupError("");
    const failure = await write("/development/workspace", undefined, "School setup cleared.", {
      method: "DELETE",
      onSuccess: () => {
        setSessionId("");
        setClassId("");
        setAssignmentSection("");
        setSubjectDrafts({});
        setStaffAccountId("");
        setSelectedStaffRoles([]);
        setSchedulingSession(false);
        setTab("classes");
      },
    });
    if (failure) setClearSetupError(failure);
    else setConfirmClearSetup(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader title={campus ? "Rooms" : "School setup"}
        context={!campus && ["classes", "subjects", "assignments"].includes(tab) ? viewedSession?.name : undefined}
        actions={!campus && <>
          {data.clearSetupEnabled && (
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={busy || Boolean(refreshError)}
              onClick={() => {
                setClearSetupError("");
                setConfirmClearSetup(true);
              }}
            >
              <Trash2 aria-hidden="true" /> Clear setup data
            </Button>
          )}
          {import.meta.env.DEV && data.clearSetupEnabled !== true && (
            <p className="text-sm text-muted-foreground">
              Start the API with <code>npm run dev:backend</code> to clear setup data.
            </p>
          )}
        </>}
      />
      {confirmClearSetup && (
        <SetupDialog
          title="Clear setup data?"
          description={`Permanently delete all academic sessions, classes, sections, subjects, presets, rooms, staff records, and teacher assignments for ${schoolName || "this school"}. Sign-in accounts, roles, and school settings are kept.`}
          onClose={() => { if (!busy) setConfirmClearSetup(false); }}
          error={clearSetupError}
        >
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              size="lg"
              data-initial-focus
              disabled={busy}
              onClick={() => setConfirmClearSetup(false)}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" size="lg" disabled={busy} onClick={clearSetup}>
              {busy ? "Clearing…" : "Clear setup data"}
            </Button>
          </div>
        </SetupDialog>
      )}
      <div className="space-y-4">
        {!campus && <ModuleNavigation label="School setup sections" items={tabs} current={tab} onSelect={changeTab} disabled={busy} />}
        <div className="min-w-0 flex-1 space-y-5">
          {refreshError && (
            <div
              role="alert"
              className="rounded-lg bg-warning-surface px-4 py-3 text-sm"
            >
              <p>{refreshError}</p>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={reload}
              >
                Reload records
              </Button>
            </div>
          )}
          {!viewedSession &&
            ["classes", "subjects", "assignments"].includes(tab) && (
              <Panel title="Add an academic session first">
                <Button
                  type="button"
                  className="mt-3"
                  onClick={() => changeTab("sessions")}
                >
                  Open sessions
                </Button>
              </Panel>
            )}
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-error-surface px-4 py-3 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          {notice && (
            <p
              role="status"
              className="rounded-lg bg-success-surface px-4 py-3 text-sm text-success"
            >
              {notice}
            </p>
          )}

          {tab === "sessions" && (
            <>
              <Panel
                title="Academic sessions"
                description="The current session follows its start and end dates."
                action={
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => {
                      setSchedulingSession(true);
                      setError("");
                      setNotice("");
                      sessionNameRef.current?.focus();
                    }}
                  >
                    <CalendarDays aria-hidden="true" />
                    Schedule upcoming session
                  </Button>
                }
              >
                {!currentSession && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    No current session today.
                  </p>
                )}
                <ul className="divide-y divide-border">
                  {data.sessions.map((session) => (
                    <li
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="flex flex-wrap items-center gap-2 font-semibold">
                          <span>{session.name}</span>
                          {session.id === currentSession?.id && (
                            <span className="rounded-full border border-primary/20 bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-foreground">
                              Current
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                          {session.startDate} – {session.endDate}
                        </p>
                      </div>
                      {today < session.startDate && (
                        <span className="rounded-full bg-info-surface px-2.5 py-0.5 text-xs font-semibold text-info">
                          Upcoming
                        </span>
                      )}
                      {today > session.endDate && (
                        <span className="rounded-full bg-disabled-surface px-2.5 py-0.5 text-xs font-semibold text-disabled">
                          Ended
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel
                title={
                  schedulingSession ? "Schedule a session" : "Add a session"
                }
                description="A future session becomes current on its start date."
              >
                <form
                  className="mt-4 grid gap-4 sm:grid-cols-2"
                  onSubmit={(event) =>
                    submit(event, (values) => {
                      if (!values.name.trim()) return "Enter a session name.";
                      if (schedulingSession && values.startDate <= today)
                        return "Choose a future start date to schedule the session.";
                      if (values.startDate > values.endDate)
                        return "End date must be on or after the start date.";
                      if (
                        data.sessions.some(
                          (item) =>
                            item.name.toLowerCase() ===
                            values.name.trim().toLowerCase(),
                        )
                      )
                        return "This session already exists.";
                      return write(
                        "/sessions",
                        {
                          name: values.name.trim(),
                          startDate: values.startDate,
                          endDate: values.endDate,
                          activateOnStart: true,
                        },
                        values.startDate > today
                          ? "Upcoming session scheduled."
                          : "Session added.",
                        {
                          onSuccess: ({ session }) => {
                            if (!sessionId) setSessionId(session.id);
                          },
                        },
                      );
                    })
                  }
                >
                  <div className="sm:col-span-2">
                    <Field label="Session name">
                      <input
                        name="name"
                        ref={sessionNameRef}
                        className={inputStyle}
                        placeholder="e.g. 2027–2028"
                        required
                      />
                    </Field>
                  </div>
                  <Field label="Start date">
                    <input
                      name="startDate"
                      type="date"
                      min={schedulingSession ? nextLocalDate(today) : undefined}
                      className={inputStyle}
                      required
                    />
                  </Field>
                  <Field label="End date">
                    <input
                      name="endDate"
                      type="date"
                      className={inputStyle}
                      required
                    />
                  </Field>
                  <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                    <AddButton disabled={busy}>
                      {schedulingSession ? "Schedule session" : "Add session"}
                    </AddButton>
                    {schedulingSession && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setSchedulingSession(false);
                          setError("");
                        }}
                      >
                        Use any start date
                      </Button>
                    )}
                  </div>
                </form>
              </Panel>
            </>
          )}

          {tab === "classes" && viewedSession && (
            <ClassesAndSections
              classes={orderedClasses}
              sections={sections}
              classId={classId}
              sessionName={viewedSession.name}
              defaultSectionCapacity={defaultSectionCapacity}
              onSelectClass={setClassId}
              onAddClasses={addClasses}
              openClassSetup={classCreationRequested}
              onClassSetupDismissed={() => setClassCreationRequested(false)}
              onAddSections={addSections}
              onDeleteClass={deleteClass}
              onDeleteSection={deleteSection}
              onEditCapacity={editSectionCapacity}
              busy={busy}
              closed={viewedSession.status === "closed"}
            />
          )}

          {tab === "subjects" && viewedSession && (
            <SubjectsSetup
              classes={orderedClasses}
              classId={classId}
              onSelectClass={(id) => {
                setClassId(id);
                setNotice("");
              }}
              session={viewedSession}
              sessions={data.sessions}
              sections={sections}
              classSubjects={data.classSubjects}
              presets={data.subjectPresets}
              subjects={data.subjects}
              selectedIds={selectedSubjects}
              savedIds={savedSubjects}
              onChange={updateSubjectDraft}
              onSave={saveClassSubjects}
              onSavePreset={saveSubjectPreset}
              onAddCommonPreset={addCommonPreset}
              busy={busy}
              closed={viewedSession.status === "closed"}
              onAddSubject={addSubject}
              inputStyle={inputStyle}
            />
          )}

          {tab === "rooms" && (
            <RoomsSetup
              rooms={data.rooms}
              inputStyle={inputStyle}
              onSave={addRooms}
              busy={busy}
            />
          )}

          {tab === "staff" && (
            <>
              <Panel
                title="Create teacher account"
                description="Provision one Neon Auth login and link it to a staff identity."
              >
                <form
                  className="grid gap-4 sm:grid-cols-2"
                  onSubmit={(event) =>
                    submit(event, (values) =>
                      adminWrite(
                        () =>
                          createSchoolUser(token, {
                            email: values.email,
                            fullName: values.fullName,
                            password: values.password,
                            role: "teacher",
                            employeeCode: values.employeeCode,
                            jobTitle: values.jobTitle,
                            department: values.department,
                          }),
                        "Teacher account created and linked.",
                      ),
                    )
                  }
                >
                  <Field label="Email">
                    <input name="email" type="email" className={inputStyle} required />
                  </Field>
                  <Field label="Full name">
                    <input name="fullName" className={inputStyle} required />
                  </Field>
                  <Field label="Temporary password">
                    <input
                      name="password"
                      type="password"
                      minLength={8}
                      className={inputStyle}
                      required
                    />
                  </Field>
                  <Field label="Employee code">
                    <input name="employeeCode" className={inputStyle} required />
                  </Field>
                  <Field label="Job title">
                    <input name="jobTitle" className={inputStyle} />
                  </Field>
                  <Field label="Department">
                    <input name="department" className={inputStyle} />
                  </Field>
                  <div>
                    <AddButton disabled={busy}>Create teacher account</AddButton>
                  </div>
                </form>
              </Panel>

              <Panel
                title="Staff identities"
                description="Link an existing school account and manage staff access."
              >
              {data.staff.length ? (
                <ul className="mt-4 divide-y divide-border">
                  {data.staff.map((person) => (
                    <li key={person.id} className="py-3">
                      <p className="font-semibold">{person.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {person.email} · {person.employeeCode}
                      </p>
                      <p className="mt-1 text-sm font-medium">
                        {staffRoles
                          .filter(({ value }) => person.roles.includes(value))
                          .map(({ label }) => label)
                          .join(", ") || "No roles assigned"}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            adminWrite(
                              () =>
                                updateSchoolUserStatus(
                                  token,
                                  person.appUserId,
                                  !person.isAccountActive,
                                ),
                              person.isAccountActive
                                ? "Teacher account deactivated."
                                : "Teacher account activated.",
                            )
                          }
                        >
                          {person.isAccountActive
                            ? "Deactivate account"
                            : "Activate account"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            adminWrite(
                              () =>
                                person.roles.includes("teacher")
                                  ? revokeSchoolUserRole(
                                      token,
                                      person.appUserId,
                                      "teacher",
                                    )
                                  : grantSchoolUserRole(
                                      token,
                                      person.appUserId,
                                      "teacher",
                                    ),
                              person.roles.includes("teacher")
                                ? "Teacher role revoked."
                                : "Teacher role granted.",
                            )
                          }
                        >
                          {person.roles.includes("teacher")
                            ? "Remove Teacher role"
                            : "Grant Teacher role"}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No staff records yet.</Empty>
              )}
              {data.accounts.length ? (
                <form
                  className="mt-5 grid gap-4 sm:grid-cols-2"
                  onReset={() => {
                    setSelectedStaffRoles([]);
                    setStaffAccountId("");
                  }}
                  onSubmit={(event) =>
                    submit(event, (values, formData) =>
                      write(
                        "/staff-identities",
                        {
                          appUserId: values.appUserId,
                          employeeCode: values.employeeCode,
                          roles: formData.getAll("roles"),
                        },
                        "Staff member added.",
                      ),
                    )
                  }
                >
                  <Field label="School account">
                    <SelectField
                      name="appUserId"
                      ref={staffAccountRef}
                      value={staffAccountId}
                      onChange={(event) => {
                        setStaffAccountId(event.target.value);
                        setSelectedStaffRoles([]);
                      }}
                      required
                    >
                      <option value="">Select a school account</option>
                      {data.accounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.fullName} · {account.email}
                        </option>
                      ))}
                    </SelectField>
                  </Field>
                  <Field label="Employee code">
                    <input
                      name="employeeCode"
                      className={inputStyle}
                      maxLength={40}
                      required
                    />
                  </Field>
                  {staffAccountId && (
                    <p className="text-sm text-muted-foreground sm:col-span-2">
                      Existing roles ·{" "}
                      {staffRoles
                        .filter(({ value }) =>
                          data.accounts
                            .find(({ id }) => id === staffAccountId)
                            ?.roles.includes(value),
                        )
                        .map(({ label }) => label)
                        .join(", ") || "None"}
                    </p>
                  )}
                  <Suspense
                    fallback={
                      <Field label="Roles">
                        <input
                          className={inputStyle}
                          value="Loading roles…"
                          disabled
                        />
                      </Field>
                    }
                  >
                    <StaffRolesSelect
                      roles={staffRoles.filter(
                        ({ value }) =>
                          !data.accounts
                            .find(({ id }) => id === staffAccountId)
                            ?.roles.includes(value),
                      )}
                      value={selectedStaffRoles}
                      onValueChange={setSelectedStaffRoles}
                      inputStyle={inputStyle}
                    />
                  </Suspense>
                  <div>
                    <AddButton disabled={busy}>Add staff member</AddButton>
                  </div>
                </form>
              ) : (
                <Empty>No unlinked school accounts are available.</Empty>
              )}
              </Panel>
            </>
          )}

          {tab === "assignments" && viewedSession && (
            <>
              <Panel
                title="Teacher assignments"
                description={`Assignments for ${viewedSession?.name}`}
              >
                {data.assignments.filter((assignment) =>
                  sections.some(
                    (section) => section.id === assignment.sectionId,
                  ),
                ).length ? (
                  <ul className="mt-4 divide-y divide-border">
                    {data.assignments
                      .filter((assignment) =>
                        sections.some(
                          (section) => section.id === assignment.sectionId,
                        ),
                      )
                      .map((assignment) => (
                        <li
                          key={assignment.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-4"
                        >
                          <div>
                            <p className="font-semibold">
                              {sectionName(
                                sections.find(
                                  (section) =>
                                    section.id === assignment.sectionId,
                                ),
                              )}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {staffName(assignment.staffId)} ·{" "}
                              {subjectName(assignment.subjectId) ||
                                "Section teacher"}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busy || viewedSession.status === "closed"}
                            onClick={async () => {
                              const error = await write(
                                "/teacher-assignments/" + assignment.id,
                                { isActive: false },
                                "Assignment deactivated.",
                                { method: "PATCH" },
                              );
                              if (error) setError(error);
                            }}
                            className="text-sm font-semibold text-primary underline underline-offset-4"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <Empty>No assignments for this session.</Empty>
                )}
              </Panel>
              <Panel title="Assign a teacher">
                <form
                  className="mt-4 grid gap-4 sm:grid-cols-2"
                  onSubmit={(event) =>
                    submit(event, (values) => {
                      if (
                        !teachers.some((person) => person.id === values.staffId)
                      ) {
                        return "Select a staff member with the Teacher role.";
                      }
                      if (
                        data.assignments.some(
                          (item) =>
                            item.sectionId === values.sectionId &&
                            item.staffId === values.staffId &&
                            item.subjectId === values.subjectId,
                        )
                      )
                        return "This teacher assignment already exists.";
                      return write(
                        "/teacher-assignments",
                        {
                          academicSessionId: sessionId,
                          sectionId: values.sectionId,
                          classId: sectionForAssignment.classId,
                          staffIdentityId: values.staffId,
                          subjectId: values.subjectId || null,
                        },
                        "Teacher assigned.",
                      );
                    })
                  }
                >
                  <Field label="Section">
                    <SelectField
                      name="sectionId"
                      value={assignmentSection}
                      onChange={(event) =>
                        setAssignmentSection(event.target.value)
                      }
                      required
                    >
                      <option value="">Select a section</option>
                      {sections.map((section) => (
                        <option key={section.id} value={section.id}>
                          {sectionName(section)}
                        </option>
                      ))}
                    </SelectField>
                  </Field>
                  <Field label="Teacher">
                    <SelectField name="staffId" required>
                      <option value="">Select a teacher</option>
                      {teachers.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.name}
                        </option>
                      ))}
                    </SelectField>
                  </Field>
                  <Field label="Subject">
                    <SelectField
                      name="subjectId"
                      key={assignmentSection}
                    >
                      <option value="">Section teacher</option>
                      {assignmentSubjectIds.map((id) => (
                        <option key={id} value={id}>
                          {subjectName(id)}
                        </option>
                      ))}
                    </SelectField>
                  </Field>
                  <div className="flex items-end">
                    <AddButton
                      disabled={
                        busy ||
                        viewedSession.status === "closed" ||
                        !sections.length ||
                        !teachers.length
                      }
                    >
                      Assign teacher
                    </AddButton>
                  </div>
                </form>
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
