import { progressionRouter } from "./modules/students/progression.routes.js";
import { studentDashboardRouter } from "./modules/students/student-dashboard.routes.js";
import { invitationRouter } from "./modules/admin/invitations.routes.js";
import { academicRouter } from "./modules/students/academic.routes.js";
import { studentServicesRouter } from "./modules/students/student-services.routes.js";
import { createStudentsRouter } from "./modules/students/students.routes.js";
import cors from "cors";
import express from "express";
import config from "./config/config.js";
import { checkDatabaseReady, query } from "./db/client.js";
import {
  checkStorageReady,
  deleteObject,
  downloadObject,
  getPresignedObjectUrl,
  uploadObject,
} from "./integrations/storage.js";
import {
  AppError,
  errorHandler,
  notFoundHandler,
  requestContext,
} from "./middleware/requestContext.js";
import { createRequireAuth } from "./middleware/auth.js";
import { createAdminRouter } from "./modules/admin/admin.routes.js";
import { createAdmissionsRouter } from "./modules/admissions/admissions.routes.js";
import { createAcademicsRouter } from "./modules/academics/academics.routes.js";
import { createAssessmentRouter } from "./modules/assessment/assessment.routes.js";
import { createAttendanceRouter } from "./modules/attendance/attendance.routes.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createSetupRouter } from "./modules/setup/setup.routes.js";
import { createTeacherRouter } from "./modules/teacher/teacher.routes.js";
import { createTimetableRouter } from "./modules/timetable/timetable.routes.js";

/**
 * Register fixture endpoints strictly for isolated integration tests before login ships.
 * @param {import("express").Express} app
 */
function registerTestRoutes(app) {
  app.post("/api/v1/_test/schools", async (req, res, next) => {
    try {
      const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";

      const fields = [];
      if (!code) fields.push({ field: "code", message: "School code is required." });
      if (!name) fields.push({ field: "name", message: "School name is required." });
      if (fields.length > 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid school payload.", fields);
      }

      const result = await query(
        `INSERT INTO schools (code, name)
         VALUES ($1, $2)
         RETURNING id, code, name, created_at`,
        [code, name]
      );

      return res.status(201).json({ school: result.rows[0] });
    } catch (error) {
      return next(error);
    }
  });

  app.get("/api/v1/_test/schools/:schoolId", async (req, res, next) => {
    try {
      const schoolId = Number.parseInt(req.params.schoolId, 10);
      if (!Number.isInteger(schoolId) || schoolId <= 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid school identifier.", [
          { field: "schoolId", message: "Must be a positive integer." },
        ]);
      }

      const result = await query(
        `SELECT id, code, name, created_at
         FROM schools
         WHERE id = $1`,
        [schoolId]
      );

      if (result.rowCount === 0) {
        throw new AppError(404, "SCHOOL_NOT_FOUND", "School record not found.");
      }

      return res.json({ school: result.rows[0] });
    } catch (error) {
      return next(error);
    }
  });

  app.delete("/api/v1/_test/schools/:schoolId", async (req, res, next) => {
    try {
      const schoolId = Number.parseInt(req.params.schoolId, 10);
      if (!Number.isInteger(schoolId) || schoolId <= 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid school identifier.");
      }

      const result = await query(
        "DELETE FROM schools WHERE id = $1 RETURNING id",
        [schoolId]
      );
      if (result.rowCount === 0) {
        throw new AppError(404, "SCHOOL_NOT_FOUND", "School record not found.");
      }

      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  });

  app.post("/api/v1/_test/objects", async (req, res, next) => {
    let uploadedKey = null;
    try {
      const objectKey =
        typeof req.body?.objectKey === "string" ? req.body.objectKey.trim() : "";
      const contentType =
        typeof req.body?.contentType === "string"
          ? req.body.contentType.trim()
          : "text/plain";
      const contentBase64 =
        typeof req.body?.contentBase64 === "string" ? req.body.contentBase64 : "";
      const schoolId =
        req.body?.schoolId !== undefined && req.body?.schoolId !== null
          ? Number.parseInt(String(req.body.schoolId), 10)
          : null;

      const fields = [];
      if (!objectKey) {
        fields.push({ field: "objectKey", message: "Object key is required." });
      }
      if (!contentBase64) {
        fields.push({ field: "contentBase64", message: "Content is required." });
      }
      if (fields.length > 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid object payload.", fields);
      }

      const payload = Buffer.from(contentBase64, "base64");
      await uploadObject(objectKey, payload, { contentType });
      uploadedKey = objectKey;

      const insertResult = await query(
        `INSERT INTO stored_objects (school_id, bucket, object_key, content_type, size_bytes)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, school_id, bucket, object_key, content_type, size_bytes, audience, published, created_at`,
        [schoolId, config.STORAGE_BUCKET, objectKey, contentType, payload.length]
      );

      const presignedUrl = await getPresignedObjectUrl(objectKey, 300);
      return res.status(201).json({
        object: insertResult.rows[0],
        presignedUrl,
      });
    } catch (error) {
      if (uploadedKey) {
        try {
          await deleteObject(uploadedKey);
        } catch {
          // Best-effort cleanup if database persistence fails after storage upload.
        }
      }
      return next(error);
    }
  });

  app.get("/api/v1/_test/objects/:objectId", async (req, res, next) => {
    try {
      const objectId = Number.parseInt(req.params.objectId, 10);
      if (!Number.isInteger(objectId) || objectId <= 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid object identifier.");
      }

      const result = await query(
        `SELECT id, school_id, bucket, object_key, content_type, size_bytes, audience, published, created_at
         FROM stored_objects
         WHERE id = $1`,
        [objectId]
      );

      if (result.rowCount === 0) {
        throw new AppError(404, "OBJECT_NOT_FOUND", "Stored object metadata not found.");
      }

      const record = result.rows[0];
      const presignedUrl = await getPresignedObjectUrl(record.object_key, 300);
      return res.json({ object: record, presignedUrl });
    } catch (error) {
      return next(error);
    }
  });

  app.get("/api/v1/_test/objects/:objectId/content", async (req, res, next) => {
    try {
      const objectId = Number.parseInt(req.params.objectId, 10);
      if (!Number.isInteger(objectId) || objectId <= 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid object identifier.");
      }

      const result = await query(
        `SELECT object_key, content_type
         FROM stored_objects
         WHERE id = $1`,
        [objectId]
      );

      if (result.rowCount === 0) {
        throw new AppError(404, "OBJECT_NOT_FOUND", "Stored object metadata not found.");
      }

      const { object_key: objectKey, content_type: contentType } = result.rows[0];
      const downloaded = await downloadObject(objectKey);
      res.setHeader("content-type", contentType || downloaded.contentType || "application/octet-stream");
      return res.status(200).send(downloaded.bytes);
    } catch (error) {
      return next(error);
    }
  });

  app.delete("/api/v1/_test/objects/:objectId", async (req, res, next) => {
    try {
      const objectId = Number.parseInt(req.params.objectId, 10);
      if (!Number.isInteger(objectId) || objectId <= 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid object identifier.");
      }

      const result = await query(
        "DELETE FROM stored_objects WHERE id = $1 RETURNING object_key",
        [objectId]
      );

      if (result.rowCount === 0) {
        throw new AppError(404, "OBJECT_NOT_FOUND", "Stored object metadata not found.");
      }

      await deleteObject(result.rows[0].object_key);
      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  });
}

/**
 * Assemble the Express application without binding a network port on import.
 * @param {{ enableTestRoutes?: boolean, enableDevSetupDelete?: boolean, verifyToken?: (token: string) => Promise<Record<string, unknown>> }} [options]
 */
export function createApp({
  enableTestRoutes = false,
  enableDevSetupDelete = false,
  verifyToken,
  provisionAuthUser,
} = {}) {
  const app = express();
  const requireAuth = createRequireAuth({ verifyToken });

  app.disable("x-powered-by");
  app.use(requestContext);
  app.use(
    cors({
      origin: config.CORS_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "2mb" }));

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.get("/ready", async (req, res) => {
    const [dbCheck, storageCheck] = await Promise.allSettled([
      checkDatabaseReady(5000),
      checkStorageReady(5000),
    ]);

    const services = {
      postgres: dbCheck.status === "fulfilled" ? "ok" : "unavailable",
      objectStorage: storageCheck.status === "fulfilled" ? "ok" : "unavailable",
    };

    if (
      services.postgres !== "ok" ||
      services.objectStorage !== "ok"
    ) {
      return res.status(503).json({
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "One or more required Neon services are not ready.",
          requestId: req.requestId || null,
        },
        services,
      });
    }

    return res.status(200).json({
      status: "ready",
      services,
    });
  });

  app.use("/api/v1/auth", createAuthRouter({
    requireAuth: createRequireAuth({ verifyToken, includeSchool: true }),
  }));
  const identityAuth = createRequireAuth({ verifyToken, identityOnly: true });
  app.use("/api/v1/invitations",invitationRouter({requireAuth,identityAuth}));
  app.use("/api/v1/student", studentDashboardRouter({identityAuth}));
  app.use("/api/v1/admin", createAdminRouter({ requireAuth, provisionAuthUser }));
  app.use("/api/v1/admissions", createAdmissionsRouter({ requireAuth }));
  app.use("/api/v1/academics", createAcademicsRouter({ requireAuth }));
  app.use("/api/v1/assessment", createAssessmentRouter({ requireAuth }));
  app.use("/api/v1/setup", createSetupRouter({
    requireAuth,
    clearSetupEnabled: enableDevSetupDelete && config.NODE_ENV === "development",
  }));
  app.use("/api/v1/progression",progressionRouter({requireAuth}));
  app.use("/api/v1/academics",academicRouter({requireAuth}));
  app.use("/api/v1/student-services", studentServicesRouter({requireAuth}));
  app.use("/api/v1/students", createStudentsRouter({requireAuth}));
  app.use("/api/v1/teacher", createTeacherRouter({ requireAuth }));
  app.use("/api/v1/attendance", createAttendanceRouter({ requireAuth }));
  app.use("/api/v1/timetable", createTimetableRouter({ requireAuth }));

  if (enableTestRoutes) {
    registerTestRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp({ enableDevSetupDelete: process.argv.includes("--dev-setup-delete") });
export default app;
