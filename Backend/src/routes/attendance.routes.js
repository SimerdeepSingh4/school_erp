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

export function createMongoAttendanceRouter({ requireAuth, identityAuth }) {
  const router = Router();

  router.get("/portal", identityAuth, getOwnAttendance);

  router.use(requireAuth);
  router.get("/register", requireRole("teacher"), getTeacherAttendanceRegister);
  router.put("/drafts", requireRole("teacher"), saveTeacherDraft);
  router.post("/registers/submit", requireRole("teacher"), submitTeacherAttendance);

  router.get("/admin/register", requireRole("principal"), getAdminAttendanceRegister);
  router.post("/admin/registers/submit", requireRole("principal"), submitAdminAttendance);
  router.patch(
    "/admin/registers/:registerId/correct",
    requireRole("principal"),
    correctAdminAttendance,
  );

  router.get("/admin/permissions", requireRole("principal"), listTeacherPermissions);
  router.post("/admin/permissions", requireRole("principal"), grantTeacherPermission);
  router.delete(
    "/admin/permissions/:permissionId",
    requireRole("principal"),
    revokeTeacherPermission,
  );

  router.get("/reports/daily", requireRole("admin", "principal"), getDailyAttendanceReport);
  router.get("/reports/monthly", requireRole("admin", "principal"), getMonthlyStudentReport);

  return router;
}
