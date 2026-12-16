import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { getTeacherWorkspace } from "../controllers/setup.controller.js";
import { getDatedRoster } from "../controllers/students.controller.js";

export function createMongoTeacherRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get("/workspace", requireRole("teacher", "admin", "principal"), getTeacherWorkspace);
  router.get("/roster", requireRole("teacher", "admin", "principal"), getDatedRoster);
  router.get("/sections/:sectionId/roster", requireRole("teacher", "admin", "principal"), getDatedRoster);

  return router;
}
