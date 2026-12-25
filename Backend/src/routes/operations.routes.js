import { Router } from "express";
import { requireAnyPermission, requireRole } from "../middleware/requireRole.js";
import {
  createAnnouncement,
  createIncident,
  createPtmRecord,
  deleteAnnouncement,
  deleteIncident,
  deletePtmRecord,
  getOperationsLookup,
  listAnnouncements,
  listIncidents,
  listPtmRecords,
} from "../controllers/schoolOperations.controller.js";

export function createMongoOperationsRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get("/lookup", requireAnyPermission(["principal.overview", "school.admin.manage", "school.operations.manage", "teaching.manage", "discipline.manage"]), getOperationsLookup);

  // Announcements / Broadcasts
  router.get("/announcements", listAnnouncements);
  router.post("/announcements", requireAnyPermission(["principal.overview", "school.admin.manage", "school.operations.manage", "school.announcements.manage"]), createAnnouncement);
  router.delete("/announcements/:id", requireAnyPermission(["principal.overview", "school.admin.manage", "school.operations.manage", "school.announcements.manage"]), deleteAnnouncement);

  // Discipline / Incidents
  router.get("/incidents", requireAnyPermission(["principal.overview", "teaching.manage", "discipline.manage"]), listIncidents);
  router.post("/incidents", requireAnyPermission(["principal.overview", "teaching.manage", "discipline.manage"]), createIncident);
  router.delete("/incidents/:id", requireRole("principal"), deleteIncident);

  // PTM Records
  router.get("/ptm", requireAnyPermission(["principal.overview", "teaching.manage", "discipline.manage"]), listPtmRecords);
  router.post("/ptm", requireAnyPermission(["principal.overview", "teaching.manage", "discipline.manage"]), createPtmRecord);
  router.delete("/ptm/:id", requireRole("principal"), deletePtmRecord);

  return router;
}
