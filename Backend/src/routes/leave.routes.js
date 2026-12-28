
import { Router } from "express";
import { requireAnyPermission, requireRole } from "../middleware/requireRole.js";

const ALL_STAFF_ROLES = [
  "teacher", "class_teacher", "subject_teacher", "hr", "accounts", "librarian",
  "admissions", "registrar", "examination_controller", "academic_coordinator",
  "transport_manager", "driver", "conductor", "principal", "admin",
];

import {
  downloadLeaveAttachment,
  downloadStudentLeaveAttachment,
  listTeacherLeaveInbox,
  listLeaveRequests,
  listTeacherLeaveRequests,
  listStudentLeaves,
  createTeacherLeaveRequest,
  createStudentLeave,
  reviewLeaveRequest,
  cancelStudentLeave,
} from "../controllers/leave.controller.js";

export function createMongoLeaveRouter({ requireAuth, identityAuth }) {
  const router = Router();

  // Every leave route first requires a valid authenticated actor.
  router.use(requireAuth);

  // Staff: own leave applications and history.
  router.get(
    "/mine",
    requireAnyPermission(["teaching.manage", "leave.request_own", "staff.manage", "fees.manage"], { allowRoles: ALL_STAFF_ROLES }),
    listTeacherLeaveRequests
  );

  router.post(
    "/mine",
    requireAnyPermission(["teaching.manage", "leave.request_own", "staff.manage", "fees.manage"], { allowRoles: ALL_STAFF_ROLES }),
    createTeacherLeaveRequest
  );

  // HR / custom roles with leave.staff.review: all staff leave inbox.
  router.get(
    "/teacher-inbox",
    requireAnyPermission(["leave.staff.review"], { allowRoles: ["hr"] }),
    listTeacherLeaveInbox
  );

  // Teacher / Principal / HR: student leave inbox and review.
  router.get(
    "/",
    requireAnyPermission(["leave.review", "leave.staff.review", "teaching.manage"], { allowRoles: ["teacher", "principal", "hr"] }),
    listLeaveRequests
  );

  router.patch(
    "/:leaveId",
    requireAnyPermission(["leave.review", "leave.staff.review", "teaching.manage"], { allowRoles: ["teacher", "principal", "hr"] }),
    reviewLeaveRequest
  );

  router.get(
    "/:leaveId/attachment",
    requireAnyPermission(["leave.review", "leave.staff.review", "teaching.manage"], { allowRoles: ["teacher", "principal", "hr"] }),
    downloadLeaveAttachment
  );

  // Student routes need both:
  // requireAuth -> req.actor (role and school authorization)
  // identityAuth -> req.identity.subject (student auth identity)

  router.get(
    "/student/mine",
    identityAuth,
    requireRole("student"),
    listStudentLeaves
  );

  router.post(
    "/student/mine",
    identityAuth,
    requireRole("student"),
    createStudentLeave
  );

  router.patch(
    "/student/:leaveId/cancel",
    identityAuth,
    requireRole("student"),
    cancelStudentLeave
  );

  router.get(
    "/student/:leaveId/attachment",
    identityAuth,
    requireRole("student"),
    downloadStudentLeaveAttachment
  );

  return router;
}
