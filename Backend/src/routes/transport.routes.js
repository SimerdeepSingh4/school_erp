import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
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
  const anyTransportRole = requireRole(
    "admin",
    "principal",
    "transport_manager",
    "accounts",
    "driver",
    "conductor",
    "teacher",
    "parent",
    "student",
  );
  const opsManagerRole = requireRole("admin", "principal", "transport_manager");
  const financeViewRole = requireRole("admin", "principal", "accounts", "transport_manager");
  const approverRole = requireRole("admin", "principal");

  router.use(requireAuth, anyTransportRole);

  router.get("/dashboard", getTransportDashboard);

  router.get("/vehicles", opsManagerRole, listVehicles);
  router.post("/vehicles", opsManagerRole, createVehicle);
  router.patch("/vehicles/:id", opsManagerRole, updateVehicle);
  router.delete("/vehicles/:id", opsManagerRole, deleteVehicle);

  router.get("/staff", opsManagerRole, listTransportStaff);
  router.post("/staff", opsManagerRole, linkTransportStaff);
  router.patch("/staff/:id", opsManagerRole, updateTransportStaff);
  router.delete("/staff/:id", opsManagerRole, deleteTransportStaff);
  router.post("/staff/:id/assign", opsManagerRole, assignTransportStaffToVehicle);

  router.get("/routes", listRoutes);
  router.post("/routes", opsManagerRole, createRoute);
  router.patch("/routes/:id", opsManagerRole, updateRoute);
  router.delete("/routes/:id", opsManagerRole, deleteRoute);
  router.post("/routes/:id/stops", opsManagerRole, addRouteStop);
  router.patch("/routes/:id/stops/:stopId", opsManagerRole, updateRouteStop);
  router.delete("/routes/:id/stops/:stopId", opsManagerRole, deleteRouteStop);

  router.get("/allocations", listAllocations);
  router.post("/allocations", opsManagerRole, createAllocation);
  router.post("/allocations/bulk", opsManagerRole, createBulkAllocations);
  router.patch("/allocations/:id", opsManagerRole, updateAllocation);
  router.delete("/allocations/:id", opsManagerRole, deleteAllocation);
  router.post("/allocations/:id/:action", approverRole, updateAllocationStatus);

  router.get("/attendance", listTransportAttendance);
  router.post("/attendance/:eventType", requireRole("admin", "principal", "transport_manager", "driver", "conductor"), markTransportAttendance);

  router.get("/tracking/routes/:routeId", listTrackingEvents);
  router.post("/tracking/events", requireRole("admin", "principal", "transport_manager", "driver", "conductor"), recordTrackingEvent);

  router.get("/fuel", financeViewRole, listFuelLogs);
  router.post("/fuel", requireRole("admin", "principal", "transport_manager", "accounts", "driver"), createFuelLog);
  router.patch("/fuel/:id", requireRole("admin", "principal", "transport_manager", "accounts"), updateFuelLog);
  router.delete("/fuel/:id", opsManagerRole, deleteFuelLog);

  router.get("/maintenance", requireRole("admin", "principal", "transport_manager", "accounts", "driver"), listMaintenance);
  router.post("/maintenance", requireRole("admin", "principal", "transport_manager", "driver"), createMaintenance);
  router.patch("/maintenance/:id", opsManagerRole, updateMaintenance);
  router.delete("/maintenance/:id", opsManagerRole, deleteMaintenance);
  router.post("/maintenance/:id/complete", opsManagerRole, completeMaintenance);

  router.get("/expenses", financeViewRole, listTransportExpenses);

  router.get("/requests", listRequests);
  router.post("/requests", requireRole("admin", "principal", "transport_manager", "parent"), createRequest);
  router.post("/requests/:id/:action", approverRole, reviewRequest);
  router.delete("/requests/:id", requireRole("admin", "principal", "transport_manager", "parent"), deleteRequest);

  router.get("/incidents", requireRole("admin", "principal", "transport_manager", "driver", "conductor"), listIncidents);
  router.post("/incidents", requireRole("admin", "principal", "transport_manager", "driver", "conductor"), createIncident);
  router.patch("/incidents/:id", approverRole, resolveIncident);
  router.delete("/incidents/:id", opsManagerRole, deleteIncident);

  router.get("/settings", opsManagerRole, getTransportSettings);
  router.patch("/settings", requireRole("admin"), updateTransportSettings);

  router.get("/reports/:type", financeViewRole, getTransportReport);
  router.get("/reports/:type/pdf", financeViewRole, exportTransportReportPdf);

  return router;
}
