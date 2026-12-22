import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  correctAdminAttendance,
  getAdminAttendanceRegister,
  getDailyAttendanceReport,
  getMonthlyStudentReport,
  getOwnAttendance,
  getTeacherAttendanceRegister,
  grantTeacherPermission,
  listTeacherPermissions,
  revokeTeacherPermission,
  saveTeacherDraft,
  submitAdminAttendance,
  submitTeacherAttendance,
} from "../controllers/attendance.controller.js";
import {
  bulkApproveTeacherAttendance,
  decideTeacherAttendance,
  getOwnTeacherAttendance,
  getTeacherAttendanceAudit,
  listPrincipalTeacherAttendance,
  submitOwnTeacherAttendance,
} from "../controllers/teacherAttendance.controller.js";

export function createMongoAttendanceRouter({ requireAuth, identityAuth }) {
  const router = Router();

  router.get("/portal", identityAuth, getOwnAttendance);

  router.use(requireAuth);
  router.get("/teacher-self", requireRole("teacher"), getOwnTeacherAttendance);
  router.post("/teacher-self", requireRole("teacher"), submitOwnTeacherAttendance);
  router.get("/principal/teachers", requireRole("principal"), listPrincipalTeacherAttendance);
  router.patch("/principal/:id/:decision", requireRole("principal"), decideTeacherAttendance);
  router.patch("/principal/bulk-approve", requireRole("principal"), bulkApproveTeacherAttendance);
  router.get("/principal/:id/audit", requireRole("principal"), getTeacherAttendanceAudit);
  router.get("/admin/teachers", requireRole("admin"), listPrincipalTeacherAttendance);
  router.get("/register", requireRole("teacher"), getTeacherAttendanceRegister);
  router.put("/drafts", requireRole("teacher"), saveTeacherDraft);
  router.post("/registers/submit", requireRole("teacher"), submitTeacherAttendance);

  router.get("/admin/register", requireRole("admin", "principal"), getAdminAttendanceRegister);
  router.post("/admin/registers/submit", requireRole("admin", "principal"), submitAdminAttendance);
  router.patch(
    "/admin/registers/:registerId/correct",
    requireRole("admin", "principal"),
    correctAdminAttendance,
  );

  router.get("/admin/permissions", requireRole("admin", "principal"), listTeacherPermissions);
  router.post("/admin/permissions", requireRole("admin", "principal"), grantTeacherPermission);
  router.delete(
    "/admin/permissions/:permissionId",
    requireRole("admin", "principal"),
    revokeTeacherPermission,
  );

  router.get("/reports/daily", requireRole("admin", "principal"), getDailyAttendanceReport);
  router.get("/reports/monthly", requireRole("admin", "principal"), getMonthlyStudentReport);

  return router;
}
