import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  createClassTeacherPtm,
  createStudentRemark,
  getClassTeacherFollowUps,
  getStudentQuickView,
  listClassTeacherMessages,
  listClassTeacherPtms,
  listClassTeacherStudents,
  listParentMessages,
  listParentPtms,
  listStudentRemarks,
  respondParentPtm,
  sendParentMessage,
  updateClassTeacherPtm,
  updateStudentRemark,
} from "../controllers/classTeacher.controller.js";

export function createClassTeacherRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole("teacher"));

  router.get("/students", listClassTeacherStudents);
  router.get("/students/:studentId/quick-view", getStudentQuickView);

  router.get("/students/:studentId/remarks", listStudentRemarks);
  router.post("/students/:studentId/remarks", createStudentRemark);
  router.patch("/remarks/:remarkId", updateStudentRemark);

  router.get("/messages", listClassTeacherMessages);
  router.post("/messages", sendParentMessage);
  router.get("/students/:studentId/messages", listClassTeacherMessages);

  router.get("/ptm", listClassTeacherPtms);
  router.post("/ptm", createClassTeacherPtm);
  router.patch("/ptm/:meetingId", updateClassTeacherPtm);

  router.get("/follow-ups", getClassTeacherFollowUps);

  return router;
}

export function createParentPortalRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole("parent"));

  router.get("/messages", listParentMessages);
  router.get("/ptm", listParentPtms);
  router.patch("/ptm/:meetingId", respondParentPtm);

  return router;
}
