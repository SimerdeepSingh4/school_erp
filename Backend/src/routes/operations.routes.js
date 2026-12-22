import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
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

  router.get("/lookup", requireRole("principal", "admin", "teacher"), getOperationsLookup);

  // Announcements / Broadcasts
  router.get("/announcements", listAnnouncements);
  router.post("/announcements", requireRole("principal", "admin"), createAnnouncement);
  router.delete("/announcements/:id", requireRole("principal", "admin"), deleteAnnouncement);

  // Discipline / Incidents
  router.get("/incidents", requireRole("principal", "teacher"), listIncidents);
  router.post("/incidents", requireRole("principal", "teacher"), createIncident);
  router.delete("/incidents/:id", requireRole("principal"), deleteIncident);

  // PTM Records
  router.get("/ptm", requireRole("principal", "teacher"), listPtmRecords);
  router.post("/ptm", requireRole("principal", "teacher"), createPtmRecord);
  router.delete("/ptm/:id", requireRole("principal"), deletePtmRecord);

  return router;
}
