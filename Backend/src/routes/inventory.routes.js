import { Router } from "express";
import { requireAnyPermission, requireRole } from "../middleware/requireRole.js";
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
  const anyInventoryRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "inventory.manage", "fees.manage", "teaching.manage", "library.manage"],
    { allowRoles: ["admin", "principal", "accounts", "teacher", "librarian"] },
  );
  const managerRole = requireAnyPermission(
    ["school.admin.manage", "principal.overview", "inventory.manage", "fees.manage"],
    { allowRoles: ["admin", "principal", "accounts"] },
  );
  const inventoryWriteRole = requireAnyPermission(
    ["school.admin.manage", "inventory.manage"],
    { allowRoles: ["admin"] },
  );
  const approverRole = requireRole("admin", "principal");

  router.use(requireAuth, anyInventoryRole);

  router.get("/dashboard", getInventoryDashboard);
  router.get("/lookup", lookupByCode);

  router.get("/categories", listCategories);
  router.post("/categories", inventoryWriteRole, createCategory);
  router.patch("/categories/:id", inventoryWriteRole, updateCategory);

  router.get("/items", listItems);
  router.post("/items", inventoryWriteRole, createItem);
  router.patch("/items/:id", inventoryWriteRole, updateItem);

  router.get("/suppliers", managerRole, listSuppliers);
  router.post("/suppliers", requireAnyPermission(["school.admin.manage", "inventory.manage", "fees.manage"], { allowRoles: ["admin", "accounts"] }), createSupplier);
  router.patch("/suppliers/:id", requireAnyPermission(["school.admin.manage", "inventory.manage", "fees.manage"], { allowRoles: ["admin", "accounts"] }), updateSupplier);

  router.get("/purchases", managerRole, listPurchases);
  router.post("/purchases", requireAnyPermission(["school.admin.manage", "inventory.manage", "fees.manage"], { allowRoles: ["admin", "accounts"] }), createPurchase);
  router.post("/purchases/:id/approve", approverRole, approvePurchase);
  router.post("/purchases/:id/reject", approverRole, rejectPurchase);
  router.post("/purchases/:id/receive", requireAnyPermission(["school.admin.manage", "inventory.manage", "fees.manage"], { allowRoles: ["admin", "accounts"] }), receivePurchase);

  router.get("/stock-movements", managerRole, listStockMovements);
  router.post("/stock-movements", inventoryWriteRole, createStockMovement);

  router.get("/stock-requests", listStockRequests);
  router.post("/stock-requests", createStockRequest);
  router.post("/stock-requests/:id/approve", approverRole, approveStockRequest);
  router.post("/stock-requests/:id/issue", inventoryWriteRole, issueStockRequest);

  router.get("/distributions", managerRole, listDistributions);

  router.get("/assets", listAssets);
  router.post("/assets", inventoryWriteRole, createAsset);
  router.post("/assets/:id/assignments", inventoryWriteRole, assignAsset);
  router.post("/assets/:id/return", inventoryWriteRole, returnAsset);

  router.get("/maintenance", listMaintenance);
  router.post("/maintenance", createMaintenance);
  router.patch("/maintenance/:id", requireAnyPermission(["school.admin.manage", "principal.overview", "inventory.manage"], { allowRoles: ["admin", "principal"] }), updateMaintenance);

  router.get("/damage-reports", managerRole, listDamageReports);
  router.post("/damage-reports", createDamageReport);
  router.post("/damage-reports/:id/approve", approverRole, approveDamageReport);

  router.get("/stock-audits", managerRole, listStockAudits);
  router.post("/stock-audits", inventoryWriteRole, createStockAudit);
  router.post("/stock-audits/:id/approve", approverRole, approveStockAudit);

  router.get("/reports", managerRole, getInventoryReports);
  router.get("/reports/pdf", managerRole, downloadInventoryReportPdf);

  return router;
}
