import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  Clock,
  History,
  LayoutDashboard,
  MapPin,
  ShieldAlert,
  UserCheck,
  Users,
} from "lucide-react";
import {
  fetchConductorDashboard,
  fetchConductorHistory,
  submitConductorDrop,
  submitConductorEmergency,
  submitConductorException,
  submitConductorPickup,
} from "@/api/transport.api.js";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const CONDUCTOR_NAV = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "pickup", label: "Pickup Attendance", icon: CheckCircle2 },
  { id: "drop", label: "Drop Attendance", icon: CheckCircle2 },
  { id: "students", label: "Student List", icon: Users },
  { id: "vehicle", label: "My Vehicle", icon: Bus },
  { id: "route", label: "My Route", icon: MapPin },
  { id: "schedule", label: "Today's Schedule", icon: Clock },
  { id: "exceptions", label: "Student Exceptions", icon: ShieldAlert },
  { id: "emergency", label: "Emergency", icon: AlertTriangle },
  { id: "history", label: "My History", icon: History },
  { id: "profile", label: "My Profile", icon: UserCheck },
];

function toneFor(s) {
  if (["active", "available", "assigned", "boarded", "dropped", "parent_handover", "authorized_pickup", "resolved"].includes(s)) return "success";
  if (["absent", "missed_pickup", "not_dropped", "exception", "emergency"].includes(s)) return "error";
  return "warning";
}

export default function ConductorPortal({ user, token, initialSchool, onSignOut }) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const rawPage = location.pathname.replace(/^\/+/, "").split("/")[1] || "dashboard";
  const page = CONDUCTOR_NAV.some((n) => n.id === rawPage) ? rawPage : "dashboard";

  useEffect(() => {
    if (!location.pathname.startsWith("/conductor")) {
      navigate("/conductor/dashboard", { replace: true });
    }
  }, [location.pathname, navigate]);

  const [selectedStopId, setSelectedStopId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  const [excType, setExcType] = useState("missing_at_stop");
  const [excDesc, setExcDesc] = useState("");
  const [emgDesc, setEmgDesc] = useState("");

  const dashQuery = useQuery({
    queryKey: ["conductor-portal-dash", token],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchConductorDashboard(token, signal),
  });

  const histQuery = useQuery({
    queryKey: ["conductor-portal-hist", token],
    enabled: Boolean(token && page === "history"),
    queryFn: ({ signal }) => fetchConductorHistory(token, signal),
  });

  const data = dashQuery.data ?? {};
  const { profile, vehicle, route, summary = {}, stops = [], students = [] } = data;

  async function runAction(id, fn, msg) {
    setError("");
    setNotice("");
    setBusyId(id);
    try {
      await fn();
      if (msg) setNotice(msg);
      await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] || "").startsWith("conductor-portal") || String(q.queryKey[0] || "").startsWith("transport-") });
    } catch (err) {
      setError(err.message || "Request failed. Check network and retry.");
    } finally {
      setBusyId("");
    }
  }

  const activeStop = stops.find((s) => s.id === (selectedStopId || stops[0]?.id));
  const stopStudents = activeStop ? activeStop.students : students;
  const sidebarItems = CONDUCTOR_NAV.map((n) => ({ id: n.id, label: n.label, icon: n.icon, destination: { page: n.id } }));
  const schoolName = initialSchool?.name || "School ERP";

  let content;
  if (dashQuery.isPending) {
    content = <DataState kind="loading">Loading Conductor Portal…</DataState>;
  } else if (dashQuery.isError) {
    content = <DataState kind="error" onRetry={dashQuery.refetch}>{dashQuery.error.message}</DataState>;
  } else if (!data.linked) {
    content = (
      <Panel title="Conductor Profile Not Linked">
        <DataState>Ask your School Admin or Transport Manager to link your Staff account in Transport → Conductors.</DataState>
      </Panel>
    );
  } else if (page === "dashboard") {
    content = (
      <div className="space-y-4">
        <PageHeader
          title={`Welcome, ${profile.fullName}`}
          context={`Employee ID: ${profile.employeeCode} · ${data.today}`}
          description={route ? `Route ${route.routeCode} – ${route.name}` : "No active route assigned yet."}
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Assigned Vehicle", value: vehicle ? `${vehicle.vehicleNumber} (${vehicle.registrationNumber})` : "Unassigned" },
            { label: "Assigned Driver", value: route?.driverName || vehicle?.assignedDriverName || "Not assigned" },
            { label: "Assigned Route", value: route ? `${route.routeCode} · ${route.name}` : "Unassigned" },
            { label: "Students / Stops", value: `${summary.totalStudents ?? 0} / ${summary.totalStops ?? 0}` },
            { label: "Pickup Progress", value: `${summary.boardedCount ?? 0} / ${summary.totalStudents ?? 0}` },
            { label: "Drop Progress", value: `${summary.droppedCount ?? 0} / ${summary.totalStudents ?? 0}` },
            { label: "Pending Pickup", value: summary.pendingPickupCount ?? 0 },
            { label: "Unresolved Exceptions", value: summary.unresolvedExceptions ?? 0 },
          ].map((c) => (
            <div key={c.label} className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{c.label}</p>
              <p className="mt-1 text-lg font-bold">{c.value}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Button type="button" className="h-12" onClick={() => navigate("/conductor/pickup")}><CheckCircle2 size={16} /> Mark Pickup Attendance</Button>
          <Button type="button" variant="outline" className="h-12" onClick={() => navigate("/conductor/drop")}><CheckCircle2 size={16} /> Mark Drop Attendance</Button>
          <Button type="button" variant="outline" className="h-12" onClick={() => navigate("/conductor/exceptions")}><ShieldAlert size={16} /> Report Exception</Button>
          <Button type="button" variant="destructive" className="h-12" onClick={() => navigate("/conductor/emergency")}><AlertTriangle size={16} /> Emergency Alert</Button>
        </div>
      </div>
    );
  } else if (page === "pickup" || page === "drop") {
    const isPickup = page === "pickup";
    content = (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          <label className="text-sm font-semibold">Select Stop:</label>
          <select value={selectedStopId || stops[0]?.id || ""} onChange={(e) => setSelectedStopId(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
            {stops.length === 0 && <option value="">No stops configured</option>}
            {stops.map((s) => <option key={s.id} value={s.id}>{s.sequence}. {s.name} ({isPickup ? s.pickupTime || "—" : s.dropTime || "—"})</option>)}
          </select>
        </div>
        <Panel title={`${isPickup ? "Pickup" : "Drop"} Attendance — ${activeStop?.name || "All Stops"}`}>
          <div className="divide-y">
            {stopStudents.length === 0 ? (
              <div className="p-4"><DataState>No students assigned to this stop.</DataState></div>
            ) : stopStudents.map((st) => (
              <div key={st.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <div className="font-semibold">{st.studentName} <span className="text-xs text-muted-foreground">({st.admissionNumber})</span></div>
                  <div className="text-xs text-muted-foreground">{[st.className, st.sectionName].filter(Boolean).join(" / ")} · Stop: {st.stopName}</div>
                  <div className="mt-1"><StatusPill tone={toneFor(isPickup ? st.pickupStatus : st.dropStatus)}>{isPickup ? st.pickupStatus : st.dropStatus} {isPickup ? st.pickupTime : st.dropTime}</StatusPill></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {isPickup ? (
                    <>
                      <Button type="button" size="sm" className="h-10" disabled={busyId === st.id} onClick={() => runAction(st.id, () => submitConductorPickup(token, { studentId: st.id, status: "boarded" }), `${st.studentName} marked Boarded.`)}>Boarded</Button>
                      <Button type="button" size="sm" variant="outline" className="h-10" disabled={busyId === st.id} onClick={() => runAction(st.id, () => submitConductorPickup(token, { studentId: st.id, status: "absent" }), `${st.studentName} marked Absent.`)}>Absent</Button>
                      <Button type="button" size="sm" variant="outline" className="h-10" disabled={busyId === st.id} onClick={() => runAction(st.id, () => submitConductorPickup(token, { studentId: st.id, status: "missed_pickup" }), `${st.studentName} marked Missed.`)}>Missed</Button>
                    </>
                  ) : (
                    <>
                      <Button type="button" size="sm" className="h-10" disabled={busyId === st.id} onClick={() => runAction(st.id, () => submitConductorDrop(token, { studentId: st.id, status: "dropped" }), `${st.studentName} marked Dropped.`)}>Dropped</Button>
                      <Button type="button" size="sm" variant="outline" className="h-10" disabled={busyId === st.id} onClick={() => runAction(st.id, () => submitConductorDrop(token, { studentId: st.id, status: "parent_handover" }), `${st.studentName} handed over to parent.`)}>Parent Handover</Button>
                      <Button type="button" size="sm" variant="outline" className="h-10" disabled={busyId === st.id} onClick={() => runAction(st.id, () => submitConductorDrop(token, { studentId: st.id, status: "not_dropped" }), `${st.studentName} marked Not Dropped.`)}>Not Dropped</Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    );
  } else if (page === "students") {
    content = (
      <Panel title={`Assigned Route Students (${students.length})`} description="Scoped strictly to your assigned route (no fee or financial records).">
        <WorkspaceTable caption="Students" columns={[{ label: "Student" }, { label: "Class" }, { label: "Stop" }, { label: "Guardian Contact" }, { label: "Today Status" }]} empty="No students assigned.">
          {students.map((s) => (
            <tr key={s.id}>
              <td><div className="font-semibold">{s.studentName}</div><div className="text-xs text-muted-foreground">{s.admissionNumber}</div></td>
              <td className="text-xs">{[s.className || "—", s.sectionName].filter(Boolean).join(" / ")}</td>
              <td className="text-xs">{s.stopName}</td>
              <td className="text-xs">{s.guardianName || "—"}<br />{s.guardianPhone || "—"}</td>
              <td className="space-x-1">
                <StatusPill tone={toneFor(s.pickupStatus)}>{s.pickupStatus}</StatusPill>
                <StatusPill tone={toneFor(s.dropStatus)}>{s.dropStatus}</StatusPill>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    );
  } else if (page === "vehicle") {
    content = (
      <Panel title="My Assigned Vehicle">
        {!vehicle ? <DataState>No vehicle assigned yet.</DataState> : (
          <div className="grid gap-3 p-4 text-sm sm:grid-cols-2">
            <div><span className="text-muted-foreground">Vehicle Number:</span> <strong>{vehicle.vehicleNumber}</strong></div>
            <div><span className="text-muted-foreground">Registration:</span> <strong>{vehicle.registrationNumber}</strong></div>
            <div><span className="text-muted-foreground">Driver:</span> <strong>{vehicle.assignedDriverName || route?.driverName || "—"}</strong></div>
            <div><span className="text-muted-foreground">Capacity:</span> <strong>{vehicle.seatingCapacity} seats</strong></div>
            <div><span className="text-muted-foreground">Status:</span> <StatusPill tone={toneFor(vehicle.status)}>{vehicle.status}</StatusPill></div>
          </div>
        )}
      </Panel>
    );
  } else if (page === "route" || page === "schedule") {
    content = (
      <Panel title={page === "schedule" ? "Today's Route Schedule" : "My Assigned Route"}>
        {!route ? <DataState>No route assigned yet.</DataState> : (
          <WorkspaceTable caption="Stops" columns={[{ label: "Seq" }, { label: "Stop Name" }, { label: "Pickup Time" }, { label: "Drop Time" }]} empty="No stops configured.">
            {(route.stops ?? []).map((s) => (
              <tr key={s.id}>
                <td className="tabular-nums">{s.sequence}</td>
                <td className="font-semibold">{s.name}</td>
                <td className="tabular-nums">{s.pickupTime || "—"}</td>
                <td className="tabular-nums">{s.dropTime || "—"}</td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>
    );
  } else if (page === "exceptions") {
    content = (
      <Panel title="Report Student Exception">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction("exc", () => submitConductorException(token, { incidentType: excType, description: excDesc.trim() }), "Exception recorded.");
            setExcDesc("");
          }}
          className="grid gap-3 p-4"
        >
          <select value={excType} onChange={(e) => setExcType(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
            <option value="missing_at_stop">Student Not at Stop / Missed Pickup</option>
            <option value="wrong_vehicle">Boarded Wrong Vehicle</option>
            <option value="parent_unavailable">Parent Not Available at Drop</option>
            <option value="unauthorized_pickup">Unauthorized Pickup Person</option>
            <option value="other">Other Safety Exception</option>
          </select>
          <input required placeholder="Describe exception & student details" value={excDesc} onChange={(e) => setExcDesc(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" />
          <Button type="submit" disabled={Boolean(busyId)} className="h-11">Submit Exception</Button>
        </form>
      </Panel>
    );
  } else if (page === "emergency") {
    content = (
      <Panel title="Conductor Emergency Alert" description="Creates an immediate auditable emergency incident for school management.">
        <div className="space-y-4 p-4">
          <input placeholder="Emergency details" value={emgDesc} onChange={(e) => setEmgDesc(e.target.value)} className="h-11 w-full rounded-md border bg-background px-3 text-sm" />
          <Button
            type="button"
            variant="destructive"
            disabled={Boolean(busyId)}
            className="h-14 w-full text-base font-bold"
            onClick={() => {
              if (window.confirm("Trigger Emergency Alert to school management?")) {
                runAction("emg", () => submitConductorEmergency(token, { description: emgDesc.trim() || "CONDUCTOR EMERGENCY ALERT" }), "Emergency alert recorded.");
                setEmgDesc("");
              }
            }}
          >
            <AlertTriangle size={20} /> TRIGGER EMERGENCY ALERT
          </Button>
        </div>
      </Panel>
    );
  } else if (page === "history") {
    content = (
      <Panel title="My Attendance & Incident History">
        {histQuery.isPending ? <DataState kind="loading">Loading history…</DataState> : (
          <WorkspaceTable caption="History" columns={[{ label: "Date" }, { label: "Student / Type" }, { label: "Pickup" }, { label: "Drop" }]} empty="No history yet.">
            {(histQuery.data?.attendance ?? []).map((a) => (
              <tr key={a.id}>
                <td className="text-xs tabular-nums">{a.attendanceDate}</td>
                <td className="font-semibold">{a.studentName}</td>
                <td><StatusPill tone={toneFor(a.pickupStatus)}>{a.pickupStatus} {a.pickupTime}</StatusPill></td>
                <td><StatusPill tone={toneFor(a.dropStatus)}>{a.dropStatus} {a.dropTime}</StatusPill></td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>
    );
  } else {
    content = (
      <Panel title="My Conductor Profile">
        <div className="grid gap-3 p-4 text-sm sm:grid-cols-2">
          <div><span className="text-muted-foreground">Name:</span> <strong>{profile.fullName}</strong></div>
          <div><span className="text-muted-foreground">Employee ID:</span> <strong>{profile.employeeCode}</strong></div>
          <div><span className="text-muted-foreground">Mobile:</span> <strong>{profile.mobile || "—"}</strong></div>
          <div><span className="text-muted-foreground">Email:</span> <strong>{profile.email || user?.email || "—"}</strong></div>
        </div>
      </Panel>
    );
  }

  return (
    <AppShell
      schoolName={schoolName}
      user={user}
      token={token}
      items={sidebarItems}
      group={page}
      title={`Conductor · ${CONDUCTOR_NAV.find((n) => n.id === page)?.label || "Dashboard"}`}
      onNavigate={(dest) => navigate(`/conductor/${dest?.page || "dashboard"}`)}
      onSignOut={onSignOut}
    >
      <div className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">{notice}</p>}
        {content}
      </div>
    </AppShell>
  );
}
