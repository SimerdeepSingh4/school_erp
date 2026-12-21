import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { downloadLeaveAttachment, listTeacherLeaveInbox, listLeaveRequests, listTeacherLeaveRequests, createTeacherLeaveRequest, reviewLeaveRequest } from "../controllers/leave.controller.js";

export function createMongoLeaveRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.use(requireRole("teacher", "principal"));

  router.get("/", listLeaveRequests);
  router.get("/mine", requireRole("teacher"), listTeacherLeaveRequests);
  router.post("/mine", requireRole("teacher"), createTeacherLeaveRequest);
  router.get("/teacher-inbox", requireRole("principal"), listTeacherLeaveInbox);
  router.patch("/:leaveId", reviewLeaveRequest);
  router.get("/:leaveId/attachment", downloadLeaveAttachment);

  return router;
}
