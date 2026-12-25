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
  deleteRouteStop,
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
  updateAllocationStatus,
  updateTransportSettings,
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
  router.post("/vehicles", requireRole("admin", "transport_manager"), createVehicle);
  router.patch("/vehicles/:id", requireRole("admin", "transport_manager"), updateVehicle);

  router.get("/staff", opsManagerRole, listTransportStaff);
  router.post("/staff", requireRole("admin", "transport_manager"), linkTransportStaff);
  router.post("/staff/:id/assign", requireRole("admin", "transport_manager"), assignTransportStaffToVehicle);

  router.get("/routes", listRoutes);
  router.post("/routes", requireRole("admin", "transport_manager"), createRoute);
  router.post("/routes/:id/stops", requireRole("admin", "transport_manager"), addRouteStop);
  router.delete("/routes/:id/stops/:stopId", requireRole("admin", "transport_manager"), deleteRouteStop);

  router.get("/allocations", listAllocations);
  router.post("/allocations", opsManagerRole, createAllocation);
  router.post("/allocations/bulk", opsManagerRole, createBulkAllocations);
  router.post("/allocations/:id/:action", approverRole, updateAllocationStatus);

  router.get("/attendance", listTransportAttendance);
  router.post("/attendance/:eventType", requireRole("admin", "transport_manager", "driver", "conductor"), markTransportAttendance);

  router.get("/tracking/routes/:routeId", listTrackingEvents);
  router.post("/tracking/events", requireRole("admin", "transport_manager", "driver", "conductor"), recordTrackingEvent);

  router.get("/fuel", financeViewRole, listFuelLogs);
  router.post("/fuel", requireRole("admin", "transport_manager", "accounts", "driver"), createFuelLog);

  router.get("/maintenance", requireRole("admin", "principal", "transport_manager", "accounts", "driver"), listMaintenance);
  router.post("/maintenance", requireRole("admin", "transport_manager", "driver"), createMaintenance);
  router.post("/maintenance/:id/complete", requireRole("admin", "principal", "transport_manager"), completeMaintenance);

  router.get("/expenses", financeViewRole, listTransportExpenses);

  router.get("/requests", listRequests);
  router.post("/requests", requireRole("admin", "transport_manager", "parent"), createRequest);
  router.post("/requests/:id/:action", approverRole, reviewRequest);

  router.get("/incidents", requireRole("admin", "principal", "transport_manager", "driver", "conductor"), listIncidents);
  router.post("/incidents", requireRole("admin", "transport_manager", "driver", "conductor"), createIncident);
  router.patch("/incidents/:id", approverRole, resolveIncident);

  router.get("/settings", opsManagerRole, getTransportSettings);
  router.patch("/settings", requireRole("admin"), updateTransportSettings);

  router.get("/reports/:type", financeViewRole, getTransportReport);
  router.get("/reports/:type/pdf", financeViewRole, exportTransportReportPdf);

  return router;
}
