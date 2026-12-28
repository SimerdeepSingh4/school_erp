import { Router } from "express";
import {
  addVaccination,
  createVisit,
  getInfirmaryLookups,
  getInfirmarySummary,
  listHealthProfiles,
  listVisits,
  markParentNotified,
  upsertHealthProfile,
} from "../controllers/infirmary.controller.js";
import { requireAnyPermission } from "../middleware/requireRole.js";

export function createInfirmaryRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  const canView = requireAnyPermission(
    [
      "infirmary.view",
      "infirmary.profiles.manage",
      "infirmary.visits.manage",
      "principal.overview",
      "school.admin.manage",
    ],
    { allowRoles: ["principal", "admin"] },
  );
  const canManageProfiles = requireAnyPermission(
    ["infirmary.profiles.manage", "principal.overview", "school.admin.manage"],
    { allowRoles: ["principal", "admin"] },
  );
  const canManageVisits = requireAnyPermission(
    ["infirmary.visits.manage", "principal.overview", "school.admin.manage"],
    { allowRoles: ["principal", "admin"] },
  );

  router.get("/summary", canView, getInfirmarySummary);
  router.get("/lookups", canView, getInfirmaryLookups);

  // Health Profiles & Vaccinations
  router.get("/profiles", canView, listHealthProfiles);
  router.put("/profiles/:studentId", canManageProfiles, upsertHealthProfile);
  router.post("/profiles/:studentId/vaccinations", canManageProfiles, addVaccination);

  // Nurse Visits & Emergency Logs
  router.get("/visits", canView, listVisits);
  router.post("/visits", canManageVisits, createVisit);
  router.post("/visits/:id/notify-parent", canManageVisits, markParentNotified);

  return router;
}
