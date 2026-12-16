import { Router } from "express";

/**
 * Assemble authentication routes under /api/v1/auth.
 * @param {{ requireAuth: import("express").RequestHandler }} deps
 */
export function createAuthRouter({ requireAuth }) {
  const router = Router();

  router.get("/me", requireAuth, (req, res) => {
    res.status(200).json({
      user: {
        id: req.actor.appUserId,
        schoolId: req.actor.schoolId,
        email: req.actor.email,
        fullName: req.actor.fullName,
        roles: req.actor.roles,
        limits: req.actor.limits,
      },
      ...(req.actor.school ? { school: req.actor.school } : {}),
    });
  });

  return router;
}
