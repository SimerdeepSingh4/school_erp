import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { applyFeeConcession, applyOverdueLateFees, assignClassFees, assignIndividualFee, assignStudentFeeStructure, clearFeeCheque, collectFee, createFeeHead, getFeePolicy, getFeeReceipt, getFeeWorkspace, listFeeConcessions, listFeeReports, listFeeStudents, listGatewayOrders, markChequeBounced, refreshGatewayOrderStatus, saveFeeStructure, updateFeeHead, updateFeePolicy } from "../controllers/fees.controller.js";

const READ = requireRole("accounts", "principal", "admin");
const MANAGE = requireRole("principal", "admin");
const COLLECT = requireRole("accounts", "principal");
export function createFeesRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.get("/workspace", READ, getFeeWorkspace);
  router.get("/students", READ, listFeeStudents);
  router.get("/reports", READ, listFeeReports);
  router.get("/gateway-orders", READ, listGatewayOrders);
  router.post("/gateway-orders/:id/refresh", COLLECT, refreshGatewayOrderStatus);
  router.get("/concessions", READ, listFeeConcessions);
  router.post("/concessions", MANAGE, applyFeeConcession);
  router.get("/policy", READ, getFeePolicy);
  router.put("/policy", MANAGE, updateFeePolicy);
  router.post("/late-fees/apply", MANAGE, applyOverdueLateFees);
  router.get("/receipts/:id", READ, getFeeReceipt);
  router.post("/heads", MANAGE, createFeeHead);
  router.patch("/heads/:id", MANAGE, updateFeeHead);
  router.post("/structures", MANAGE, saveFeeStructure);
  router.put("/structures/:id", MANAGE, saveFeeStructure);
  router.post("/assignments/class", MANAGE, assignClassFees);
  router.post("/assignments/student", MANAGE, assignIndividualFee);
  router.post("/assignments/student-structure", MANAGE, assignStudentFeeStructure);
  router.post("/payments", COLLECT, collectFee);
  router.post("/payments/:id/clear-cheque", COLLECT, clearFeeCheque);
  router.post("/payments/:id/bounce-cheque", COLLECT, markChequeBounced);
  return router;
}
