import { createPublicationsRouter } from "./publications.routes.js";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import config from "../config/config.js";
import { checkMongoReady } from "../config/db.js";
import { createMongoRequireAuth } from "../controllers/auth.controller.js";
import { checkStorageReady } from "../integrations/storage.js";
import { errorHandler, notFoundHandler, requestContext } from "../middleware/requestContext.js";
import { createMongoAdminRouter } from "./admin.routes.js";
import { createMongoAdmissionsRouter } from "./admissions.routes.js";
import { createMongoAssessmentRouter } from "./assessment.routes.js";
import { createMongoAttendanceRouter } from "./attendance.routes.js";
import { createMongoAuthRouter } from "./auth.routes.js";
import { createMongoInvitationRouter } from "./invitations.routes.js";
import { createMongoLeaveRouter } from "./leave.routes.js";
import { createClassTeacherRouter, createParentPortalRouter } from "./classTeacher.routes.js";
import { createMongoPayrollRouter } from "./payroll.routes.js";
import { createMongoHrRouter } from "./hr.routes.js";
import { createMongoExpensesRouter } from "./expenses.routes.js";
import { createMongoInventoryRouter } from "./inventory.routes.js";
import { createMongoTransportRouter } from "./transport.routes.js";
import { createFrontOfficeRouter } from "./frontOffice.routes.js";
import { createInfirmaryRouter } from "./infirmary.routes.js";
import { createDocumentTemplatesRouter } from "./documentTemplates.routes.js";
import { createScholarshipsRouter } from "./scholarships.routes.js";
import { createAccountingRouter } from "./accounting.routes.js";
import { createMongoAIRouter } from "./ai.routes.js";
import { createMongoOperationsRouter } from "./operations.routes.js";
import { createMongoProgressionRouter } from "./progression.routes.js";
import { createMongoServicesRouter } from "./services.routes.js";
import { createMongoSetupRouter } from "./setup.routes.js";
import { createMongoStorageRouter } from "./storage.routes.js";
import { createMongoParentRouter } from "./parent.routes.js";
import { createWorkspaceNotificationsRouter } from "./workspaceNotifications.routes.js";
import { createMongoStudentDashboardRouter } from "./studentDashboard.routes.js";
import { createMongoStudentsRouter } from "./students.routes.js";
import { createMongoTeacherRouter } from "./teacher.routes.js";
import { createMongoTimetableRouter } from "./timetable.routes.js";
import { createFeesRouter } from "./fees.routes.js";
import { handleRazorpayWebhook } from "../controllers/fees.controller.js";

export function createMongoApp({ verifyToken, provisionAuthUser, onResetTokenIssued } = {}) {
  const app = express();
  const requireAuth = createMongoRequireAuth({ verifyToken });
  const identityAuth = createMongoRequireAuth({ verifyToken, identityOnly: true });

  app.disable("x-powered-by");
  app.use(requestContext);
  app.use(cors({ origin: config.CORS_ORIGIN, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({
    limit: "2mb",
    verify: (req, _res, buf) => {
      if (req.originalUrl?.startsWith("/api/v1/fees/webhooks/")) {
        req.rawBody = buf.toString("utf8");
      }
    },
  }));

  app.get("/health", (_req, res) => res.status(200).json({ status: "ok" }));
  app.get("/ready", async (_req, res) => {
    const [mongoCheck, storageCheck] = await Promise.allSettled([
      checkMongoReady(5000),
      checkStorageReady(5000),
    ]);
    const services = {
      mongodb: mongoCheck.status === "fulfilled" ? "ok" : "unavailable",
      objectStorage: storageCheck.status === "fulfilled" ? "ok" : "unavailable",
    };
    if (services.mongodb !== "ok" || services.objectStorage !== "ok") {
      return res.status(503).json({ status: "unavailable", services });
    }
    return res.status(200).json({ status: "ready", services });
  });

  app.use(
    "/api/v1/auth",
    createMongoAuthRouter({
      requireAuth: createMongoRequireAuth({ verifyToken, includeSchool: true }),
      onResetTokenIssued,
    }),
  );
  app.use("/api/v1/admin", createMongoAdminRouter({ requireAuth, provisionAuthUser }));
  app.post("/api/v1/fees/webhooks/razorpay", handleRazorpayWebhook);
  app.use("/api/v1/fees", createFeesRouter({ requireAuth }));
  app.use("/api/v1/invitations", createMongoInvitationRouter({ requireAuth, identityAuth }));
  app.use("/api/v1/storage", createMongoStorageRouter({ requireAuth }));
  app.use("/api/v1/setup", createMongoSetupRouter({ requireAuth }));
  app.use("/api/v1/admissions", createMongoAdmissionsRouter({ requireAuth }));
  app.use("/api/v1/students", createMongoStudentsRouter({ requireAuth }));
  app.use("/api/v1/teacher", createMongoTeacherRouter({ requireAuth }));
  app.use("/api/v1/class-teacher", createClassTeacherRouter({ requireAuth }));
  app.use("/api/v1/parent", createParentPortalRouter({ requireAuth }));
  app.use("/api/v1/payroll", createMongoPayrollRouter({ requireAuth }));
  app.use("/api/v1/hr", createMongoHrRouter({ requireAuth }));
  app.use("/api/v1/expenses", createMongoExpensesRouter({ requireAuth }));
  app.use("/api/v1/inventory", createMongoInventoryRouter({ requireAuth }));
  app.use("/api/v1/transport", createMongoTransportRouter({ requireAuth }));
  app.use("/api/v1/front-office", createFrontOfficeRouter({ requireAuth }));
  app.use("/api/v1/infirmary", createInfirmaryRouter({ requireAuth }));
  app.use("/api/v1/document-templates", createDocumentTemplatesRouter({ requireAuth }));
  app.use("/api/v1/scholarships", createScholarshipsRouter({ requireAuth }));
  app.use("/api/v1/accounting", createAccountingRouter({ requireAuth }));
  app.use("/api/v1/ai", createMongoAIRouter({ requireAuth }));
  app.use("/api/v1/leaves", createMongoLeaveRouter({ requireAuth, identityAuth  }));
  app.use("/api/v1/operations", createMongoOperationsRouter({ requireAuth }));
  app.use("/api/v1/attendance", createMongoAttendanceRouter({ requireAuth, identityAuth }));
  app.use("/api/v1/parent", createMongoParentRouter({ identityAuth }));
  app.use("/api/v1/workspace-notifications", createWorkspaceNotificationsRouter({ requireAuth }));
  app.use("/api/v1/student", createMongoStudentDashboardRouter({ identityAuth }));
  app.use("/api/v1/timetable", createMongoTimetableRouter({ requireAuth, identityAuth }));
  app.use("/api/v1/assessment", createMongoAssessmentRouter({ requireAuth, identityAuth }));
  app.use("/api/v1/progression", createMongoProgressionRouter({ requireAuth }));
  app.use("/api/v1/services", createMongoServicesRouter({ requireAuth }));
  app.use("/api/v1/student-services", createMongoServicesRouter({ requireAuth }));
  app.use("/api/v1/academic", createMongoServicesRouter({ requireAuth }));
  app.use("/api/v1/academics", createPublicationsRouter({ requireAuth, identityAuth }));
  app.use("/api/v1/academics", createMongoServicesRouter({ requireAuth }));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export const createMongoSlice1App = createMongoApp;
