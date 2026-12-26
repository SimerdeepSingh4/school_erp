import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bus,
  CheckSquare,
  Clock,
  Fuel,
  History,
  LayoutDashboard,
  MapPin,
  ShieldAlert,
  UserCheck,
  Users,
  Wrench,
} from "lucide-react";
import {
  fetchDriverDashboard,
  fetchDriverHistory,
  submitDriverChecklist,
  submitDriverDrop,
  submitDriverEmergency,
  submitDriverFuelEntry,
  submitDriverIncident,
  submitDriverMaintenanceRequest,
  submitDriverPickup,
} from "@/api/transport.api.js";
import { AppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const DRIVER_NAV = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "vehicle", label: "My Vehicle", icon: Bus },
  { id: "route", label: "My Route & Stops", icon: MapPin },
  { id: "schedule", label: "Today's Schedule", icon: Clock },
  { id: "students", label: "Student Pickup List", icon: Users },
  { id: "checklist", label: "Safety Checklist", icon: CheckSquare },
  { id: "fuel", label: "Fuel Entry", icon: Fuel },
  { id: "maintenance", label: "Maintenance", icon: Wrench },
  { id: "incidents", label: "Incident Reports", icon: ShieldAlert },
  { id: "emergency", label: "Emergency", icon: AlertTriangle },
  { id: "history", label: "My History", icon: History },
  { id: "profile", label: "My Profile", icon: UserCheck },
];

const CHECKLIST_ITEMS = [
  { key: "brakes", label: "Brakes inspected & working", critical: true },
  { key: "tyres", label: "Tyres pressure & tread checked", critical: true },
  { key: "headlights", label: "Headlights & indicators working", critical: true },
  { key: "horn", label: "Horn & mirrors checked", critical: false },
  { key: "doors", label: "Doors & emergency exit checked", critical: true },
  { key: "firstAid", label: "First aid kit & fire extinguisher present", critical: false },
  { key: "documentsValid", label: "Vehicle documents valid on board", critical: true },
  { key: "fuelSufficient", label: "Fuel level sufficient for route", critical: false },
];

function toneFor(s) {
  if (["active", "available", "assigned", "boarded", "dropped", "completed", "resolved"].includes(s)) return "success";
  if (["under_maintenance", "out_of_service", "emergency", "absent", "missed_pickup"].includes(s)) return "error";
  return "warning";
}

export default function DriverPortal({ user, token, initialSchool, onSignOut, portalRole = "driver" }) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const basePath = portalRole === "conductor" ? "/conductor" : "/driver";
  const roleLabel = portalRole === "conductor" ? "Conductor" : "Driver";

  const rawPage = location.pathname.replace(/^\/+/, "").split("/")[1] || "dashboard";
  const page = DRIVER_NAV.some((n) => n.id === rawPage) ? rawPage : "dashboard";

  useEffect(() => {
    if (!location.pathname.startsWith(basePath)) {
      navigate(`${basePath}/dashboard`, { replace: true });
    }
  }, [basePath, location.pathname, navigate]);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [checks, setChecks] = useState(() => Object.fromEntries(CHECKLIST_ITEMS.map((i) => [i.key, true])));
  const [checkRemarks, setCheckRemarks] = useState("");

  const [fuelLitres, setFuelLitres] = useState("");
  const [fuelRate, setFuelRate] = useState("");
  const [fuelOdo, setFuelOdo] = useState("");
  const [fuelStation, setFuelStation] = useState("");

  const [maintCat, setMaintCat] = useState("routine_service");
  const [maintDesc, setMaintDesc] = useState("");
  const [maintCost, setMaintCost] = useState("");
  const [maintSafety, setMaintSafety] = useState(false);

  const [incType, setIncType] = useState("breakdown");
  const [incDesc, setIncDesc] = useState("");
  const [incAction, setIncAction] = useState("");
  const [emgDesc, setEmgDesc] = useState("");

  const dashQuery = useQuery({
    queryKey: ["driver-portal-dash", token],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchDriverDashboard(token, signal),
  });

  const histQuery = useQuery({
    queryKey: ["driver-portal-hist", token],
    enabled: Boolean(token && page === "history"),
    queryFn: ({ signal }) => fetchDriverHistory(token, signal),
  });

  const data = dashQuery.data ?? {};
  const { profile, vehicle, route, summary = {}, students = [] } = data;

  async function runAction(fn, msg) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await fn();
      if (msg) setNotice(msg);
      await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] || "").startsWith("driver-portal") || String(q.queryKey[0] || "").startsWith("transport-") });
    } catch (err) {
      setError(err.message || "Request failed. Check network and retry.");
    } finally {
      setBusy(false);
    }
  }

  const sidebarItems = DRIVER_NAV.map((n) => ({ id: n.id, label: n.label, icon: n.icon, destination: { page: n.id } }));
  const schoolName = initialSchool?.name || "School ERP";

  let content;
  if (dashQuery.isPending) {
    content = <DataState kind="loading">Loading Driver Portal…</DataState>;
  } else if (dashQuery.isError) {
    content = <DataState kind="error" onRetry={dashQuery.refetch}>{dashQuery.error.message}</DataState>;
  } else if (!data.linked) {
    content = (
      <Panel title="Driver Profile Not Linked">
        <DataState>Ask your School Admin or Transport Manager to link your Staff account in Transport → Drivers.</DataState>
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
            { label: "Assigned Route", value: route ? `${route.routeCode} · ${route.name}` : "Unassigned" },
            { label: "Conductor", value: route?.conductorName || "Not assigned" },
            { label: "Total Students / Stops", value: `${summary.totalStudents ?? 0} / ${summary.totalStops ?? 0}` },
            { label: "Today Pickup Progress", value: `${summary.boardedCount ?? 0} / ${summary.totalStudents ?? 0}` },
            { label: "Today Drop Progress", value: `${summary.droppedCount ?? 0} / ${summary.totalStudents ?? 0}` },
            { label: "Safety Checklist Today", value: summary.checklistCompletedToday ? "Submitted" : "Pending" },
            { label: "Open Maintenance", value: summary.pendingMaintenanceCount ?? 0 },
          ].map((c) => (
            <div key={c.label} className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{c.label}</p>
              <p className="mt-1 text-lg font-bold">{c.value}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Button type="button" className="h-12" onClick={() => navigate(`${basePath}/checklist`)}><CheckSquare size={16} /> Pre-Trip Safety Checklist</Button>
          <Button type="button" variant="outline" className="h-12" onClick={() => navigate(`${basePath}/students`)}><Users size={16} /> Student Pickup List</Button>
          <Button type="button" variant="outline" className="h-12" onClick={() => navigate(`${basePath}/fuel`)}><Fuel size={16} /> Submit Fuel Entry</Button>
          <Button type="button" variant="destructive" className="h-12" onClick={() => navigate(`${basePath}/emergency`)}><AlertTriangle size={16} /> Emergency Alert</Button>
        </div>
      </div>
    );
  } else if (page === "vehicle") {
    content = (
      <Panel title="My Assigned Vehicle" description="Read-only vehicle specification and certificate validity.">
        {!vehicle ? <DataState>No vehicle assigned yet.</DataState> : (
          <div className="grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div><span className="text-muted-foreground">Vehicle Number:</span> <strong>{vehicle.vehicleNumber}</strong></div>
            <div><span className="text-muted-foreground">Registration:</span> <strong>{vehicle.registrationNumber}</strong></div>
            <div><span className="text-muted-foreground">Type / Fuel:</span> <strong className="capitalize">{vehicle.vehicleType} · {vehicle.fuelType}</strong></div>
            <div><span className="text-muted-foreground">Seating Capacity:</span> <strong>{vehicle.seatingCapacity} seats</strong></div>
            <div><span className="text-muted-foreground">Odometer:</span> <strong>{vehicle.currentOdometerKm} km</strong></div>
            <div><span className="text-muted-foreground">Status:</span> <StatusPill tone={toneFor(vehicle.status)}>{vehicle.status}</StatusPill></div>
            <div><span className="text-muted-foreground">Insurance Expiry:</span> <strong>{vehicle.insuranceExpiry || "—"}</strong></div>
            <div><span className="text-muted-foreground">Fitness Expiry:</span> <strong>{vehicle.fitnessExpiry || "—"}</strong></div>
            <div><span className="text-muted-foreground">Permit / PUC Expiry:</span> <strong>{vehicle.permitExpiry || "—"} / {vehicle.pollutionExpiry || "—"}</strong></div>
          </div>
        )}
      </Panel>
    );
  } else if (page === "route" || page === "schedule") {
    content = (
      <Panel title={page === "schedule" ? "Today's Route Schedule" : "My Assigned Route & Stops"}>
        {!route ? <DataState>No route assigned yet.</DataState> : (
          <div className="space-y-4 p-4">
            <div className="flex flex-wrap gap-4 text-sm">
              <span><strong>{route.routeCode} · {route.name}</strong></span>
              <span>Vehicle: <strong>{vehicle?.vehicleNumber || route.vehicleNumber || "—"}</strong></span>
              <span>Conductor: <strong>{route.conductorName || "—"}</strong></span>
            </div>
            <WorkspaceTable caption="Stops in sequence" columns={[{ label: "Seq" }, { label: "Stop Name" }, { label: "Pickup Time" }, { label: "Drop Time" }]} empty="No stops configured.">
              {(route.stops ?? []).map((s) => (
                <tr key={s.id}>
                  <td className="tabular-nums">{s.sequence}</td>
                  <td className="font-semibold">{s.name}</td>
                  <td className="tabular-nums">{s.pickupTime || "—"}</td>
                  <td className="tabular-nums">{s.dropTime || "—"}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </div>
        )}
      </Panel>
    );
  } else if (page === "students") {
    content = (
      <Panel title={`Assigned Route Students — Pickup & Drop (${students.length})`} description="Mark student pickup and drop attendance for your active route. Principal and Transport Manager see updates live.">
        <WorkspaceTable caption="Students" columns={[{ label: "Student" }, { label: "Class" }, { label: "Stop" }, { label: "Pickup" }, { label: "Drop" }, { label: "Mark Attendance" }]} empty="No students allocated to your route.">
          {students.map((s) => (
            <tr key={s.id}>
              <td><div className="font-semibold">{s.studentName}</div><div className="text-xs text-muted-foreground">{s.admissionNumber}</div></td>
              <td className="text-xs">{[s.className || "—", s.sectionName].filter(Boolean).join(" / ")}</td>
              <td className="text-xs">{s.stopName}</td>
              <td><StatusPill tone={toneFor(s.pickupStatus)}>{s.pickupStatus} {s.pickupTime}</StatusPill></td>
              <td><StatusPill tone={toneFor(s.dropStatus)}>{s.dropStatus} {s.dropTime}</StatusPill></td>
              <td>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" disabled={busy} onClick={() => runAction(() => submitDriverPickup(token, { studentId: s.id, status: "boarded" }), `${s.studentName} marked Boarded.`)}>Boarded</Button>
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => runAction(() => submitDriverPickup(token, { studentId: s.id, status: "absent" }), `${s.studentName} marked Absent.`)}>Absent</Button>
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => runAction(() => submitDriverDrop(token, { studentId: s.id, status: "dropped" }), `${s.studentName} marked Dropped.`)}>Dropped</Button>
                </div>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
      </Panel>
    );
  } else if (page === "checklist") {
    content = (
      <Panel title="Pre-Trip Vehicle Safety Checklist" description="Safety-critical failures automatically flag the vehicle for maintenance.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const criticalFail = CHECKLIST_ITEMS.some((i) => i.critical && !checks[i.key]);
            runAction(() => submitDriverChecklist(token, { checklist: checks, safetyCriticalFailed: criticalFail, remarks: checkRemarks }), "Safety checklist submitted.");
            setCheckRemarks("");
          }}
          className="space-y-3 p-4"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {CHECKLIST_ITEMS.map((item) => (
              <label key={item.key} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                <span>{item.label} {item.critical && <span className="text-xs text-destructive">*</span>}</span>
                <input type="checkbox" checked={Boolean(checks[item.key])} onChange={(e) => setChecks((p) => ({ ...p, [item.key]: e.target.checked }))} className="h-5 w-5" />
              </label>
            ))}
          </div>
          <input placeholder="Remarks (optional)" value={checkRemarks} onChange={(e) => setCheckRemarks(e.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm" />
          <Button type="submit" disabled={busy || !vehicle} className="h-11">Submit Safety Checklist</Button>
        </form>
      </Panel>
    );
  } else if (page === "fuel") {
    content = (
      <Panel title="Fuel Entry" description={vehicle ? `Vehicle: ${vehicle.vehicleNumber}` : "No assigned vehicle."}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => submitDriverFuelEntry(token, { litres: Number(fuelLitres), ratePerLitre: Number(fuelRate), odometerKm: Number(fuelOdo || 0), fuelStation: fuelStation.trim(), recordAsExpense: false }), "Fuel entry submitted.");
            setFuelLitres(""); setFuelRate(""); setFuelOdo(""); setFuelStation("");
          }}
          className="grid gap-3 p-4 sm:grid-cols-2"
        >
          <input required type="number" min="0.1" step="0.01" placeholder="Litres" value={fuelLitres} onChange={(e) => setFuelLitres(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" />
          <input required type="number" min="0" step="0.01" placeholder="Rate per litre (₹)" value={fuelRate} onChange={(e) => setFuelRate(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" />
          <input type="number" min="0" placeholder="Odometer reading (km)" value={fuelOdo} onChange={(e) => setFuelOdo(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" />
          <input placeholder="Fuel Station" value={fuelStation} onChange={(e) => setFuelStation(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" />
          <Button type="submit" disabled={busy || !vehicle} className="h-11 sm:col-span-2">Submit Fuel Entry</Button>
        </form>
      </Panel>
    );
  } else if (page === "maintenance") {
    content = (
      <Panel title="Report Vehicle Maintenance">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => submitDriverMaintenanceRequest(token, { issueCategory: maintCat, description: maintDesc.trim(), estimatedCost: Number(maintCost || 0), safetyCritical: maintSafety }), "Maintenance request submitted.");
            setMaintDesc(""); setMaintCost("");
          }}
          className="grid gap-3 p-4 sm:grid-cols-2"
        >
          <select value={maintCat} onChange={(e) => setMaintCat(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
            {["routine_service", "engine", "tyre", "brake", "battery", "electrical", "ac", "body", "other"].map((c) => <option key={c} value={c}>{c.replace("_", " ")}</option>)}
          </select>
          <input type="number" min="0" placeholder="Estimated cost (optional)" value={maintCost} onChange={(e) => setMaintCost(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" />
          <input required placeholder="Describe vehicle problem" value={maintDesc} onChange={(e) => setMaintDesc(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm sm:col-span-2" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={maintSafety} onChange={(e) => setMaintSafety(e.target.checked)} /> Safety-critical issue</label>
          <Button type="submit" disabled={busy || !vehicle} className="h-11">Submit Maintenance Request</Button>
        </form>
      </Panel>
    );
  } else if (page === "incidents") {
    content = (
      <Panel title="Report Incident">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(() => submitDriverIncident(token, { incidentType: incType, description: incDesc.trim(), actionTaken: incAction.trim() }), "Incident reported.");
            setIncDesc(""); setIncAction("");
          }}
          className="grid gap-3 p-4"
        >
          <select value={incType} onChange={(e) => setIncType(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
            <option value="breakdown">Vehicle Breakdown</option><option value="delay">Route Delay</option><option value="accident">Road Incident / Accident</option><option value="other">Other</option>
          </select>
          <input required placeholder="Incident description" value={incDesc} onChange={(e) => setIncDesc(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" />
          <input placeholder="Immediate action taken (optional)" value={incAction} onChange={(e) => setIncAction(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" />
          <Button type="submit" disabled={busy} className="h-11">Submit Incident</Button>
        </form>
      </Panel>
    );
  } else if (page === "emergency") {
    content = (
      <Panel title="Driver Emergency Alert" description="Creates an immediate auditable emergency incident for school management.">
        <div className="space-y-4 p-4">
          <input placeholder="Emergency details (e.g. Bus breakdown near Highway)" value={emgDesc} onChange={(e) => setEmgDesc(e.target.value)} className="h-11 w-full rounded-md border bg-background px-3 text-sm" />
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            className="h-14 w-full text-base font-bold"
            onClick={() => {
              if (window.confirm("Trigger Emergency Alert to school management?")) {
                runAction(() => submitDriverEmergency(token, { description: emgDesc.trim() || "DRIVER EMERGENCY ALERT" }), "Emergency incident recorded for school management.");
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
      <Panel title="My History">
        {histQuery.isPending ? <DataState kind="loading">Loading history…</DataState> : (
          <WorkspaceTable caption="History" columns={[{ label: "Date" }, { label: "Type" }, { label: "Details" }, { label: "Status" }]} empty="No history records yet.">
            {[
              ...(histQuery.data?.checklists ?? []).map((c) => ({ id: `c-${c.id}`, date: c.incidentDate, type: "Safety Checklist", desc: c.description, status: c.status })),
              ...(histQuery.data?.fuelLogs ?? []).map((f) => ({ id: `f-${f.id}`, date: f.fuelDate, type: "Fuel Entry", desc: `${f.litres} L · ₹${f.totalAmount}`, status: "recorded" })),
              ...(histQuery.data?.maintenance ?? []).map((m) => ({ id: `m-${m.id}`, date: m.reportedDate, type: "Maintenance", desc: m.description, status: m.status })),
              ...(histQuery.data?.incidents ?? []).map((i) => ({ id: `i-${i.id}`, date: i.incidentDate, type: i.incidentType, desc: i.description, status: i.status })),
            ].map((row) => (
              <tr key={row.id}>
                <td className="text-xs tabular-nums">{row.date}</td>
                <td className="text-xs font-semibold capitalize">{row.type}</td>
                <td className="text-xs">{row.desc}</td>
                <td><StatusPill tone={toneFor(row.status)}>{row.status}</StatusPill></td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>
    );
  } else {
    content = (
      <Panel title={`My ${roleLabel} Profile`}>
        <div className="grid gap-3 p-4 text-sm sm:grid-cols-2">
          <div><span className="text-muted-foreground">Name:</span> <strong>{profile.fullName}</strong></div>
          <div><span className="text-muted-foreground">Employee ID:</span> <strong>{profile.employeeCode}</strong></div>
          <div><span className="text-muted-foreground">Mobile:</span> <strong>{profile.mobile || "—"}</strong></div>
          <div><span className="text-muted-foreground">Email:</span> <strong>{profile.email || user?.email || "—"}</strong></div>
          <div><span className="text-muted-foreground">Licence No:</span> <strong>{profile.licenceNumber || "—"}</strong></div>
          <div><span className="text-muted-foreground">Licence Expiry:</span> <strong>{profile.licenceExpiry || "—"}</strong></div>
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
      title={`${roleLabel} · ${DRIVER_NAV.find((n) => n.id === page)?.label || "Dashboard"}`}
      onNavigate={(dest) => navigate(`${basePath}/${dest?.page || "dashboard"}`)}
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
