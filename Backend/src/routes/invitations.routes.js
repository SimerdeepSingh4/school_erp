import { Router } from "express";
import {
  acceptInvitation,
  createInvitation,
  getDepartmentPermissions,
  getSessionPermissions,
  listInvitations,
  listMyLoans,
  revokeInvitation,
  updateDepartmentPermission,
  updateSessionPermission,
} from "../controllers/invitations.controller.js";
import { requireRole } from "../middleware/requireRole.js";

export function createMongoInvitationRouter({ requireAuth, identityAuth }) {
  const router = Router();
  router.post("/accept", identityAuth, acceptInvitation);
  router.get("/my-loans", identityAuth, listMyLoans);

  router.use(requireAuth, requireRole("admin"));
  router.get("/", listInvitations);
  router.post("/", createInvitation);
  router.delete("/:id", revokeInvitation);
  router.get("/permissions/department", getDepartmentPermissions);
  router.put("/permissions/department", updateDepartmentPermission);
  router.get("/permissions/session", getSessionPermissions);
  router.put("/permissions/session", updateSessionPermission);

  return router;
}
