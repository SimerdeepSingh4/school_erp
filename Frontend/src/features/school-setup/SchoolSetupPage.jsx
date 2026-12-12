import { lazy, Suspense, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  DoorOpen,
  GraduationCap,
  Info,
  LayoutGrid,
  Plus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { ClassesAndSections } from "./ClassesAndSections.jsx";
import { RoomsSetup } from "./RoomsSetup.jsx";
import { SubjectsSetup } from "./SubjectsSetup.jsx";
import {
  findCurrentSession,
  nextLocalDate,
  useLocalDate,
} from "./useLocalDate.js";

const StaffRolesSelect = lazy(() => import("./StaffRolesSelect.jsx"));

const initialData = {
  sessions: [
    {
      id: "s1",
      name: "2026–2027",
      startDate: "2026-04-01",
      endDate: "2027-03-31",
    },
    {
      id: "s0",
      name: "2025–2026",
      startDate: "2025-04-01",
      endDate: "2026-03-31",
    },
  ],
  classes: [
    { id: "c8", name: "Class 8" },
    { id: "c9", name: "Class 9" },
  ],
  sections: [
    { id: "8a", sessionId: "s1", classId: "c8", name: "A", capacity: 35 },
    { id: "8b", sessionId: "s1", classId: "c8", name: "B", capacity: 40 },
    { id: "9a", sessionId: "s1", classId: "c9", name: "A", capacity: 35 },
    { id: "old8a", sessionId: "s0", classId: "c8", name: "A", capacity: 30 },
  ],
  subjects: [
    { id: "math", name: "Mathematics" },
    { id: "english", name: "English" },
    { id: "science", name: "Science" },
    { id: "social-science", name: "Social Science" },
  ],
  subjectPresets: [
    {
      id: "common",
      name: "Common subjects",
      subjectIds: ["english", "math", "science", "social-science"],
    },
  ],
  classSubjects: [
    {
      sessionId: "s1",
      classId: "c8",
      subjectIds: ["math", "english", "science"],
    },
    { sessionId: "s1", classId: "c9", subjectIds: ["math", "english"] },
    { sessionId: "s0", classId: "c8", subjectIds: ["math", "english"] },
  ],
  rooms: [
    { id: "r1", name: "Room 101" },
    { id: "r2", name: "Science lab" },
  ],
  staff: [
    {
      id: "t1",
      name: "Aisha Sharma",
      email: "aisha@example.test",
      roles: ["teacher"],
    },
    {
      id: "t2",
      name: "Arjun Mehta",
      email: "arjun@example.test",
      roles: ["teacher"],
    },
  ],
  assignments: [
    { id: "a1", sectionId: "8a", staffId: "t1", subjectId: "" },
    { id: "a2", sectionId: "8b", staffId: "t2", subjectId: "math" },
  ],
};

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
  "h-11 w-full rounded-md border border-input bg-white px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const labelStyle = "grid gap-1.5 text-sm font-semibold";
const cardStyle = "rounded-xl border border-border bg-card p-5 sm:p-6";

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
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">{title}</h2>
          {description && (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function AddButton({ children }) {
  return (
    <Button type="submit" className="h-11 gap-2">
      <Plus size={16} aria-hidden="true" />
      {children}
    </Button>
  );
}

function Empty({ children }) {
  return <p className="py-5 text-sm text-muted-foreground">{children}</p>;
}

export function SchoolSetupPage({ teacherView = false }) {
  const [data, setData] = useState(initialData);
  const today = useLocalDate();
  const currentSession = findCurrentSession(data.sessions, today);
  const [tab, setTab] = useState("classes");
  const [schedulingSession, setSchedulingSession] = useState(false);
  const sessionNameRef = useRef(null);
  // Keep the session being edited stable when the calendar day changes.
  const [sessionId, setSessionId] = useState(
    () => currentSession?.id ?? initialData.sessions[0].id,
  );
  const [classId, setClassId] = useState("c8");
  const [subjectDrafts, setSubjectDrafts] = useState({});
  const [assignmentSection, setAssignmentSection] = useState("");
  const [selectedStaffRoles, setSelectedStaffRoles] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const viewedSession = data.sessions.find(
    (session) => session.id === sessionId,
  );
  const sections = data.sections.filter(
    (section) => section.sessionId === sessionId,
  );
  const orderedClasses = [...data.classes].sort((left, right) =>
    left.name.localeCompare(right.name, undefined, { numeric: true }),
  );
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
  const teachers = data.staff.filter((person) =>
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
    setTab(nextTab);
    setError("");
    setNotice("");
  };

  const submit = (
    event,
    update,
    successMessage = "Updated in this preview.",
  ) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const values = Object.fromEntries(formData);
    const result = update(values, formData);
    if (result) {
      setError(result);
      return;
    }
    form.reset();
    setAssignmentSection("");
    setNotice(successMessage);
  };

  const addRooms = (names) => {
    const newRooms = names.map((name) => ({ id: crypto.randomUUID(), name }));
    setData((previous) => ({
      ...previous,
      rooms: [...previous.rooms, ...newRooms],
    }));
    setNotice(
      `${newRooms.length} ${newRooms.length === 1 ? "room" : "rooms"} added.`,
    );
  };

  const updateSubjectDraft = (ids) => {
    setSubjectDrafts((previous) => ({ ...previous, [subjectScope]: ids }));
    setNotice("");
  };

  const addSubject = (name) => {
    const subject = { id: crypto.randomUUID(), name };
    setData((previous) => ({
      ...previous,
      subjects: [...previous.subjects, subject],
    }));
    updateSubjectDraft([...selectedSubjects, subject.id]);
    setNotice(
      `${name} added to the selection. Save subjects to apply it to this class.`,
    );
  };

  const saveSubjectPreset = ({ id, name, subjectIds }) => {
    const preset = {
      id: id ?? crypto.randomUUID(),
      name,
      subjectIds: [...subjectIds],
    };
    setData((previous) => ({
      ...previous,
      subjectPresets: id
        ? previous.subjectPresets.map((item) =>
            item.id === id ? preset : item,
          )
        : [...previous.subjectPresets, preset],
    }));
    setNotice(`Preset “${name}” saved.`);
  };

  const saveClassSubjects = () => {
    setNotice("");
    const classSectionIds = new Set(
      sections
        .filter((section) => section.classId === classId)
        .map(({ id }) => id),
    );
    const affected = data.assignments.find(
      ({ sectionId, subjectId }) =>
        classSectionIds.has(sectionId) &&
        savedSubjects.includes(subjectId) &&
        !selectedSubjects.includes(subjectId),
    );
    if (affected)
      return `Remove the teacher assignment for ${subjectName(affected.subjectId)} before removing the subject.`;

    setData((previous) => ({
      ...previous,
      classSubjects: [
        ...previous.classSubjects.filter(
          (entry) => entry.sessionId !== sessionId || entry.classId !== classId,
        ),
        { sessionId, classId, subjectIds: selectedSubjects },
      ],
    }));
    setNotice("Class subjects saved in this preview.");
  };

  const addClasses = (names) => {
    const newClasses = names.map((name) => ({ id: crypto.randomUUID(), name }));
    setData((previous) => ({
      ...previous,
      classes: [...previous.classes, ...newClasses],
    }));
    setClassId(newClasses[0].id);
    setNotice(
      names.length === 1
        ? `${names[0]} added.`
        : `${names.length} classes added.`,
    );
  };

  const addSections = (targetClassId, batch) => {
    const newSections = batch.map((section) => ({
      ...section,
      id: crypto.randomUUID(),
      classId: targetClassId,
      sessionId,
    }));
    setData((previous) => ({
      ...previous,
      sections: [...previous.sections, ...newSections],
    }));
    setNotice(
      batch.length === 1
        ? `Section ${batch[0].name} added.`
        : `${batch.length} sections added.`,
    );
  };

  const applyQuickSetup = (additions, capacity, namingFormat) => {
    const newClasses = [];
    const newSections = [];
    for (const row of additions) {
      const targetClassId = row.classId ?? crypto.randomUUID();
      if (!row.classId) newClasses.push({ id: targetClassId, name: row.name });
      for (const name of row.sectionNames) {
        newSections.push({
          id: crypto.randomUUID(),
          sessionId,
          classId: targetClassId,
          name,
          capacity,
          namingFormat,
        });
      }
    }
    setData((previous) => ({
      ...previous,
      classes: [...previous.classes, ...newClasses],
      sections: [...previous.sections, ...newSections],
    }));
    setClassId(newClasses[0]?.id ?? newSections[0].classId);
    setNotice(
      `Added ${newClasses.length} ${newClasses.length === 1 ? "class" : "classes"} and ${newSections.length} ${newSections.length === 1 ? "section" : "sections"}.`,
    );
  };

  const editSectionCapacity = (sectionId, capacity) => {
    setData((previous) => ({
      ...previous,
      sections: previous.sections.map((section) =>
        section.id === sectionId ? { ...section, capacity } : section,
      ),
    }));
    setNotice("Section capacity updated.");
  };

  const sessionSelect = (
    <Field label="Academic session">
      <select
        className={inputStyle}
        value={sessionId}
        onChange={(event) => {
          setSessionId(event.target.value);
          setAssignmentSection("");
          setError("");
          setNotice("");
        }}
      >
        {data.sessions.map((session) => (
          <option key={session.id} value={session.id}>
            {session.name}
            {session.id === currentSession?.id ? " · Current" : ""}
          </option>
        ))}
      </select>
    </Field>
  );

  if (teacherView) {
    const teacherAssignments = data.assignments.filter(
      (assignment) => assignment.staffId === "t1",
    );
    const mySections = sections.filter((section) =>
      teacherAssignments.some(
        (assignment) => assignment.sectionId === section.id,
      ),
    );
    return (
      <div className="space-y-6">
        <div className="rounded-lg border border-[#e5d4a7] bg-[#fffaed] px-4 py-3 text-sm text-[#755619]">
          Preview with sample data. Changes reset when you leave this screen or
          refresh.
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-primary">TEACHING</p>
            <h1 className="mt-1 text-3xl font-bold">My classes</h1>
            <p className="mt-1 text-muted-foreground">
              Previewing assignments for sample teacher Aisha Sharma.
            </p>
          </div>
          <div className="w-full sm:w-56">{sessionSelect}</div>
        </div>
        <Panel title="Assigned sections" description={viewedSession?.name}>
          {mySections.length ? (
            <ul className="mt-4 divide-y divide-border">
              {mySections.map((section) => (
                <li
                  key={section.id}
                  className="flex items-center justify-between gap-3 py-4"
                >
                  <div>
                    <p className="font-semibold">{sectionName(section)}</p>
                    <p className="text-sm text-muted-foreground">
                      Section {section.name} · Capacity {section.capacity}
                    </p>
                  </div>
                  <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-primary">
                    Assigned
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No sample classes assigned for this session.</Empty>
          )}
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="text-3xl font-bold">School setup</h1>
          <p className="mt-1 flex items-start gap-2 text-sm text-muted-foreground">
            <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            Sample data. Changes reset when you leave or refresh.
          </p>
        </div>
        {["classes", "subjects", "assignments"].includes(tab) && (
          <div className="w-full sm:w-56">{sessionSelect}</div>
        )}
      </header>
      <div className="flex flex-col gap-5 lg:flex-row">
        <nav
          aria-label="School setup"
          className="flex w-full gap-1 overflow-x-auto rounded-xl border border-border bg-card p-2 lg:w-48 lg:shrink-0 lg:flex-col lg:self-start"
        >
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "page" : undefined}
              onClick={() => changeTab(id)}
              className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${tab === id ? "bg-accent text-primary" : "text-muted-foreground hover:bg-muted"}`}
            >
              <Icon size={17} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 space-y-5">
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
                <ul className="mt-4 divide-y divide-border">
                  {data.sessions.map((session) => (
                    <li
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-4"
                    >
                      <div>
                        <p className="font-semibold">
                          {session.name}{" "}
                          {session.id === currentSession?.id && (
                            <span className="ml-2 rounded-full bg-accent px-2 py-1 text-xs text-primary">
                              Current
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {session.startDate} – {session.endDate}
                        </p>
                      </div>
                      {today < session.startDate && (
                        <span className="text-sm text-muted-foreground">
                          Upcoming
                        </span>
                      )}
                      {today > session.endDate && (
                        <span className="text-sm text-muted-foreground">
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
                    submit(
                      event,
                      (values) => {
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
                        setData((previous) => ({
                          ...previous,
                          sessions: [
                            ...previous.sessions,
                            {
                              id: crypto.randomUUID(),
                              name: values.name.trim(),
                              startDate: values.startDate,
                              endDate: values.endDate,
                            },
                          ],
                        }));
                      },
                      schedulingSession
                        ? "Upcoming session scheduled."
                        : "Session added.",
                    )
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
                    <AddButton>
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

          {tab === "classes" && (
            <ClassesAndSections
              classes={orderedClasses}
              sections={sections}
              classId={classId}
              sessionName={viewedSession.name}
              onSelectClass={setClassId}
              onAddClasses={addClasses}
              onAddSections={addSections}
              onQuickSetup={applyQuickSetup}
              onEditCapacity={editSectionCapacity}
            />
          )}

          {tab === "subjects" && (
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
              onAddSubject={addSubject}
              inputStyle={inputStyle}
            />
          )}

          {tab === "rooms" && (
            <RoomsSetup
              rooms={data.rooms}
              inputStyle={inputStyle}
              onSave={addRooms}
            />
          )}

          {tab === "staff" && (
            <Panel
              title="Staff identities"
              description="Create sample staff records and assign school roles."
            >
              <ul className="mt-4 divide-y divide-border">
                {data.staff.map((person) => (
                  <li key={person.id} className="py-3">
                    <p className="font-semibold">{person.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {person.email}
                    </p>
                    <p className="mt-1 text-sm font-medium">
                      {staffRoles
                        .filter(({ value }) => person.roles.includes(value))
                        .map(({ label }) => label)
                        .join(", ") || "No roles assigned"}
                    </p>
                  </li>
                ))}
              </ul>
              <form
                className="mt-5 grid gap-4 sm:grid-cols-2"
                onReset={() => setSelectedStaffRoles([])}
                onSubmit={(event) =>
                  submit(event, (values, formData) => {
                    if (!values.name.trim()) return "Enter a staff name.";
                    if (
                      data.staff.some(
                        (item) =>
                          item.email.toLowerCase() ===
                          values.email.trim().toLowerCase(),
                      )
                    )
                      return "This email is already listed.";
                    setData((previous) => ({
                      ...previous,
                      staff: [
                        ...previous.staff,
                        {
                          id: crypto.randomUUID(),
                          name: values.name.trim(),
                          email: values.email.trim(),
                          roles: formData.getAll("roles"),
                        },
                      ],
                    }));
                  })
                }
              >
                <Field label="Full name">
                  <input name="name" className={inputStyle} required />
                </Field>
                <Field label="School email">
                  <input
                    name="email"
                    type="email"
                    className={inputStyle}
                    required
                  />
                </Field>
                <Suspense
                  fallback={
                    <Field label="Roles">
                      <input
                        className={inputStyle}
                        value="Loading roles?"
                        disabled
                      />
                    </Field>
                  }
                >
                  <StaffRolesSelect
                    roles={staffRoles}
                    value={selectedStaffRoles}
                    onValueChange={setSelectedStaffRoles}
                    inputStyle={inputStyle}
                  />
                </Suspense>
                <div>
                  <AddButton>Add staff member</AddButton>
                </div>
              </form>
            </Panel>
          )}

          {tab === "assignments" && (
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
                            onClick={() => {
                              setData((previous) => ({
                                ...previous,
                                assignments: previous.assignments.filter(
                                  (item) => item.id !== assignment.id,
                                ),
                              }));
                              setNotice("Assignment removed in this preview.");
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
                      setData((previous) => ({
                        ...previous,
                        assignments: [
                          ...previous.assignments,
                          {
                            id: crypto.randomUUID(),
                            sectionId: values.sectionId,
                            staffId: values.staffId,
                            subjectId: values.subjectId,
                          },
                        ],
                      }));
                    })
                  }
                >
                  <Field label="Section">
                    <select
                      name="sectionId"
                      value={assignmentSection}
                      onChange={(event) =>
                        setAssignmentSection(event.target.value)
                      }
                      className={inputStyle}
                      required
                    >
                      <option value="">Select a section</option>
                      {sections.map((section) => (
                        <option key={section.id} value={section.id}>
                          {sectionName(section)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Teacher">
                    <select name="staffId" className={inputStyle} required>
                      <option value="">Select a teacher</option>
                      {teachers.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Subject">
                    <select
                      name="subjectId"
                      key={assignmentSection}
                      className={inputStyle}
                    >
                      <option value="">Section teacher</option>
                      {assignmentSubjectIds.map((id) => (
                        <option key={id} value={id}>
                          {subjectName(id)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="flex items-end">
                    <AddButton>Assign teacher</AddButton>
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
