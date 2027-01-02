import { useState } from "react";
import { CalendarDays, ClipboardCheck, Clock3, History, MapPin, ShieldCheck, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { ActionForm, ServicePolicyForm } from "./StudentServices.jsx";
import { useRecords, write } from "./records.js";

export function Management({ token, user, data, session, refresh }) {
  const [revision, setRevision] = useState(0);
  const [chosen, setChosen] = useState("");
  const optionsData = data
    ? {
        sessions: data.sessions ?? [],
        classes: data.classes ?? [],
        sections: (data.sections ?? []).map((s) => ({
          ...s,
          academicSessionId: s.academicSessionId ?? s.sessionId,
        })),
      }
    : null;
  const sessions = optionsData?.sessions || [];
  const id = session?.id || chosen || sessions[0]?.id;
  const [reportDate, setDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
  );
  const calendar = useRecords(id && "/api/v1/academics/calendar?sessionId=" + id, token, revision);
  const reports = useRecords(
    id && reportDate && "/api/v1/academics/reports?sessionId=" + id + "&date=" + reportDate,
    token,
    revision,
  );
  const admin = user.roles.includes("admin");
  const setup = "/api/v1/setup/";
  const workload = useRecords(
    admin && id && setup + "teacher-assignments/workload?academicSessionId=" + id,
    token,
    revision,
  );
  const history = useRecords(admin && id && setup + "sessions/" + id + "/history", token, revision);
  const assignments = useRecords(
    admin && id && setup + "teacher-assignments/history?academicSessionId=" + id,
    token,
    revision,
  );
  const sections = optionsData?.sections.filter((s) => s.academicSessionId === id) || [];
  const [selected, setSelected] = useState([]);
  const changed = () => {
    setRevision((v) => v + 1);
    if (admin) refresh();
  };
  const registerRows = reports.data?.sections || [];
  const registerTotals = registerRows.reduce(
    (totals, row) => ({
      present: totals.present + Number(row.present || 0),
      absent: totals.absent + Number(row.absent || 0),
      unmarked: totals.unmarked + Number(row.unmarked || 0),
    }),
    { present: 0, absent: 0, unmarked: 0 },
  );
  const pendingRegisters = registerRows.filter((row) => !row.revision).length;
  const activeAssignments = assignments.data?.assignments?.filter((assignment) => assignment.isActive).length || 0;
  return (
    <div className="management space-y-5">
      <PageHeader
        title="Academic operations"
        context={session?.name ? `Academic session · ${session.name}` : "Academic session"}
      />
      {!session && (
        <Panel title="Academic session">
          <div className="px-5 py-4">
            <label className="block max-w-md">
              Choose session
              <select value={id || ""} onChange={(e) => setChosen(e.target.value)}>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
            </label>
          </div>
        </Panel>
      )}
      {[calendar, reports, workload, history, assignments].map(
        (r, i) =>
          r.error && (
            <DataState key={i} kind="error">{r.error}</DataState>
          ),
      )}
      {!id ? (
        <Panel>
          <DataState>Choose or create a session to continue.</DataState>
        </Panel>
      ) : (
        <>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <div className="flex items-center gap-3.5 rounded-2xl bg-[#1769E8] p-4 text-white shadow-xs">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 text-white"><ClipboardCheck size={20} /></span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Registers</p>
                <p className="mt-0.5 text-2xl leading-tight font-extrabold tabular-nums">{pendingRegisters}</p>
                <p className="text-xs text-white/80">pending of {registerRows.length} sections</p>
              </div>
            </div>
            <div className="flex items-center gap-3.5 rounded-2xl bg-[#0B1F49] p-4 text-white shadow-xs">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 text-white"><UsersRound size={20} /></span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Attendance</p>
                <p className="mt-0.5 text-2xl leading-tight font-extrabold tabular-nums">{registerTotals.present}</p>
                <p className="text-xs text-white/80">{registerTotals.absent} absent · {registerTotals.unmarked} unmarked</p>
              </div>
            </div>
            <div className="flex items-center gap-3.5 rounded-2xl bg-[#08A66C] p-4 text-white shadow-xs">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20 text-white"><ShieldCheck size={20} /></span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Assignments</p>
                <p className="mt-0.5 text-2xl leading-tight font-extrabold tabular-nums">{activeAssignments}</p>
                <p className="text-xs text-white/80">active teacher assignments</p>
              </div>
            </div>
          </div>

          <WorkspaceColumns
            label="Academic operations context"
            detail={
              <>
                <div className="flex items-center gap-2">
                  <CalendarDays size={18} className="text-primary" />
                  <h2 className="text-base font-bold">Academic actions</h2>
                </div>
                {admin && (
                  <ActionForm
                    title="Add event, period or notice"
                    onSave={async (f) => {
                      const studentNotice = f.kind === "student_notice";
                      await write(token, "/api/v1/academics/calendar", {
                        ...f, sessionId: id, kind: studentNotice ? "notice" : f.kind, visibleToStudents: studentNotice,
                      });
                      changed();
                    }}
                  >
                    <label>Type<select name="kind"><option value="event">Event</option><option value="notice">Staff notice</option><option value="student_notice">School notice for students and staff</option><option value="period">Period</option></select></label>
                    <label>Title <input name="title" required maxLength={160} /></label>
                    <label>Date <input type="date" name="date" required /></label>
                    <label>Period section<select name="sectionId"><option value="">Choose for periods</option>{sections.map((s)=><option key={s.id} value={s.id}>{optionsData?.classes.find((c)=>c.id===s.classId)?.name} {s.name}</option>)}</select></label>
                    <label>Period teacher or substitute<select name="teacherId"><option value="">Unassigned</option>{data?.staff.filter((s)=>s.isActive&&s.roles.includes("teacher")).map((s)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
                    <label>Room<select name="roomId"><option value="">Unassigned</option>{data?.rooms.map((r)=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
                    <label>Starts <input type="time" name="startsAt" /></label>
                    <label>Ends <input type="time" name="endsAt" /></label>
                  </ActionForm>
                )}
                {admin && (
                  <ActionForm
                    title="Assign a teacher to sections"
                    submit="Assign selected sections"
                    onSave={async (f) => {
                      if (!selected.length) throw Error("Select sections.");
                      await write(token, setup+"teacher-assignments/bulk", { assignments: sections.filter((s)=>selected.includes(s.id)).map((s)=>({classId:s.classId,academicSessionId:id,sectionId:s.id,staffIdentityId:f.teacher}))});
                      setSelected([]); changed();
                    }}
                  >
                    <label>Teacher<select name="teacher" required>{data?.staff.filter((t)=>t.roles.includes("teacher")&&t.isActive).map((t)=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                    {sections.map((s)=><label key={s.id}><input type="checkbox" checked={selected.includes(s.id)} onChange={(e)=>setSelected(e.target.checked?[...selected,s.id]:selected.filter((x)=>x!==s.id))}/>{optionsData?.classes.find((c)=>c.id===s.classId)?.name} {s.name}</label>)}
                  </ActionForm>
                )}
                {admin && <ServicePolicyForm token={token} onSaved={changed} />}
                {admin && <Access token={token} sessions={sessions} currentUserId={user.id} />}
              </>
            }
          >
            <Panel title="Register completion" description="Review attendance state for the selected school date">
              <div className="border-b border-border px-5 py-3">
                <label className="flex max-w-xs items-center gap-3">School date<input type="date" value={reportDate} onChange={(e)=>setDate(e.target.value)} /></label>
              </div>
              <WorkspaceTable
                caption="Register completion by section"
                columns={[{label:"Section"},{label:"Present",numeric:true},{label:"Absent",numeric:true},{label:"Unmarked",numeric:true},{label:"State"}]}
                empty="No register records are available for this date."
              >
                {registerRows.map((row,i)=>(
                  <tr key={i}>
                    <td className="font-semibold">{row.class} · {row.section}</td>
                    <td className="text-right tabular-nums text-success">{row.present}</td>
                    <td className="text-right tabular-nums text-destructive">{row.absent}</td>
                    <td className="text-right tabular-nums">{row.unmarked}</td>
                    <td><StatusPill tone={row.revision?"success":"warning"}>{row.revision?"Saved":"Pending"}</StatusPill></td>
                  </tr>
                ))}
              </WorkspaceTable>
            </Panel>

            <Panel title="Academic calendar" description="Events, periods and notices for this session">
              {calendar.data?.events?.length ? (
                <div className="divide-y divide-border">
                  {calendar.data.events.map((event)=>(
                    <article key={event.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2"><StatusPill tone={event.kind==="period"?"info":"accent"}>{event.kind}</StatusPill><p className="font-semibold">{event.title}</p></div>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1"><CalendarDays size={13}/>{event.event_date}</span>
                          {event.kind === "notice" && <span>{event.visible_to_students ? "Students and staff" : "Staff only"}</span>}
                          {event.starts_at&&<span className="flex items-center gap-1"><Clock3 size={13}/>{event.starts_at}{event.ends_at&&` – ${event.ends_at}`}</span>}
                          {event.section&&<span>{event.section}</span>}
                          {event.room&&<span className="flex items-center gap-1"><MapPin size={13}/>{event.room}</span>}
                        </div>
                      </div>
                      {admin&&<ActionForm title="Remove" submit="Remove event" onSave={async()=>{await write(token,"/api/v1/academics/calendar/"+event.id,{},"DELETE");changed();}}/>}
                    </article>
                  ))}
                </div>
              ) : <DataState>No calendar entries for this session.</DataState>}
            </Panel>

            {admin&&(
              <Panel title="Teaching assignments" description="Active workload and dated assignment history">
                <details className="border-b border-border px-5 py-3"><summary className="cursor-pointer font-semibold">Teacher workload</summary><div className="mt-3 divide-y divide-border">{workload.data?.workload?.length?workload.data.workload.map((w)=><div key={w.staffIdentityId} className="flex justify-between gap-3 py-2.5 text-sm"><span className="font-medium">{w.staffName}</span><span className="text-muted-foreground">{w.assignmentCount} assignments · {w.sectionCount} sections</span></div>):<DataState>No workload records.</DataState>}</div></details>
                <details className="border-b border-border px-5 py-3"><summary className="cursor-pointer font-semibold">Assignment history</summary><div className="mt-3 divide-y divide-border">{assignments.data?.assignments?.length?assignments.data.assignments.map((a)=><div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"><span><span className="font-medium">{a.staffName}</span> · {a.className} {a.sectionName} · {a.subjectName||"Section teacher"}</span><StatusPill tone={a.isActive?"success":"muted"}>{a.isActive?"Active":"Revoked"}</StatusPill></div>):<DataState>No assignment history.</DataState>}</div></details>
                <details className="px-5 py-3"><summary className="cursor-pointer font-semibold">Session history</summary><div className="mt-3 divide-y divide-border">{history.data?.history?.length?history.data.history.map((r,i)=><div key={i} className="flex items-center gap-2 py-2.5 text-sm"><History size={14}/><span>{r.previousStatus} → {r.nextStatus}</span><span className="text-xs text-muted-foreground">{r.createdAt||r.changedAt}</span></div>):<DataState>No session history.</DataState>}</div></details>
              </Panel>
            )}

            <Progression
              key={id}
              token={token}
              source={id}
              options={optionsData}
              principal={user.roles.includes("principal")}
              changed={changed}
            />
          </WorkspaceColumns>
        </>
      )}
    </div>
  );
}

function Access({ token, sessions, currentUserId }) {
  const [rev, setRev] = useState(0);
  const path = "/api/v1/invitations";
  const department = useRecords(path + "/permissions/department", token, rev);
  const [target, setTarget] = useState("");
  const invites = useRecords(path, token, rev);
  const grants = useRecords(path + "/permissions/session", token, rev);
  const users = useRecords("/api/v1/admin/users", token, rev);
  const refresh = () => setRev((v) => v + 1);
  return (
    <details>
      <summary>Staff invitations and session permissions</summary>
      <p role="alert">{users.error || invites.error || grants.error}</p>
      <details>
        <summary>Department action limits</summary>
        <p>
          Restrict individual actions allowed by a staff member’s roles. Restoring an action still requires
          the relevant role.
        </p>
        <label>
          Staff account
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choose an account</option>
            {users.data?.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.email} · {u.roles.join(", ")}
              </option>
            ))}
          </select>
        </label>
        {department.error && <p role="alert">{department.error}</p>}
        {target &&
          department.data?.actions.map((action) => {
            const limited = department.data.limits.some(
              (g) => String(g.user_id) === target && g.action === action,
            );
            const isSelfRestore = String(target) === String(currentUserId) && limited;
            return isSelfRestore ? (
              <p key={target + action} className="text-xs text-muted-foreground">
                {action} is restricted on your account. Another authorised administrator must restore it.
              </p>
            ) : (
              <ActionForm
                key={target + action + limited}
                title={(limited ? "Restore role access to " : "Restrict ") + action}
                submit="Confirm access change"
                onSave={async () => {
                  await write(
                    token,
                    path + "/permissions/department",
                    { userId: target, action, restrict: !limited },
                    "PUT",
                  );
                  refresh();
                }}
              />
            );
          })}
      </details>
      <ActionForm
        title="Create staff invitation"
        onSave={async (f) => {
          const result = await write(token, path, f);
          refresh();
          return "Share privately with the recipient for use at /activate within seven days. " + result.code;
        }}
      >
        <label>
          Full name <input name="fullName" required />
        </label>
        <label>
          Email <input name="email" type="email" required />
        </label>
        <label>
          School access{" "}
          <select name="role">
            {["teacher", "admissions", "registrar", "librarian", "principal", "accounts", "admin"].map(
              (r) => (
                <option key={r}>{r}</option>
              ),
            )}
          </select>
        </label>
      </ActionForm>
      {invites.data?.invitations.map((i) => (
        <div key={i.id}>
          {i.email} · {i.role} ·{" "}
          {i.accepted_at
            ? "Accepted"
            : i.revoked_at
              ? "Revoked"
              : "Expires " + new Date(i.expires_at).toLocaleString()}
          {!i.accepted_at && !i.revoked_at && (
            <ActionForm
              title="Revoke invitation"
              onSave={async () => {
                await write(token, path + "/" + i.id, {}, "DELETE");
                refresh();
              }}
            />
          )}
        </div>
      ))}
      <ActionForm
        title="Grant progression permission"
        onSave={async (f) => {
          await write(token, path + "/permissions/session", { ...f, grant: true }, "PUT");
          refresh();
        }}
      >
        <label>
          User{" "}
          <select name="userId" required>
            {users.data?.users
              .filter(
                (u) =>
                  String(u.id) !== String(currentUserId) &&
                  u.roles.some((r) => ["principal", "admin"].includes(r)),
              )
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.email}
                </option>
              ))}
          </select>
        </label>
        <label>
          Destination session{" "}
          <select name="sessionId" required>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Action{" "}
          <select name="action">
            <option>progression.execute</option>
            <option>progression.approve</option>
          </select>
        </label>
      </ActionForm>
      {grants.data?.grants.map((g) => (
        <ActionForm
          key={g.user_id + g.action + g.session_id}
          title={"Revoke " + g.full_name + " · " + g.session + " · " + g.action}
          onSave={async () => {
            await write(
              token,
              path + "/permissions/session",
              { userId: g.user_id, sessionId: g.session_id, action: g.action, grant: false },
              "PUT",
            );
            refresh();
          }}
        />
      ))}
    </details>
  );
}

function Progression({ token, source, options, principal, changed }) {
  const [revision, setRevision] = useState(0);
  const [section, setSection] = useState("");
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState([]);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const path = "/api/v1/progression";
  const recommendations = useRecords(path + "/recommendations?sessionId=" + source, token, revision);
  async function run(mode, afterId = 0) {
    setBusy(true);
    setFeedback("");
    try {
      const result = await write(token, path, {
        mode,
        sourceSessionId: source,
        sectionId: section,
        afterId,
        rows: selected.map((r) => ({ id: r.id, outcomeId: r.outcome_id })),
      });
      if (mode === "preview") {
        setPreview(result);
        setSelected([]);
      } else {
        setFeedback(
          (result.rows || [])
            .map(
              (r) =>
                "Enrolment " +
                r.id +
                " · " +
                (r.error || (r.approved ? "Approved" : "Created " + r.enrolmentId)),
            )
            .join(" | "),
        );
        setPreview(null);
        setSelected([]);
        changed();
      }
    } catch (e) {
      setFeedback(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Promotion and retention" description="Review outcomes and prepare student moves">
      {recommendations.error && <DataState kind="error">{recommendations.error}</DataState>}
      {recommendations.data?.rows?.length ? (
        <div className="divide-y divide-border">
          {recommendations.data.rows.map((r) => (
            <article key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div>
                <p className="font-semibold">{r.full_name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{r.admission_number} · {r.decision} · {r.evidence}</p>
              </div>
              {r.releasedBy || r.released_by ? (
                <StatusPill tone="success">Released</StatusPill>
              ) : principal ? (
                <ActionForm
                  title="Release reviewed outcome"
                  onSave={async () => {
                    await write(token, path + "/recommendations/" + r.id + "/release", {});
                    setRevision((v) => v + 1);
                    setPreview(null);
                  }}
                />
              ) : (
                <StatusPill tone="warning">Awaiting Principal review</StatusPill>
              )}
            </article>
          ))}
        </div>
      ) : !recommendations.error && <DataState>No reviewed progression outcomes.</DataState>}
      <div className="space-y-3 p-5">
      <label>
        Destination{" "}
        <select
          disabled={busy}
          value={section}
          onChange={(e) => {
            setSection(e.target.value);
            setPreview(null);
            setSelected([]);
          }}
        >
          <option value="">Select next session and section</option>
          {options?.sections
            .filter((s) => s.academicSessionId !== source)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {options.sessions.find((a) => a.id === s.academicSessionId)?.name} ·{" "}
                {options.classes.find((c) => c.id === s.classId)?.name} {s.name}
              </option>
            ))}
        </select>
      </label>
      <Button disabled={!section || busy} onClick={() => run("preview")}>
        Preview
      </Button>
      {preview && (
        <>
          <p>
            {preview.occupied} places taken · capacity {preview.capacity ?? "unset"}
          </p>
          {!preview.rows.length && <p>No eligible source enrolments for this destination.</p>}
          {preview.rows.map((r) => (
            <label className="block" key={r.id}>
              <input
                type="checkbox"
                disabled={!!r.conflict || busy}
                checked={selected.includes(r)}
                onChange={(e) =>
                  setSelected(e.target.checked ? [...selected, r] : selected.filter((x) => x !== r))
                }
              />{" "}
              #{r.student_id} · {r.full_name} · {r.admission_number} · {r.class} {r.section} ·{" "}
              {r.conflict || r.decision} {r.version && " · released version " + r.version}{" "}
              {r.approved_by &&
                r.reviewed_section === section &&
                r.reviewed_outcome === r.outcome_id &&
                " · Approved"}
            </label>
          ))}
          {preview.rows.length === 100 && (
            <Button disabled={busy} onClick={() => run("preview", preview.rows.at(-1).id)}>
              Next 100
            </Button>
          )}
          {preview.canApprove && (
            <Button disabled={busy || !selected.length} onClick={() => run("approve")}>
              Approve {selected.length}
            </Button>
          )}
          {preview.separateApproval && (
            <p>Execution requires another Principal’s approval for each selection.</p>
          )}
          <Button
            disabled={
              !preview.canExecute ||
              busy ||
              !selected.length ||
              (preview.capacity !== null && selected.length + preview.occupied > preview.capacity) ||
              (preview.separateApproval &&
                selected.some((r) => !r.outcome_id))
            }
            onClick={() => run("execute")}
          >
            Confirm {selected.length} moves
          </Button>
        </>
      )}
      <p role="status">{feedback}</p>
      </div>
    </Panel>
  );
}
