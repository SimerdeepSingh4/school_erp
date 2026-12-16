import { Router } from "express";
import {
  activateAccount,
  createForgotPasswordHandler,
  getMe,
  login,
  logout,
  rateLimitAuth,
  refresh,
  resetPassword,
  verifyEmail,
} from "../controllers/auth.controller.js";

export function createMongoAuthRouter({ requireAuth, onResetTokenIssued } = {}) {
  const router = Router();

  router.post("/login", rateLimitAuth("login", 30), login);
  router.post("/refresh", refresh);
  router.post("/logout", logout);
  router.post("/activate", rateLimitAuth("activate", 20), activateAccount);
  router.post(
    "/forgot-password",
    rateLimitAuth("forgot", 15),
    createForgotPasswordHandler({ onTokenIssued: onResetTokenIssued }),
  );
  router.post("/reset-password", rateLimitAuth("reset", 20), resetPassword);
  router.post("/verify-email", verifyEmail);

  router.get("/me", requireAuth, getMe);

  return router;
}
