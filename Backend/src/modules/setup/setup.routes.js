import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/requestContext.js";
import {
  createAcademicSession,
  createClass,
  createClassSetup,
  createCommonPreset,
  createRoom,
  createRoomsBulk,
  createSection,
  createStaffIdentity,
  createSubject,
  createTeacherAssignment,
  createTeacherAssignmentsBulk,
  deleteClass,
  deleteSection,
  activateAcademicSession,
  closeAcademicSession,
  clearSchoolSetup,
  getAcademicSession,
  getAcademicSessionHistory,
  getAuditEvent,
  getAuditRecordHistory,
  getSectionCapacity,
  getSectionCapacitySummary,
  getClass,
  getCurrentAcademicSession,
  getRoom,
  getSchoolSetup,
  getSection,
  getStaffIdentity,
  getSubject,
  getTeacherAssignment,
  getTeacherAssignmentHistory,
  getTeacherWorkload,
  listAcademicSessions,
  listAuditEvents,
  listClasses,
  listClassSubjects,
  listRooms,
  listSections,
  listStaffIdentities,
  listSubjects,
  listTeacherAssignments,
  updateAcademicSession,
  updateClass,
  updateRoom,
  updateSection,
  updateSectionCapacity,
  updateStaffIdentity,
  updateSubject,
  updateTeacherAssignment,
  setClassSubjects,
  saveSubjectPreset,
} from "./setup.service.js";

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

function parseOptionalBoolean(raw, field) {
  if (raw === undefined) return undefined;
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}.`, [
    { field, message: "Must be true or false." },
  ]);
}

function parseLimit(raw) {
  if (raw === undefined) return 50;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid limit.", [
      { field: "limit", message: "Must be an integer from 1 to 100." },
    ]);
  }
  return value;
}

function routeId(req, field) {
  return parsePositiveId(req.params[field], field);
}

/**
 * Assemble school setup routes under /api/v1/setup.
 * @param {{ requireAuth: import("express").RequestHandler, clearSetupEnabled?: boolean }} deps
 */
export function createSetupRouter({ requireAuth, clearSetupEnabled = false }) {
  const router = Router();
  router.use(requireAuth, requireRole("admin"));

  router.get("/workspace", async (req, res) => {
    res.json({ ...await getSchoolSetup(req.actor.schoolId), clearSetupEnabled });
  });
  if (clearSetupEnabled) {
    router.delete("/development/workspace", async (req, res) => {
      await clearSchoolSetup(req.actor.schoolId, req.actor.appUserId);
      res.status(204).end();
    });
  }
  router.post("/class-setup", async (req, res) => {
    res.status(201).json(await createClassSetup(req.actor.schoolId, req.body));
  });
  router.post("/rooms/bulk", async (req, res) => {
    res.status(201).json({ rooms: await createRoomsBulk(req.actor.schoolId, req.body) });
  });
  router.post("/subject-presets/starter", async (req, res) => {
    res.status(201).json({ preset: await createCommonPreset(req.actor.schoolId) });
  });
  router.post("/subject-presets", async (req, res) => {
    res.status(201).json({ preset: await saveSubjectPreset(req.actor.schoolId, req.body) });
  });
  router.patch("/subject-presets/:presetId", async (req, res) => {
    res.json({ preset: await saveSubjectPreset(req.actor.schoolId, req.body, routeId(req, "presetId")) });
  });

  router.get("/sessions", async (req, res, next) => {
    try {
      const sessions = await listAcademicSessions(req.actor.schoolId);
      return res.status(200).json({ sessions });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/sessions/current", async (req, res, next) => {
    try {
      const session = await getCurrentAcademicSession(req.actor.schoolId);
      return res.status(200).json({ session });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/sessions", async (req, res, next) => {
    try {
      const session = await createAcademicSession(
        req.actor.schoolId,
        req.actor.appUserId,
        req.body
      );
      return res.status(201).json({ session });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/sessions/:sessionId", async (req, res, next) => {
    try {
      const sessionId = routeId(req, "sessionId");
      const session = await getAcademicSession(req.actor.schoolId, sessionId);
      return res.status(200).json({ session });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/sessions/:sessionId", async (req, res, next) => {
    try {
      const sessionId = routeId(req, "sessionId");
      const session = await updateAcademicSession(
        req.actor.schoolId,
        req.actor.appUserId,
        sessionId,
        req.body
      );
      return res.status(200).json({ session });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/sessions/:sessionId/current", async (req, res, next) => {
    try {
      const sessionId = routeId(req, "sessionId");
      const session = await activateAcademicSession(
        req.actor.schoolId,
        req.actor.appUserId,
        sessionId
      );
      return res.status(200).json({ session });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/sessions/:sessionId/activate", async (req, res, next) => {
    try {
      const sessionId = routeId(req, "sessionId");
      const session = await activateAcademicSession(
        req.actor.schoolId,
        req.actor.appUserId,
        sessionId
      );
      return res.status(200).json({ session });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/sessions/:sessionId/close", async (req, res, next) => {
    try {
      const sessionId = routeId(req, "sessionId");
      const session = await closeAcademicSession(
        req.actor.schoolId,
        req.actor.appUserId,
        sessionId
      );
      return res.status(200).json({ session });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/sessions/:sessionId/history", async (req, res, next) => {
    try {
      const sessionId = routeId(req, "sessionId");
      const history = await getAcademicSessionHistory(
        req.actor.schoolId,
        sessionId
      );
      return res.status(200).json({ history });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/classes", async (req, res, next) => {
    try {
      const classes = await listClasses(req.actor.schoolId);
      return res.status(200).json({ classes });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/classes", async (req, res, next) => {
    try {
      const schoolClass = await createClass(req.actor.schoolId, req.body);
      return res.status(201).json({ class: schoolClass });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/classes/:classId", async (req, res, next) => {
    try {
      const classId = routeId(req, "classId");
      const schoolClass = await getClass(req.actor.schoolId, classId);
      return res.status(200).json({ class: schoolClass });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/classes/:classId", async (req, res, next) => {
    try {
      const classId = routeId(req, "classId");
      const schoolClass = await updateClass(
        req.actor.schoolId,
        classId,
        req.body
      );
      return res.status(200).json({ class: schoolClass });
    } catch (error) {
      return next(error);
    }
  });

  router.delete("/classes/:classId", async (req, res) => {
    await deleteClass(req.actor.schoolId, req.actor.appUserId, routeId(req, "classId"));
    res.status(204).end();
  });

  router.get("/classes/:classId/sections", async (req, res, next) => {
    try {
      const classId = routeId(req, "classId");
      const academicSessionId = parseOptionalPositiveId(
        req.query.academicSessionId,
        "academicSessionId"
      );
      await getClass(req.actor.schoolId, classId);
      const sections = await listSections(
        req.actor.schoolId,
        classId,
        academicSessionId
      );
      return res.status(200).json({ sections });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/sections", async (req, res, next) => {
    try {
      const academicSessionId = parseOptionalPositiveId(
        req.query.academicSessionId,
        "academicSessionId"
      );
      const sections = await listSections(
        req.actor.schoolId,
        undefined,
        academicSessionId
      );
      return res.status(200).json({ sections });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/sections/capacity-summary", async (req, res, next) => {
    try {
      const academicSessionId = parseOptionalPositiveId(
        req.query.academicSessionId,
        "academicSessionId"
      );
      const summary = await getSectionCapacitySummary(
        req.actor.schoolId,
        academicSessionId
      );
      return res.status(200).json({ summary });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/sections/available-seats", async (req, res, next) => {
    try {
      const academicSessionId = parseOptionalPositiveId(
        req.query.academicSessionId,
        "academicSessionId"
      );
      const summary = await getSectionCapacitySummary(
        req.actor.schoolId,
        academicSessionId
      );
      return res.status(200).json({
        sections: summary,
        enrollmentTrackingAvailable: false,
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/sections", async (req, res, next) => {
    try {
      const section = await createSection(req.actor.schoolId, req.body);
      return res.status(201).json({ section });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/sections/:sectionId/capacity", async (req, res, next) => {
    try {
      const sectionId = routeId(req, "sectionId");
      const capacity = await getSectionCapacity(
        req.actor.schoolId,
        sectionId
      );
      return res.status(200).json({ capacity });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/sections/:sectionId/capacity", async (req, res, next) => {
    try {
      const sectionId = routeId(req, "sectionId");
      const capacity = await updateSectionCapacity(
        req.actor.schoolId,
        sectionId,
        req.body
      );
      return res.status(200).json({ capacity });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/sections/:sectionId", async (req, res, next) => {
    try {
      const sectionId = routeId(req, "sectionId");
      const section = await getSection(req.actor.schoolId, sectionId);
      return res.status(200).json({ section });
    } catch (error) {
      return next(error);
    }
  });

  router.delete("/sections/:sectionId", async (req, res) => {
    await deleteSection(req.actor.schoolId, req.actor.appUserId, routeId(req, "sectionId"));
    res.status(204).end();
  });

  router.patch("/sections/:sectionId", async (req, res, next) => {
    try {
      const sectionId = routeId(req, "sectionId");
      const section = await updateSection(
        req.actor.schoolId,
        sectionId,
        req.body
      );
      return res.status(200).json({ section });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/classes/:classId/subjects", async (req, res, next) => {
    try {
      const classId = routeId(req, "classId");
      const academicSessionId = parsePositiveId(
        req.query.academicSessionId,
        "academicSessionId"
      );
      const subjects = await listClassSubjects(
        req.actor.schoolId,
        classId,
        academicSessionId
      );
      return res.status(200).json({ subjects });
    } catch (error) {
      return next(error);
    }
  });

  router.put("/classes/:classId/subjects", async (req, res, next) => {
    try {
      const classId = routeId(req, "classId");
      const subjects = await setClassSubjects(
        req.actor.schoolId,
        classId,
        req.body
      );
      return res.status(200).json({ subjects });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/subjects", async (req, res, next) => {
    try {
      const subjects = await listSubjects(req.actor.schoolId);
      return res.status(200).json({ subjects });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/subjects", async (req, res, next) => {
    try {
      const subject = await createSubject(req.actor.schoolId, req.body);
      return res.status(201).json({ subject });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/subjects/:subjectId", async (req, res, next) => {
    try {
      const subjectId = routeId(req, "subjectId");
      const subject = await getSubject(req.actor.schoolId, subjectId);
      return res.status(200).json({ subject });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/subjects/:subjectId", async (req, res, next) => {
    try {
      const subjectId = routeId(req, "subjectId");
      const subject = await updateSubject(
        req.actor.schoolId,
        subjectId,
        req.body
      );
      return res.status(200).json({ subject });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/rooms", async (req, res, next) => {
    try {
      const rooms = await listRooms(req.actor.schoolId);
      return res.status(200).json({ rooms });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/rooms", async (req, res, next) => {
    try {
      const room = await createRoom(req.actor.schoolId, req.body);
      return res.status(201).json({ room });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/rooms/:roomId", async (req, res, next) => {
    try {
      const roomId = routeId(req, "roomId");
      const room = await getRoom(req.actor.schoolId, roomId);
      return res.status(200).json({ room });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/rooms/:roomId", async (req, res, next) => {
    try {
      const roomId = routeId(req, "roomId");
      const room = await updateRoom(req.actor.schoolId, roomId, req.body);
      return res.status(200).json({ room });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/staff-identities", async (req, res, next) => {
    try {
      const staffIdentities = await listStaffIdentities(req.actor.schoolId);
      return res.status(200).json({ staffIdentities });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/staff-identities", async (req, res, next) => {
    try {
      const staffIdentity = await createStaffIdentity(
        req.actor.schoolId,
        req.body,
        req.actor.appUserId
      );
      return res.status(201).json({ staffIdentity });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/staff-identities/:staffIdentityId", async (req, res, next) => {
    try {
      const staffIdentityId = routeId(req, "staffIdentityId");
      const staffIdentity = await getStaffIdentity(
        req.actor.schoolId,
        staffIdentityId
      );
      return res.status(200).json({ staffIdentity });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/staff-identities/:staffIdentityId", async (req, res, next) => {
    try {
      const staffIdentityId = routeId(req, "staffIdentityId");
      const staffIdentity = await updateStaffIdentity(
        req.actor.schoolId,
        staffIdentityId,
        req.body
      );
      return res.status(200).json({ staffIdentity });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/teacher-assignments", async (req, res, next) => {
    try {
      const filters = {
        staffIdentityId: parseOptionalPositiveId(
          req.query.staffIdentityId,
          "staffIdentityId"
        ),
        academicSessionId: parseOptionalPositiveId(
          req.query.academicSessionId,
          "academicSessionId"
        ),
        classId: parseOptionalPositiveId(req.query.classId, "classId"),
        sectionId: parseOptionalPositiveId(req.query.sectionId, "sectionId"),
        subjectId: parseOptionalPositiveId(req.query.subjectId, "subjectId"),
        isActive: parseOptionalBoolean(req.query.isActive, "isActive"),
      };
      const assignments = await listTeacherAssignments(
        req.actor.schoolId,
        filters
      );
      return res.status(200).json({ assignments });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/teacher-assignments/workload", async (req, res, next) => {
    try {
      const academicSessionId = parseOptionalPositiveId(
        req.query.academicSessionId,
        "academicSessionId"
      );
      const staffIdentityId = parseOptionalPositiveId(
        req.query.staffIdentityId,
        "staffIdentityId"
      );
      const result = await getTeacherWorkload(req.actor.schoolId, {
        academicSessionId,
        staffIdentityId,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.get("/teacher-assignments/history", async (req, res, next) => {
    try {
      const filters = {
        staffIdentityId: parseOptionalPositiveId(
          req.query.staffIdentityId,
          "staffIdentityId"
        ),
        academicSessionId: parseOptionalPositiveId(
          req.query.academicSessionId,
          "academicSessionId"
        ),
        classId: parseOptionalPositiveId(req.query.classId, "classId"),
        sectionId: parseOptionalPositiveId(req.query.sectionId, "sectionId"),
        subjectId: parseOptionalPositiveId(req.query.subjectId, "subjectId"),
      };
      const assignments = await listTeacherAssignments(
        req.actor.schoolId,
        filters
      );
      return res.status(200).json({ assignments });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/teacher-assignments/bulk", async (req, res, next) => {
    try {
      const result = await createTeacherAssignmentsBulk(
        req.actor.schoolId,
        req.actor.appUserId,
        req.body
      );
      return res.status(201).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.post("/teacher-assignments", async (req, res, next) => {
    try {
      const assignment = await createTeacherAssignment(
        req.actor.schoolId,
        req.actor.appUserId,
        req.body
      );
      return res.status(201).json({ assignment });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/teacher-assignments/:assignmentId", async (req, res, next) => {
    try {
      const assignmentId = routeId(req, "assignmentId");
      const assignment = await getTeacherAssignment(
        req.actor.schoolId,
        assignmentId
      );
      return res.status(200).json({ assignment });
    } catch (error) {
      return next(error);
    }
  });

  router.get(
    "/teacher-assignments/:assignmentId/history",
    async (req, res, next) => {
      try {
        const assignmentId = routeId(req, "assignmentId");
        const history = await getTeacherAssignmentHistory(
          req.actor.schoolId,
          assignmentId
        );
        return res.status(200).json({ history });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.patch("/teacher-assignments/:assignmentId", async (req, res, next) => {
    try {
      const assignmentId = routeId(req, "assignmentId");
      const assignment = await updateTeacherAssignment(
        req.actor.schoolId,
        req.actor.appUserId,
        assignmentId,
        req.body
      );
      return res.status(200).json({ assignment });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/audit-events", async (req, res, next) => {
    try {
      const events = await listAuditEvents(req.actor.schoolId, {
        action:
          typeof req.query.action === "string" ? req.query.action : undefined,
        targetType:
          typeof req.query.targetType === "string"
            ? req.query.targetType
            : undefined,
        targetId:
          typeof req.query.targetId === "string"
            ? req.query.targetId
            : undefined,
        limit: parseLimit(req.query.limit),
        beforeId: parseOptionalPositiveId(req.query.beforeId, "beforeId"),
      });
      return res.status(200).json({ events });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/audit-events/records/:targetType/:targetId", async (req, res, next) => {
    try {
      const events = await getAuditRecordHistory(
        req.actor.schoolId,
        req.params.targetType,
        req.params.targetId
      );
      return res.status(200).json({ events });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/audit-events/:auditId", async (req, res, next) => {
    try {
      const auditId = routeId(req, "auditId");
      const event = await getAuditEvent(req.actor.schoolId, auditId);
      return res.status(200).json({ event });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
