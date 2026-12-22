import { Router } from "express";
import { listStudentReleasedResults } from "../controllers/assessment.controller.js";
import { getStudentDashboard, getStudentMe } from "../controllers/attendance.controller.js";
import { listStudentLessonMaterials } from "../controllers/timetable.controller.js";
import { createStudentRazorpayOrder, getStudentFeeReceipt, getStudentFeeSummary, updateStudentGatewayOrderStatus, verifyStudentRazorpayPayment } from "../controllers/fees.controller.js";
import { cancelStudentLeave, createStudentLeave, downloadStudentLeaveAttachment, listStudentLeaves } from "../controllers/leave.controller.js";
import { changeStudentPassword, getStudentCalendar, getStudentNotifications, getStudentProfile } from "../controllers/studentPortalExtras.controller.js";
import {
  LibraryCopy,
  LibraryLoan,
  LibraryTitle,
  StudentAccess,
  StudentCertificate,
} from "../models/index.js";
import { AppError } from "../middleware/requestContext.js";

async function getStudentServices(req, res) {
  const access = await StudentAccess.findOne({
    authSubject: req.identity.subject,
    activatedAt: { $ne: null },
    revokedAt: null,
  }).lean();
  if (!access) {
    throw new AppError(403, "STUDENT_ACCESS_REQUIRED", "Activated student access is required.");
  }

  const [loans, certificates] = await Promise.all([
    LibraryLoan.find({ schoolId: access.schoolId, studentId: access.studentId })
      .sort({ issuedAt: -1, id: -1 })
      .lean(),
    StudentCertificate.find({ schoolId: access.schoolId, studentId: access.studentId })
      .sort({ issuedAt: -1, id: -1 })
      .lean(),
  ]);

  const copyIds = [...new Set(loans.map((l) => l.copyId).filter(Boolean))];
  const copies = copyIds.length
    ? await LibraryCopy.find({ schoolId: access.schoolId, id: { $in: copyIds } }).lean()
    : [];
  const titleIds = [...new Set(copies.map((c) => c.titleId).filter(Boolean))];
  const titles = titleIds.length
    ? await LibraryTitle.find({ schoolId: access.schoolId, id: { $in: titleIds } }).lean()
    : [];

  const copyById = new Map(copies.map((c) => [c.id, c]));
  const titleById = new Map(titles.map((t) => [t.id, t]));

  res.set("Cache-Control", "no-store").json({
    loans: loans.map((loan) => {
      const copy = copyById.get(loan.copyId);
      const title = copy ? titleById.get(copy.titleId) : null;
      return {
        id: loan.id,
        copyId: loan.copyId,
        accession: copy?.accessionNumber ?? "",
        title: title?.title ?? "Library book",
        author: title?.author ?? "",
        issuedAt: loan.issuedAt,
        dueOn: loan.dueOn,
        returnedAt: loan.returnedAt ?? null,
      };
    }),
    certificates: certificates.map((cert) => ({
      id: cert.id,
      kind: cert.kind,
      issuedAt: cert.issuedAt,
      snapshot: cert.snapshot ?? null,
    })),
  });
}

export function createMongoStudentDashboardRouter({ identityAuth }) {
  const router = Router();
  router.use(identityAuth);

  router.get("/me", getStudentMe);
  router.get("/dashboard", getStudentDashboard);
  router.get("/fees", getStudentFeeSummary);
  router.post("/fees/payments/order", createStudentRazorpayOrder);
  router.post("/fees/payments/verify", verifyStudentRazorpayPayment);
  router.post("/fees/payments/status", updateStudentGatewayOrderStatus);
  router.get("/fees/receipts/:id", getStudentFeeReceipt);
  router.get("/results", listStudentReleasedResults);
  router.get("/materials", listStudentLessonMaterials);
  router.get("/services", getStudentServices);
  router.get("/leaves", listStudentLeaves);
  router.post("/leaves", createStudentLeave);
  router.delete("/leaves/:leaveId", cancelStudentLeave);
  router.get("/leaves/:leaveId/attachment", downloadStudentLeaveAttachment);
  router.get("/profile", getStudentProfile);
  router.post("/profile/password", changeStudentPassword);
  router.get("/calendar", getStudentCalendar);
  router.get("/notifications", getStudentNotifications);

  return router;
}
