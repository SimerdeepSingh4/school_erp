import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  createSchoolUser,
  getSchoolSettings,
  grantRole,
  listUsersWithRoles,
  listAttendanceAccountLinks,
  listLinkableAttendanceAccounts,
  manageAttendanceAccountLink,
  manageStudentAccountLink,
  unlinkStudentAccount,
  listAuthProvisioningRecovery,
  retryAuthProvisioningRecovery,
  revokeRole,
  updateSchoolSettings,
  updateUserStatus,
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
export function createAdminRouter({ requireAuth, provisionAuthUser } = {}) {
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

  router.get("/attendance-account-links", async (req, res, next) => {
    try {
      const [links, targets] = await Promise.all([
        listAttendanceAccountLinks(req.actor.schoolId),
        listLinkableAttendanceAccounts(req.actor.schoolId),
      ]);
      return res.status(200).json({ links, ...targets });
    } catch (error) { return next(error); }
  });

  router.put("/attendance-account-links", async (req, res, next) => {
    try {
      const link = await manageAttendanceAccountLink({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        accountId: req.body?.accountId,
        studentId: req.body?.studentId,
        relationship: req.body?.relationship,
        verified: req.body?.verified,
      });
      return res.status(200).json({ link });
    } catch (error) { return next(error); }
  });

  router.put("/attendance-student-account-links", async (req, res, next) => {
    try {
      const link = await manageStudentAccountLink({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        accountId: req.body?.accountId,
        studentId: req.body?.studentId,
      });
      return res.status(200).json({ link });
    } catch (error) { return next(error); }
  });

  router.delete("/attendance-student-account-links/:accountId/:studentId", async (req, res, next) => {
    try {
      const link = await unlinkStudentAccount({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        accountId: req.params.accountId,
        studentId: req.params.studentId,
      });
      return res.status(200).json({ link });
    } catch (error) { return next(error); }
  });

  router.get("/users/provisioning-recovery", async (req, res, next) => {
    try {
      const attempts = await listAuthProvisioningRecovery(req.actor.schoolId);
      return res.status(200).json({ attempts });
    } catch (error) { return next(error); }
  });

  router.post("/users/provisioning-recovery/:attemptId/retry", async (req, res, next) => {
    try {
      const user = await retryAuthProvisioningRecovery({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        attemptId: req.params.attemptId,
      });
      return res.status(200).json({ user });
    } catch (error) { return next(error); }
  });

  router.post("/users", async (req, res, next) => {
    try {
      const user = await createSchoolUser({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        email: req.body?.email,
        fullName: req.body?.fullName,
        password: req.body?.password,
        role: req.body?.role,
        roles: req.body?.roles,
        employeeCode: req.body?.employeeCode,
        jobTitle: req.body?.jobTitle,
        department: req.body?.department,
        provisionAuthUser,
      });
      return res.status(201).json({ user });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/users/:userId/status", async (req, res, next) => {
    try {
      const targetUserId = parsePositiveId(req.params.userId, "userId");
      const user = await updateUserStatus({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        targetUserId,
        isActive: req.body?.isActive,
      });
      return res.status(200).json({ user });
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

  router.patch("/users/:userId/status", async (req, res, next) => {
    try {
      const targetUserId = parsePositiveId(req.params.userId, "userId");
      const user = await updateUserStatus({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        targetUserId,
        isActive: req.body?.isActive,
      });
      return res.status(200).json({ user });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
