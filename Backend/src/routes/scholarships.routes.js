import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  createScholarshipAward,
  createScholarshipTier,
  deleteScholarshipTier,
  getScholarshipSummary,
  listScholarshipStudents,
  listScholarshipTiers,
  updateScholarshipAward,
  updateScholarshipTier,
} from "../controllers/scholarships.controller.js";

export function createScholarshipsRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.use(requireRole("admin", "principal", "accounts", "admissions", "registrar"));

  router.get("/summary", getScholarshipSummary);
  router.get("/students", listScholarshipStudents);
  router.get("/tiers", listScholarshipTiers);
  router.post("/tiers", requireRole("admin", "principal", "accounts"), createScholarshipTier);
  router.patch("/tiers/:id", requireRole("admin", "principal", "accounts"), updateScholarshipTier);
  router.delete("/tiers/:id", requireRole("admin", "principal", "accounts"), deleteScholarshipTier);
  router.post("/awards", requireRole("admin", "principal", "accounts"), createScholarshipAward);
  router.patch("/awards/:id", requireRole("admin", "principal", "accounts"), updateScholarshipAward);

  return router;
}
