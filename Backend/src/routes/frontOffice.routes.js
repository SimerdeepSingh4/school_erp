import { Router } from "express";
import {
  checkOutVisitor,
  createGatePass,
  createTicket,
  createVisitor,
  decideVisitorApproval,
  getFrontOfficeLookups,
  getFrontOfficeSummary,
  listGatePasses,
  listMyTickets,
  listTickets,
  listVisitors,
  updateGatePassStatus,
  updateTicket,
} from "../controllers/frontOffice.controller.js";
import { requireAnyPermission } from "../middleware/requireRole.js";

export function createFrontOfficeRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  const canView = requireAnyPermission(
    [
      "front_office.view",
      "front_office.visitors.manage",
      "front_office.gate_passes.manage",
      "front_office.complaints.manage",
      "principal.overview",
      "school.admin.manage",
    ],
    { allowRoles: ["principal", "admin"] },
  );
  const canManageVisitors = requireAnyPermission(
    ["front_office.visitors.manage", "principal.overview", "school.admin.manage"],
    { allowRoles: ["principal", "admin"] },
  );
  const canManageGatePasses = requireAnyPermission(
    ["front_office.gate_passes.manage", "principal.overview", "school.admin.manage"],
    { allowRoles: ["principal", "admin"] },
  );
  const canManageComplaints = requireAnyPermission(
    ["front_office.complaints.manage", "principal.overview", "school.admin.manage"],
    { allowRoles: ["principal", "admin"] },
  );

  router.get("/summary", canView, getFrontOfficeSummary);
  router.get("/lookups", canView, getFrontOfficeLookups);

  // Visitors & Gate Sign-in/out
  router.get("/visitors", canView, listVisitors);
  router.post("/visitors", canManageVisitors, createVisitor);
  router.post("/visitors/:id/decision", canManageVisitors, decideVisitorApproval);
  router.post("/visitors/:id/checkout", canManageVisitors, checkOutVisitor);

  // Student Gate Passes
  router.get("/gate-passes", canView, listGatePasses);
  router.post("/gate-passes", canManageGatePasses, createGatePass);
  router.patch("/gate-passes/:id", canManageGatePasses, updateGatePassStatus);

  // Complaints / Grievance / Helpdesk
  router.get("/tickets/mine", listMyTickets);
  router.post("/tickets", createTicket);
  router.get("/tickets", canManageComplaints, listTickets);
  router.patch("/tickets/:id", canManageComplaints, updateTicket);

  return router;
}
