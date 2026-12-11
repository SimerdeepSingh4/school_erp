import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  getSchoolSettings,
  grantRole,
  listUsersWithRoles,
  revokeRole,
  updateSchoolSettings,
} from "./admin.service.js";

function parsePositiveId(raw, fieldName) {
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${fieldName}.`, [
      { field: fieldName, message: "Must be a positive integer." },
    ]);
  }
  return value;
}

/**
 * Assemble admin-only routes under /api/v1/admin.
 * @param {{ requireAuth: import("express").RequestHandler }} deps
 */
export function createAdminRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole("admin"));

  router.get("/settings", async (req, res, next) => {
    try {
      const school = await getSchoolSettings(req.actor.schoolId);
      return res.status(200).json({ school });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/settings", async (req, res, next) => {
    try {
      const school = await updateSchoolSettings({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        code: req.body?.code,
        name: req.body?.name,
      });
      return res.status(200).json({ school });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/users", async (req, res, next) => {
    try {
      const users = await listUsersWithRoles(req.actor.schoolId);
      return res.status(200).json({ users });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/users/:userId/roles", async (req, res, next) => {
    try {
      const targetUserId = parsePositiveId(req.params.userId, "userId");
      const role = typeof req.body?.role === "string" ? req.body.role.trim() : "";
      const user = await grantRole({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        targetUserId,
        role,
      });
      return res.status(200).json({ user });
    } catch (error) {
      return next(error);
    }
  });

  router.delete("/users/:userId/roles/:role", async (req, res, next) => {
    try {
      const targetUserId = parsePositiveId(req.params.userId, "userId");
      const role = typeof req.params.role === "string" ? req.params.role.trim() : "";
      const user = await revokeRole({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        targetUserId,
        role,
      });
      return res.status(200).json({ user });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
