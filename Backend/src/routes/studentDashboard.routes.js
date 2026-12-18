import { Router } from "express";
import { listStudentReleasedResults } from "../controllers/assessment.controller.js";
import { getStudentDashboard, getStudentMe } from "../controllers/attendance.controller.js";
import { listStudentLessonMaterials } from "../controllers/timetable.controller.js";
import { createStudentRazorpayOrder, getStudentFeeSummary, verifyStudentRazorpayPayment } from "../controllers/fees.controller.js";

export function createMongoStudentDashboardRouter({ identityAuth }) {
  const router = Router();
  router.use(identityAuth);

  router.get("/me", getStudentMe);
  router.get("/dashboard", getStudentDashboard);
  router.get("/fees", getStudentFeeSummary);
  router.post("/fees/payments/order", createStudentRazorpayOrder);
  router.post("/fees/payments/verify", verifyStudentRazorpayPayment);
  router.get("/results", listStudentReleasedResults);
  router.get("/materials", listStudentLessonMaterials);

  return router;
}
