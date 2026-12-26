import { Router } from "express";
import { requireAnyPermission, requireRole } from "../middleware/requireRole.js";
import { TRANSPORT_PERMISSIONS } from "../policy/permissions.js";
import {
  addRouteStop,
  assignTransportStaffToVehicle,
  completeMaintenance,
  createAllocation,
  createBulkAllocations,
  createFuelLog,
  createIncident,
  createMaintenance,
  createRequest,
  createRoute,
  createVehicle,
  deleteAllocation,
  deleteFuelLog,
  deleteIncident,
  deleteMaintenance,
  deleteRequest,
  deleteRoute,
  deleteRouteStop,
  deleteTransportStaff,
  deleteVehicle,
  exportTransportReportPdf,
  getConductorDashboard,
  getConductorHistory,
  getConductorStudents,
  getDriverDashboard,
  getDriverHistory,
  getDriverStudents,
  getTransportDashboard,
  getTransportReport,
  getTransportSettings,
  linkTransportStaff,
  listAllocations,
  listFuelLogs,
  listIncidents,
  listMaintenance,
  listRequests,
  listRoutes,
  listTrackingEvents,
  listTransportAttendance,
  listTransportExpenses,
  listTransportStaff,
  listVehicles,
  markTransportAttendance,
  recordTrackingEvent,
  resolveIncident,
  reviewRequest,
  submitConductorDrop,
  submitConductorEmergency,
  submitConductorException,
  submitConductorIncident,
  submitConductorPickup,
  submitDriverChecklist,
  submitDriverDrop,
  submitDriverEmergency,
  submitDriverFuelEntry,
  submitDriverIncident,
  submitDriverMaintenanceRequest,
  submitDriverPickup,
  toggleTransportStaffPortalAccess,
  updateAllocation,
  updateAllocationStatus,
  updateFuelLog,
  updateMaintenance,
  updateRoute,
  updateRouteStop,
  updateTransportSettings,
  updateTransportStaff,
  updateVehicle,
} from "../controllers/transport.controller.js";

export function createMongoTransportRouter({ requireAuth }) {
  const router = Router();
  const anyTransportAccess = requireAnyPermission(
    [
      "school.admin.manage",
      "principal.overview",
      ...TRANSPORT_PERMISSIONS,
      "transport.driver.portal",
      "transport.conductor.portal",
      "fees.manage",
      "fees.view",
      "finance.post",
      "teaching.manage",
      "portal.parent",
      "portal.student",
    ],
    { allowRoles: ["admin", "principal", "transport_manager", "accounts", "driver", "conductor", "teacher", "parent", "student"] },
  );
  const opsManagerRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "transport.manage"],
    { allowRoles: ["admin", "principal", "transport_manager"] },
  );
  const vehiclesRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "transport.manage", "transport.vehicles.manage"],
    { allowRoles: ["admin", "principal", "transport_manager"] },
  );
  const routesManageRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "transport.manage", "transport.routes.manage"],
    { allowRoles: ["admin", "principal", "transport_manager"] },
  );
  const assignmentsRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "transport.manage", "transport.assignments.manage"],
    { allowRoles: ["admin", "principal", "transport_manager"] },
  );
  const attendanceManageRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "transport.manage", "transport.attendance.manage"],
    { allowRoles: ["admin", "principal", "transport_manager", "driver", "conductor"] },
  );
  const incidentsManageRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "transport.manage", "transport.incidents.manage"],
    { allowRoles: ["admin", "principal", "transport_manager", "driver", "conductor"] },
  );
  const financeViewRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "transport.manage", "transport.reports.view", "fees.manage", "fees.view", "finance.post"],
    { allowRoles: ["admin", "principal", "accounts", "transport_manager"] },
  );
  const approverRole = requireRole("admin", "principal");

  router.use(requireAuth, anyTransportAccess);

  router.get("/dashboard", getTransportDashboard);

  router.get("/vehicles", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.vehicles.manage", "transport.routes.manage", "transport.assignments.manage", "transport.reports.view"], { allowRoles: ["admin", "principal", "transport_manager"] }), listVehicles);
  router.post("/vehicles", vehiclesRole, createVehicle);
  router.patch("/vehicles/:id", vehiclesRole, updateVehicle);
  router.delete("/vehicles/:id", vehiclesRole, deleteVehicle);

  router.get("/staff", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.assignments.manage", "transport.vehicles.manage"], { allowRoles: ["admin", "principal", "transport_manager"] }), listTransportStaff);
  router.post("/staff", assignmentsRole, linkTransportStaff);
  router.patch("/staff/:id", assignmentsRole, updateTransportStaff);
  router.delete("/staff/:id", assignmentsRole, deleteTransportStaff);
  router.post("/staff/:id/assign", assignmentsRole, assignTransportStaffToVehicle);
  router.post("/staff/:id/portal-access", approverRole, toggleTransportStaffPortalAccess);

  // Dedicated Driver & Conductor Crew Portal APIs (shared features, scoped to authenticated crew member)
  const crewOnly = requireRole("driver", "conductor");
  router.get("/driver/me", crewOnly, getDriverDashboard);
  router.get("/driver/dashboard", crewOnly, getDriverDashboard);
  router.get("/driver/vehicle", crewOnly, getDriverDashboard);
  router.get("/driver/route", crewOnly, getDriverDashboard);
  router.get("/driver/schedule", crewOnly, getDriverDashboard);
  router.get("/driver/students", crewOnly, getDriverStudents);
  router.post("/driver/pickup", crewOnly, submitDriverPickup);
  router.post("/driver/drop", crewOnly, submitDriverDrop);
  router.post("/driver/checklist", crewOnly, submitDriverChecklist);
  router.post("/driver/fuel-entry", crewOnly, submitDriverFuelEntry);
  router.post("/driver/maintenance-request", crewOnly, submitDriverMaintenanceRequest);
  router.post("/driver/incident", crewOnly, submitDriverIncident);
  router.post("/driver/emergency", crewOnly, submitDriverEmergency);
  router.get("/driver/history", crewOnly, getDriverHistory);

  router.get("/conductor/me", crewOnly, getConductorDashboard);
  router.get("/conductor/dashboard", crewOnly, getConductorDashboard);
  router.get("/conductor/vehicle", crewOnly, getConductorDashboard);
  router.get("/conductor/route", crewOnly, getConductorDashboard);
  router.get("/conductor/schedule", crewOnly, getConductorDashboard);
  router.get("/conductor/students", crewOnly, getConductorStudents);
  router.get("/conductor/stops/:stopId/students", crewOnly, getConductorStudents);
  router.post("/conductor/pickup", crewOnly, submitConductorPickup);
  router.post("/conductor/drop", crewOnly, submitConductorDrop);
  router.post("/conductor/missed-pickup", crewOnly, submitConductorException);
  router.post("/conductor/exception", crewOnly, submitConductorException);
  router.post("/conductor/incident", crewOnly, submitConductorIncident);
  router.post("/conductor/emergency", crewOnly, submitConductorEmergency);
  router.get("/conductor/history", crewOnly, getConductorHistory);

  router.get("/routes", listRoutes);
  router.post("/routes", routesManageRole, createRoute);
  router.patch("/routes/:id", routesManageRole, updateRoute);
  router.delete("/routes/:id", routesManageRole, deleteRoute);
  router.post("/routes/:id/stops", routesManageRole, addRouteStop);
  router.patch("/routes/:id/stops/:stopId", routesManageRole, updateRouteStop);
  router.delete("/routes/:id/stops/:stopId", routesManageRole, deleteRouteStop);

  router.get("/allocations", listAllocations);
  router.post("/allocations", assignmentsRole, createAllocation);
  router.post("/allocations/bulk", assignmentsRole, createBulkAllocations);
  router.patch("/allocations/:id", assignmentsRole, updateAllocation);
  router.delete("/allocations/:id", assignmentsRole, deleteAllocation);
  router.post("/allocations/:id/:action", approverRole, updateAllocationStatus);

  router.get("/attendance", listTransportAttendance);
  router.post("/attendance/:eventType", attendanceManageRole, markTransportAttendance);

  router.get("/tracking/routes/:routeId", listTrackingEvents);
  router.post("/tracking/events", attendanceManageRole, recordTrackingEvent);

  router.get("/fuel", financeViewRole, listFuelLogs);
  router.post("/fuel", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.vehicles.manage", "fees.manage", "finance.post"], { allowRoles: ["admin", "principal", "transport_manager", "accounts", "driver"] }), createFuelLog);
  router.patch("/fuel/:id", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.vehicles.manage", "fees.manage", "finance.post"], { allowRoles: ["admin", "principal", "transport_manager", "accounts"] }), updateFuelLog);
  router.delete("/fuel/:id", vehiclesRole, deleteFuelLog);

  router.get("/maintenance", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.vehicles.manage", "transport.incidents.manage", "transport.reports.view", "fees.manage", "fees.view", "finance.post"], { allowRoles: ["admin", "principal", "transport_manager", "accounts", "driver"] }), listMaintenance);
  router.post("/maintenance", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.vehicles.manage", "transport.incidents.manage"], { allowRoles: ["admin", "principal", "transport_manager", "driver"] }), createMaintenance);
  router.patch("/maintenance/:id", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.vehicles.manage", "transport.incidents.manage"], { allowRoles: ["admin", "principal", "transport_manager"] }), updateMaintenance);
  router.delete("/maintenance/:id", vehiclesRole, deleteMaintenance);
  router.post("/maintenance/:id/complete", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.vehicles.manage", "transport.incidents.manage"], { allowRoles: ["admin", "principal", "transport_manager"] }), completeMaintenance);

  router.get("/expenses", financeViewRole, listTransportExpenses);

  router.get("/requests", listRequests);
  router.post("/requests", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.assignments.manage", "portal.parent"], { allowRoles: ["admin", "principal", "transport_manager", "parent"] }), createRequest);
  router.post("/requests/:id/:action", approverRole, reviewRequest);
  router.delete("/requests/:id", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.assignments.manage", "portal.parent"], { allowRoles: ["admin", "principal", "transport_manager", "parent"] }), deleteRequest);

  router.get("/incidents", incidentsManageRole, listIncidents);
  router.post("/incidents", incidentsManageRole, createIncident);
  router.patch("/incidents/:id", approverRole, resolveIncident);
  router.delete("/incidents/:id", incidentsManageRole, deleteIncident);

  router.get("/settings", opsManagerRole, getTransportSettings);
  router.patch("/settings", requireRole("admin"), updateTransportSettings);

  router.get("/reports/:type", financeViewRole, getTransportReport);
  router.get("/reports/:type/pdf", financeViewRole, exportTransportReportPdf);

  return router;
}
