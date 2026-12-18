import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { assignClassFees, assignIndividualFee, assignStudentFeeStructure, clearFeeCheque, collectFee, createFeeHead, getFeeReceipt, getFeeWorkspace, listFeeReports, listFeeStudents, saveFeeStructure, updateFeeHead } from "../controllers/fees.controller.js";

const READ = requireRole("accounts", "principal", "admin");
const WRITE = requireRole("accounts", "principal");
export function createFeesRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.get("/workspace", READ, getFeeWorkspace);
  router.get("/students", READ, listFeeStudents);
  router.get("/reports", READ, listFeeReports);
  router.get("/receipts/:id", READ, getFeeReceipt);
  router.post("/heads", WRITE, createFeeHead);
  router.patch("/heads/:id", WRITE, updateFeeHead);
  router.post("/structures", WRITE, saveFeeStructure);
  router.put("/structures/:id", WRITE, saveFeeStructure);
  router.post("/assignments/class", WRITE, assignClassFees);
  router.post("/assignments/student", WRITE, assignIndividualFee);
  router.post("/assignments/student-structure", WRITE, assignStudentFeeStructure);
  router.post("/payments", WRITE, collectFee);
  router.post("/payments/:id/clear-cheque", WRITE, clearFeeCheque);
  return router;
}
