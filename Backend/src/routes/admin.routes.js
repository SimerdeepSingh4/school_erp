import { attendanceAccounts, changeAttendanceLink } from "../controllers/attendanceAccounts.controller.js";
import { getAuthorizationPolicy, updateAuthorizationPolicy } from "../controllers/authorizationPolicy.controller.js";
import { assignCustomRole, createCustomRole, deleteCustomRole, getRoleScopeOptions, listCustomRoles, listRoleAssignments, listRoleChangeAudits, previewUserEffectiveAccess, revokeCustomRole, updateCustomRole } from "../controllers/customRoles.controller.js";
import {
  exportPrincipalExecutiveReport,
  getPrincipalOverview,
  getPrincipalTeachingOversight,
} from "../controllers/principalOverview.controller.js";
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
import {
  exportDataset,
  forceRevokeSession,
  getCommunicationSettings,
  getExportSummary,
  getRolePermissions,
  getSecuritySettings,
  testCommunication,
  updateCommunicationSettings,
  updateRolePermissions,
  updateSecuritySettings,
} from "../controllers/adminControls.controller.js";
import {
  downloadImportTemplate,
  executeBulkImport,
  listImportTemplates,
  previewBulkImport,
} from "../controllers/adminImports.controller.js";
import { requireRole } from "../middleware/requireRole.js";
import { AppError } from "../middleware/requestContext.js";
import { requirePermission } from "../policy/authorize.js";
import { permissionsForRoles } from "../policy/permissions.js";

function parsePositiveId(raw, fieldName) {
  const text = String(raw ?? "").trim();
  if (!/^[1-9]\d{0,17}$/.test(text)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${fieldName}.`, [
      { field: fieldName, message: "Must be a positive integer." },
    ]);
  }
  return text;
}

async function createUserRoute(req, res, next, provisionAuthUser) {
  try {
    const requestedRoles = Array.isArray(req.body?.roles)
      ? req.body.roles
      : req.body?.role
        ? [req.body.role]
        : [];
    const actorPermissions = req.actor.permissions?.length
      ? req.actor.permissions
      : permissionsForRoles(req.actor.roles);
    if (!actorPermissions.includes("school.admin.manage") && requestedRoles.some((role) => ["admin", "principal"].includes(role))) {
      return next(new AppError(403, "FORBIDDEN", "HR cannot grant Administrator or Principal roles."));
    }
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
}

const FAMILY_ROLES = new Set(["parent", "student"]);

export function createMongoAdminRouter({ requireAuth, provisionAuthUser } = {}) {
  const router = Router();
  router.use(requireAuth);

  router.get("/principal-overview", requireRole("principal"), getPrincipalOverview);
  router.get("/principal-overview/export", requireRole("principal"), exportPrincipalExecutiveReport);
  router.get("/principal-oversight/teaching", requireRole("principal"), getPrincipalTeachingOversight);
  router.get("/attendance-account-links", requireRole("principal"), attendanceAccounts);
  router.put(["/attendance-account-links","/attendance-student-account-links"], requireRole("principal"), changeAttendanceLink);
  router.delete("/attendance-student-account-links/:accountId/:studentId", requireRole("principal"), changeAttendanceLink);

  // Principals manage parent/student roles from AttendanceAccountLinksPage; non-family roles remain admin-only.
  router.post("/users/:userId/roles", requireRole("admin", "principal"), async (req, res, next) => {
    try {
      const targetUserId = parsePositiveId(req.params.userId, "userId");
      const role = typeof req.body?.role === "string" ? req.body.role.trim() : "";
      const actorPermissions = req.actor.permissions?.length
        ? req.actor.permissions
        : permissionsForRoles(req.actor.roles);
      if (!actorPermissions.includes("school.admin.manage") && !FAMILY_ROLES.has(role)) {
        return next(new AppError(403, "FORBIDDEN", "You do not have permission to perform this action."));
      }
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

  router.delete("/users/:userId/roles/:role", requireRole("admin", "principal"), async (req, res, next) => {
    try {
      const targetUserId = parsePositiveId(req.params.userId, "userId");
      const role = typeof req.params.role === "string" ? req.params.role.trim() : "";
      const actorPermissions = req.actor.permissions?.length
        ? req.actor.permissions
        : permissionsForRoles(req.actor.roles);
      if (!actorPermissions.includes("school.admin.manage") && !FAMILY_ROLES.has(role)) {
        return next(new AppError(403, "FORBIDDEN", "You do not have permission to perform this action."));
      }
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

  router.post("/users", requirePermission("identity.account.manage"), (req, res, next) =>
    createUserRoute(req, res, next, provisionAuthUser));

  router.use(requirePermission("school.admin.manage"));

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

  // Data Export & Backup Center
  router.get("/exports/summary", getExportSummary);
  router.get("/exports/:dataset", exportDataset);

  // Bulk CSV Import Wizard
  router.get("/imports/templates", listImportTemplates);
  router.get("/imports/:dataset/template", downloadImportTemplate);
  router.post("/imports/:dataset/preview", previewBulkImport);
  router.post("/imports/:dataset", executeBulkImport);

  // Notification / Communication Settings
  router.get("/communications", getCommunicationSettings);
  router.put("/communications", updateCommunicationSettings);
  router.post("/communications/test", testCommunication);

  // Global Security & Session Controls
  router.get("/security", getSecuritySettings);
  router.put("/security", updateSecuritySettings);
  router.post("/security/sessions/:sessionId/revoke", forceRevokeSession);
  router.get("/authorization-policy", getAuthorizationPolicy);
  router.put("/authorization-policy", updateAuthorizationPolicy);
  router.get("/custom-roles", listCustomRoles);
  router.get("/custom-roles/audit", listRoleChangeAudits);
  router.post("/custom-roles", createCustomRole);
  router.patch("/custom-roles/:roleId", updateCustomRole);
  router.delete("/custom-roles/:roleId", deleteCustomRole);
  router.get("/role-assignments", listRoleAssignments);
  router.get("/role-assignments/scope-options", getRoleScopeOptions);
  router.get("/role-assignments/preview/:userId", previewUserEffectiveAccess);
  router.post("/role-assignments", assignCustomRole);
  router.post("/role-assignments/:assignmentId/revoke", revokeCustomRole);

  // Custom Role / Permission Matrix
  router.get("/role-permissions", getRolePermissions);
  router.put("/role-permissions", requirePermission("roles.manage"), updateRolePermissions);

  return router;
}
