import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  listWorkspaceNotifications,
  markWorkspaceNotificationsRead,
} from "../controllers/workspaceNotifications.controller.js";

export function createWorkspaceNotificationsRouter({ requireAuth }) {
  const router = Router();
  router.use(
    requireAuth,
    requireRole(
      "admin",
      "principal",
      "teacher",
      "class_teacher",
      "subject_teacher",
      "exam_controller",
      "academic_coordinator",
      "accounts",
      "hr",
      "admissions",
      "registrar",
      "librarian",
      "transport_manager",
      "driver",
      "conductor",
    ),
  );
  router.get("/", listWorkspaceNotifications);
  router.post("/read", markWorkspaceNotificationsRead);
  return router;
}
