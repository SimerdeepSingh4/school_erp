import { useCallback, useEffect, useState } from "react";
import { ClipboardList, DoorOpen, MessageSquareWarning, RefreshCw } from "lucide-react";
import {
  checkOutVisitor,
  createGatePass,
  createTicket,
  createVisitor,
  decideVisitor,
  fetchFrontOfficeLookups,
  fetchFrontOfficeSummary,
  fetchGatePasses,
  fetchMyTickets,
  fetchTickets,
  fetchVisitors,
  updateGatePassStatus,
  updateTicket,
} from "@/api/frontOffice.api.js";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const inputCls = "h-9 rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring";

const VISITOR_TONE = {
  pending_approval: "warning",
  checked_in: "success",
  checked_out: "muted",
  rejected: "error",
};

const PASS_TONE = {
  pending: "warning",
  approved: "info",
  issued: "success",
  returned: "muted",
  rejected: "error",
};

const TICKET_TONE = {
  open: "warning",
  in_progress: "info",
  waiting: "warning",
  resolved: "success",
  closed: "muted",
};

const PRIORITY_TONE = {
  low: "muted",
  medium: "info",
  high: "warning",
  urgent: "error",
};

function fmtTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function FrontOfficePage({ token, permissions = [] }) {
  const perms = new Set(Array.isArray(permissions) ? permissions : []);
  const canManageVisitors = perms.has("front_office.visitors.manage") || perms.has("principal.overview") || perms.has("school.admin.manage");
  const canManageGatePasses = perms.has("front_office.gate_passes.manage") || perms.has("principal.overview") || perms.has("school.admin.manage");
  const canManageComplaints = perms.has("front_office.complaints.manage") || perms.has("principal.overview") || perms.has("school.admin.manage");

  const tabs = [
    { id: "visitors", label: "Visitors & check-in", icon: DoorOpen },
    { id: "gate-passes", label: "Gate passes", icon: ClipboardList },
    { id: "complaints", label: "Complaints & helpdesk", icon: MessageSquareWarning },
  ];

  const [tab, setTab] = useState("visitors");
  const [summary, setSummary] = useState(null);
  const [lookups, setLookups] = useState({ staff: [], students: [] });
  const [visitors, setVisitors] = useState([]);
  const [passes, setPasses] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [visitorFilter, setVisitorFilter] = useState("");
  const [ticketFilter, setTicketFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [visitorForm, setVisitorForm] = useState({
    visitorName: "",
    phone: "",
    idType: "aadhaar",
    idNumber: "",
    purpose: "",
    hostStaffId: "",
    badgeNumber: "",
    autoApprove: false,
  });

  const [passForm, setPassForm] = useState({
    studentId: "",
    passType: "early_pickup",
    reason: "",
    pickupPersonName: "",
    pickupPersonPhone: "",
    pickupRelation: "Parent",
    pickupIdType: "aadhaar",
    pickupIdNumber: "",
  });

  const [ticketForm, setTicketForm] = useState({
    subject: "",
    category: "general",
    priority: "medium",
    description: "",
    assignedToUserId: "",
  });

  const loadAll = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    try {
      const [sumRes, lookRes, visRes, passRes, tktRes] = await Promise.all([
        fetchFrontOfficeSummary(token, signal),
        fetchFrontOfficeLookups(token, signal),
        fetchVisitors(token, { status: visitorFilter }, signal),
        fetchGatePasses(token, {}, signal),
        canManageComplaints
          ? fetchTickets(token, { status: ticketFilter }, signal)
          : fetchMyTickets(token, signal),
      ]);
      if (signal?.aborted) return;
      setSummary(sumRes.summary);
      setLookups({ staff: lookRes.staff ?? [], students: lookRes.students ?? [] });
      setVisitors(visRes.items ?? []);
      setPasses(passRes.items ?? []);
      setTickets(tktRes.items ?? []);
    } catch (err) {
      if (!signal?.aborted) setError(err.message || "Could not load Front Office records.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [token, visitorFilter, ticketFilter, canManageComplaints]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      loadAll(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadAll]);

  async function runAction(fn, okMsg) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(okMsg);
      await loadAll();
    } catch (err) {
      setError(err.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddVisitor(event) {
    event.preventDefault();
    await runAction(async () => {
      await createVisitor(token, visitorForm);
      setVisitorForm({
        visitorName: "",
        phone: "",
        idType: "aadhaar",
        idNumber: "",
        purpose: "",
        hostStaffId: "",
        badgeNumber: "",
        autoApprove: false,
      });
    }, "Visitor entry recorded.");
  }

  async function handleAddPass(event) {
    event.preventDefault();
    await runAction(async () => {
      await createGatePass(token, passForm);
      setPassForm({
        studentId: "",
        passType: "early_pickup",
        reason: "",
        pickupPersonName: "",
        pickupPersonPhone: "",
        pickupRelation: "Parent",
        pickupIdType: "aadhaar",
        pickupIdNumber: "",
      });
    }, "Student gate pass issued.");
  }

  async function handleAddTicket(event) {
    event.preventDefault();
    await runAction(async () => {
      await createTicket(token, ticketForm);
      setTicketForm({
        subject: "",
        category: "general",
        priority: "medium",
        description: "",
        assignedToUserId: "",
      });
    }, "Helpdesk ticket submitted.");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Front Office"
        context="Visitor sign-in/out, student gate passes, and grievance/helpdesk tracking"
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => loadAll()} disabled={loading}>
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </Button>
        }
      />

      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visitors inside</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.visitorsInside}</p>
            <p className="text-xs text-muted-foreground">{summary.visitorsToday} signed in today</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pending host approval</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.pendingHostApprovals}</p>
            <p className="text-xs text-muted-foreground">Awaiting check-in clearance</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Active gate passes</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.activeGatePasses}</p>
            <p className="text-xs text-muted-foreground">Early pickup &amp; temporary out</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Open tickets</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{summary.openTickets}</p>
            <p className="text-xs text-destructive">{summary.overdueTickets} past SLA due</p>
          </div>
        </div>
      )}

      <ModuleNavigation label="Front Office sections" items={tabs} current={tab} onSelect={setTab} />

      {error && <DataState kind="error">{error}</DataState>}
      {notice && (
        <p role="status" className="rounded-md bg-success-surface p-3 text-sm font-medium text-success">
          {notice}
        </p>
      )}

      {tab === "visitors" && (
        <div className="space-y-4">
          {canManageVisitors && (
            <Panel title="Check in visitor" description="Record visitor ID, host, and entry approval.">
              <form onSubmit={handleAddVisitor} className="grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 font-semibold">
                  Visitor name
                  <input className={`${inputCls} font-normal`} required value={visitorForm.visitorName} onChange={(e) => setVisitorForm({ ...visitorForm, visitorName: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold">
                  Phone
                  <input className={`${inputCls} font-normal`} value={visitorForm.phone} onChange={(e) => setVisitorForm({ ...visitorForm, phone: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold">
                  ID type
                  <select className={`${inputCls} font-normal`} value={visitorForm.idType} onChange={(e) => setVisitorForm({ ...visitorForm, idType: e.target.value })}>
                    <option value="aadhaar">Aadhaar</option>
                    <option value="pan">PAN</option>
                    <option value="driving_license">Driving License</option>
                    <option value="passport">Passport</option>
                    <option value="voter_id">Voter ID</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label className="grid gap-1 font-semibold">
                  ID number
                  <input className={`${inputCls} font-normal`} value={visitorForm.idNumber} onChange={(e) => setVisitorForm({ ...visitorForm, idNumber: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold sm:col-span-2">
                  Purpose of visit
                  <input className={`${inputCls} font-normal`} required value={visitorForm.purpose} onChange={(e) => setVisitorForm({ ...visitorForm, purpose: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold">
                  Host (staff)
                  <select className={`${inputCls} font-normal`} value={visitorForm.hostStaffId} onChange={(e) => setVisitorForm({ ...visitorForm, hostStaffId: e.target.value })}>
                    <option value="">Select staff host</option>
                    {lookups.staff.map((s) => (
                      <option key={s.id} value={s.id}>{s.fullName}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 font-semibold">
                  Badge #
                  <input className={`${inputCls} font-normal`} value={visitorForm.badgeNumber} onChange={(e) => setVisitorForm({ ...visitorForm, badgeNumber: e.target.value })} placeholder="V-101" />
                </label>
                <label className="flex items-center gap-2 font-medium sm:col-span-2">
                  <input type="checkbox" checked={visitorForm.autoApprove} onChange={(e) => setVisitorForm({ ...visitorForm, autoApprove: e.target.checked })} />
                  Pre-approved (check in immediately)
                </label>
                <div className="flex justify-end sm:col-span-2">
                  <Button type="submit" disabled={busy}>Record visitor</Button>
                </div>
              </form>
            </Panel>
          )}

          <Panel
            title="Visitor log"
            action={
              <select className={inputCls} aria-label="Filter visitors by status" value={visitorFilter} onChange={(e) => setVisitorFilter(e.target.value)}>
                <option value="">All statuses</option>
                <option value="pending_approval">Pending approval</option>
                <option value="checked_in">Checked in</option>
                <option value="checked_out">Checked out</option>
                <option value="rejected">Rejected</option>
              </select>
            }
          >
            {loading ? (
              <DataState kind="loading">Loading visitors…</DataState>
            ) : (
              <WorkspaceTable
                caption="Visitor log"
                columns={[{ label: "Visitor" }, { label: "Purpose & Host" }, { label: "Check-in" }, { label: "Status" }, { label: "Actions" }]}
                empty="No visitor entries found."
              >
                {visitors.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <p className="font-semibold">{v.visitorName}</p>
                      <p className="text-xs text-muted-foreground">{v.phone || "—"} {v.badgeNumber ? `· Badge ${v.badgeNumber}` : ""}</p>
                    </td>
                    <td>
                      <p>{v.purpose}</p>
                      <p className="text-xs text-muted-foreground">Host: {v.hostName || "—"}</p>
                    </td>
                    <td className="text-xs tabular-nums">{fmtTime(v.checkInAt)}{v.checkOutAt ? ` → ${fmtTime(v.checkOutAt)}` : ""}</td>
                    <td><StatusPill tone={VISITOR_TONE[v.status] ?? "muted"}>{v.status.replaceAll("_", " ")}</StatusPill></td>
                    <td>
                      {canManageVisitors && (
                        <div className="flex flex-wrap gap-1.5">
                          {v.status === "pending_approval" && (
                            <>
                              <Button size="xs" disabled={busy} onClick={() => runAction(() => decideVisitor(token, v.id, "approve"), "Visitor approved & checked in.")}>Approve</Button>
                              <Button size="xs" variant="outline" disabled={busy} onClick={() => runAction(() => decideVisitor(token, v.id, "reject"), "Visitor rejected.")}>Reject</Button>
                            </>
                          )}
                          {v.status === "checked_in" && (
                            <Button size="xs" variant="outline" disabled={busy} onClick={() => runAction(() => checkOutVisitor(token, v.id), "Visitor checked out.")}>Check out</Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            )}
          </Panel>
        </div>
      )}

      {tab === "gate-passes" && (
        <div className="space-y-4">
          {canManageGatePasses && (
            <Panel title="Issue student gate pass" description="Authorize early pickup or temporary exit with pickup ID log.">
              <form onSubmit={handleAddPass} className="grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 font-semibold">
                  Student
                  <select className={`${inputCls} font-normal`} required value={passForm.studentId} onChange={(e) => setPassForm({ ...passForm, studentId: e.target.value })}>
                    <option value="">Select student</option>
                    {lookups.students.map((s) => (
                      <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 font-semibold">
                  Pass type
                  <select className={`${inputCls} font-normal`} value={passForm.passType} onChange={(e) => setPassForm({ ...passForm, passType: e.target.value })}>
                    <option value="early_pickup">Early pickup</option>
                    <option value="temporary_out">Temporary out</option>
                    <option value="official">Official</option>
                  </select>
                </label>
                <label className="grid gap-1 font-semibold">
                  Pickup person
                  <input className={`${inputCls} font-normal`} required value={passForm.pickupPersonName} onChange={(e) => setPassForm({ ...passForm, pickupPersonName: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold">
                  Pickup phone
                  <input className={`${inputCls} font-normal`} value={passForm.pickupPersonPhone} onChange={(e) => setPassForm({ ...passForm, pickupPersonPhone: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold sm:col-span-2">
                  Reason
                  <input className={`${inputCls} font-normal`} required value={passForm.reason} onChange={(e) => setPassForm({ ...passForm, reason: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold">
                  Relation
                  <input className={`${inputCls} font-normal`} value={passForm.pickupRelation} onChange={(e) => setPassForm({ ...passForm, pickupRelation: e.target.value })} />
                </label>
                <label className="grid gap-1 font-semibold">
                  Pickup ID #
                  <input className={`${inputCls} font-normal`} value={passForm.pickupIdNumber} onChange={(e) => setPassForm({ ...passForm, pickupIdNumber: e.target.value })} />
                </label>
                <div className="flex justify-end sm:col-span-2 lg:col-span-4">
                  <Button type="submit" disabled={busy}>Issue gate pass</Button>
                </div>
              </form>
            </Panel>
          )}

          <Panel title="Gate pass log">
            {loading ? (
              <DataState kind="loading">Loading gate passes…</DataState>
            ) : (
              <WorkspaceTable
                caption="Student gate passes"
                columns={[{ label: "Pass #" }, { label: "Student" }, { label: "Pickup person" }, { label: "Exit time" }, { label: "Status" }, { label: "Actions" }]}
                empty="No gate passes issued."
              >
                {passes.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-xs">{p.passNumber}</td>
                    <td>
                      <p className="font-semibold">{p.studentName}</p>
                      <p className="text-xs text-muted-foreground">{p.reason}</p>
                    </td>
                    <td>
                      <p>{p.pickupPersonName} ({p.pickupRelation})</p>
                      <p className="text-xs text-muted-foreground">{p.pickupPersonPhone || "—"}</p>
                    </td>
                    <td className="text-xs tabular-nums">{fmtTime(p.exitTime)}</td>
                    <td><StatusPill tone={PASS_TONE[p.status] ?? "muted"}>{p.status}</StatusPill></td>
                    <td>
                      {canManageGatePasses && p.status === "issued" && (
                        <Button size="xs" variant="outline" disabled={busy} onClick={() => runAction(() => updateGatePassStatus(token, p.id, "returned"), "Student marked returned.")}>
                          Mark returned
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            )}
          </Panel>
        </div>
      )}

      {tab === "complaints" && (
        <div className="space-y-4">
          <Panel title="Submit complaint / helpdesk ticket" description="SLA target is automatically assigned based on priority.">
            <form onSubmit={handleAddTicket} className="grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <label className="grid gap-1 font-semibold sm:col-span-2">
                Subject
                <input className={`${inputCls} font-normal`} required value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} />
              </label>
              <label className="grid gap-1 font-semibold">
                Category
                <select className={`${inputCls} font-normal`} value={ticketForm.category} onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}>
                  <option value="general">General</option>
                  <option value="academics">Academics</option>
                  <option value="fees">Fees</option>
                  <option value="transport">Transport</option>
                  <option value="discipline">Discipline</option>
                  <option value="facility">Facility</option>
                  <option value="it">IT</option>
                  <option value="staff">Staff</option>
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                Priority
                <select className={`${inputCls} font-normal`} value={ticketForm.priority} onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}>
                  <option value="low">Low (96h SLA)</option>
                  <option value="medium">Medium (48h SLA)</option>
                  <option value="high">High (24h SLA)</option>
                  <option value="urgent">Urgent (4h SLA)</option>
                </select>
              </label>
              <label className="grid gap-1 font-semibold sm:col-span-2 lg:col-span-3">
                Description
                <textarea rows={2} required className="rounded-md border border-input bg-background px-2.5 py-1.5 font-normal outline-none focus-visible:outline-2 focus-visible:outline-ring" value={ticketForm.description} onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })} />
              </label>
              {canManageComplaints && (
                <label className="grid gap-1 font-semibold">
                  Assign to
                  <select className={`${inputCls} font-normal`} value={ticketForm.assignedToUserId} onChange={(e) => setTicketForm({ ...ticketForm, assignedToUserId: e.target.value })}>
                    <option value="">Unassigned</option>
                    {lookups.staff.map((s) => (
                      <option key={s.appUserId} value={s.appUserId}>{s.fullName}</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex justify-end sm:col-span-2 lg:col-span-4">
                <Button type="submit" disabled={busy}>Submit ticket</Button>
              </div>
            </form>
          </Panel>

          <Panel
            title={canManageComplaints ? "All tickets" : "My tickets"}
            action={
              canManageComplaints && (
                <select className={inputCls} aria-label="Filter tickets by status" value={ticketFilter} onChange={(e) => setTicketFilter(e.target.value)}>
                  <option value="">All statuses</option>
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="waiting">Waiting</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              )
            }
          >
            {loading ? (
              <DataState kind="loading">Loading tickets…</DataState>
            ) : (
              <WorkspaceTable
                caption="Helpdesk tickets"
                columns={[{ label: "Ticket #" }, { label: "Subject" }, { label: "Priority / SLA" }, { label: "Assignee" }, { label: "Status" }, { label: "Actions" }]}
                empty="No tickets found."
              >
                {tickets.map((t) => {
                  const overdue = ["open", "in_progress", "waiting"].includes(t.status) && new Date(t.slaDueAt) < new Date();
                  return (
                    <tr key={t.id}>
                      <td className="font-mono text-xs">{t.ticketNumber}</td>
                      <td>
                        <p className="font-semibold">{t.subject}</p>
                        <p className="text-xs text-muted-foreground">{t.category} · by {t.submittedByName || t.submittedByRole || "User"}</p>
                        {t.resolutionNotes && <p className="mt-1 text-xs text-success">Resolution: {t.resolutionNotes}</p>}
                      </td>
                      <td>
                        <StatusPill tone={PRIORITY_TONE[t.priority] ?? "muted"}>{t.priority}</StatusPill>
                        <p className={`mt-1 text-xs tabular-nums ${overdue ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
                          {overdue ? "SLA overdue: " : "Due: "}{fmtTime(t.slaDueAt)}
                        </p>
                      </td>
                      <td className="text-sm">{t.assignedToName || "—"}</td>
                      <td><StatusPill tone={TICKET_TONE[t.status] ?? "muted"}>{t.status.replaceAll("_", " ")}</StatusPill></td>
                      <td>
                        {canManageComplaints && !["resolved", "closed"].includes(t.status) && (
                          <div className="flex flex-wrap gap-1.5">
                            {t.status === "open" && (
                              <Button size="xs" variant="outline" disabled={busy} onClick={() => runAction(() => updateTicket(token, t.id, { status: "in_progress" }), "Ticket marked in progress.")}>Start</Button>
                            )}
                            <Button
                              size="xs"
                              disabled={busy}
                              onClick={() => runAction(() => updateTicket(token, t.id, { status: "resolved", resolutionNotes: "Resolved by Front Office." }), "Ticket resolved.")}
                            >
                              Resolve
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </WorkspaceTable>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
