import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import { applyFeeConcession, applyOverdueLateFees, assignClassFees, assignIndividualFee, assignStudentFeeStructure, clearFeeCheque, collectFee, collectFeeBatch, getFeePolicy, getFeeReceipt, getFeeSummary, getFeeWorkspace, listFeeConcessions, listFeeReports, listFeeStudents, listGatewayOrders, markChequeBounced, refreshGatewayOrderStatus, updateFeePolicy } from "../controllers/fees.controller.js";

import { controls, decide, getAccess, lockSession, submit, updatePermissions } from "../controllers/feeControls.js";
import { permit } from "../controllers/feePolicy.js";

export function createFeesRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole("accounts", "principal", "admin"));
  router.get("/access", getAccess);
  router.get("/controls", controls);
  router.put("/permissions", requireRole("principal"), updatePermissions);
  router.put("/lock", requireRole("principal"), lockSession);
  router.post("/requests/:id", decide);
  for (const kind of ["concession", "cancel", "refund"]) {
    router.post("/" + kind, permit(kind), submit(kind));
  }
  router.get("/workspace", getFeeWorkspace);
  router.get("/summary", getFeeSummary);
  router.get("/students", listFeeStudents);
  router.get("/reports", listFeeReports);
  router.get("/receipts/:id", getFeeReceipt);
  router.post("/heads", permit("configure"), submit("head"));
  router.patch("/heads/:id", permit("configure"), submit("head"));
  router.post("/structures", permit("configure"), submit("structure"));
  router.put("/structures/:id", permit("configure"), submit("structure"));
  router.post("/assignments/class", permit("assign"), assignClassFees);
  router.post("/assignments/student", permit("assign"), assignIndividualFee);
  router.post("/assignments/student-structure", permit("assign"), assignStudentFeeStructure);
  router.post("/payments", permit("collect"), collectFee);
  router.post("/payments/batch", permit("collect"), collectFeeBatch);
  router.post("/payments/:id/clear-cheque", permit("clear"), clearFeeCheque);
  router.post("/payments/:id/bounce-cheque", permit("clear"), markChequeBounced);
  router.get("/concessions", listFeeConcessions);
  router.post("/concessions", permit("concession"), applyFeeConcession);
  router.get("/policy", getFeePolicy);
  router.put("/policy", permit("configure"), updateFeePolicy);
  router.post("/policy/apply-overdue", permit("configure"), applyOverdueLateFees);
  router.get("/gateway-orders", listGatewayOrders);
  router.post("/gateway-orders/:id/refresh", permit("clear"), refreshGatewayOrderStatus);
  return router;
}
