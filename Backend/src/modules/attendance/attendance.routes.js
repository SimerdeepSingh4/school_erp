import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  correctAdminAttendance,
  getAdminAttendanceRegister,
  getDailyAttendanceReport,
  getMonthlyStudentReport,
  getOwnAttendance,
  getTeacherAttendanceRegister,
  grantTeacherPermission,
  listTeacherPermissions,
  revokeTeacherPermission,
  saveTeacherDraft,
  submitAdminAttendance,
  submitTeacherAttendance,
} from "./attendance.service.js";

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
  if (raw === undefined || raw === "") return undefined;
  return parsePositiveId(raw, field);
}

export function createAttendanceRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // Teacher endpoints
  router.get("/portal", async (req, res, next) => {
    try {
      const role = req.actor.roles.includes("student") ? "student" : req.actor.roles.includes("parent") ? "parent" : null;
      if (!role) throw new AppError(403, "FORBIDDEN", "You do not have permission to view attendance.");
      const result = await getOwnAttendance({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        role,
        date: req.query.date,
        month: req.query.month,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.get("/register", requireRole("teacher"), async (req, res, next) => {
    try {
      const result = await getTeacherAttendanceRegister({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        sectionId: parsePositiveId(req.query.sectionId, "sectionId"),
        academicSessionId: parseOptionalPositiveId(req.query.academicSessionId, "academicSessionId"),
        date: req.query.date,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.put("/drafts", requireRole("teacher"), async (req, res, next) => {
    try {
      const draft = await saveTeacherDraft({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        sectionId: parsePositiveId(req.body?.sectionId, "sectionId"),
        academicSessionId: parseOptionalPositiveId(req.body?.academicSessionId, "academicSessionId"),
        date: req.body?.date,
        entries: req.body?.entries,
      });
      return res.status(200).json({ draft });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/registers/submit", requireRole("teacher"), async (req, res, next) => {
    try {
      const result = await submitTeacherAttendance({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        sectionId: parsePositiveId(req.body?.sectionId, "sectionId"),
        academicSessionId: parseOptionalPositiveId(req.body?.academicSessionId, "academicSessionId"),
        date: req.body?.date,
        records: req.body?.records,
        expectedRevision: req.body?.expectedRevision,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  // Admin endpoints
  router.get("/admin/register", requireRole("admin"), async (req, res, next) => {
    try {
      const result = await getAdminAttendanceRegister({
        schoolId: req.actor.schoolId,
        sectionId: parsePositiveId(req.query.sectionId, "sectionId"),
        academicSessionId: parseOptionalPositiveId(req.query.academicSessionId, "academicSessionId"),
        date: req.query.date,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.post("/admin/registers/submit", requireRole("admin"), async (req, res, next) => {
    try {
      const result = await submitAdminAttendance({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        sectionId: parsePositiveId(req.body?.sectionId, "sectionId"),
        academicSessionId: parseOptionalPositiveId(req.body?.academicSessionId, "academicSessionId"),
        date: req.body?.date,
        records: req.body?.records,
      });
      return res.status(201).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/admin/registers/:registerId/correct", requireRole("admin"), async (req, res, next) => {
    try {
      const result = await correctAdminAttendance({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        registerId: parsePositiveId(req.params.registerId, "registerId"),
        updates: req.body?.updates,
        reason: req.body?.reason,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.get("/admin/permissions", requireRole("admin"), async (req, res, next) => {
    try {
      const permissions = await listTeacherPermissions({
        schoolId: req.actor.schoolId,
        academicSessionId: parseOptionalPositiveId(req.query.academicSessionId, "academicSessionId"),
      });
      return res.status(200).json({ permissions });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/admin/permissions", requireRole("admin"), async (req, res, next) => {
    try {
      const permission = await grantTeacherPermission({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        academicSessionId: parseOptionalPositiveId(req.body?.academicSessionId, "academicSessionId"),
        classId: parsePositiveId(req.body?.classId, "classId"),
        sectionId: parsePositiveId(req.body?.sectionId, "sectionId"),
        date: req.body?.date,
      });
      return res.status(201).json({ permission });
    } catch (error) {
      return next(error);
    }
  });

  router.delete("/admin/permissions/:permissionId", requireRole("admin"), async (req, res, next) => {
    try {
      const permission = await revokeTeacherPermission({
        schoolId: req.actor.schoolId,
        appUserId: req.actor.appUserId,
        permissionId: parsePositiveId(req.params.permissionId, "permissionId"),
      });
      return res.status(200).json({ permission });
    } catch (error) {
      return next(error);
    }
  });

  // Reports
  router.get("/reports/daily", requireRole("admin"), async (req, res, next) => {
    try {
      const rows = await getDailyAttendanceReport({
        schoolId: req.actor.schoolId,
        academicSessionId: parseOptionalPositiveId(req.query.academicSessionId, "academicSessionId"),
        classId: parseOptionalPositiveId(req.query.classId, "classId"),
        sectionId: parseOptionalPositiveId(req.query.sectionId, "sectionId"),
        date: req.query.date,
      });
      return res.status(200).json({ rows });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/reports/monthly", requireRole("admin"), async (req, res, next) => {
    try {
      const students = await getMonthlyStudentReport({
        schoolId: req.actor.schoolId,
        academicSessionId: parsePositiveId(req.query.academicSessionId, "academicSessionId"),
        sectionId: parsePositiveId(req.query.sectionId, "sectionId"),
        month: req.query.month,
      });
      return res.status(200).json({ students });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
