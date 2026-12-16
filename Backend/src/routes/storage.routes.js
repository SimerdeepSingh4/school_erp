import { serveSignedDownload } from "../integrations/storage.js";
import { Router } from "express";
import {
  createObjectMetadata,
  getObjectPresign,
  removeObjectMetadata,
} from "../controllers/storage.controller.js";
import { requireRole } from "../middleware/requireRole.js";

export function createMongoStorageRouter({ requireAuth }) {
  const router = Router();
  router.get("/download/:token", serveSignedDownload);
  router.use(requireAuth, requireRole("admin", "admissions", "registrar", "teacher"));
  router.post("/objects", createObjectMetadata);
  router.get("/objects/:objectId/presign", getObjectPresign);
  router.delete("/objects/:objectId", removeObjectMetadata);
  return router;
}
