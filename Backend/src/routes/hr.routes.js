import { Router } from "express";
import { requireAnyPermission } from "../middleware/requireRole.js";
import {
  acknowledgeAppraisal,
  calcLeaveDays,
  createAppraisal,
  createLifecycleTask,
  deleteEmployeeDocument,
  downloadEmployeeDocument,
  getAttendanceSettings,
  getTodayPunch,
  ingestBiometricPunch,
  initLifecycleChecklist,
  listAppraisals,
  listEmployeeDocuments,
  listHrEmployees,
  listLeaveBalances,
  listLeavePolicies,
  listLifecycleTasks,
  listShifts,
  punchStaffAttendance,
  runMonthlyLeaveAccrual,
  updateAttendanceSettings,
  updateLifecycleTask,
  upsertLeavePolicy,
  upsertShift,
  uploadEmployeeDocument,
  verifyEmployeeDocument,
} from "../controllers/hr.controller.js";

export function createMongoHrRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  const hrManager = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "staff.manage"],
    { allowRoles: ["admin", "principal", "hr"] },
  );
  const adminOnly = requireAnyPermission(["school.admin.manage"], { allowRoles: ["admin"] });

  // Staff self-service punch & appraisal acknowledgement
  router.get("/attendance/settings", getAttendanceSettings);
  router.put("/attendance/settings", adminOnly, updateAttendanceSettings);
  router.get("/attendance/today", getTodayPunch);
  router.post("/attendance/:mode", punchStaffAttendance);
  router.get("/leave-days-calc", calcLeaveDays);
  router.post("/appraisals/:id/acknowledge", acknowledgeAppraisal);

  // HR / Principal / Admin routes
  router.get("/employees", hrManager, listHrEmployees);

  // Documents vault
  router.get("/employees/:staffId/documents", hrManager, listEmployeeDocuments);
  router.post("/employees/:staffId/documents", hrManager, uploadEmployeeDocument);
  router.get("/documents/:docId/download", hrManager, downloadEmployeeDocument);
  router.patch("/documents/:docId/verify", hrManager, verifyEmployeeDocument);
  router.delete("/documents/:docId", hrManager, deleteEmployeeDocument);

  // Onboarding & Exit clearance
  router.get("/employees/:staffId/lifecycle", hrManager, listLifecycleTasks);
  router.post("/employees/:staffId/lifecycle/init", hrManager, initLifecycleChecklist);
  router.post("/employees/:staffId/lifecycle", hrManager, createLifecycleTask);
  router.patch("/lifecycle/:taskId", hrManager, updateLifecycleTask);

  // Appraisals
  router.get("/appraisals", hrManager, listAppraisals);
  router.post("/appraisals", hrManager, createAppraisal);

  // Leave policies & balances
  router.get("/leave-policies", hrManager, listLeavePolicies);
  router.post("/leave-policies", hrManager, upsertLeavePolicy);
  router.get("/leave-balances", hrManager, listLeaveBalances);
  router.post("/leave-balances/accrue", hrManager, runMonthlyLeaveAccrual);

  // Shifts & Biometric hook
  router.get("/shifts", hrManager, listShifts);
  router.post("/shifts", hrManager, upsertShift);
  router.patch("/shifts/:id", hrManager, upsertShift);
  router.post("/attendance/biometric-ingest", hrManager, ingestBiometricPunch);

  return router;
}
