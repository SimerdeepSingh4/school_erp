
import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";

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

  // Teacher: own leave applications and history.
  router.get(
    "/mine",
    requireRole("teacher"),
    listTeacherLeaveRequests
  );

  router.post(
    "/mine",
    requireRole("teacher"),
    createTeacherLeaveRequest
  );

  // Principal: teacher leave inbox.
  router.get(
    "/teacher-inbox",
    requireRole("principal", "hr"),
    listTeacherLeaveInbox
  );

  // Teacher / Principal: student leave inbox and review.
  router.get(
    "/",
    requireRole("teacher", "principal", "hr"),
    listLeaveRequests
  );

  router.patch(
    "/:leaveId",
    requireRole("teacher", "principal", "hr"),
    reviewLeaveRequest
  );

  router.get(
    "/:leaveId/attachment",
    requireRole("teacher", "principal", "hr"),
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
