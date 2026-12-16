import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { requireAction } from "../middleware/departmentAccess.js";
import {
  executeProgression,
  listRecommendations,
  releaseRecommendation,
  submitRecommendation,
} from "../controllers/progression.controller.js";

export function createMongoProgressionRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.post("/recommendations", requireRole("teacher"), submitRecommendation);
  router.get("/recommendations", requireRole("admin", "principal"), listRecommendations);
  router.post(
    "/recommendations/:id/release",
    requireRole("principal"),
    requireAction("assessment.release"),
    releaseRecommendation,
  );
  router.post("/", requireRole("admin", "principal"), executeProgression);

  return router;
}
