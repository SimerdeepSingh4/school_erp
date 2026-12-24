import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  listWorkspaceNotifications,
  markWorkspaceNotificationsRead,
} from "../controllers/workspaceNotifications.controller.js";

export function createWorkspaceNotificationsRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole("admin", "principal", "teacher", "accounts", "hr", "admissions", "registrar", "librarian"));
  router.get("/", listWorkspaceNotifications);
  router.post("/read", markWorkspaceNotificationsRead);
  return router;
}
