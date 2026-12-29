import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bus, Download, Pencil, Plus, Route, ShieldAlert, Trash2, Users, Wrench } from "lucide-react";
import {
  addRouteStop,
  assignTransportStaff,
  completeTransportMaintenance,
  createBulkAllocations,
  createFuelLog,
  createRoute,
  createTransportIncident,
  createTransportMaintenance,
  createTransportRequest,
  createVehicle,
  deleteAllocation,
  deleteFuelLog,
  deleteRoute,
  deleteRouteStop,
  deleteTransportIncident,
  deleteTransportMaintenance,
  deleteTransportRequest,
  deleteTransportStaff,
  deleteVehicle,
  downloadTransportReportPdf,
  fetchAllocations,
  fetchFuelLogs,
  fetchRoutes,
  fetchTrackingEvents,
  fetchTransportAttendance,
  fetchTransportDashboard,
  fetchTransportExpenses,
  fetchTransportIncidents,
  fetchTransportMaintenance,
  fetchTransportReport,
  fetchTransportRequests,
  fetchTransportSettings,
  fetchTransportStaff,
  fetchVehicles,
  linkTransportStaff,
  markTransportAttendance,
  recordTrackingEvent,
  resolveTransportIncident,
  reviewTransportRequest,
  toggleTransportStaffPortalAccess,
  updateAllocation,
  updateAllocationStatus,
  updateFuelLog,
  updateRoute,
  updateRouteStop,
  updateTransportMaintenance,
  updateTransportSettings,
  updateTransportStaff,
  updateVehicle,
} from "@/api/transport.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const formatInr = (amount) =>
  `₹${Number(amount ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const todayIso = () => new Date().toISOString().slice(0, 10);

function statusTone(status) {
  if (["active", "available", "approved", "boarded", "dropped", "completed", "resolved", "paid"].includes(status)) return "success";
  if (["inactive", "retired", "out_of_service", "rejected", "cancelled", "absent", "missed_pickup", "not_dropped", "exception"].includes(status)) return "error";
  if (["assigned", "in_progress", "under_review"].includes(status)) return "info";
  return "warning";
}

function downloadCsv(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [headers.map(escapeQuote).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function escapeQuote(v) {
  return `"${String(v ?? "").replace(/"/g, '""')}"`;
}

const REPORT_TYPES = [
  { id: "vehicles", label: "Vehicle Register" },
  { id: "active_vehicles", label: "Active Vehicles" },
  { id: "document_expiry", label: "Document Expiry Report" },
  { id: "drivers", label: "Driver Register" },
  { id: "conductors", label: "Conductor Register" },
  { id: "licence_expiry", label: "Licence Expiry Report" },
  { id: "students", label: "Route-wise Student List" },
  { id: "cancelled_allocations", label: "Cancelled Allocations" },
  { id: "attendance", label: "Daily Pickup & Drop Attendance" },
  { id: "missed_pickup", label: "Missed Pickup Report" },
  { id: "fuel", label: "Fuel Expense Report" },
  { id: "maintenance", label: "Maintenance Expense Report" },
  { id: "expenses", label: "Monthly Transport Expenses" },
  { id: "incidents", label: "Safety & Incident Report" },
  { id: "requests", label: "Transport Requests Report" },
];

export function TransportPage({ token, roles = [], permissions = [] }) {
  const queryClient = useQueryClient();
  const permSet = new Set(Array.isArray(permissions) ? permissions : []);
  const hasPerm = (...keys) => keys.some((k) => permSet.has(k));
  const isAdmin = roles.includes("admin") || hasPerm("school.admin.manage");
  const isPrincipal = roles.includes("principal") || hasPerm("principal.overview");
  const isTM = roles.includes("transport_manager") || hasPerm("transport.manage");
  const isAccounts = roles.includes("accounts") || hasPerm("fees.manage", "fees.view", "finance.post");
  const isOpsManager = isAdmin || isPrincipal || isTM || hasPerm("transport.routes.manage", "transport.vehicles.manage", "transport.assignments.manage");
  const isFinance = isAdmin || isPrincipal || isTM || isAccounts || hasPerm("transport.reports.view");
  const canEditMaster = isOpsManager;
  const canApprove = isAdmin || isPrincipal;
  const isDriverOrConductor = roles.includes("driver") || roles.includes("conductor") || hasPerm("transport.attendance.manage", "transport.incidents.manage");
  const isParent = roles.includes("parent") || hasPerm("portal.parent");

  const [tab, setTab] = useState("dashboard");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  // Forms state
  const [vehNum, setVehNum] = useState("");
  const [vehReg, setVehReg] = useState("");
  const [vehType, setVehType] = useState("bus");
  const [vehCap, setVehCap] = useState("40");
  const [vehInsExp, setVehInsExp] = useState("");
  const [vehFitExp, setVehFitExp] = useState("");
  const [editVehicleId, setEditVehicleId] = useState("");

  const [linkStaffId, setLinkStaffId] = useState("");
  const [linkVehId, setLinkVehId] = useState("");
  const [linkLicNo, setLinkLicNo] = useState("");
  const [linkLicExp, setLinkLicExp] = useState("");
  const [editStaffId, setEditStaffId] = useState("");
  const [editStaffVehId, setEditStaffVehId] = useState("");
  const [editStaffLic, setEditStaffLic] = useState("");
  const [editStaffLicExp, setEditStaffLicExp] = useState("");
  const [editStaffMobile, setEditStaffMobile] = useState("");

  const [rtCode, setRtCode] = useState("");
  const [rtName, setRtName] = useState("");
  const [rtVehId, setRtVehId] = useState("");
  const [rtDriverId, setRtDriverId] = useState("");
  const [rtFee, setRtFee] = useState("1000");
  const [editRouteId, setEditRouteId] = useState("");

  const [stopRouteId, setStopRouteId] = useState("");
  const [stopName, setStopName] = useState("");
  const [stopPickup, setStopPickup] = useState("07:30");
  const [stopDrop, setStopDrop] = useState("14:30");
  const [stopFee, setStopFee] = useState("1000");
  const [editStopId, setEditStopId] = useState("");

  const [allocRouteId, setAllocRouteId] = useState("");
  const [allocStopId, setAllocStopId] = useState("");
  const [allocPickClass, setAllocPickClass] = useState("");
  const [allocPickSection, setAllocPickSection] = useState("");
  const [allocPickSearch, setAllocPickSearch] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [allocListClass, setAllocListClass] = useState("");
  const [allocListSection, setAllocListSection] = useState("");
  const [allocListRoute, setAllocListRoute] = useState("");
  const [allocListStatus, setAllocListStatus] = useState("");
  const [allocListSearch, setAllocListSearch] = useState("");
  const [allocViewMode, setAllocViewMode] = useState("class");
  const [editAllocId, setEditAllocId] = useState("");
  const [editAllocRouteId, setEditAllocRouteId] = useState("");
  const [editAllocStopId, setEditAllocStopId] = useState("");
  const [editAllocFee, setEditAllocFee] = useState("");

  const [attDate, setAttDate] = useState(todayIso());
  const [attRouteId, setAttRouteId] = useState("");

  const [trackRouteId, setTrackRouteId] = useState("");
  const [trackState, setTrackState] = useState("on_route");
  const [trackStop, setTrackStop] = useState("");

  const [fuelVehId, setFuelVehId] = useState("");
  const [fuelLitres, setFuelLitres] = useState("");
  const [fuelRate, setFuelRate] = useState("");
  const [fuelOdo, setFuelOdo] = useState("");
  const [fuelStation, setFuelStation] = useState("");
  const [fuelRecordExp, setFuelRecordExp] = useState(true);
  const [editFuelId, setEditFuelId] = useState("");

  const [maintVehId, setMaintVehId] = useState("");
  const [maintCat, setMaintCat] = useState("routine_service");
  const [maintDesc, setMaintDesc] = useState("");
  const [maintCost, setMaintCost] = useState("");
  const [maintSafety, setMaintSafety] = useState(false);
  const [editMaintId, setEditMaintId] = useState("");

  const [reqStudentId, setReqStudentId] = useState("");
  const [reqType, setReqType] = useState("new_allocation");
  const [reqRouteId, setReqRouteId] = useState("");
  const [reqReason, setReqReason] = useState("");

  const [incType, setIncType] = useState("safety_checklist");
  const [incVehId, setIncVehId] = useState("");
  const [incDesc, setIncDesc] = useState("");

  const [reportType, setReportType] = useState("vehicles");

  // Queries
  const dashQuery = useQuery({ queryKey: ["transport-dashboard", token], enabled: Boolean(token), queryFn: ({ signal }) => fetchTransportDashboard(token, signal) });
  const vehiclesQuery = useQuery({ queryKey: ["transport-vehicles", token], enabled: Boolean(token && isOpsManager), queryFn: ({ signal }) => fetchVehicles(token, "", signal) });
  const staffQuery = useQuery({ queryKey: ["transport-staff", token], enabled: Boolean(token && isOpsManager), queryFn: ({ signal }) => fetchTransportStaff(token, "", signal) });
  const routesQuery = useQuery({ queryKey: ["transport-routes", token], enabled: Boolean(token), queryFn: ({ signal }) => fetchRoutes(token, signal) });
  const allocQuery = useQuery({ queryKey: ["transport-allocations", token], enabled: Boolean(token), queryFn: ({ signal }) => fetchAllocations(token, signal) });
  const attQuery = useQuery({
    queryKey: ["transport-attendance", token, attDate, attRouteId],
    enabled: Boolean(token && tab === "attendance"),
    queryFn: ({ signal }) => fetchTransportAttendance(token, { date: attDate, routeId: attRouteId }, signal),
  });
  const trackQuery = useQuery({
    queryKey: ["transport-tracking", token, trackRouteId || routesQuery.data?.routes?.[0]?.id || ""],
    enabled: Boolean(token && tab === "tracking" && (trackRouteId || routesQuery.data?.routes?.[0]?.id)),
    queryFn: ({ signal }) => fetchTrackingEvents(token, trackRouteId || routesQuery.data?.routes?.[0]?.id, signal),
  });
  const fuelQuery = useQuery({ queryKey: ["transport-fuel", token], enabled: Boolean(token && isFinance && tab === "fuel"), queryFn: ({ signal }) => fetchFuelLogs(token, signal) });
  const maintQuery = useQuery({ queryKey: ["transport-maint", token], enabled: Boolean(token && (isFinance || isDriverOrConductor) && tab === "maintenance"), queryFn: ({ signal }) => fetchTransportMaintenance(token, signal) });
  const expQuery = useQuery({ queryKey: ["transport-expenses", token], enabled: Boolean(token && isFinance && tab === "expenses"), queryFn: ({ signal }) => fetchTransportExpenses(token, signal) });
  const reqQuery = useQuery({ queryKey: ["transport-requests", token], enabled: Boolean(token && tab === "requests"), queryFn: ({ signal }) => fetchTransportRequests(token, signal) });
  const incQuery = useQuery({ queryKey: ["transport-incidents", token], enabled: Boolean(token && (isOpsManager || isDriverOrConductor) && tab === "safety"), queryFn: ({ signal }) => fetchTransportIncidents(token, signal) });
  const settingsQuery = useQuery({ queryKey: ["transport-settings", token], enabled: Boolean(token && isOpsManager && tab === "settings"), queryFn: ({ signal }) => fetchTransportSettings(token, signal) });
  const reportQuery = useQuery({ queryKey: ["transport-report", token, reportType], enabled: Boolean(token && isFinance && tab === "reports"), queryFn: ({ signal }) => fetchTransportReport(token, reportType, signal) });

  const summary = dashQuery.data?.summary ?? {};
  const vehicles = useMemo(() => vehiclesQuery.data?.vehicles ?? [], [vehiclesQuery.data]);
  const transportStaff = useMemo(() => staffQuery.data?.profiles ?? [], [staffQuery.data]);
  const routes = useMemo(() => routesQuery.data?.routes ?? [], [routesQuery.data]);
  const allocations = useMemo(() => allocQuery.data?.allocations ?? [], [allocQuery.data]);
  const schoolStaff = useMemo(() => dashQuery.data?.staff ?? [], [dashQuery.data]);
  const students = useMemo(() => dashQuery.data?.students ?? [], [dashQuery.data]);
  const schoolClasses = useMemo(() => dashQuery.data?.classes ?? [], [dashQuery.data]);
  const schoolSections = useMemo(() => dashQuery.data?.sections ?? [], [dashQuery.data]);

  const activeAllocRoute = routes.find((r) => r.id === (allocRouteId || routes[0]?.id));
  const activeStopRoute = routes.find((r) => r.id === (stopRouteId || routes[0]?.id));

  const allocatedStudentIdSet = useMemo(
    () => new Set(allocations.filter((a) => ["active", "approved"].includes(a.status)).map((a) => a.studentId)),
    [allocations],
  );

  const pickSections = useMemo(
    () => schoolSections.filter((s) => !allocPickClass || s.classId === allocPickClass),
    [schoolSections, allocPickClass],
  );

  const pickableStudents = useMemo(() => {
    const q = allocPickSearch.trim().toLowerCase();
    return students.filter((st) => {
      if (allocPickClass && st.classId !== allocPickClass) return false;
      if (allocPickSection && st.sectionId !== allocPickSection) return false;
      if (q && !`${st.fullName} ${st.admissionNumber} ${st.className} ${st.sectionName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [students, allocPickClass, allocPickSection, allocPickSearch]);

  const listSections = useMemo(
    () => schoolSections.filter((s) => !allocListClass || s.classId === allocListClass),
    [schoolSections, allocListClass],
  );

  const filteredAllocations = useMemo(() => {
    const q = allocListSearch.trim().toLowerCase();
    return allocations.filter((a) => {
      if (allocListClass && a.classId !== allocListClass) return false;
      if (allocListSection && a.sectionId !== allocListSection) return false;
      if (allocListRoute && a.routeId !== allocListRoute) return false;
      if (allocListStatus && a.status !== allocListStatus) return false;
      if (q && !`${a.studentName} ${a.admissionNumber} ${a.className} ${a.sectionName} ${a.routeName} ${a.stopName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allocations, allocListClass, allocListSection, allocListRoute, allocListStatus, allocListSearch]);

  const classWiseAllocationGroups = useMemo(() => {
    const groups = new Map();
    for (const a of filteredAllocations) {
      const label = [a.className || "Unassigned Class", a.sectionName].filter(Boolean).join(" — ");
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(a);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filteredAllocations]);

  const selectedRouteSeatInfo = useMemo(() => {
    if (!activeAllocRoute) return null;
    const occ = (dashQuery.data?.charts?.routeOccupancy ?? []).find((r) => r.routeId === activeAllocRoute.id);
    const used = occ?.students ?? allocations.filter((a) => a.routeId === activeAllocRoute.id && ["active", "approved"].includes(a.status)).length;
    const cap = occ?.capacity ?? 0;
    return { used, cap, remaining: cap > 0 ? Math.max(0, cap - used) : null };
  }, [activeAllocRoute, dashQuery.data, allocations]);

  async function runAction(id, fn, msg) {
    setError("");
    setNotice("");
    setBusyId(id);
    try {
      await fn();
      if (msg) setNotice(msg);
      await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] || "").startsWith("transport-") || q.queryKey[0] === "expenses-main" });
    } catch (err) {
      setError(err.message || "Operation failed.");
    } finally {
      setBusyId("");
    }
  }

  const allTabs = [
    { id: "dashboard", label: "Dashboard", show: true },
    { id: "vehicles", label: "Vehicles", show: isOpsManager },
    { id: "drivers", label: "Drivers", show: isOpsManager },
    { id: "conductors", label: "Conductors", show: isOpsManager },
    { id: "routes", label: "Routes", show: true },
    { id: "stops", label: "Stops", show: isOpsManager || isDriverOrConductor },
    { id: "allocations", label: isParent ? "My Child's Transport" : "Student Allocation", show: true },
    { id: "attendance", label: "Attendance", show: isOpsManager || isDriverOrConductor || isParent },
    { id: "tracking", label: "Pickup & Drop", show: isOpsManager || isDriverOrConductor || isParent },
    { id: "fuel", label: "Fuel", show: isFinance },
    { id: "maintenance", label: "Maintenance", show: isFinance || isDriverOrConductor },
    { id: "expenses", label: "Transport Expenses", show: isFinance },
    { id: "requests", label: "Requests", show: isOpsManager || isParent },
    { id: "safety", label: "Safety & Incidents", show: isOpsManager || isDriverOrConductor },
    { id: "reports", label: "Reports", show: isFinance },
    { id: "settings", label: "Settings", show: isOpsManager },
  ].filter((t) => t.show);

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border-b-4 border-amber-300 bg-emerald-500 px-6 py-5 text-white shadow-xs">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-amber-400 text-emerald-950 shadow-xs">
              <Bus size={30} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  Transport Management
                </h1>
                <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-950">
                  Fleet & Routes
                </span>
              </div>
              <p className="mt-1 text-sm font-medium text-white/85">
                Manage buses, drivers, conductors, routes, stops, daily pickup/drop tracking, fuel, maintenance, and transport expenses.
              </p>
            </div>
          </div>
          <div className="hidden items-center gap-2.5 sm:flex">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/25">
              <Route size={14} aria-hidden="true" /> {summary.activeRoutes ?? 0} Active Routes
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-950 px-3 py-1.5 text-xs font-bold text-white">
              <Users size={14} aria-hidden="true" /> {summary.totalTransportStudents ?? 0} Students
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-white p-2 shadow-2xs" role="tablist" aria-label="Transport sections">
        {allTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => { setTab(t.id); setError(""); setNotice(""); }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
              tab === t.id
                ? "bg-emerald-500 text-emerald-950 shadow-xs"
                : "text-emerald-950 hover:bg-amber-100 hover:text-emerald-950"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-xl border border-violet-300 bg-violet-100/12 p-3 text-sm font-semibold text-violet-900">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500 bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{notice}</p>}

      {/* DASHBOARD */}
      {tab === "dashboard" && (
        dashQuery.isPending ? <DataState kind="loading">Loading transport dashboard…</DataState> : (
          <div className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Total Vehicles", value: summary.totalVehicles ?? 0, bg: "bg-emerald-500 text-emerald-950" },
                { label: "Active Vehicles", value: summary.activeVehicles ?? 0, bg: "bg-amber-400 text-emerald-950" },
                { label: "Available / Assigned", value: `${summary.availableVehicles ?? 0} / ${summary.assignedVehicles ?? 0}`, bg: "bg-orange-950 text-orange-200" },
                { label: "Drivers / Conductors", value: `${summary.totalDrivers ?? 0} / ${summary.totalConductors ?? 0}`, bg: "bg-violet-100 text-emerald-950" },
                { label: "Active Routes", value: summary.activeRoutes ?? 0, bg: "bg-amber-400 text-emerald-950" },
                { label: "Transport Students", value: summary.totalTransportStudents ?? 0, bg: "bg-emerald-500 text-emerald-950" },
                { label: "Today Pickup / Drop", value: `${summary.todaysPickupCount ?? 0} / ${summary.todaysDropCount ?? 0}`, bg: "bg-violet-100 text-emerald-950" },
                { label: "Expiring / Maintenance", value: `${summary.expiringDocuments ?? 0} / ${summary.pendingMaintenance ?? 0}`, bg: "bg-orange-950 text-orange-200" },
                ...(summary.monthlyFeeCollection !== null ? [
                  { label: "Monthly Fee Collection", value: formatInr(summary.monthlyFeeCollection), bg: "bg-emerald-500 text-emerald-950" },
                  { label: "Monthly Transport Expenses", value: formatInr(summary.monthlyTransportExpenses), bg: "bg-violet-100 text-emerald-950" },
                  { label: "Monthly Fuel", value: formatInr(summary.monthlyFuel), bg: "bg-amber-400 text-emerald-950" },
                  { label: "Monthly Maintenance", value: formatInr(summary.monthlyMaintenance), bg: "bg-orange-950 text-orange-200" },
                ] : []),
              ].map((card) => (
                <div
                  key={card.label}
                  className={`rounded-2xl ${card.bg} p-4 shadow-xs transition-transform duration-150 hover:-translate-y-0.5`}
                >
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-85">{card.label}</p>
                  <p className="mt-1.5 text-2xl font-extrabold tabular-nums">{card.value}</p>
                </div>
              ))}
            </div>

            {dashQuery.data?.expiringVehicles?.length > 0 && (
              <Panel title="Document Expiry Alerts">
                <div className="divide-y divide-[#FEE2E2] p-4 text-sm">
                  {dashQuery.data.expiringVehicles.map((v) => (
                    <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FEF2F2]/70 px-3 py-2.5 my-1">
                      <span className="flex items-center gap-2 font-bold text-[#991B1B]"><AlertTriangle size={15} className="text-[#DC2626]" /> {v.vehicleNumber} ({v.registrationNumber})</span>
                      <span className="text-xs font-medium text-[#7F1D1D]">Ins: {v.insuranceExpiry || "—"} · Fit: {v.fitnessExpiry || "—"} · Permit: {v.permitExpiry || "—"} · PUC: {v.pollutionExpiry || "—"}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            )}

            <Panel title="Route-wise Student Distribution & Vehicle Capacity">
              <div className="space-y-3 p-4">
                {(dashQuery.data?.charts?.routeOccupancy ?? []).length === 0 ? (
                  <DataState>No routes configured yet.</DataState>
                ) : (
                  dashQuery.data.charts.routeOccupancy.map((r, idx) => {
                    const pct = r.capacity ? Math.min(100, Math.round((r.students / r.capacity) * 100)) : 0;
                    const barColors = ["bg-[#0B63B6]", "bg-[#7C3AED]", "bg-[#059669]", "bg-[#0891B2]", "bg-[#EA580C]"];
                    return (
                      <div key={r.routeId} className="space-y-1.5 rounded-xl border border-[#E6EEF6] bg-[#F8FBFF] p-3 text-xs">
                        <div className="flex justify-between font-bold text-[#0A3B6E]">
                          <span>{r.routeCode} · {r.name}</span>
                          <span className="tabular-nums text-[#0B63B6]">{r.students} / {r.capacity || "—"} students ({pct}%)</span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-[#DCE8F5]">
                          <div className={`h-full rounded-full transition-all ${barColors[idx % barColors.length]}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Panel>
          </div>
        )
      )}

      {/* VEHICLES */}
      {tab === "vehicles" && (
        <div className="space-y-4">
          {canEditMaster && (
            <Panel title={editVehicleId ? "Edit Vehicle" : "Add Vehicle"}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const payload = {
                    vehicleNumber: vehNum.trim(),
                    registrationNumber: vehReg.trim(),
                    vehicleType: vehType,
                    seatingCapacity: Number(vehCap || 40),
                    insuranceExpiry: vehInsExp || null,
                    fitnessExpiry: vehFitExp || null,
                  };
                  if (editVehicleId) {
                    runAction("veh", () => updateVehicle(token, editVehicleId, payload), "Vehicle updated.");
                    setEditVehicleId("");
                  } else {
                    runAction("veh", () => createVehicle(token, payload), "Vehicle added.");
                  }
                  setVehNum(""); setVehReg(""); setVehInsExp(""); setVehFitExp("");
                }}
                className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-7"
              >
                <input required placeholder="Bus # (e.g. BUS-01)" value={vehNum} onChange={(e) => setVehNum(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input required disabled={Boolean(editVehicleId)} placeholder="Reg No (e.g. RJ14PA1234)" value={vehReg} onChange={(e) => setVehReg(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm disabled:opacity-60" />
                <select value={vehType} onChange={(e) => setVehType(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  <option value="bus">Bus</option><option value="van">Van</option><option value="cab">Cab</option><option value="auto">Auto</option>
                </select>
                <input required type="number" min="1" placeholder="Capacity" value={vehCap} onChange={(e) => setVehCap(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input type="date" title="Insurance Expiry" value={vehInsExp} onChange={(e) => setVehInsExp(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-xs" />
                <input type="date" title="Fitness Expiry" value={vehFitExp} onChange={(e) => setVehFitExp(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-xs" />
                <div className="flex gap-1.5">
                  <Button type="submit" size="sm" disabled={busyId === "veh"}><Plus size={14} /> {editVehicleId ? "Save" : "Add"}</Button>
                  {editVehicleId && (
                    <Button type="button" size="sm" variant="outline" onClick={() => { setEditVehicleId(""); setVehNum(""); setVehReg(""); setVehCap("40"); setVehInsExp(""); setVehFitExp(""); }}>Cancel</Button>
                  )}
                </div>
              </form>
            </Panel>
          )}
          <Panel
            title="Vehicles"
            action={<Button type="button" size="sm" variant="outline" onClick={() => downloadCsv("transport-vehicles.csv", ["Vehicle #", "Reg No", "Type", "Capacity", "Driver", "Conductor", "Insurance Expiry", "Status"], vehicles.map((v) => [v.vehicleNumber, v.registrationNumber, v.vehicleType, v.seatingCapacity, v.assignedDriverName, v.assignedConductorName, v.insuranceExpiry, v.status]))}><Download size={13} /> Excel</Button>}
          >
            <WorkspaceTable caption="Vehicles" columns={[{ label: "Vehicle" }, { label: "Type / Cap" }, { label: "Driver / Conductor" }, { label: "Doc Expiry" }, { label: "Status" }, { label: "Action" }]} empty="No vehicles added yet.">
              {vehicles.map((v) => (
                <tr key={v.id}>
                  <td><div className="font-semibold">{v.vehicleNumber}</div><div className="text-xs text-muted-foreground">{v.registrationNumber}</div></td>
                  <td className="text-xs capitalize">{v.vehicleType} · {v.seatingCapacity} seats</td>
                  <td className="text-xs">{v.assignedDriverName || "—"} / {v.assignedConductorName || "—"}</td>
                  <td className="text-xs">Ins: {v.insuranceExpiry || "—"}<br />Fit: {v.fitnessExpiry || "—"}</td>
                  <td><StatusPill tone={statusTone(v.status)}>{v.status.replace("_", " ")}</StatusPill></td>
                  <td>
                    {canEditMaster && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          value={v.status}
                          onChange={(e) => runAction(v.id, () => updateVehicle(token, v.id, { status: e.target.value }), "Vehicle status updated.")}
                          className="h-8 rounded-md border bg-background px-1.5 text-xs"
                        >
                          {["available", "assigned", "active", "under_maintenance", "out_of_service", "inactive", "retired"].map((s) => (
                            <option key={s} value={s}>{s.replace("_", " ")}</option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          title="Edit vehicle"
                          onClick={() => {
                            setEditVehicleId(v.id);
                            setVehNum(v.vehicleNumber || "");
                            setVehReg(v.registrationNumber || "");
                            setVehType(v.vehicleType || "bus");
                            setVehCap(String(v.seatingCapacity || 40));
                            setVehInsExp(v.insuranceExpiry || "");
                            setVehFitExp(v.fitnessExpiry || "");
                          }}
                        >
                          <Pencil size={13} />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          title="Delete vehicle"
                          onClick={() => {
                            if (window.confirm(`Delete vehicle ${v.vehicleNumber}?`)) {
                              runAction(v.id, () => deleteVehicle(token, v.id), "Vehicle deleted.");
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* DRIVERS & CONDUCTORS */}
      {(tab === "drivers" || tab === "conductors") && (
        <div className="space-y-4">
          {canEditMaster && (
            <Panel title={`Link Existing Staff as ${tab === "drivers" ? "Driver" : "Conductor"}`} description="Reuses existing StaffIdentity — no duplicate employee records.">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction("staff", async () => {
                    const res = await linkTransportStaff(token, {
                      staffIdentityId: linkStaffId || schoolStaff[0]?.id,
                      roleType: tab === "drivers" ? "driver" : "conductor",
                      licenceNumber: linkLicNo.trim(),
                      licenceExpiry: linkLicExp || null,
                    });
                    if (linkVehId && res?.profile?.id) {
                      await assignTransportStaff(token, res.profile.id, linkVehId);
                    }
                  }, tab === "drivers" ? "Driver linked to transport." : "Conductor linked to transport.");
                  setLinkLicNo("");
                  setLinkVehId("");
                }}
                className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6"
              >
                <select required value={linkStaffId || schoolStaff[0]?.id || ""} onChange={(e) => setLinkStaffId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  {schoolStaff.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.employeeCode})</option>)}
                </select>
                <select value={tab === "drivers" ? "driver" : "conductor"} disabled className="h-9 rounded-md border bg-background px-2 text-sm">
                  <option value="driver">Driver</option><option value="conductor">Conductor</option>
                </select>
                <select value={linkVehId} onChange={(e) => setLinkVehId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  <option value="">Assign vehicle (optional)</option>
                  {vehicles.filter((v) => ["available", "assigned", "active"].includes(v.status)).map((v) => <option key={v.id} value={v.id}>{v.vehicleNumber}</option>)}
                </select>
                {tab === "drivers" && <input placeholder="Licence Number" value={linkLicNo} onChange={(e) => setLinkLicNo(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />}
                {tab === "drivers" && <input type="date" title="Licence Expiry" value={linkLicExp} onChange={(e) => setLinkLicExp(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-xs" />}
                <Button type="submit" size="sm">Link Staff</Button>
              </form>
            </Panel>
          )}
          <Panel title={tab === "drivers" ? "Drivers" : "Conductors"}>
            <WorkspaceTable caption="Transport staff" columns={[{ label: "Employee" }, { label: "Licence" }, { label: "Assigned Vehicle / Route" }, { label: "Status" }, { label: "Actions" }]} empty="No linked staff found.">
              {transportStaff.filter((p) => p.roleType === (tab === "drivers" ? "driver" : "conductor")).map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="font-semibold">{p.fullName}</div>
                    <div className="text-xs text-muted-foreground">{p.employeeCode} · {editStaffId === p.id ? (
                      <input value={editStaffMobile} onChange={(e) => setEditStaffMobile(e.target.value)} placeholder="Mobile" className="mt-1 h-7 w-28 rounded border bg-background px-1.5 text-xs" />
                    ) : (p.mobile || "—")}</div>
                  </td>
                  <td className="text-xs">
                    {editStaffId === p.id ? (
                      <div className="flex flex-col gap-1">
                        <input value={editStaffLic} onChange={(e) => setEditStaffLic(e.target.value)} placeholder="Licence No" className="h-7 w-28 rounded border bg-background px-1.5 text-xs" />
                        <input type="date" value={editStaffLicExp} onChange={(e) => setEditStaffLicExp(e.target.value)} className="h-7 w-28 rounded border bg-background px-1.5 text-xs" />
                      </div>
                    ) : (
                      <>{p.licenceNumber || "—"}<br />{p.licenceExpiry ? `Exp: ${p.licenceExpiry}` : ""}</>
                    )}
                  </td>
                  <td className="text-xs">{p.assignedVehicleNumber || "—"} · {p.assignedRouteName || "—"}</td>
                  <td><StatusPill tone={statusTone(p.availability)}>{p.availability}</StatusPill></td>
                  <td>
                    <div className="mb-1 flex flex-wrap items-center gap-1">
                      <StatusPill tone={p.accountActive ? "success" : "error"}>{p.accountActive ? "Portal Active" : "Portal Suspended"}</StatusPill>
                      {canApprove && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => runAction(`pa-${p.id}`, () => toggleTransportStaffPortalAccess(token, p.id, !p.accountActive), p.accountActive ? "Portal suspended." : "Portal activated.")}
                        >
                          {p.accountActive ? "Suspend" : "Activate"}
                        </Button>
                      )}
                    </div>
                    {canEditMaster && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {editStaffId === p.id ? (
                          <>
                            <select value={editStaffVehId} onChange={(e) => setEditStaffVehId(e.target.value)} className="h-8 rounded-md border bg-background px-1.5 text-xs">
                              <option value="">Keep / Select vehicle…</option>
                              {vehicles.filter((v) => ["available", "assigned", "active"].includes(v.status)).map((v) => <option key={v.id} value={v.id}>{v.vehicleNumber}</option>)}
                            </select>
                            <Button type="button" size="sm" onClick={() => {
                              runAction(p.id, async () => {
                                await updateTransportStaff(token, p.id, { mobile: editStaffMobile.trim(), licenceNumber: editStaffLic.trim(), licenceExpiry: editStaffLicExp || null });
                                if (editStaffVehId && editStaffVehId !== p.assignedVehicleId) {
                                  await assignTransportStaff(token, p.id, editStaffVehId);
                                }
                              }, "Staff updated.");
                              setEditStaffId("");
                            }}>Save</Button>
                            <Button type="button" size="sm" variant="outline" onClick={() => setEditStaffId("")}>Cancel</Button>
                          </>
                        ) : (
                          <Button type="button" size="sm" variant="outline" title="Edit" onClick={() => {
                            setEditStaffId(p.id);
                            setEditStaffVehId(p.assignedVehicleId || "");
                            setEditStaffMobile(p.mobile || "");
                            setEditStaffLic(p.licenceNumber || "");
                            setEditStaffLicExp(p.licenceExpiry || "");
                          }}><Pencil size={13} /></Button>
                        )}
                        <Button type="button" size="sm" variant="outline" title="Remove" onClick={() => {
                          if (window.confirm(`Remove ${p.fullName} from transport?`)) {
                            runAction(p.id, () => deleteTransportStaff(token, p.id), "Removed from transport.");
                          }
                        }}><Trash2 size={13} /></Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* ROUTES */}
      {tab === "routes" && (
        <div className="space-y-4">
          {canEditMaster && (
            <Panel title={editRouteId ? "Edit Route" : "Create Route"}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const payload = { routeCode: rtCode.trim(), name: rtName.trim(), vehicleId: rtVehId || null, driverId: rtDriverId || null, defaultMonthlyFee: Number(rtFee || 0) };
                  if (editRouteId) {
                    runAction("rt", () => updateRoute(token, editRouteId, payload), "Route updated.");
                    setEditRouteId("");
                  } else {
                    runAction("rt", () => createRoute(token, payload), "Route created.");
                  }
                  setRtCode(""); setRtName(""); setRtVehId(""); setRtDriverId("");
                }}
                className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6"
              >
                <input required placeholder="Code (R-01)" value={rtCode} onChange={(e) => setRtCode(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input required placeholder="Route Name" value={rtName} onChange={(e) => setRtName(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <select value={rtVehId} onChange={(e) => setRtVehId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  <option value="">No vehicle</option>
                  {vehicles.filter((v) => ["available", "assigned", "active"].includes(v.status)).map((v) => <option key={v.id} value={v.id}>{v.vehicleNumber}</option>)}
                </select>
                <select value={rtDriverId} onChange={(e) => setRtDriverId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  <option value="">No driver</option>
                  {transportStaff.filter((p) => p.roleType === "driver").map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
                </select>
                <input type="number" min="0" placeholder="Monthly fee" value={rtFee} onChange={(e) => setRtFee(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <div className="flex gap-1.5">
                  <Button type="submit" size="sm">{editRouteId ? "Save" : "Save Route"}</Button>
                  {editRouteId && <Button type="button" size="sm" variant="outline" onClick={() => { setEditRouteId(""); setRtCode(""); setRtName(""); setRtVehId(""); setRtDriverId(""); setRtFee("1000"); }}>Cancel</Button>}
                </div>
              </form>
            </Panel>
          )}
          <Panel title="Routes">
            <WorkspaceTable caption="Routes" columns={[{ label: "Code & Name" }, { label: "Vehicle" }, { label: "Driver / Conductor" }, { label: "Stops" }, { label: "Default Fee", numeric: true }, { label: "Status" }, { label: "Actions" }]} empty="No routes configured.">
              {routes.map((r) => (
                <tr key={r.id}>
                  <td><div className="font-semibold">{r.routeCode} · {r.name}</div></td>
                  <td className="text-xs">{r.vehicleNumber || "—"}</td>
                  <td className="text-xs">{r.driverName || "—"} / {r.conductorName || "—"}</td>
                  <td className="text-xs">{r.stops?.length ?? 0} stops</td>
                  <td className="text-right tabular-nums">{formatInr(r.defaultMonthlyFee)}</td>
                  <td><StatusPill tone={statusTone(r.status)}>{r.status}</StatusPill></td>
                  <td>
                    {canEditMaster && (
                      <div className="flex gap-1.5">
                        <Button type="button" size="sm" variant="outline" title="Edit route" onClick={() => {
                          setEditRouteId(r.id);
                          setRtCode(r.routeCode || "");
                          setRtName(r.name || "");
                          setRtVehId(r.vehicleId || "");
                          setRtDriverId(r.driverId || "");
                          setRtFee(String(r.defaultMonthlyFee ?? 0));
                        }}><Pencil size={13} /></Button>
                        <Button type="button" size="sm" variant="outline" title="Delete route" onClick={() => {
                          if (window.confirm(`Delete route ${r.routeCode} (${r.name})?`)) {
                            runAction(r.id, () => deleteRoute(token, r.id), "Route deleted.");
                          }
                        }}><Trash2 size={13} /></Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* STOPS */}
      {tab === "stops" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
            <label className="text-sm font-semibold">Route:</label>
            <select value={stopRouteId || routes[0]?.id || ""} onChange={(e) => { setStopRouteId(e.target.value); setEditStopId(""); }} className="h-9 rounded-md border bg-background px-2 text-sm">
              {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>)}
            </select>
          </div>
          {canEditMaster && activeStopRoute && (
            <Panel title={`${editStopId ? "Edit Stop on" : "Add Stop to"} ${activeStopRoute.name}`}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const payload = { name: stopName.trim(), pickupTime: stopPickup, dropTime: stopDrop, monthlyFee: Number(stopFee || 0) };
                  if (editStopId) {
                    runAction("stop", () => updateRouteStop(token, activeStopRoute.id, editStopId, payload), "Stop updated.");
                    setEditStopId("");
                  } else {
                    runAction("stop", () => addRouteStop(token, activeStopRoute.id, payload), "Stop added.");
                  }
                  setStopName("");
                }}
                className="grid gap-3 p-4 sm:grid-cols-5"
              >
                <input required placeholder="Stop Name" value={stopName} onChange={(e) => setStopName(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input type="time" value={stopPickup} onChange={(e) => setStopPickup(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input type="time" value={stopDrop} onChange={(e) => setStopDrop(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input type="number" min="0" placeholder="Monthly Fee" value={stopFee} onChange={(e) => setStopFee(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <div className="flex gap-1.5">
                  <Button type="submit" size="sm">{editStopId ? "Save" : "Add Stop"}</Button>
                  {editStopId && <Button type="button" size="sm" variant="outline" onClick={() => { setEditStopId(""); setStopName(""); }}>Cancel</Button>}
                </div>
              </form>
            </Panel>
          )}
          <Panel title="Route Stops">
            <WorkspaceTable caption="Route stops" columns={[{ label: "Seq" }, { label: "Stop Name" }, { label: "Pickup / Drop" }, { label: "Fee", numeric: true }, { label: "Action" }]} empty="No stops added yet.">
              {(activeStopRoute?.stops ?? []).map((s) => (
                <tr key={s.id}>
                  <td className="tabular-nums">{s.sequence}</td>
                  <td className="font-semibold">{s.name}</td>
                  <td className="text-xs tabular-nums">{s.pickupTime || "—"} / {s.dropTime || "—"}</td>
                  <td className="text-right tabular-nums">{formatInr(s.monthlyFee)}</td>
                  <td>
                    {canEditMaster && (
                      <div className="flex gap-1.5">
                        <Button type="button" size="sm" variant="outline" title="Edit stop" onClick={() => {
                          setEditStopId(s.id);
                          setStopName(s.name || "");
                          setStopPickup(s.pickupTime || "07:30");
                          setStopDrop(s.dropTime || "14:30");
                          setStopFee(String(s.monthlyFee ?? 0));
                        }}><Pencil size={13} /></Button>
                        <Button type="button" size="sm" variant="outline" title="Delete stop" onClick={() => {
                          if (window.confirm(`Delete stop ${s.name}?`)) {
                            runAction(s.id, () => deleteRouteStop(token, activeStopRoute.id, s.id), "Stop removed.");
                          }
                        }}><Trash2 size={13} /></Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* STUDENT ALLOCATION */}
      {tab === "allocations" && (
        <div className="space-y-4">
          {isOpsManager && (
            <Panel
              title="Bulk / Class-wise Student Allocation"
              description="Filter students by class and section, check one, multiple, or an entire class, then allocate them together to a route and stop."
            >
              <div className="space-y-3 p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <select
                    value={allocRouteId || routes[0]?.id || ""}
                    onChange={(e) => { setAllocRouteId(e.target.value); setAllocStopId(""); }}
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                  >
                    {routes.length === 0 && <option value="">No routes available</option>}
                    {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>)}
                  </select>
                  <select
                    value={allocStopId || activeAllocRoute?.stops?.[0]?.id || ""}
                    onChange={(e) => setAllocStopId(e.target.value)}
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                  >
                    {(!activeAllocRoute?.stops || activeAllocRoute.stops.length === 0) && <option value="">No stops on route</option>}
                    {(activeAllocRoute?.stops ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({formatInr(s.monthlyFee)})</option>)}
                  </select>
                  <div className="flex items-center rounded-md border bg-muted/40 px-3 text-xs text-muted-foreground">
                    {selectedRouteSeatInfo ? (
                      selectedRouteSeatInfo.cap > 0
                        ? `Seats: ${selectedRouteSeatInfo.used}/${selectedRouteSeatInfo.cap} used · ${selectedRouteSeatInfo.remaining} left`
                        : `${selectedRouteSeatInfo.used} students on this route`
                    ) : "Select a route"}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === "alloc-bulk" || !selectedStudentIds.length || !activeAllocRoute?.stops?.length}
                    onClick={() => {
                      const targetRouteId = allocRouteId || routes[0]?.id;
                      const targetStopId = allocStopId || activeAllocRoute?.stops?.[0]?.id;
                      runAction(
                        "alloc-bulk",
                        async () => {
                          const res = await createBulkAllocations(token, {
                            studentIds: selectedStudentIds,
                            routeId: targetRouteId,
                            stopId: targetStopId,
                          });
                          setSelectedStudentIds([]);
                          const skipNote = res.skippedCount > 0 ? ` (${res.skippedCount} skipped: already allocated or bus full)` : "";
                          setNotice(`${res.createdCount} student(s) allocated${skipNote}.`);
                        },
                      );
                    }}
                  >
                    Allocate Selected ({selectedStudentIds.length})
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                  <select
                    value={allocPickClass}
                    onChange={(e) => { setAllocPickClass(e.target.value); setAllocPickSection(""); }}
                    className="h-8 rounded-md border bg-background px-2 text-xs"
                  >
                    <option value="">All classes</option>
                    {schoolClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <select
                    value={allocPickSection}
                    onChange={(e) => setAllocPickSection(e.target.value)}
                    className="h-8 rounded-md border bg-background px-2 text-xs"
                  >
                    <option value="">All sections</option>
                    {pickSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <input
                    placeholder="Search student name or adm no…"
                    value={allocPickSearch}
                    onChange={(e) => setAllocPickSearch(e.target.value)}
                    className="h-8 min-w-[200px] flex-1 rounded-md border bg-background px-2.5 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const unallocatedIds = pickableStudents
                        .filter((st) => !allocatedStudentIdSet.has(st.id))
                        .map((st) => st.id);
                      setSelectedStudentIds(unallocatedIds);
                    }}
                  >
                    Select All Unallocated ({pickableStudents.filter((st) => !allocatedStudentIdSet.has(st.id)).length})
                  </Button>
                  {selectedStudentIds.length > 0 && (
                    <Button type="button" size="sm" variant="outline" onClick={() => setSelectedStudentIds([])}>Clear</Button>
                  )}
                </div>

                <div className="max-h-60 overflow-y-auto rounded-lg border">
                  {pickableStudents.length === 0 ? (
                    <p className="p-4 text-center text-xs text-muted-foreground">No students match the selected class/section/search.</p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-muted/80 text-[11px] uppercase text-muted-foreground">
                        <tr>
                          <th className="w-10 px-3 py-2">Pick</th>
                          <th className="px-3 py-2">Student</th>
                          <th className="px-3 py-2">Class / Section</th>
                          <th className="px-3 py-2">Transport Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {pickableStudents.map((st) => {
                          const already = allocatedStudentIdSet.has(st.id);
                          const checked = selectedStudentIds.includes(st.id);
                          return (
                            <tr key={st.id} className={already ? "opacity-60" : "hover:bg-muted/40"}>
                              <td className="px-3 py-2">
                                <input
                                  type="checkbox"
                                  disabled={already}
                                  checked={checked}
                                  onChange={(e) => {
                                    setSelectedStudentIds((prev) =>
                                      e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id),
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-3 py-2">
                                <div className="font-semibold">{st.fullName}</div>
                                <div className="text-[11px] text-muted-foreground">{st.admissionNumber}</div>
                              </td>
                              <td className="px-3 py-2">{[st.className || "—", st.sectionName].filter(Boolean).join(" / ")}</td>
                              <td className="px-3 py-2">
                                {already ? <StatusPill tone="success">Allocated</StatusPill> : <StatusPill tone="warning">Not allocated</StatusPill>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </Panel>
          )}

          <Panel
            title={`Student Allocations (${filteredAllocations.length})`}
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={allocViewMode === "class" ? "default" : "outline"}
                  onClick={() => setAllocViewMode("class")}
                >
                  Class-wise
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={allocViewMode === "table" ? "default" : "outline"}
                  onClick={() => setAllocViewMode("table")}
                >
                  List
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => downloadCsv(
                    "transport-allocations.csv",
                    ["Class", "Section", "Student", "Adm No", "Route", "Stop", "Monthly Fee", "Status"],
                    filteredAllocations.map((a) => [a.className || "", a.sectionName || "", a.studentName, a.admissionNumber, a.routeName, a.stopName, a.monthlyFee, a.status]),
                  )}
                >
                  <Download size={13} /> Excel
                </Button>
              </div>
            }
          >
            <div className="flex flex-wrap gap-2 border-b p-3">
              <select
                value={allocListClass}
                onChange={(e) => { setAllocListClass(e.target.value); setAllocListSection(""); }}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="">All classes</option>
                {schoolClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select
                value={allocListSection}
                onChange={(e) => setAllocListSection(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="">All sections</option>
                {listSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={allocListRoute} onChange={(e) => setAllocListRoute(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-xs">
                <option value="">All routes</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>)}
              </select>
              <select value={allocListStatus} onChange={(e) => setAllocListStatus(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-xs">
                <option value="">All status</option>
                {["active", "pending", "approved", "cancelled"].map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
              <input
                placeholder="Search student, adm no, route…"
                value={allocListSearch}
                onChange={(e) => setAllocListSearch(e.target.value)}
                className="h-8 min-w-[180px] flex-1 rounded-md border bg-background px-2.5 text-xs"
              />
            </div>

            {allocViewMode === "class" ? (
              classWiseAllocationGroups.length === 0 ? (
                <div className="p-4"><DataState>No transport allocations match these filters.</DataState></div>
              ) : (
                <div className="divide-y">
                  {classWiseAllocationGroups.map(([label, rows]) => (
                    <div key={label} className="p-4">
                      <div className="mb-2 flex items-center justify-between">
                        <h4 className="text-sm font-semibold">{label}</h4>
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{rows.length} student(s)</span>
                      </div>
                      <WorkspaceTable
                        caption={label}
                        columns={[{ label: "Student" }, { label: "Route & Stop" }, { label: "Fee", numeric: true }, { label: "Status" }, { label: "Actions" }]}
                        empty="No students."
                      >
                        {rows.map((a) => (
                          <tr key={a.id}>
                            <td><div className="font-semibold">{a.studentName}</div><div className="text-xs text-muted-foreground">{a.admissionNumber}</div></td>
                            <td className="text-xs">
                              {editAllocId === a.id ? (
                                <div className="flex flex-wrap gap-1">
                                  <select value={editAllocRouteId} onChange={(e) => { setEditAllocRouteId(e.target.value); setEditAllocStopId(""); }} className="h-7 rounded border bg-background px-1.5 text-xs">
                                    {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>)}
                                  </select>
                                  <select value={editAllocStopId || (routes.find((r) => r.id === editAllocRouteId)?.stops?.[0]?.id ?? "")} onChange={(e) => setEditAllocStopId(e.target.value)} className="h-7 rounded border bg-background px-1.5 text-xs">
                                    {(routes.find((r) => r.id === editAllocRouteId)?.stops ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                  </select>
                                </div>
                              ) : (
                                `${a.routeName} · ${a.stopName}`
                              )}
                            </td>
                            <td className="text-right tabular-nums">
                              {editAllocId === a.id ? (
                                <input type="number" min="0" value={editAllocFee} onChange={(e) => setEditAllocFee(e.target.value)} className="h-7 w-20 rounded border bg-background px-1.5 text-right text-xs" />
                              ) : (
                                formatInr(a.monthlyFee)
                              )}
                            </td>
                            <td><StatusPill tone={statusTone(a.status)}>{a.status}</StatusPill></td>
                            <td className="space-x-1">
                              {canApprove && a.status === "pending" && <Button type="button" size="sm" onClick={() => runAction(a.id, () => updateAllocationStatus(token, a.id, "approve"), "Allocation approved.")}>Approve</Button>}
                              {canApprove && ["active", "approved"].includes(a.status) && <Button type="button" size="sm" variant="outline" onClick={() => runAction(a.id, () => updateAllocationStatus(token, a.id, "cancel"), "Allocation cancelled.")}>Cancel</Button>}
                              {canEditMaster && (editAllocId === a.id ? (
                                <>
                                  <Button type="button" size="sm" onClick={() => {
                                    const stopId = editAllocStopId || routes.find((r) => r.id === editAllocRouteId)?.stops?.[0]?.id;
                                    runAction(a.id, () => updateAllocation(token, a.id, { routeId: editAllocRouteId, stopId, monthlyFee: Number(editAllocFee || 0) }), "Allocation updated.");
                                    setEditAllocId("");
                                  }}>Save</Button>
                                  <Button type="button" size="sm" variant="outline" onClick={() => setEditAllocId("")}>Close</Button>
                                </>
                              ) : (
                                <>
                                  <Button type="button" size="sm" variant="outline" title="Edit allocation" onClick={() => {
                                    setEditAllocId(a.id);
                                    setEditAllocRouteId(a.routeId || "");
                                    setEditAllocStopId(a.stopId || "");
                                    setEditAllocFee(String(a.monthlyFee ?? 0));
                                  }}><Pencil size={13} /></Button>
                                  <Button type="button" size="sm" variant="outline" title="Delete allocation" onClick={() => {
                                    if (window.confirm(`Delete transport allocation for ${a.studentName}?`)) {
                                      runAction(a.id, () => deleteAllocation(token, a.id), "Allocation deleted.");
                                    }
                                  }}><Trash2 size={13} /></Button>
                                </>
                              ))}
                            </td>
                          </tr>
                        ))}
                      </WorkspaceTable>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <WorkspaceTable
                caption="Allocations"
                columns={[{ label: "Student" }, { label: "Class / Section" }, { label: "Route & Stop" }, { label: "Fee", numeric: true }, { label: "Status" }, { label: "Actions" }]}
                empty="No transport allocations found."
              >
                {filteredAllocations.map((a) => (
                  <tr key={a.id}>
                    <td><div className="font-semibold">{a.studentName}</div><div className="text-xs text-muted-foreground">{a.admissionNumber}</div></td>
                    <td className="text-xs">{[a.className || "—", a.sectionName].filter(Boolean).join(" / ")}</td>
                    <td className="text-xs">
                      {editAllocId === a.id ? (
                        <div className="flex flex-wrap gap-1">
                          <select value={editAllocRouteId} onChange={(e) => { setEditAllocRouteId(e.target.value); setEditAllocStopId(""); }} className="h-7 rounded border bg-background px-1.5 text-xs">
                            {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>)}
                          </select>
                          <select value={editAllocStopId || (routes.find((r) => r.id === editAllocRouteId)?.stops?.[0]?.id ?? "")} onChange={(e) => setEditAllocStopId(e.target.value)} className="h-7 rounded border bg-background px-1.5 text-xs">
                            {(routes.find((r) => r.id === editAllocRouteId)?.stops ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                      ) : (
                        `${a.routeName} · ${a.stopName}`
                      )}
                    </td>
                    <td className="text-right tabular-nums">
                      {editAllocId === a.id ? (
                        <input type="number" min="0" value={editAllocFee} onChange={(e) => setEditAllocFee(e.target.value)} className="h-7 w-20 rounded border bg-background px-1.5 text-right text-xs" />
                      ) : (
                        formatInr(a.monthlyFee)
                      )}
                    </td>
                    <td><StatusPill tone={statusTone(a.status)}>{a.status}</StatusPill></td>
                    <td className="space-x-1">
                      {canApprove && a.status === "pending" && <Button type="button" size="sm" onClick={() => runAction(a.id, () => updateAllocationStatus(token, a.id, "approve"), "Allocation approved.")}>Approve</Button>}
                      {canApprove && ["active", "approved"].includes(a.status) && <Button type="button" size="sm" variant="outline" onClick={() => runAction(a.id, () => updateAllocationStatus(token, a.id, "cancel"), "Allocation cancelled.")}>Cancel</Button>}
                      {canEditMaster && (editAllocId === a.id ? (
                        <>
                          <Button type="button" size="sm" onClick={() => {
                            const stopId = editAllocStopId || routes.find((r) => r.id === editAllocRouteId)?.stops?.[0]?.id;
                            runAction(a.id, () => updateAllocation(token, a.id, { routeId: editAllocRouteId, stopId, monthlyFee: Number(editAllocFee || 0) }), "Allocation updated.");
                            setEditAllocId("");
                          }}>Save</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setEditAllocId("")}>Close</Button>
                        </>
                      ) : (
                        <>
                          <Button type="button" size="sm" variant="outline" title="Edit allocation" onClick={() => {
                            setEditAllocId(a.id);
                            setEditAllocRouteId(a.routeId || "");
                            setEditAllocStopId(a.stopId || "");
                            setEditAllocFee(String(a.monthlyFee ?? 0));
                          }}><Pencil size={13} /></Button>
                          <Button type="button" size="sm" variant="outline" title="Delete allocation" onClick={() => {
                            if (window.confirm(`Delete transport allocation for ${a.studentName}?`)) {
                              runAction(a.id, () => deleteAllocation(token, a.id), "Allocation deleted.");
                            }
                          }}><Trash2 size={13} /></Button>
                        </>
                      ))}
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            )}
          </Panel>
        </div>
      )}

      {/* ATTENDANCE */}
      {tab === "attendance" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
            <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
            <select value={attRouteId} onChange={(e) => setAttRouteId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
              <option value="">All Routes</option>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>)}
            </select>
            <Button type="button" size="sm" variant="outline" onClick={() => attQuery.refetch()}>Refresh</Button>
            <div className="ml-auto flex flex-wrap gap-2 text-xs font-semibold">
              <StatusPill tone="success">Boarded: {(attQuery.data?.attendance ?? []).filter((r) => r.pickupStatus === "boarded").length}</StatusPill>
              <StatusPill tone="success">Dropped: {(attQuery.data?.attendance ?? []).filter((r) => ["dropped", "parent_handover", "authorized_pickup"].includes(r.dropStatus)).length}</StatusPill>
              <StatusPill tone="error">Absent / Missed: {(attQuery.data?.attendance ?? []).filter((r) => ["absent", "missed_pickup"].includes(r.pickupStatus)).length}</StatusPill>
            </div>
          </div>
          {(isTM || isDriverOrConductor) && (
            <Panel title="Quick Mark Pickup / Drop">
              <WorkspaceTable caption="Mark attendance" columns={[{ label: "Student" }, { label: "Route & Stop" }, { label: "Pickup" }, { label: "Drop" }]} empty="No allocated students.">
                {allocations.filter((a) => (!attRouteId || a.routeId === attRouteId) && ["active", "approved"].includes(a.status)).map((a) => (
                  <tr key={a.id}>
                    <td className="font-semibold">{a.studentName}</td>
                    <td className="text-xs">{a.routeName} · {a.stopName}</td>
                    <td className="flex gap-1">
                      <Button type="button" size="sm" onClick={() => runAction(`p-${a.id}`, () => markTransportAttendance(token, "pickup", { studentId: a.studentId, routeId: a.routeId, date: attDate, status: "boarded" }), "Marked boarded.")}>Boarded</Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => runAction(`pa-${a.id}`, () => markTransportAttendance(token, "pickup", { studentId: a.studentId, routeId: a.routeId, date: attDate, status: "absent" }), "Marked absent.")}>Absent</Button>
                    </td>
                    <td>
                      <Button type="button" size="sm" onClick={() => runAction(`d-${a.id}`, () => markTransportAttendance(token, "drop", { studentId: a.studentId, routeId: a.routeId, date: attDate, status: "dropped" }), "Marked dropped.")}>Dropped</Button>
                    </td>
                  </tr>
                ))}
              </WorkspaceTable>
            </Panel>
          )}
          <Panel title="Recorded Transport Attendance">
            <WorkspaceTable caption="Attendance log" columns={[{ label: "Date" }, { label: "Student" }, { label: "Route" }, { label: "Pickup" }, { label: "Drop" }]} empty="No attendance recorded for this date.">
              {(attQuery.data?.attendance ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="text-xs tabular-nums">{row.attendanceDate}</td>
                  <td className="font-semibold">{row.studentName}</td>
                  <td className="text-xs">{row.routeName}</td>
                  <td><StatusPill tone={statusTone(row.pickupStatus)}>{row.pickupStatus} {row.pickupTime}</StatusPill></td>
                  <td><StatusPill tone={statusTone(row.dropStatus)}>{row.dropStatus} {row.dropTime}</StatusPill></td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* PICKUP & DROP TRACKING */}
      {tab === "tracking" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-warm p-3 text-xs text-muted-foreground">
            <strong>GPS Live Tracking:</strong> Not configured. Showing real recorded pickup/drop route events only.
          </div>
          {(canEditMaster || isDriverOrConductor) && (
            <Panel title="Post Route Event">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction("trk", () => recordTrackingEvent(token, { routeId: trackRouteId || routes[0]?.id, eventState: trackState, stopName: trackStop.trim() }), "Event recorded.");
                  setTrackStop("");
                }}
                className="grid gap-3 p-4 sm:grid-cols-4"
              >
                <select value={trackRouteId || routes[0]?.id || ""} onChange={(e) => setTrackRouteId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>)}
                </select>
                <select value={trackState} onChange={(e) => setTrackState(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  {["waiting_at_stop", "boarded", "on_route", "arrived_at_school", "returning", "dropped", "exception"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
                </select>
                <input placeholder="Stop name (optional)" value={trackStop} onChange={(e) => setTrackStop(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <Button type="submit" size="sm">Log Event</Button>
              </form>
            </Panel>
          )}
          <Panel title="Route Timeline">
            <WorkspaceTable caption="Route events" columns={[{ label: "Date" }, { label: "Event" }, { label: "Stop" }, { label: "By" }]} empty="No events logged yet.">
              {(trackQuery.data?.events ?? []).map((ev) => (
                <tr key={ev.id}>
                  <td className="text-xs tabular-nums">{ev.serviceDate}</td>
                  <td><StatusPill tone={statusTone(ev.eventState)}>{ev.eventState.replace(/_/g, " ")}</StatusPill></td>
                  <td className="text-xs">{ev.stopName || "—"}</td>
                  <td className="text-xs">{ev.recordedByName}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* FUEL */}
      {tab === "fuel" && (
        <div className="space-y-4">
          <Panel title={editFuelId ? "Edit Fuel Entry" : "Record Fuel Entry"} description="Optionally links once to Expenses & Ledger (Pending Approval).">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (editFuelId) {
                  runAction("fuel", () => updateFuelLog(token, editFuelId, { litres: Number(fuelLitres), ratePerLitre: Number(fuelRate), odometerKm: Number(fuelOdo || 0), fuelStation: fuelStation.trim() }), "Fuel log updated.");
                  setEditFuelId("");
                } else {
                  runAction("fuel", () => createFuelLog(token, { vehicleId: fuelVehId || vehicles[0]?.id, litres: Number(fuelLitres), ratePerLitre: Number(fuelRate), odometerKm: Number(fuelOdo || 0), fuelStation: fuelStation.trim(), recordAsExpense: fuelRecordExp }), "Fuel log saved.");
                }
                setFuelLitres(""); setFuelRate(""); setFuelOdo(""); setFuelStation("");
              }}
              className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6"
            >
              <select disabled={Boolean(editFuelId)} value={fuelVehId || vehicles[0]?.id || ""} onChange={(e) => setFuelVehId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm disabled:opacity-60">
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicleNumber}</option>)}
              </select>
              <input required type="number" min="0.01" step="0.01" placeholder="Litres" value={fuelLitres} onChange={(e) => setFuelLitres(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <input required type="number" min="0" step="0.01" placeholder="Rate/L" value={fuelRate} onChange={(e) => setFuelRate(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <input type="number" min="0" placeholder="Odometer km" value={fuelOdo} onChange={(e) => setFuelOdo(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <input placeholder="Fuel Station" value={fuelStation} onChange={(e) => setFuelStation(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <div className="flex items-center gap-2">
                {!editFuelId && <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={fuelRecordExp} onChange={(e) => setFuelRecordExp(e.target.checked)} /> Expense</label>}
                <Button type="submit" size="sm">{editFuelId ? "Save" : "Save"}</Button>
                {editFuelId && <Button type="button" size="sm" variant="outline" onClick={() => { setEditFuelId(""); setFuelLitres(""); setFuelRate(""); setFuelOdo(""); setFuelStation(""); }}>Cancel</Button>}
              </div>
            </form>
          </Panel>
          <Panel title="Fuel Logs">
            <WorkspaceTable caption="Fuel logs" columns={[{ label: "Date" }, { label: "Vehicle" }, { label: "Litres" }, { label: "Total", numeric: true }, { label: "Mileage" }, { label: "Expense Link" }, { label: "Actions" }]} empty="No fuel logs.">
              {(fuelQuery.data?.fuelLogs ?? []).map((f) => (
                <tr key={f.id}>
                  <td className="text-xs tabular-nums">{f.fuelDate}</td>
                  <td className="font-semibold">{f.vehicleNumber}</td>
                  <td className="text-xs tabular-nums">{f.litres} L</td>
                  <td className="text-right font-bold tabular-nums">{formatInr(f.totalAmount)}</td>
                  <td className="text-xs">{f.odometerRegressionWarning ? "⚠️ Odometer check" : f.mileageKmPerLitre ? `${f.mileageKmPerLitre} km/L` : "—"}</td>
                  <td className="text-xs">{f.linkedExpenseId ? `Expense #${f.linkedExpenseId}` : "—"}</td>
                  <td>
                    {canEditMaster && (
                      <div className="flex gap-1.5">
                        <Button type="button" size="sm" variant="outline" title="Edit fuel log" onClick={() => {
                          setEditFuelId(f.id);
                          setFuelVehId(f.vehicleId || "");
                          setFuelLitres(String(f.litres ?? ""));
                          setFuelRate(String(f.ratePerLitre ?? ""));
                          setFuelOdo(String(f.odometerKm ?? ""));
                          setFuelStation(f.fuelStation || "");
                        }}><Pencil size={13} /></Button>
                        <Button type="button" size="sm" variant="outline" title="Delete fuel log" onClick={() => {
                          if (window.confirm(`Delete fuel entry for ${f.vehicleNumber} (${f.fuelDate})?`)) {
                            runAction(f.id, () => deleteFuelLog(token, f.id), "Fuel log deleted.");
                          }
                        }}><Trash2 size={13} /></Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* MAINTENANCE */}
      {tab === "maintenance" && (
        <div className="space-y-4">
          <Panel title={editMaintId ? "Edit Vehicle Maintenance" : "Report Vehicle Maintenance"}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (editMaintId) {
                  runAction("maint", () => updateTransportMaintenance(token, editMaintId, { issueCategory: maintCat, description: maintDesc.trim(), estimatedCost: Number(maintCost || 0), safetyCritical: maintSafety }), "Maintenance updated.");
                  setEditMaintId("");
                } else {
                  runAction("maint", () => createTransportMaintenance(token, { vehicleId: maintVehId || vehicles[0]?.id, issueCategory: maintCat, description: maintDesc.trim(), estimatedCost: Number(maintCost || 0), safetyCritical: maintSafety }), "Maintenance reported.");
                }
                setMaintDesc(""); setMaintCost("");
              }}
              className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5"
            >
              <select disabled={Boolean(editMaintId)} value={maintVehId || vehicles[0]?.id || ""} onChange={(e) => setMaintVehId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm disabled:opacity-60">
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicleNumber}</option>)}
              </select>
              <select value={maintCat} onChange={(e) => setMaintCat(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                {["routine_service", "engine", "tyre", "brake", "battery", "electrical", "ac", "body", "other"].map((c) => <option key={c} value={c}>{c.replace("_", " ")}</option>)}
              </select>
              <input required placeholder="Description" value={maintDesc} onChange={(e) => setMaintDesc(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <input type="number" min="0" placeholder="Est. cost" value={maintCost} onChange={(e) => setMaintCost(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={maintSafety} onChange={(e) => setMaintSafety(e.target.checked)} /> Safety</label>
                <Button type="submit" size="sm"><Wrench size={13} /> Save</Button>
                {editMaintId && <Button type="button" size="sm" variant="outline" onClick={() => { setEditMaintId(""); setMaintDesc(""); setMaintCost(""); }}>Cancel</Button>}
              </div>
            </form>
          </Panel>
          <Panel title="Maintenance History">
            <WorkspaceTable caption="Maintenance" columns={[{ label: "Date" }, { label: "Vehicle" }, { label: "Issue" }, { label: "Cost", numeric: true }, { label: "Status" }, { label: "Action" }]} empty="No maintenance records.">
              {(maintQuery.data?.maintenance ?? []).map((m) => (
                <tr key={m.id}>
                  <td className="text-xs tabular-nums">{m.reportedDate}</td>
                  <td className="font-semibold">{m.vehicleNumber}</td>
                  <td className="text-xs">{m.issueCategory} · {m.description}</td>
                  <td className="text-right tabular-nums">{formatInr(m.actualCost || m.estimatedCost)}</td>
                  <td><StatusPill tone={statusTone(m.status)}>{m.status}</StatusPill></td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {isOpsManager && m.status !== "completed" && <Button type="button" size="sm" onClick={() => runAction(m.id, () => completeTransportMaintenance(token, m.id, { actualCost: m.estimatedCost, recordAsExpense: m.estimatedCost > 0 }), "Maintenance completed.")}>Complete</Button>}
                      {canEditMaster && (
                        <>
                          <Button type="button" size="sm" variant="outline" title="Edit maintenance" onClick={() => {
                            setEditMaintId(m.id);
                            setMaintVehId(m.vehicleId || "");
                            setMaintCat(m.issueCategory || "routine_service");
                            setMaintDesc(m.description || "");
                            setMaintCost(String(m.estimatedCost ?? 0));
                            setMaintSafety(Boolean(m.safetyCritical));
                          }}><Pencil size={13} /></Button>
                          <Button type="button" size="sm" variant="outline" title="Delete maintenance" onClick={() => {
                            if (window.confirm(`Delete maintenance record for ${m.vehicleNumber}?`)) {
                              runAction(m.id, () => deleteTransportMaintenance(token, m.id), "Maintenance deleted.");
                            }
                          }}><Trash2 size={13} /></Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* TRANSPORT EXPENSES */}
      {tab === "expenses" && (
        <Panel title="Linked Transport Expenses (from Expenses & Ledger)" description="Reuses SchoolExpense — approvals and payments are managed in Finance → Expenses.">
          <WorkspaceTable caption="Transport expenses" columns={[{ label: "Date" }, { label: "Title" }, { label: "Category" }, { label: "Amount", numeric: true }, { label: "Status" }]} empty="No transport expenses recorded.">
            {(expQuery.data?.expenses ?? []).map((e) => (
              <tr key={e.id}>
                <td className="text-xs tabular-nums">{e.expenseDate}</td>
                <td className="font-semibold">{e.title}</td>
                <td className="text-xs">{e.categoryName}</td>
                <td className="text-right font-bold tabular-nums">{formatInr(e.finalAmount || e.amount)}</td>
                <td><StatusPill tone={statusTone(e.status)}>{e.status}</StatusPill></td>
              </tr>
            ))}
          </WorkspaceTable>
        </Panel>
      )}

      {/* REQUESTS */}
      {tab === "requests" && (
        <div className="space-y-4">
          <Panel title="Submit Transport Request">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction("req", () => createTransportRequest(token, { studentId: reqStudentId || students[0]?.id, requestType: reqType, requestedRouteId: reqRouteId || null, reason: reqReason.trim() }), "Transport request submitted.");
                setReqReason("");
              }}
              className="grid gap-3 p-4 sm:grid-cols-4"
            >
              <select required value={reqStudentId || students[0]?.id || ""} onChange={(e) => setReqStudentId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>)}
              </select>
              <select value={reqType} onChange={(e) => setReqType(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="new_allocation">New Allocation</option><option value="route_change">Route Change</option><option value="stop_change">Stop Change</option><option value="cancellation">Cancellation</option>
              </select>
              <select value={reqRouteId} onChange={(e) => setReqRouteId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="">Any Route</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>)}
              </select>
              <div className="flex gap-2">
                <input placeholder="Reason" value={reqReason} onChange={(e) => setReqReason(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
                <Button type="submit" size="sm">Submit</Button>
              </div>
            </form>
          </Panel>
          <Panel title="Transport Requests">
            <WorkspaceTable caption="Transport requests" columns={[{ label: "Student" }, { label: "Type" }, { label: "Route" }, { label: "Status" }, { label: "Action" }]} empty="No requests.">
              {(reqQuery.data?.requests ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.studentName}</td>
                  <td className="text-xs">{r.requestType}</td>
                  <td className="text-xs">{r.requestedRouteName || "—"}</td>
                  <td><StatusPill tone={statusTone(r.status)}>{r.status}</StatusPill></td>
                  <td className="flex gap-1">
                    {canApprove && r.status === "submitted" && (
                      <>
                        <Button type="button" size="sm" onClick={() => runAction(r.id, () => reviewTransportRequest(token, r.id, "approve"), "Approved.")}>Approve</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => runAction(r.id, () => reviewTransportRequest(token, r.id, "reject"), "Rejected.")}>Reject</Button>
                      </>
                    )}
                    {(canEditMaster || isParent) && (
                      <Button type="button" size="sm" variant="outline" title="Delete request" onClick={() => {
                        if (window.confirm(`Delete transport request for ${r.studentName}?`)) {
                          runAction(r.id, () => deleteTransportRequest(token, r.id), "Request deleted.");
                        }
                      }}><Trash2 size={13} /></Button>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* SAFETY & INCIDENTS */}
      {tab === "safety" && (
        <div className="space-y-4">
          <Panel title="Safety Checklist / Incident Report">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction("inc", () => createTransportIncident(token, { incidentType: incType, vehicleId: incVehId || null, description: incDesc.trim() }), "Report submitted.");
                setIncDesc("");
              }}
              className="grid gap-3 p-4 sm:grid-cols-4"
            >
              <select value={incType} onChange={(e) => setIncType(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="safety_checklist">Safety Checklist</option><option value="breakdown">Breakdown</option><option value="accident">Accident</option><option value="missing_at_stop">Missing at Stop</option><option value="emergency">Emergency</option>
              </select>
              <select value={incVehId} onChange={(e) => setIncVehId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="">Select vehicle (optional)</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicleNumber}</option>)}
              </select>
              <input required placeholder="Description / Checklist notes" value={incDesc} onChange={(e) => setIncDesc(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
              <Button type="submit" size="sm"><ShieldAlert size={13} /> Submit</Button>
            </form>
          </Panel>
          <Panel title="Incidents & Safety Logs">
            <WorkspaceTable caption="Incidents" columns={[{ label: "Date" }, { label: "Type" }, { label: "Vehicle" }, { label: "Description" }, { label: "Status" }, { label: "Action" }]} empty="No incidents recorded.">
              {(incQuery.data?.incidents ?? []).map((i) => (
                <tr key={i.id}>
                  <td className="text-xs tabular-nums">{i.incidentDate}</td>
                  <td className="text-xs">{i.incidentType}</td>
                  <td className="text-xs">{i.vehicleNumber || "—"}</td>
                  <td className="text-xs">{i.description}</td>
                  <td><StatusPill tone={statusTone(i.status)}>{i.status}</StatusPill></td>
                  <td>
                    <div className="flex gap-1.5">
                      {canApprove && i.status !== "resolved" && <Button type="button" size="sm" onClick={() => runAction(i.id, () => resolveTransportIncident(token, i.id, { status: "resolved", resolutionNotes: "Resolved by management" }), "Resolved.")}>Resolve</Button>}
                      {canEditMaster && (
                        <Button type="button" size="sm" variant="outline" title="Delete incident" onClick={() => {
                          if (window.confirm("Delete this incident/safety record?")) {
                            runAction(i.id, () => deleteTransportIncident(token, i.id), "Incident deleted.");
                          }
                        }}><Trash2 size={13} /></Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* REPORTS */}
      {tab === "reports" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
            <label className="grid min-w-60 gap-1 text-xs font-semibold">
              Report Type
              <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal">
                {REPORT_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </label>
            <Button type="button" size="sm" variant="outline" onClick={() => downloadCsv(`transport-${reportType}.csv`, ["Column 1", "Column 2", "Column 3", "Column 4"], (reportQuery.data?.rows ?? []).map((r) => [r.col1, r.col2, r.col3, r.col4]))}><Download size={13} /> Excel</Button>
            <Button type="button" size="sm" onClick={async () => {
              const blob = await downloadTransportReportPdf(token, reportType);
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `transport-${reportType}.pdf`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}><Download size={13} /> PDF</Button>
          </div>
          <Panel title={REPORT_TYPES.find((r) => r.id === reportType)?.label || "Report"}>
            <WorkspaceTable caption="Transport report" columns={[{ label: "Item" }, { label: "Detail" }, { label: "Status / Metric" }, { label: "Value / Assignee" }]} empty="No records.">
              {(reportQuery.data?.rows ?? []).map((r, i) => (
                <tr key={i}><td className="font-medium">{r.col1}</td><td className="text-xs">{r.col2}</td><td className="text-xs">{r.col3}</td><td className="text-xs">{r.col4}</td></tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* SETTINGS */}
      {tab === "settings" && (
        <Panel title="Transport Settings" description="Admin-only school transport configuration.">
          {settingsQuery.isPending ? <DataState kind="loading">Loading settings…</DataState> : (
            <div className="space-y-3 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span>Document Expiry Alert Days</span>
                <strong className="tabular-nums">{settingsQuery.data?.settings?.documentExpiryAlertDays ?? 30} days</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Default Fee Frequency</span>
                <strong className="capitalize">{settingsQuery.data?.settings?.defaultFeeFrequency ?? "monthly"}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>GPS Provider Status</span>
                <StatusPill tone={settingsQuery.data?.settings?.gpsProviderEnabled ? "success" : "warning"}>
                  {settingsQuery.data?.settings?.gpsProviderEnabled ? "Configured" : "Not configured"}
                </StatusPill>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => runAction("set", () => updateTransportSettings(token, { documentExpiryAlertDays: 30, allocationApprovalRequired: true }), "Settings saved.")}>
                    Reset Defaults (30-day alerts)
                  </Button>
                </div>
              )}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
