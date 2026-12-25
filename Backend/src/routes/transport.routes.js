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
  submitDriverEmergency,
  submitDriverFuelEntry,
  submitDriverIncident,
  submitDriverMaintenanceRequest,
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

<<<<<<< HEAD
  router.get("/staff", opsManagerRole, listTransportStaff);
  router.post("/staff", opsManagerRole, linkTransportStaff);
  router.patch("/staff/:id", opsManagerRole, updateTransportStaff);
  router.delete("/staff/:id", opsManagerRole, deleteTransportStaff);
  router.post("/staff/:id/assign", opsManagerRole, assignTransportStaffToVehicle);
  router.post("/staff/:id/portal-access", approverRole, toggleTransportStaffPortalAccess);

  // Dedicated Driver Portal APIs (strictly scoped to authenticated driver)
  const driverOnly = requireRole("driver");
  router.get("/driver/me", driverOnly, getDriverDashboard);
  router.get("/driver/dashboard", driverOnly, getDriverDashboard);
  router.get("/driver/vehicle", driverOnly, getDriverDashboard);
  router.get("/driver/route", driverOnly, getDriverDashboard);
  router.get("/driver/schedule", driverOnly, getDriverDashboard);
  router.get("/driver/students", driverOnly, getDriverStudents);
  router.post("/driver/checklist", driverOnly, submitDriverChecklist);
  router.post("/driver/fuel-entry", driverOnly, submitDriverFuelEntry);
  router.post("/driver/maintenance-request", driverOnly, submitDriverMaintenanceRequest);
  router.post("/driver/incident", driverOnly, submitDriverIncident);
  router.post("/driver/emergency", driverOnly, submitDriverEmergency);
  router.get("/driver/history", driverOnly, getDriverHistory);

  // Dedicated Conductor Portal APIs (strictly scoped to authenticated conductor)
  const conductorOnly = requireRole("conductor");
  router.get("/conductor/me", conductorOnly, getConductorDashboard);
  router.get("/conductor/dashboard", conductorOnly, getConductorDashboard);
  router.get("/conductor/vehicle", conductorOnly, getConductorDashboard);
  router.get("/conductor/route", conductorOnly, getConductorDashboard);
  router.get("/conductor/schedule", conductorOnly, getConductorDashboard);
  router.get("/conductor/students", conductorOnly, getConductorStudents);
  router.get("/conductor/stops/:stopId/students", conductorOnly, getConductorStudents);
  router.post("/conductor/pickup", conductorOnly, submitConductorPickup);
  router.post("/conductor/drop", conductorOnly, submitConductorDrop);
  router.post("/conductor/missed-pickup", conductorOnly, submitConductorException);
  router.post("/conductor/exception", conductorOnly, submitConductorException);
  router.post("/conductor/incident", conductorOnly, submitConductorIncident);
  router.post("/conductor/emergency", conductorOnly, submitConductorEmergency);
  router.get("/conductor/history", conductorOnly, getConductorHistory);
=======
  router.get("/staff", requireAnyPermission(["school.admin.manage", "principal.overview", "transport.manage", "transport.assignments.manage", "transport.vehicles.manage"], { allowRoles: ["admin", "principal", "transport_manager"] }), listTransportStaff);
  router.post("/staff", assignmentsRole, linkTransportStaff);
  router.patch("/staff/:id", assignmentsRole, updateTransportStaff);
  router.delete("/staff/:id", assignmentsRole, deleteTransportStaff);
  router.post("/staff/:id/assign", assignmentsRole, assignTransportStaffToVehicle);
>>>>>>> 3593a4cdc696c543390a88b4cb5373f03cd343b0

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
