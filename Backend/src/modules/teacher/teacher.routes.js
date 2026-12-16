import { roster } from "../students/students.routes.js";
import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  checkTeacherAssignment,
  getTeacherWorkspace,
  listAssignmentsForTeacher,
} from "../setup/setup.service.js";
import { getTeacherSectionRoster } from "../attendance/attendance.service.js";

function parsePositiveId(raw, field) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
      { field, message: "Must be a positive integer." },
    ]);
  }
  return value;
}

function parseOptionalPositiveId(raw, field) {
  if (raw === undefined) return undefined;
  return parsePositiveId(raw, field);
}

function requireAssignment(assignment) {
  if (!assignment) {
    throw new AppError(
      403,
      "TEACHER_ASSIGNMENT_REQUIRED",
      "You are not assigned to this class and section."
    );
  }
  return assignment;
}

/**
 * Assemble teacher assignment routes under /api/v1/teacher.
 * @param {{ requireAuth: import("express").RequestHandler }} deps
 */
export function createTeacherRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole("teacher"));

  router.get("/sections/:sectionId/roster", roster);
  router.get("/workspace", async (req, res) => {
    res.json(await getTeacherWorkspace(req.actor.schoolId, req.actor.appUserId));
  });

  router.get("/assignments", async (req, res, next) => {
    try {
      const academicSessionId = parseOptionalPositiveId(
        req.query.academicSessionId,
        "academicSessionId"
      );
      const result = await listAssignmentsForTeacher({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        academicSessionId,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.get("/assignments/check", async (req, res, next) => {
    try {
      const academicSessionId = parseOptionalPositiveId(
        req.query.academicSessionId,
        "academicSessionId"
      );
      const classId = parsePositiveId(req.query.classId, "classId");
      const sectionId = parsePositiveId(req.query.sectionId, "sectionId");
      const subjectId = parseOptionalPositiveId(
        req.query.subjectId,
        "subjectId"
      );
      const assignment = requireAssignment(
        await checkTeacherAssignment({
          schoolId: req.actor.schoolId,
          appUserId: req.actor.appUserId,
          academicSessionId,
          classId,
          sectionId,
          subjectId,
        })
      );
      return res.status(200).json({ allowed: true, assignment });
    } catch (error) {
      return next(error);
    }
  });

  router.get(
    "/classes/:classId/sections/:sectionId/access",
    async (req, res, next) => {
      try {
        const classId = parsePositiveId(req.params.classId, "classId");
        const sectionId = parsePositiveId(req.params.sectionId, "sectionId");
        const academicSessionId = parseOptionalPositiveId(
          req.query.academicSessionId,
          "academicSessionId"
        );
        const subjectId = parseOptionalPositiveId(
          req.query.subjectId,
          "subjectId"
        );
        const assignment = requireAssignment(
          await checkTeacherAssignment({
            schoolId: req.actor.schoolId,
            appUserId: req.actor.appUserId,
            academicSessionId,
            classId,
            sectionId,
            subjectId,
          })
        );
        return res.status(200).json({ allowed: true, assignment });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.get("/sections/:sectionId/roster", async (req, res, next) => {
    try {
      const sectionId = parsePositiveId(req.params.sectionId, "sectionId");
      const academicSessionId = parseOptionalPositiveId(
        req.query.academicSessionId,
        "academicSessionId",
      );
      const roster = await getTeacherSectionRoster({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        sectionId,
        academicSessionId,
        date: req.query.date,
      });
      return res.status(200).json(roster);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
