import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { Panel as WorkspacePanel } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { AssignmentsSetup } from "./AssignmentsSetup.jsx";
import { ClassesAndSections } from "./ClassesAndSections.jsx";
import { RoomsSetup } from "./RoomsSetup.jsx";
import { SessionsSetup } from "./SessionsSetup.jsx";
import { compareSchoolClasses } from "./schoolGradePresets.js";
import { SetupDialog } from "./SetupDialog.jsx";
import { SubjectsSetup } from "./SubjectsSetup.jsx";
import { AddStaffDialog } from "../workspace/components/AddStaffDialog.jsx";
import { useLocalDate } from "./useLocalDate.js";
import {
  loadSchoolSetup,
  setupCode,
  writeSchoolSetup,
} from "@/api/setup.api.js";

const StaffRolesSelect = lazy(() => import("./StaffRolesSelect.jsx"));

const staffRoles = [
  { value: "admin", label: "Administrator" },
  { value: "principal", label: "Principal" },
  { value: "teacher", label: "Teacher" },
  { value: "admissions", label: "Admissions" },
  { value: "registrar", label: "Registrar" },
  { value: "accounts", label: "Accountant" },
  { value: "hr", label: "HR Manager" },
  { value: "librarian", label: "Librarian" },
];

const inputStyle =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const labelStyle = "grid gap-1.5 text-sm font-semibold";

function Field({ label, children }) {
  return (
    <label className={labelStyle}>
      {label}
      {children}
    </label>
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

export function SchoolSetupPage({
  token,
  schoolName,
  data,
  setData,
  sessionId,
  setSessionId,
  busy,
  setBusy,
  initialTab = "classes",
  initialClassId,
  create = false,
  campus = false,
  subjectsOnly = false,
}) {
  const defaultSectionCapacity = data.defaultSectionCapacity ?? 60;
  const browserDate = useLocalDate();
  const today = data.today ?? browserDate;
  const lastBrowserDate = useRef(browserDate);
  const currentSession = data.sessions.find((session) => session.isCurrent);
  const [refreshError, setRefreshError] = useState("");
  const writing = useRef(false);
  const [staffAccountId, setStaffAccountId] = useState("");
  const [staffQuery, setStaffQuery] = useState("");
  const [staffRoleFilter, setStaffRoleFilter] = useState("all");
  const [tab, setTab] = useState(
    !subjectsOnly && initialTab === "subjects" ? "classes" : initialTab,
  );
  const [classCreationRequested, setClassCreationRequested] = useState(
    create && initialTab === "classes",
  );
  const sessionNameRef = useRef(null);
  const staffAccountRef = useRef(null);
  const [classId, setClassId] = useState(
    initialClassId ?? data.classes[0]?.id ?? "",
  );
  const [subjectDrafts, setSubjectDrafts] = useState({});
  const [selectedStaffRoles, setSelectedStaffRoles] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmClearSetup, setConfirmClearSetup] = useState(false);
  const [clearSetupError, setClearSetupError] = useState("");
  const [addStaffOpen, setAddStaffOpen] = useState(false);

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

  const sessionSectionIds = new Set(sections.map((section) => section.id));
  const assignedSectionTeacherIds = new Set(
    data.assignments
      .filter((item) => sessionSectionIds.has(item.sectionId) && !item.subjectId)
      .map((item) => item.sectionId),
  );
  const unassignedCount = sections.filter(
    (section) => !assignedSectionTeacherIds.has(section.id),
  ).length;

  const changeTab = (nextTab) => {
    if (tab === "staff" && nextTab !== tab) setSelectedStaffRoles([]);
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
      .then((nextData) => {
        if (!controller.signal.aborted) setData(nextData);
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

  const write = async (
    path,
    body,
    message,
    { method, onSuccess, refresh = true } = {},
  ) => {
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
    } catch (failure) {
      return failure.fields?.[0]?.message || failure.message;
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
  };

  const addRooms = (items) =>
    write(
      "/rooms/bulk",
      {
        rooms: items.map((item) => {
          const room = typeof item === "string" ? { name: item } : item;
          return {
            ...room,
            code: room.code || setupCode(room.name),
          };
        }),
      },
      items.length === 1 ? "Room added." : items.length + " rooms added.",
    );

  const updateRoom = async (roomId, payload) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await writeSchoolSetup(token, `/rooms/${encodeURIComponent(roomId)}`, payload, "PATCH");
      setData(await loadSchoolSetup(token));
      setNotice("Room updated.");
      return null;
    } catch (failure) {
      return failure.message || "Could not update room.";
    } finally {
      setBusy(false);
    }
  };

  const autoCreateRoomsFromSections = () =>
    write(
      "/rooms/from-sections",
      { academicSessionId: viewedSession?.id, linkSections: true },
      "Home rooms synced from active sections.",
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

  const saveSubjectsToClasses = async (targetClassIds) => {
    if (!targetClassIds?.length || writing.current || refreshError) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      for (const targetId of targetClassIds) {
        await writeSchoolSetup(
          token,
          "/classes/" + targetId + "/subjects",
          { academicSessionId: sessionId, subjectIds: selectedSubjects },
          "PUT",
        );
      }
      setSubjectDrafts((previous) => {
        const next = { ...previous };
        for (const targetId of targetClassIds) {
          delete next[`${sessionId}:${targetId}`];
        }
        return next;
      });
      setNotice(
        `Subjects saved for ${targetClassIds.length} ${targetClassIds.length === 1 ? "class" : "classes"}.`,
      );
      try {
        setData(await loadSchoolSetup(token, false));
      } catch {
        setRefreshError("Your change was saved. Reload school setup to see it.");
      }
    } catch (failure) {
      return failure.fields?.[0]?.message || failure.message;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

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
        ...(capacity !== defaultSectionCapacity
          ? { defaultSectionCapacity: capacity }
          : {}),
        classes: additions.map((row) => ({
          ...(row.classId
            ? { classId: row.classId }
            : { name: row.name, code: setupCode(row.name) }),
          ...(row.sections.length
            ? {
                sections: row.sections.map((section) => ({
                  ...section,
                  code: section.name,
                  capacity,
                  namingFormat,
                })),
              }
            : {}),
        })),
      },
      ({ createdClasses, sectionCount }) => {
        const added = [];
        if (createdClasses.length) {
          added.push(
            `${createdClasses.length} ${createdClasses.length === 1 ? "class" : "classes"}`,
          );
        }
        if (sectionCount)
          added.push(
            `${sectionCount} ${sectionCount === 1 ? "section" : "sections"}`,
          );
        return `Added ${added.join(" and ")}.`;
      },
      {
        onSuccess: ({ createdClasses }) =>
          setClassId(createdClasses[0]?.id ?? additions[0].classId),
      },
    );

  const createSingleClass = (name) =>
    write(
      "/classes",
      { name, code: setupCode(name) },
      `Class “${name}” created.`,
      {
        onSuccess: (result) => {
          if (result?.class?.id) setClassId(result.class.id);
        },
      },
    );

  const renameClass = (targetClassId, name) =>
    write(
      `/classes/${targetClassId}`,
      { name, code: setupCode(name) },
      `Class renamed to “${name}”.`,
      { method: "PATCH" },
    );

  const editSectionCapacity = (sectionId, plan) =>
    write("/sections/" + sectionId, plan, "Section capacity updated.", {
      method: "PATCH",
    });

  const deleteClass = (targetId) =>
    write(`/classes/${targetId}`, undefined, "Class deleted.", {
      method: "DELETE",
      refresh: false,
      onSuccess: () => {
        setData((current) => ({
          ...current,
          classes: current.classes.filter(({ id }) => id !== targetId),
        }));
        setClassId((selectedId) =>
          selectedId === targetId
            ? orderedClasses.find(({ id }) => id !== targetId)?.id ?? ""
            : selectedId,
        );
      },
    });

  const deleteSection = (targetId) =>
    write(`/sections/${targetId}`, undefined, "Section deleted.", {
      method: "DELETE",
      refresh: false,
      onSuccess: () => {
        setData((current) => ({
          ...current,
          sections: current.sections.filter(({ id }) => id !== targetId),
        }));
      },
    });

  const clearSetup = async () => {
    setClearSetupError("");
    const failure = await write(
      "/development/workspace",
      undefined,
      "School setup cleared.",
      {
        method: "DELETE",
        onSuccess: () => {
          setSessionId("");
          setClassId("");
          setSubjectDrafts({});
          setStaffAccountId("");
          setSelectedStaffRoles([]);
          setTab("classes");
        },
      },
    );
    if (failure) setClearSetupError(failure);
    else setConfirmClearSetup(false);
  };

  const filteredStaff = data.staff.filter((person) => {
    const matchesRole =
      staffRoleFilter === "all" || person.roles.includes(staffRoleFilter);
    if (!matchesRole) return false;
    const q = staffQuery.trim().toLowerCase();
    if (!q) return true;
    return `${person.name} ${person.email} ${person.employeeCode}`
      .toLowerCase()
      .includes(q);
  });

  const setupPillars = [
    { id: "sessions", label: "Sessions", done: data.sessions.length > 0, meta: `${data.sessions.length} total` },
    { id: "classes", label: "Classes", done: data.classes.length > 0 && sections.length > 0, meta: `${data.classes.length} · ${sections.length} sec` },
    { id: "rooms", label: "Labs & rooms", done: data.rooms.length > 0, meta: `${data.rooms.length} spaces` },
    { id: "staff", label: "Staff", done: data.staff.length > 0, meta: `${data.staff.length} linked` },
    { id: "assignments", label: "Assignments", done: sections.length > 0 && unassignedCount === 0, meta: unassignedCount > 0 ? `${unassignedCount} pending` : "All staffed" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={campus ? "Labs & special rooms" : subjectsOnly ? "Subjects" : "School setup"}
        context={
          (!campus && ["classes", "subjects", "assignments"].includes(tab)) || subjectsOnly
            ? viewedSession?.name
            : undefined
        }
        actions={
          !campus && !subjectsOnly && (
            <>
              {data.clearSetupEnabled && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  disabled={busy || Boolean(refreshError)}
                  onClick={() => {
                    setClearSetupError("");
                    setConfirmClearSetup(true);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" /> Clear setup data
                </Button>
              )}
            </>
          )
        }
      />

      {confirmClearSetup && (
        <SetupDialog
          title="Clear setup data?"
          description={`Permanently delete all academic sessions, classes, sections, subjects, presets, rooms, staff records, and teacher assignments for ${schoolName || "this school"}. Sign-in accounts, roles, and school settings are kept.`}
          onClose={() => {
            if (!busy) setConfirmClearSetup(false);
          }}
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
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={busy}
              onClick={clearSetup}
            >
              {busy ? "Clearing…" : "Clear setup data"}
            </Button>
          </div>
        </SetupDialog>
      )}

      <div className="space-y-4">
        {!campus && !subjectsOnly && (
          <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="School setup sections">
            {setupPillars.map((pillar) => {
              const active = tab === pillar.id;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  disabled={busy}
                  aria-current={active ? "page" : undefined}
                  onClick={() => changeTab(pillar.id)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                    active
                      ? "border-primary/40 bg-accent text-accent-foreground shadow-xs"
                      : "border-border bg-card hover:bg-muted/60"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-foreground">{pillar.label}</span>
                    <span className="block truncate text-[11px] text-muted-foreground tabular-nums">{pillar.meta}</span>
                  </span>
                  <CheckCircle2
                    size={15}
                    aria-hidden="true"
                    className={pillar.done ? "shrink-0 text-success" : "shrink-0 text-muted-foreground/35"}
                  />
                </button>
              );
            })}
          </nav>
        )}

        {!campus &&
          viewedSession &&
          ["classes", "subjects", "assignments"].includes(tab) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/45 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground">
                  {viewedSession.name}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {viewedSession.startDate} – {viewedSession.endDate}
                </span>
                {viewedSession.status === "closed" && (
                  <span className="inline-flex items-center gap-1 rounded bg-disabled-surface px-2 py-0.5 font-semibold text-disabled">
                    <Lock size={12} aria-hidden="true" /> Closed · Read-only
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-muted-foreground tabular-nums">
                <span>
                  {sections.length}{" "}
                  {sections.length === 1 ? "section" : "sections"}
                </span>
                <span>·</span>
                {unassignedCount > 0 && tab !== "assignments" ? (
                  <button
                    type="button"
                    onClick={() => changeTab("assignments")}
                    className="font-semibold text-warning underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {unassignedCount} unassigned
                  </button>
                ) : (
                  <span className="text-success">All sections staffed</span>
                )}
              </div>
            </div>
          )}

        <div className="min-w-0 flex-1 space-y-5">
          {refreshError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-warning-surface px-4 py-3 text-sm"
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
              <WorkspacePanel title="Add an academic session first">
                <div className="p-4">
                  <Button
                    type="button"
                    onClick={() => changeTab("sessions")}
                  >
                    Open sessions
                  </Button>
                </div>
              </WorkspacePanel>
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
            <SessionsSetup
              sessions={data.sessions}
              currentSession={currentSession}
              viewedSessionId={sessionId}
              today={today}
              busy={busy}
              inputStyle={inputStyle}
              sessionNameRef={sessionNameRef}
              onSelectSession={setSessionId}
              onCreateSession={(payload) =>
                write(
                  "/sessions",
                  payload,
                  payload.startDate > today
                    ? "Upcoming session scheduled."
                    : "Session added.",
                  {
                    onSuccess: ({ session }) => {
                      if (!sessionId) setSessionId(session.id);
                    },
                  },
                )
              }
              onActivateSession={(targetSessionId) =>
                write(
                  `/sessions/${targetSessionId}/activate`,
                  {},
                  "Academic session activated.",
                  {
                    method: "PATCH",
                    onSuccess: () => setSessionId(targetSessionId),
                  },
                )
              }
              onCloseSession={(targetSessionId) =>
                write(
                  `/sessions/${targetSessionId}/close`,
                  {},
                  "Academic session closed.",
                  { method: "PATCH" },
                )
              }
            />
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
              onCreateClass={createSingleClass}
              onRenameClass={renameClass}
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
              onApplyToClasses={saveSubjectsToClasses}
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
              sectionsCount={sections.length}
              inputStyle={inputStyle}
              onSave={addRooms}
              onUpdateRoom={updateRoom}
              onAutoCreateFromSections={autoCreateRoomsFromSections}
              onOpenClasses={campus ? undefined : () => setTab("classes")}
              busy={busy}
            />
          )}

          {tab === "staff" && (
            <WorkspaceColumns
              label="Add or link staff"
              detail={
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold">Add or link staff</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Create a new school staff account or link an unlinked account.
                    </p>
                  </div>

                  <Button
                    type="button"
                    className="w-full"
                    disabled={busy}
                    onClick={() => setAddStaffOpen(true)}
                  >
                    <Plus size={16} aria-hidden="true" /> Add new staff member
                  </Button>

                  <div className="border-t border-border pt-4">
                    <h3 className="text-sm font-semibold">Link existing account</h3>
                    {data.accounts.length ? (
                      <form
                        className="mt-3 grid gap-3"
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
                              "Staff member linked.",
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
                          <p className="text-xs text-muted-foreground">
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
                        <AddButton disabled={busy}>Link account</AddButton>
                      </form>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        All existing school accounts are already linked to staff profiles.
                      </p>
                    )}
                  </div>
                </div>
              }
            >
              <WorkspacePanel
                title="Staff identities"
                description={`${data.staff.length} ${data.staff.length === 1 ? "staff member" : "staff members"} linked to school accounts · ${data.staff.filter((p) => p.roles.includes("teacher")).length} teachers · ${data.accounts.length} unlinked`}
              >
                <div className="space-y-2.5 border-b border-border p-3">
                  <div className="flex items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
                    <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                    <input
                      type="search"
                      aria-label="Filter staff identities"
                      placeholder="Search by name, email, or employee code"
                      value={staffQuery}
                      onChange={(event) => setStaffQuery(event.target.value)}
                      className="h-9 min-w-0 w-full text-sm outline-none"
                    />
                    {staffQuery && (
                      <button
                        type="button"
                        aria-label="Clear staff search"
                        onClick={() => setStaffQuery("")}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter staff by role">
                    {[{ value: "all", label: `All (${data.staff.length})` }, ...staffRoles].map((role) => {
                      const active = staffRoleFilter === role.value;
                      return (
                        <button
                          key={role.value}
                          type="button"
                          onClick={() => setStaffRoleFilter(role.value)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          {role.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {filteredStaff.length ? (
                  <ul className="divide-y divide-border px-4">
                    {filteredStaff.map((person) => (
                      <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-3.5">
                        <div className="min-w-0">
                          <p className="font-semibold">{person.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {person.email} · {person.employeeCode}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {person.roles.length ? (
                            staffRoles
                              .filter(({ value }) => person.roles.includes(value))
                              .map(({ value, label }) => (
                                <span
                                  key={value}
                                  className="rounded bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground"
                                >
                                  {label}
                                </span>
                              ))
                          ) : (
                            <span className="text-xs text-muted-foreground">No roles assigned</span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-4 text-sm text-muted-foreground">
                    {data.staff.length ? "No staff records match that filter." : "No staff records yet."}
                  </p>
                )}
              </WorkspacePanel>
            </WorkspaceColumns>
          )}

          {tab === "assignments" && viewedSession && (
            <AssignmentsSetup
              session={viewedSession}
              sections={sections}
              classes={orderedClasses}
              subjects={data.subjects}
              staff={data.staff}
              assignments={data.assignments}
              classSubjects={data.classSubjects}
              busy={busy}
              onAssign={(payload) =>
                write("/teacher-assignments", payload, "Teacher assigned.")
              }
              onRemove={async (assignmentId) => {
                const failure = await write(
                  "/teacher-assignments/" + assignmentId,
                  { isActive: false },
                  "Assignment deactivated.",
                  { method: "PATCH" },
                );
                if (failure) setError(failure);
              }}
              onOpenStaffTab={() => changeTab("staff")}
            />
          )}
        </div>
      </div>
      <AddStaffDialog
        open={addStaffOpen}
        onClose={() => setAddStaffOpen(false)}
        token={token}
        onCreated={async () => {
          setNotice("Staff member added.");
          setError("");
          await reload();
        }}
      />
    </div>
  );
}
