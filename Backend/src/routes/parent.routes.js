import { Router } from "express";
import {
  getParentChildren,
  getParentFees,
  markParentNotificationsRead,
} from "../controllers/parent.controller.js";

export function createMongoParentRouter({ identityAuth }) {
  const router = Router();
  router.use(identityAuth);

  router.get("/children", getParentChildren);
  router.get("/fees", getParentFees);
  router.post("/notifications/read", markParentNotificationsRead);

  return router;
}
