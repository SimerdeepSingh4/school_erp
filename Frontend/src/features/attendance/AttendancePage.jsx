import { useEffect, useRef, useState } from "react";
import { CalendarOff, CheckSquare, Search } from "lucide-react";
import {
  fetchTeacherRegister,
  saveAttendanceDraft,
  submitTeacherAttendance,
} from "@/api/attendance.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import {
  filterRosterStudents,
  getClassTeacherSections,
  getStudentRollLabel,
  summarizeAttendance,
} from "./attendanceRoster.js";

const schoolDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getSchoolToday() {
  return schoolDateFormatter.format(new Date());
}

const columns = [
  { label: "Roll no." },
  { label: "Student name" },
  { label: "Present", numeric: true },
];

export function AttendancePage({
  token,
  assignments = [],
  staffLinked,
  session,
  initialSectionId = "",
}) {
  const today = getSchoolToday();
  const classTeacherSections = getClassTeacherSections(assignments, session?.id);
  const [selectedSectionId, setSelectedSectionId] = useState(() =>
    classTeacherSections.some((s) => s.sectionId === initialSectionId)
      ? initialSectionId
      : (classTeacherSections[0]?.sectionId ?? ""),
  );
  const [date, setDate] = useState(today);
  const [search, setSearch] = useState("");
  const [registerState, setRegisterState] = useState({
    key: "",
    students: [],
    register: null,
    canEdit: false,
    permission: null,
    error: "",
  });
  const [presentMap, setPresentMap] = useState({});
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [notice, setNotice] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const draftTimerRef = useRef(null);

  const activeSectionId = classTeacherSections.some(
    (s) => s.sectionId === selectedSectionId,
  )
    ? selectedSectionId
    : (classTeacherSections[0]?.sectionId ?? "");

  const canLoad = Boolean(staffLinked && activeSectionId && session?.id);
  const requestKey = canLoad
    ? `${activeSectionId}:${session.id}:${date}:${reloadKey}`
    : "";
  const loading = canLoad && registerState.key !== requestKey;
  const current =
    canLoad && registerState.key === requestKey
      ? registerState
      : { students: [], register: null, canEdit: false, permission: null, error: "" };

  useEffect(() => {
    if (!canLoad) return;
    const controller = new AbortController();

    fetchTeacherRegister(token, {
      sectionId: activeSectionId,
      academicSessionId: session.id,
      date,
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        const initialMap = {};
        const restoreDraft = Boolean(result?.canEdit && result?.draft?.entries);
        if (restoreDraft) {
          if (Array.isArray(result.draft.entries)) {
            for (const entry of result.draft.entries) {
              if (entry?.enrolmentId) {
                initialMap[entry.enrolmentId] = entry.mark === "present";
              }
            }
          } else if (typeof result.draft.entries === "object") {
            Object.assign(initialMap, result.draft.entries);
          }
        } else if (Array.isArray(result?.records)) {
          for (const rec of result.records) {
            initialMap[rec.enrolmentId] = rec.status === "present";
          }
        }
        setPresentMap(initialMap);
        setDraftStatus(restoreDraft ? "Draft restored" : "");
        setRegisterState({
          key: requestKey,
          students: (result?.students ?? []).map((student) => ({
            ...student,
            displayName: student.displayName || student.fullName || student.name || "",
          })),
          register: result?.register ?? null,
          canEdit: Boolean(result?.canEdit),
          permission: result?.permission ?? null,
          error: "",
        });
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setPresentMap({});
        setDraftStatus("");
        setRegisterState({
          key: requestKey,
          students: [],
          register: null,
          canEdit: false,
          permission: null,
          error: failure.message || "Unable to load attendance register.",
        });
      });

    return () => controller.abort();
  }, [token, canLoad, requestKey, activeSectionId, session?.id, date]);

  function scheduleDraftSave(nextMap) {
    if (!current.canEdit || !activeSectionId || !session?.id) return;
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    setDraftStatus("Saving draft…");
    draftTimerRef.current = setTimeout(() => {
      saveAttendanceDraft(token, {
        sectionId: activeSectionId,
        academicSessionId: session.id,
        date,
        entries: nextMap,
      })
        .then(() => setDraftStatus("Draft saved (expires in 24h)"))
        .catch(() => setDraftStatus("Draft save failed"));
    }, 600);
  }

  const visibleStudents = filterRosterStudents(current.students, search);
  const hasSubmitted = Boolean(current.register);
  const isUnmarkedPastDate = !hasSubmitted && !current.canEdit;
  const summary = summarizeAttendance(current.students, presentMap);
  const allPresent =
    current.students.length > 0 &&
    summary.presentCount === current.students.length;

  function toggleAllPresent() {
    if (!current.canEdit) return;
    const next = {};
    if (!allPresent) {
      for (const student of current.students) {
        next[student.enrolmentId] = true;
      }
    }
    setPresentMap(next);
    setNotice("");
    scheduleDraftSave(next);
  }

  function toggleStudent(enrolmentId) {
    if (!current.canEdit) return;
    const next = {
      ...presentMap,
      [enrolmentId]: !presentMap[enrolmentId],
    };
    setPresentMap(next);
    setNotice("");
    scheduleDraftSave(next);
  }

  async function handleConfirmSubmit() {
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    setSubmitting(true);
    setSubmitError("");
    try {
      const records = current.students.map((student) => ({
        enrolmentId: student.enrolmentId,
        status: presentMap[student.enrolmentId] ? "present" : "absent",
      }));
      await submitTeacherAttendance(token, {
        sectionId: activeSectionId,
        academicSessionId: session.id,
        date,
        records,
        expectedRevision: current.register?.revision,
      });
      setConfirmOpen(false);
      setDraftStatus("");
      setNotice("Attendance saved.");
      setReloadKey((k) => k + 1);
    } catch (failure) {
      setSubmitError(failure.message || "Could not save attendance.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Attendance" context={session?.name} />

      {!staffLinked ? (
        <Panel title="Daily attendance">
          <DataState>
            Ask an administrator to link your account to a staff record.
          </DataState>
        </Panel>
      ) : !classTeacherSections.length ? (
        <Panel title="Daily attendance">
          <DataState>
            You have no Class Teacher assignments for this session. Only Class
            Teachers can mark attendance.
          </DataState>
        </Panel>
      ) : (
        <>
          <Panel title="Class & date">
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <label className="grid gap-1.5 text-sm font-semibold">
                Assigned Class & Section
                <SelectField
                  aria-label="Assigned Class and Section"
                  value={activeSectionId}
                  onChange={(event) => {
                    setSelectedSectionId(event.target.value);
                    setSearch("");
                    setNotice("");
                  }}
                >
                  {classTeacherSections.map((section) => (
                    <option key={section.sectionId} value={section.sectionId}>
                      {section.label}
                    </option>
                  ))}
                </SelectField>
              </label>

              <label className="grid gap-1.5 text-sm font-semibold">
                Attendance Date
                <input
                  type="date"
                  value={date}
                  max={today}
                  onChange={(event) => {
                    setDate(event.target.value || today);
                    setNotice("");
                  }}
                  className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                />
                <span className="text-xs font-normal text-muted-foreground">
                  Default is today. Past dates require explicit Admin permission.
                </span>
              </label>
            </div>
          </Panel>

          {notice && (
            <p
              role="status"
              className="rounded-lg bg-success-surface px-4 py-2.5 text-sm font-semibold text-success"
            >
              {notice}
            </p>
          )}

          <Panel
            title="Attendance register"
            description={
              current.students.length && !isUnmarkedPastDate
                ? `Present: ${summary.presentCount} · Absent: ${summary.absentCount}${draftStatus && current.canEdit ? ` · ${draftStatus}` : ""}`
                : undefined
            }
            action={
              current.students.length > 0 &&
              current.canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleAllPresent}
                >
                  <CheckSquare size={16} aria-hidden="true" />
                  {allPresent ? "Clear All" : "Select All Present"}
                </Button>
              )
            }
          >
            {loading ? (
              <DataState kind="loading">Loading attendance register…</DataState>
            ) : current.error && current.error.includes("is a school holiday") ? (
              <div className="mx-5 my-5 rounded-xl border border-warning/50 bg-warning-surface px-5 py-7 text-center">
                <CalendarOff size={30} className="mx-auto text-warning" aria-hidden="true" />
                <p className="mt-3 text-lg font-bold text-warning">School holiday</p>
                <p className="mt-1 text-sm text-muted-foreground">No classes or attendance are scheduled for {date}.</p>
              </div>
            ) : current.error ? (
              <DataState
                kind="error"
                onRetry={() => setReloadKey((value) => value + 1)}
              >
                {current.error}
              </DataState>
            ) : !current.students.length ? (
              <DataState>
                No eligible students found in this section for {date}.
              </DataState>
            ) : (
              <>
                {!current.canEdit ? (
                  <p className="border-b border-border bg-warning-surface px-4 py-2.5 text-sm text-warning">
                    {hasSubmitted
                      ? "Attendance submitted (Read-only). Admin permission is required to edit."
                      : "No attendance was submitted for this date. Admin permission is required to mark past-date attendance."}
                  </p>
                ) : current.permission ? (
                  <p className="border-b border-border bg-info-surface px-4 py-2.5 text-sm text-info">
                    Admin permission active — you can mark or edit attendance for {date}.
                  </p>
                ) : null}

                <div className="border-b border-border p-3">
                  <label className="flex items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
                    <Search
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-muted-foreground"
                    />
                    <input
                      type="search"
                      aria-label="Search students by name or roll number"
                      placeholder="Search by name or roll number"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      className="h-11 w-full min-w-0 outline-none md:h-9"
                    />
                  </label>
                </div>

                <WorkspaceTable
                  caption="Daily attendance register"
                  columns={columns}
                  empty="No students match your search."
                >
                  {visibleStudents.length
                    ? visibleStudents.map((student) => {
                        const checked = Boolean(presentMap[student.enrolmentId]);
                        return (
                          <tr key={student.enrolmentId}>
                            <td className="whitespace-nowrap tabular-nums">
                              {getStudentRollLabel(student)}
                            </td>
                            <td className="font-semibold">
                              {student.displayName}
                              {student.approvedLeave && (
                                <div className="mt-1">
                                  <StatusPill tone="info">
                                    Approved leave
                                  </StatusPill>
                                  <p className="mt-1 text-xs font-normal text-muted-foreground">
                                    {student.approvedLeave.leaveType || "Leave"}
                                    {student.approvedLeave.reason
                                      ? ` · ${student.approvedLeave.reason}`
                                      : ""}
                                  </p>
                                </div>
                              )}
                            </td>
                            <td className="text-right">
                              {current.canEdit ? (
                                <input
                                  type="checkbox"
                                  aria-label={`Mark ${student.displayName} present`}
                                  checked={checked}
                                  onChange={() =>
                                    toggleStudent(student.enrolmentId)
                                  }
                                  className="size-5 cursor-pointer accent-primary"
                                />
                              ) : isUnmarkedPastDate ? (
                                <StatusPill tone="muted">Not marked</StatusPill>
                              ) : (
                                <StatusPill tone={checked ? "success" : "error"}>
                                  {checked ? "Present" : "Absent"}
                                </StatusPill>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    : null}
                </WorkspaceTable>

                {!isUnmarkedPastDate && (
                  <div className="space-y-3 border-t border-border bg-muted/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                      <div className="flex flex-wrap gap-4 font-semibold tabular-nums">
                        <span className="text-success">
                          Present: {summary.presentCount}
                        </span>
                        <span className="text-destructive">
                          Absent: {summary.absentCount}
                        </span>
                      </div>
                      {current.canEdit && (
                        <Button
                          type="button"
                          onClick={() => {
                            setSubmitError("");
                            setConfirmOpen(true);
                          }}
                        >
                          Save Attendance
                        </Button>
                      )}
                    </div>

                    {summary.absentStudents.length > 0 && (
                      <div className="text-xs text-muted-foreground">
                        <span className="font-semibold text-foreground">
                          Absent students:{" "}
                        </span>
                        {summary.absentStudents
                          .map(
                            (student) =>
                              `${student.displayName} (${getStudentRollLabel(student)})`,
                          )
                          .join(", ")}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </Panel>
        </>
      )}

      {confirmOpen && (
        <ModalDialog
          title="Confirm attendance submission"
          description={`Review counts for ${date} before saving.`}
          error={submitError}
          onClose={() => !submitting && setConfirmOpen(false)}
        >
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/50 p-3 tabular-nums">
              <div>
                <p className="text-muted-foreground">Present</p>
                <p className="text-lg font-bold text-success">
                  {summary.presentCount}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Absent</p>
                <p className="text-lg font-bold text-destructive">
                  {summary.absentCount}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                data-initial-focus
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
              >
                {submitting ? "Saving…" : "Confirm & Save"}
              </Button>
            </div>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
