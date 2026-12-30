import { useEffect, useMemo, useState } from "react";
import { CheckSquare } from "lucide-react";
import {
  correctAdminAttendance,
  fetchAdminRegister,
  fetchMonthlyStudentReport,
  grantTeacherPermission,
  listTeacherPermissions,
  revokeTeacherPermission,
  submitAdminAttendance,
} from "@/api/attendance.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import {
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

export function AdminAttendancePage({ token, data, session }) {
  const today = getSchoolToday();
  const [sessionId, setSessionId] = useState(session?.id ?? data.sessions[0]?.id ?? "");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [date, setDate] = useState(today);
  const [historyMonth, setHistoryMonth] = useState(today.slice(0, 7));
  const [presentMap, setPresentMap] = useState({});
  const [registerState, setRegisterState] = useState({
    key: "",
    students: [],
    register: null,
    records: [],
    corrections: [],
    error: "",
  });
  const [permissions, setPermissions] = useState([]);
  const [reason, setReason] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [historyRows, setHistoryRows] = useState([]);
  const [historyState, setHistoryState] = useState({ key: "", loading: false, error: "" });

  const sectionOptions = useMemo(
    () =>
      data.sections.filter(
        (section) =>
          section.sessionId === sessionId &&
          (!classId || section.classId === classId),
      ),
    [classId, data.sections, sessionId],
  );
  const activeSectionId = sectionOptions.some(
    (section) => section.id === sectionId,
  )
    ? sectionId
    : (classId ? (sectionOptions[0]?.id ?? "") : "");
  const requestKey =
    activeSectionId && sessionId && date
      ? `${sessionId}:${activeSectionId}:${date}:${reloadKey}`
      : "";
  const loading =
    Boolean(requestKey) && registerState.key !== requestKey;
  const historyKey = activeSectionId && sessionId
    ? `${sessionId}:${activeSectionId}:${historyMonth}:${reloadKey}`
    : "";
  const historyLoading = Boolean(historyKey) && historyState.key !== historyKey;

  useEffect(() => {
    const controller = new AbortController();
    listTeacherPermissions(token, {
      academicSessionId: sessionId,
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setPermissions(result.permissions ?? []);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [token, sessionId, reloadKey]);

  useEffect(() => {
    if (!activeSectionId || !sessionId || !date) return;
    const controller = new AbortController();
    fetchAdminRegister(token, {
      sectionId: activeSectionId,
      academicSessionId: sessionId,
      date,
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        const nextMap = {};
        for (const record of result.records ?? []) {
          nextMap[record.enrolmentId] = record.status === "present";
        }
        setPresentMap(nextMap);
        setRegisterState({
          key: requestKey,
          students: (result.students ?? []).map((student) => ({
            ...student,
            displayName: student.displayName || student.fullName || student.name || "",
          })),
          register: result.register ?? null,
          records: result.records ?? [],
          corrections: result.corrections ?? [],
          error: "",
        });
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setPresentMap({});
        setRegisterState({
          key: requestKey,
          students: [],
          register: null,
          records: [],
          corrections: [],
          error: failure.message || "Unable to load attendance.",
        });
      });
    return () => controller.abort();
  }, [activeSectionId, date, reloadKey, requestKey, sessionId, token]);

  useEffect(() => {
    if (!activeSectionId || !sessionId || !historyMonth) return;
    const controller = new AbortController();
    fetchMonthlyStudentReport(token, {
      academicSessionId: sessionId,
      sectionId: activeSectionId,
      month: historyMonth,
      signal: controller.signal,
    })
      .then(({ students = [] }) => {
        if (controller.signal.aborted) return;
        setHistoryRows(students.map((student) => ({
          ...student,
          displayName: student.displayName || student.fullName || student.name || "",
        })));
        setHistoryState({ key: historyKey, loading: false, error: "" });
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setHistoryRows([]);
        setHistoryState({ key: historyKey, loading: false, error: failure.message || "Unable to load student attendance history." });
      });
    return () => controller.abort();
  }, [activeSectionId, historyKey, historyMonth, sessionId, token]);

  const selectedSection = sectionOptions.find(
    (section) => section.id === activeSectionId,
  );
  const activePermission = permissions.find(
    (permission) =>
      permission.academicSessionId === sessionId &&
      permission.classId === selectedSection?.classId &&
      permission.sectionId === activeSectionId &&
      permission.attendanceDate === date,
  );
  const summary = summarizeAttendance(registerState.students, presentMap);
  const allPresent =
    registerState.students.length > 0 &&
    summary.presentCount === registerState.students.length;

  function toggleAllPresent() {
    const next = {};
    if (!allPresent) {
      for (const student of registerState.students) {
        next[student.enrolmentId] = true;
      }
    }
    setPresentMap(next);
  }

  async function handleSave() {
    if (!activeSectionId || !sessionId || !registerState.students.length) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (registerState.register) {
        const current = new Map(
          registerState.records.map((record) => [
            record.enrolmentId,
            record.status,
          ]),
        );
        const updates = registerState.students
          .map((student) => {
            const status = presentMap[student.enrolmentId]
              ? "present"
              : "absent";
            return current.get(student.enrolmentId) === status
              ? null
              : { enrolmentId: student.enrolmentId, status };
          })
          .filter(Boolean);
        if (!updates.length) {
          throw new Error("No attendance changes to correct.");
        }
        if (!reason.trim()) {
          throw new Error("A correction reason is required.");
        }
        await correctAdminAttendance(token, {
          registerId: registerState.register.id,
          updates,
          reason,
        });
        setNotice("Attendance correction saved.");
      } else {
        const records = registerState.students.map((student) => ({
          enrolmentId: student.enrolmentId,
          status: presentMap[student.enrolmentId] ? "present" : "absent",
        }));
        await submitAdminAttendance(token, {
          sectionId: activeSectionId,
          academicSessionId: sessionId,
          date,
          records,
        });
        setNotice("Attendance submitted.");
      }
      setReason("");
      setReloadKey((value) => value + 1);
    } catch (failure) {
      setError(failure.message || "Could not save attendance.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePermission() {
    if (!selectedSection || !activeSectionId || !date) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (activePermission) {
        await revokeTeacherPermission(token, activePermission.id);
        setNotice("Teacher editing permission revoked.");
      } else {
        await grantTeacherPermission(token, {
          academicSessionId: sessionId,
          classId: selectedSection.classId,
          sectionId: activeSectionId,
          date,
        });
        setNotice("Teacher editing permission granted.");
      }
      setReloadKey((value) => value + 1);
    } catch (failure) {
      setError(failure.message || "Could not update permission.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Attendance management" context={session?.name} />

      <Panel title="Filters">
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
          <label className="grid gap-1.5 text-sm font-semibold">
            Academic session
            <SelectField
              value={sessionId}
              onChange={(event) => setSessionId(event.target.value)}
            >
              {data.sessions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Class
            <SelectField
              value={classId}
              onChange={(event) => {
                setClassId(event.target.value);
                setSectionId("");
              }}
            >
              <option value="">All classes</option>
              {data.classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Section
            <SelectField
              value={activeSectionId}
              onChange={(event) => setSectionId(event.target.value)}
            >
              {!classId && <option value="">Choose a class first</option>}
              {sectionOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Date
            <input
              type="date"
              value={date}
              max={today}
              onChange={(event) => setDate(event.target.value || today)}
              className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-normal text-foreground"
            />
          </label>
        </div>
      </Panel>

      {notice && (
        <p role="status" className="rounded-lg bg-success-surface px-4 py-2.5 text-sm font-semibold text-success">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-error-surface px-4 py-2.5 text-sm font-semibold text-destructive">
          {error}
        </p>
      )}

      <Panel
        title="Register"
        description={
          registerState.students.length
            ? `Present: ${summary.presentCount} · Absent: ${summary.absentCount}`
            : undefined
        }
        action={
          registerState.students.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={toggleAllPresent}>
              <CheckSquare size={16} aria-hidden="true" />
              {allPresent ? "Clear All" : "Select All Present"}
            </Button>
          )
        }
      >
        {loading ? (
          <DataState kind="loading">Loading attendance…</DataState>
        ) : registerState.error ? (
          <DataState kind="error" onRetry={() => setReloadKey((value) => value + 1)}>
            {registerState.error}
          </DataState>
        ) : !activeSectionId ? (
          <DataState>Select a class and section to load its attendance register.</DataState>
        ) : !registerState.students.length ? (
          <DataState>No eligible students found for this section and date.</DataState>
        ) : (
          <>
            <WorkspaceTable caption="Admin attendance register" columns={columns}>
              {registerState.students.map((student) => (
                <tr key={student.enrolmentId}>
                  <td className="whitespace-nowrap tabular-nums">
                    {getStudentRollLabel(student)}
                  </td>
                  <td className="font-semibold">{student.displayName}</td>
                  <td className="text-right">
                    <input
                      type="checkbox"
                      aria-label={`Mark ${student.displayName} present`}
                      checked={Boolean(presentMap[student.enrolmentId])}
                      onChange={() =>
                        setPresentMap((current) => ({
                          ...current,
                          [student.enrolmentId]: !current[student.enrolmentId],
                        }))
                      }
                      className="size-5 cursor-pointer accent-primary"
                    />
                  </td>
                </tr>
              ))}
            </WorkspaceTable>

            <div className="space-y-3 border-t border-border p-4">
              {registerState.register && (
                <label className="grid gap-1.5 text-sm font-semibold">
                  Correction reason
                  <input
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-normal"
                    required
                  />
                </label>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {registerState.register
                    ? `Submitted revision ${registerState.register.revision}.`
                    : "Not submitted yet."}
                </p>
                <Button type="button" disabled={saving} onClick={handleSave}>
                  {saving
                    ? "Saving…"
                    : registerState.register
                      ? "Save correction"
                      : "Submit attendance"}
                </Button>
              </div>
            </div>
          </>
        )}
      </Panel>

      {activeSectionId && (
        <Panel title="Student attendance by date" description="Present is green and absent is red. Unmarked dates have no recorded attendance.">
          <div className="flex flex-wrap items-end gap-3 border-b border-border p-4">
            <label className="grid gap-1.5 text-sm font-semibold">
              Month
              <input
                type="month"
                value={historyMonth}
                max={today.slice(0, 7)}
                onChange={(event) => setHistoryMonth(event.target.value || today.slice(0, 7))}
                className="h-11 rounded-lg border border-input bg-card px-3 text-base font-normal"
              />
            </label>
          </div>
          {historyLoading || historyState.loading ? (
            <DataState kind="loading">Loading student attendance history…</DataState>
          ) : historyState.error ? (
            <DataState kind="error">{historyState.error}</DataState>
          ) : !historyRows.length ? (
            <DataState>No students found for this section and month.</DataState>
          ) : (
            <div className="space-y-3 p-4">
              {historyRows.map((student) => {
                const entries = Object.entries(student.days ?? {}).sort(([left], [right]) => left.localeCompare(right));
                const pCount = entries.filter(([, s]) => s === "P").length;
                const aCount = entries.filter(([, s]) => s !== "P").length;
                const sName =
                  student.displayName ||
                  student.fullName ||
                  registerState.students.find((item) => item.studentId === student.studentId)?.displayName ||
                  `Student ${student.admissionNumber || student.studentId}`;
                return (
                  <section
                    key={student.studentId}
                    className="overflow-hidden rounded-xl border border-[#d5e0e0] bg-white shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef3f3] bg-[#f4f7f7] px-4 py-2.5">
                      <h3 className="font-bold text-[#057878]">{sName}</h3>
                      <div className="flex items-center gap-1.5 text-xs font-bold tabular-nums">
                        <span className="rounded-full bg-[#1B6B4F] px-2.5 py-0.5 text-white">{pCount} Present</span>
                        <span className="rounded-full bg-[#B0435F] px-2.5 py-0.5 text-white">{aCount} Absent</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 p-3.5">
                      {entries.map(([day, status]) => {
                        const isPresent = status === "P";
                        const shortDate = /^\d{4}-\d{2}-\d{2}$/.test(day)
                          ? new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
                          : day;
                        return (
                          <div
                            key={day}
                            title={`${day}: ${isPresent ? "Present" : "Absent"}`}
                            className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-bold tabular-nums ${
                              isPresent
                                ? "border-[#1B6B4F]/30 bg-[#e6f5ef] text-[#14533C]"
                                : "border-[#B0435F]/35 bg-[#fcebef] text-[#8F2D3E]"
                            }`}
                          >
                            <span>{shortDate}</span>
                            <span
                              className={`grid size-5 place-items-center rounded-full text-[11px] font-extrabold text-white ${
                                isPresent ? "bg-[#1B6B4F]" : "bg-[#B0435F]"
                              }`}
                            >
                              {status}
                            </span>
                          </div>
                        );
                      })}
                      {!entries.length && (
                        <p className="text-sm text-muted-foreground">No attendance recorded this month.</p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </Panel>
      )}

      <Panel title="Teacher editing permission">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <p className="text-sm text-muted-foreground">
            {activePermission
              ? "An active permission allows the assigned Class Teacher to edit this date."
              : "No active permission is set for this exact class, section and date."}
          </p>
          <Button
            type="button"
            disabled={saving || !selectedSection}
            onClick={handlePermission}
            className={
              activePermission
                ? "rounded-full border-0 bg-[#B0435F] px-4 font-bold text-white shadow-xs hover:bg-[#91324B]"
                : "rounded-full border-0 bg-[#057878] px-4 font-bold text-white shadow-xs hover:bg-[#046060]"
            }
          >
            {activePermission ? "Revoke permission" : "Grant permission"}
          </Button>
        </div>
      </Panel>

      {registerState.corrections.length > 0 && (
        <Panel title="Correction history">
          <ul className="divide-y divide-border">
            {registerState.corrections.map((item) => (
              <li key={item.id} className="px-4 py-3 text-sm">
                <p className="font-semibold">
                  {item.oldStatus} → {item.newStatus}
                </p>
                <p className="text-muted-foreground">
                  {item.reason} · {item.correctedByName}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
