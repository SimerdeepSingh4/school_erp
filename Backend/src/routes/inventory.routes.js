import { Router } from "express";
import { requireRole } from "../middleware/requireRole.js";
import {
  approveDamageReport,
  approvePurchase,
  approveStockAudit,
  approveStockRequest,
  assignAsset,
  createAsset,
  createCategory,
  createDamageReport,
  createItem,
  createMaintenance,
  createPurchase,
  createStockAudit,
  createStockMovement,
  createStockRequest,
  createSupplier,
  downloadInventoryReportPdf,
  getInventoryDashboard,
  getInventoryReports,
  issueStockRequest,
  listAssets,
  listCategories,
  listDamageReports,
  listDistributions,
  listItems,
  listMaintenance,
  listPurchases,
  listStockAudits,
  listStockMovements,
  listStockRequests,
  listSuppliers,
  lookupByCode,
  receivePurchase,
  rejectPurchase,
  returnAsset,
  updateCategory,
  updateItem,
  updateMaintenance,
  updateSupplier,
} from "../controllers/inventory.controller.js";

export function createMongoInventoryRouter({ requireAuth }) {
  const router = Router();
  const anyInventoryRole = requireRole("admin", "principal", "accounts", "teacher", "librarian");
  const managerRole = requireRole("admin", "principal", "accounts");
  const approverRole = requireRole("admin", "principal");

  router.use(requireAuth, anyInventoryRole);

  router.get("/dashboard", getInventoryDashboard);
  router.get("/lookup", lookupByCode);

  router.get("/categories", listCategories);
  router.post("/categories", requireRole("admin"), createCategory);
  router.patch("/categories/:id", requireRole("admin"), updateCategory);

  router.get("/items", listItems);
  router.post("/items", requireRole("admin"), createItem);
  router.patch("/items/:id", requireRole("admin"), updateItem);

  router.get("/suppliers", managerRole, listSuppliers);
  router.post("/suppliers", requireRole("admin", "accounts"), createSupplier);
  router.patch("/suppliers/:id", requireRole("admin", "accounts"), updateSupplier);

  router.get("/purchases", managerRole, listPurchases);
  router.post("/purchases", requireRole("admin", "accounts"), createPurchase);
  router.post("/purchases/:id/approve", approverRole, approvePurchase);
  router.post("/purchases/:id/reject", approverRole, rejectPurchase);
  router.post("/purchases/:id/receive", requireRole("admin", "accounts"), receivePurchase);

  router.get("/stock-movements", managerRole, listStockMovements);
  router.post("/stock-movements", requireRole("admin"), createStockMovement);

  router.get("/stock-requests", listStockRequests);
  router.post("/stock-requests", createStockRequest);
  router.post("/stock-requests/:id/approve", approverRole, approveStockRequest);
  router.post("/stock-requests/:id/issue", requireRole("admin"), issueStockRequest);

  router.get("/distributions", managerRole, listDistributions);

  router.get("/assets", listAssets);
  router.post("/assets", requireRole("admin"), createAsset);
  router.post("/assets/:id/assignments", requireRole("admin"), assignAsset);
  router.post("/assets/:id/return", requireRole("admin"), returnAsset);

  router.get("/maintenance", listMaintenance);
  router.post("/maintenance", createMaintenance);
  router.patch("/maintenance/:id", requireRole("admin", "principal"), updateMaintenance);

  router.get("/damage-reports", managerRole, listDamageReports);
  router.post("/damage-reports", createDamageReport);
  router.post("/damage-reports/:id/approve", approverRole, approveDamageReport);

  router.get("/stock-audits", managerRole, listStockAudits);
  router.post("/stock-audits", requireRole("admin"), createStockAudit);
  router.post("/stock-audits/:id/approve", approverRole, approveStockAudit);

  router.get("/reports", managerRole, getInventoryReports);
  router.get("/reports/pdf", managerRole, downloadInventoryReportPdf);

  return router;
}
