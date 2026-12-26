import { Router } from "express";
import { requireAnyPermission, requireRole } from "../middleware/requireRole.js";

const ALL_STAFF_ROLES = [
  "teacher", "class_teacher", "subject_teacher", "hr", "accounts", "librarian",
  "admissions", "registrar", "examination_controller", "academic_coordinator",
  "transport_manager", "driver", "conductor", "principal", "admin",
];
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
  markStaffAttendance,
  submitOwnTeacherAttendance,
} from "../controllers/teacherAttendance.controller.js";

export function createMongoAttendanceRouter({ requireAuth, identityAuth }) {
  const router = Router();

  router.get("/portal", identityAuth, getOwnAttendance);

  router.use(requireAuth);
  router.get("/teacher-self", requireAnyPermission(["attendance.self", "teaching.manage", "attendance.manage", "staff.manage", "fees.manage"], { allowRoles: ALL_STAFF_ROLES }), getOwnTeacherAttendance);
  router.post("/teacher-self", requireAnyPermission(["attendance.self", "teaching.manage", "attendance.manage", "staff.manage", "fees.manage"], { allowRoles: ALL_STAFF_ROLES }), submitOwnTeacherAttendance);
  router.get("/principal/teachers", requireAnyPermission(["principal.overview", "school.admin.manage", "attendance.review", "attendance.staff.mark"], { allowRoles: ["principal", "admin", "hr"] }), listPrincipalTeacherAttendance);
  router.post("/staff/mark", requireAnyPermission(["attendance.staff.mark", "principal.overview", "school.admin.manage"], { allowRoles: ["principal", "admin", "hr"] }), markStaffAttendance);
  router.patch("/principal/:id/:decision", requireRole("principal"), decideTeacherAttendance);
  router.patch("/principal/bulk-approve", requireRole("principal"), bulkApproveTeacherAttendance);
  router.get("/principal/:id/audit", requireRole("principal"), getTeacherAttendanceAudit);
  router.get("/admin/teachers", requireAnyPermission(["school.admin.manage", "principal.overview", "attendance.review", "attendance.staff.mark"], { allowRoles: ["admin", "principal", "hr"] }), listPrincipalTeacherAttendance);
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
