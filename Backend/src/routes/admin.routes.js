import { attendanceAccounts, changeAttendanceLink } from "../controllers/attendanceAccounts.controller.js";
import { Router } from "express";
import {
  createSchoolUser,
  getSchoolSettings,
  grantRole,
  listProvisioningAttempts,
  listUsersWithRoles,
  revokeRole,
  updateSchoolSettings,
  updateUserStatus,
} from "../controllers/admin.controller.js";
import { requireRole } from "../middleware/requireRole.js";
import { AppError } from "../middleware/requestContext.js";

function parsePositiveId(raw, fieldName) {
  const text = String(raw ?? "").trim();
  if (!/^[1-9]\d{0,17}$/.test(text)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${fieldName}.`, [
      { field: fieldName, message: "Must be a positive integer." },
    ]);
  }
  return text;
}

export function createMongoAdminRouter({ requireAuth, provisionAuthUser } = {}) {
  const router = Router();
  router.use(requireAuth);

  router.get("/attendance-account-links", requireRole("principal"), attendanceAccounts);
  router.put(["/attendance-account-links","/attendance-student-account-links"], requireRole("principal"), changeAttendanceLink);
  router.delete("/attendance-student-account-links/:accountId/:studentId", requireRole("principal"), changeAttendanceLink);

  router.use(requireRole("admin"));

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


  router.get(["/users/recovery", "/users/provisioning-recovery"], async (req, res, next) => {
    try {
      const attempts = await listProvisioningAttempts(req.actor.schoolId);
      return res.status(200).json({ attempts });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/users", async (req, res, next) => {
    try {
      const user = await createSchoolUser({
        schoolId: req.actor.schoolId,
        actorUserId: req.actor.appUserId,
        fullName: req.body?.fullName,
        email: req.body?.email,
        password: req.body?.password,
        roles: req.body?.roles,
        role: req.body?.role,
        employeeCode: req.body?.employeeCode,
        jobTitle: req.body?.jobTitle,
        department: req.body?.department,
        phone: req.body?.phone,
        joiningDate: req.body?.joiningDate,
        employmentType: req.body?.employmentType,
        qualification: req.body?.qualification,
        address: req.body?.address,
        notes: req.body?.notes,
        provisionAuthUser,
      });
      return res.status(201).json({ user });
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
