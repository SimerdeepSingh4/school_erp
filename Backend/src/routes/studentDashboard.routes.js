import { Router } from "express";
import { listStudentReleasedResults } from "../controllers/assessment.controller.js";
import { getStudentDashboard, getStudentMe } from "../controllers/attendance.controller.js";
import { listStudentLessonMaterials } from "../controllers/timetable.controller.js";

export function createMongoStudentDashboardRouter({ identityAuth }) {
  const router = Router();
  router.use(identityAuth);

  router.get("/me", getStudentMe);
  router.get("/dashboard", getStudentDashboard);
  router.get("/results", listStudentReleasedResults);
  router.get("/materials", listStudentLessonMaterials);

  return router;
}
