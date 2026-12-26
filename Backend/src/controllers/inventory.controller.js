import { nextId, nextIds, withMongoTransaction } from "../config/db.js";
import { AppError } from "../middleware/requestContext.js";
import {
  AppUser,
  Asset,
  AssetAssignment,
  AssetMaintenance,
  AuditEvent,
  ExpenseCategory,
  InventoryCategory,
  InventoryDamageReport,
  InventoryItem,
  PurchaseOrder,
  SchoolExpense,
  StaffIdentity,
  StockAudit,
  StockDistribution,
  StockMovement,
  StockRequest,
  Supplier,
} from "../models/index.js";
import { buildTextPdf } from "../utils/simplePdf.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DEFAULT_INVENTORY_CATEGORIES = [
  { name: "Stationery", categoryType: "consumable", description: "Notebooks, pens, markers, paper" },
  { name: "Books & Study Materials", categoryType: "consumable", description: "Textbooks, workbooks, guides" },
  { name: "School Uniform", categoryType: "consumable", description: "Uniforms, ties, belts, badges" },
  { name: "Furniture", categoryType: "fixed_asset", description: "Desks, chairs, tables, cupboards" },
  { name: "Computer & IT Equipment", categoryType: "fixed_asset", description: "Computers, laptops, printers, projectors" },
  { name: "Laboratory Equipment", categoryType: "fixed_asset", description: "Science lab apparatus and instruments" },
  { name: "Sports Equipment", categoryType: "fixed_asset", description: "Sports kits, balls, mats, nets" },
  { name: "Electrical Equipment", categoryType: "fixed_asset", description: "Fans, lights, ACs, UPS" },
  { name: "Cleaning Supplies", categoryType: "consumable", description: "Detergents, brooms, sanitizers" },
  { name: "Maintenance Materials", categoryType: "consumable", description: "Plumbing, paint, electrical spares" },
  { name: "Office Supplies", categoryType: "consumable", description: "Files, folders, toners, stamps" },
  { name: "Classroom Equipment", categoryType: "fixed_asset", description: "Boards, smart boards, podiums" },
  { name: "Teaching Aids", categoryType: "consumable", description: "Charts, globes, flash cards, models" },
  { name: "Medical & First Aid Supplies", categoryType: "consumable", description: "First aid kits and medicines" },
  { name: "Transport Equipment", categoryType: "fixed_asset", description: "Bus spares, GPS, safety kits" },
  { name: "Security Equipment", categoryType: "fixed_asset", description: "CCTV cameras, DVR, walkie-talkies" },
  { name: "Kitchen & Mess Supplies", categoryType: "consumable", description: "Utensils and pantry consumables" },
  { name: "Other Inventory", categoryType: "consumable", description: "Miscellaneous school inventory" },
];

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function assertDate(raw, field) {
  const val = String(raw ?? "").trim();
  if (!DATE_RE.test(val)) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be in YYYY-MM-DD format.`);
  }
  return val;
}

async function ensureDefaultCategories(schoolId, actorUserId) {
  const count = await InventoryCategory.countDocuments({ schoolId });
  if (count > 0) return;
  const ids = await nextIds("inventory_categories", DEFAULT_INVENTORY_CATEGORIES.length);
  const now = new Date();
  await InventoryCategory.insertMany(
    DEFAULT_INVENTORY_CATEGORIES.map((c, idx) => ({
      id: ids[idx],
      schoolId,
      name: c.name,
      categoryType: c.categoryType,
      description: c.description,
      isActive: true,
      createdBy: actorUserId,
      createdAt: now,
      updatedAt: now,
    })),
    { ordered: false },
  ).catch(() => {});
}

// ---------------------------------------------------------------------------
// DASHBOARD & BARCODE/QR LOOKUP
// ---------------------------------------------------------------------------

export async function getInventoryDashboard(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureDefaultCategories(schoolId, req.actor.appUserId);
  const today = todayIsoIST();
  const soonDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const [
    items,
    assets,
    purchases,
    requests,
    movements,
    distributions,
    maintenance,
    damageReports,
    staffRows,
  ] = await Promise.all([
    InventoryItem.find({ schoolId, isActive: true }).lean(),
    Asset.find({ schoolId }).lean(),
    PurchaseOrder.find({ schoolId }).lean(),
    StockRequest.find({ schoolId }).lean(),
    StockMovement.find({ schoolId }).sort({ createdAt: -1 }).limit(300).lean(),
    StockDistribution.find({ schoolId }).lean(),
    AssetMaintenance.find({ schoolId }).lean(),
    InventoryDamageReport.find({ schoolId }).lean(),
    StaffIdentity.find({ schoolId, isActive: true }).lean(),
  ]);

  const userIds = [...new Set(staffRows.map((s) => s.appUserId).filter(Boolean))];
  const users = userIds.length ? await AppUser.find({ schoolId, id: { $in: userIds } }).lean() : [];
  const userById = new Map(users.map((u) => [u.id, u]));
  const staff = staffRows.map((s) => ({
    id: s.id,
    employeeCode: s.employeeCode,
    fullName: userById.get(s.appUserId)?.fullName || s.employeeCode,
    department: s.department || "",
  }));

  const totalItems = items.length;
  const totalAvailableStock = items.reduce((s, i) => s + Number(i.currentQuantity || 0), 0);
  const totalStockValue = round2(
    items.reduce((s, i) => s + Number(i.currentQuantity || 0) * Number(i.unitPrice || 0), 0),
  );
  const lowStockItems = items.filter((i) => i.currentQuantity > 0 && i.currentQuantity <= (i.minStockLevel ?? 5));
  const outOfStockItems = items.filter((i) => i.currentQuantity <= 0);
  const expiredItems = items.filter((i) => i.expiryDate && i.expiryDate < today);
  const expiringSoonItems = items.filter((i) => i.expiryDate && i.expiryDate >= today && i.expiryDate <= soonDate);

  const pendingPurchases = purchases.filter((p) => p.status === "pending_approval").length;
  const pendingRequests = requests.filter((r) => r.status === "pending").length;
  const underMaintenance = assets.filter((a) => a.status === "under_maintenance").length +
    maintenance.filter((m) => ["reported", "pending", "in_progress"].includes(m.status)).length;
  const damagedOrLost = assets.filter((a) => ["damaged", "lost"].includes(a.status)).length +
    damageReports.filter((d) => d.status === "approved").length;

  const categoryStockMap = new Map();
  for (const i of items) {
    const key = i.categoryName || "Other";
    categoryStockMap.set(key, (categoryStockMap.get(key) ?? 0) + Number(i.currentQuantity || 0));
  }

  const monthlyPurchaseMap = new Map();
  for (const p of purchases.filter((x) => !["rejected", "cancelled"].includes(x.status))) {
    const m = String(p.purchaseDate || "").slice(0, 7);
    if (m) monthlyPurchaseMap.set(m, round2((monthlyPurchaseMap.get(m) ?? 0) + Number(p.finalAmount || 0)));
  }

  const monthlyConsumptionMap = new Map();
  for (const m of movements.filter((x) => x.movementType === "stock_out")) {
    const mo = String(m.movementDate || "").slice(0, 7);
    if (mo) monthlyConsumptionMap.set(mo, (monthlyConsumptionMap.get(mo) ?? 0) + Number(m.quantity || 0));
  }

  const deptMap = new Map();
  for (const d of distributions) {
    const dep = d.department || d.recipientType || "General";
    deptMap.set(dep, (deptMap.get(dep) ?? 0) + Number(d.quantity || 0));
  }

  const conditionMap = new Map();
  for (const a of assets) {
    conditionMap.set(a.condition || "good", (conditionMap.get(a.condition || "good") ?? 0) + 1);
  }

  return res.set("Cache-Control", "no-store").json({
    summary: {
      totalItems,
      totalAvailableStock,
      totalStockValue,
      totalFixedAssets: assets.length,
      lowStockCount: lowStockItems.length,
      outOfStockCount: outOfStockItems.length,
      pendingPurchases,
      pendingRequests,
      underMaintenance,
      damagedOrLost,
    },
    alerts: {
      lowStockItems: lowStockItems.slice(0, 15),
      outOfStockItems: outOfStockItems.slice(0, 15),
      expiredItems: expiredItems.slice(0, 15),
      expiringSoonItems: expiringSoonItems.slice(0, 15),
    },
    charts: {
      categoryDistribution: [...categoryStockMap.entries()].map(([name, qty]) => ({ name, qty })),
      monthlyPurchaseTrend: [...monthlyPurchaseMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, amount]) => ({ month, amount })),
      monthlyConsumption: [...monthlyConsumptionMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, qty]) => ({ month, qty })),
      departmentAllocation: [...deptMap.entries()].map(([department, qty]) => ({ department, qty })),
      assetConditionSummary: [...conditionMap.entries()].map(([condition, count]) => ({ condition, count })),
    },
    staff,
  });
}

export async function lookupByCode(req, res) {
  const schoolId = req.actor.schoolId;
  const code = String(req.query?.code ?? "").trim();
  if (!code) throw new AppError(400, "VALIDATION_ERROR", "code is required.");

  const [item, asset] = await Promise.all([
    InventoryItem.findOne({ schoolId, $or: [{ sku: code }, { barcode: code }] }).lean(),
    Asset.findOne({ schoolId, $or: [{ assetCode: code }, { serialNumber: code }] }).lean(),
  ]);

  if (!item && !asset) {
    throw new AppError(404, "NOT_FOUND", "No inventory item or asset matches this code.");
  }
  return res.set("Cache-Control", "no-store").json({ item, asset });
}

// ---------------------------------------------------------------------------
// CATEGORIES
// ---------------------------------------------------------------------------

export async function listCategories(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureDefaultCategories(schoolId, req.actor.appUserId);
  const categories = await InventoryCategory.find({ schoolId }).sort({ name: 1 }).lean();
  const counts = await InventoryItem.aggregate([
    { $match: { schoolId, isActive: true } },
    { $group: { _id: "$categoryId", itemCount: { $sum: 1 }, totalQty: { $sum: "$currentQuantity" } } },
  ]);
  const map = new Map(counts.map((c) => [c._id, c]));
  return res.set("Cache-Control", "no-store").json({
    categories: categories.map((c) => ({
      ...c,
      itemCount: map.get(c.id)?.itemCount ?? 0,
      totalQuantity: map.get(c.id)?.totalQty ?? 0,
    })),
  });
}

export async function createCategory(req, res) {
  const schoolId = req.actor.schoolId;
  const name = String(req.body?.name ?? "").trim();
  if (!name || name.length > 80) throw new AppError(400, "VALIDATION_ERROR", "Category name is required.");
  const dup = await InventoryCategory.findOne({ schoolId, name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }).lean();
  if (dup) throw new AppError(409, "DUPLICATE_CATEGORY", "Category already exists.");
  const id = await nextId("inventory_categories");
  const now = new Date();
  const [created] = await InventoryCategory.create([{
    id,
    schoolId,
    name,
    categoryType: req.body?.categoryType === "fixed_asset" ? "fixed_asset" : "consumable",
    description: String(req.body?.description ?? "").trim().slice(0, 300),
    isActive: true,
    createdBy: req.actor.appUserId,
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ category: created.toObject() });
}

export async function updateCategory(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const updates = { updatedBy: req.actor.appUserId, updatedAt: new Date() };
  if (req.body?.name !== undefined) updates.name = String(req.body.name).trim();
  if (req.body?.description !== undefined) updates.description = String(req.body.description).trim().slice(0, 300);
  if (req.body?.categoryType !== undefined) updates.categoryType = req.body.categoryType === "fixed_asset" ? "fixed_asset" : "consumable";
  if (req.body?.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);

  const updated = await InventoryCategory.findOneAndUpdate({ schoolId, id }, { $set: updates }, { returnDocument: "after" }).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Category not found.");
  return res.json({ category: updated });
}

// ---------------------------------------------------------------------------
// ITEMS
// ---------------------------------------------------------------------------

export async function listItems(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.query?.categoryId) filter.categoryId = String(req.query.categoryId).trim();
  if (req.query?.itemType) filter.itemType = String(req.query.itemType).trim();
  if (req.query?.activeOnly === "true") filter.isActive = true;
  const q = typeof req.query?.q === "string" ? req.query.q.trim().toLowerCase() : "";

  let items = await InventoryItem.find(filter).sort({ name: 1 }).lean();
  if (q) {
    items = items.filter((i) =>
      i.name.toLowerCase().includes(q) ||
      i.sku.toLowerCase().includes(q) ||
      (i.barcode || "").toLowerCase().includes(q) ||
      (i.brand || "").toLowerCase().includes(q),
    );
  }
  return res.set("Cache-Control", "no-store").json({ items });
}

export async function createItem(req, res) {
  const schoolId = req.actor.schoolId;
  const name = String(req.body?.name ?? "").trim();
  const categoryId = String(req.body?.categoryId ?? "").trim();
  if (!name || !categoryId) throw new AppError(400, "VALIDATION_ERROR", "Item name and category are required.");

  const cat = await InventoryCategory.findOne({ schoolId, id: categoryId, isActive: true }).lean();
  if (!cat) throw new AppError(404, "NOT_FOUND", "Category not found.");

  const id = await nextId("inventory_items");
  const sku = String(req.body?.sku ?? "").trim() || `SKU-${id}`;
  const dup = await InventoryItem.findOne({ schoolId, sku }).lean();
  if (dup) throw new AppError(409, "DUPLICATE_SKU", "An item with this SKU already exists.");

  const openingStock = Math.max(0, Number(req.body?.openingStock ?? 0) || 0);
  const now = new Date();

  const item = await withMongoTransaction(async (session) => {
    const [created] = await InventoryItem.create([{
      id,
      schoolId,
      sku,
      barcode: String(req.body?.barcode ?? sku).trim(),
      name,
      categoryId: cat.id,
      categoryName: cat.name,
      itemType: req.body?.itemType === "fixed_asset" ? "fixed_asset" : cat.categoryType,
      brand: String(req.body?.brand ?? "").trim(),
      modelNumber: String(req.body?.modelNumber ?? "").trim(),
      unit: req.body?.unit || "Pieces",
      openingStock,
      currentQuantity: openingStock,
      minStockLevel: Math.max(0, Number(req.body?.minStockLevel ?? 5) || 0),
      reorderLevel: Math.max(0, Number(req.body?.reorderLevel ?? 10) || 0),
      maxStockLevel: Math.max(0, Number(req.body?.maxStockLevel ?? 1000) || 0),
      unitPrice: Math.max(0, round2(req.body?.unitPrice ?? 0)),
      storageLocation: String(req.body?.storageLocation ?? "").trim(),
      rackNumber: String(req.body?.rackNumber ?? "").trim(),
      supplierId: req.body?.supplierId || null,
      warrantyMonths: Math.max(0, Number(req.body?.warrantyMonths ?? 0) || 0),
      purchaseDate: req.body?.purchaseDate || null,
      expiryDate: req.body?.expiryDate || null,
      description: String(req.body?.description ?? "").trim(),
      remarks: String(req.body?.remarks ?? "").trim(),
      isActive: true,
      createdBy: req.actor.appUserId,
      createdAt: now,
      updatedAt: now,
    }], { session });

    if (openingStock > 0) {
      const movId = await nextId("inventory_stock_movements", session);
      await StockMovement.create([{
        id: movId,
        schoolId,
        itemId: id,
        itemName: name,
        sku,
        movementType: "stock_in",
        subType: "opening",
        quantity: openingStock,
        previousQty: 0,
        newQty: openingStock,
        source: "Opening Balance",
        destination: req.body?.storageLocation || "Main Store",
        movementDate: todayIsoIST(),
        issuedBy: req.actor.appUserId,
        issuedByName: req.actor.fullName || "Admin",
        reason: "Opening stock entry",
        createdAt: now,
      }], { session });
    }
    return created.toObject();
  });

  return res.status(201).json({ item });
}

export async function updateItem(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const updates = { updatedAt: new Date() };
  for (const key of ["name", "brand", "modelNumber", "unit", "storageLocation", "rackNumber", "description", "remarks", "expiryDate", "barcode"]) {
    if (req.body?.[key] !== undefined) updates[key] = req.body[key];
  }
  for (const numKey of ["minStockLevel", "reorderLevel", "maxStockLevel", "unitPrice", "warrantyMonths"]) {
    if (req.body?.[numKey] !== undefined) updates[numKey] = Math.max(0, Number(req.body[numKey]) || 0);
  }
  if (req.body?.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);

  const updated = await InventoryItem.findOneAndUpdate({ schoolId, id }, { $set: updates }, { returnDocument: "after" }).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Inventory item not found.");
  return res.json({ item: updated });
}

// ---------------------------------------------------------------------------
// SUPPLIERS
// ---------------------------------------------------------------------------

export async function listSuppliers(req, res) {
  const schoolId = req.actor.schoolId;
  const canViewBank = req.actor.roles.some((r) => ["admin", "accounts"].includes(r));
  const [suppliers, purchases] = await Promise.all([
    Supplier.find({ schoolId }).sort({ name: 1 }).lean(),
    PurchaseOrder.find({ schoolId, status: { $ne: "cancelled" } }).lean(),
  ]);
  const totalsBySupplier = new Map();
  for (const p of purchases) {
    totalsBySupplier.set(p.supplierId, round2((totalsBySupplier.get(p.supplierId) ?? 0) + Number(p.finalAmount || 0)));
  }
  return res.set("Cache-Control", "no-store").json({
    suppliers: suppliers.map((s) => ({
      ...s,
      bankDetails: canViewBank ? s.bankDetails : (s.bankDetails ? "Restricted" : ""),
      totalPurchaseAmount: totalsBySupplier.get(s.id) ?? 0,
    })),
  });
}

export async function createSupplier(req, res) {
  const schoolId = req.actor.schoolId;
  const name = String(req.body?.name ?? "").trim();
  if (!name) throw new AppError(400, "VALIDATION_ERROR", "Supplier name is required.");
  const id = await nextId("inventory_suppliers");
  const supplierCode = String(req.body?.supplierCode ?? "").trim() || `SUP-${id}`;
  const now = new Date();
  const [created] = await Supplier.create([{
    id,
    schoolId,
    supplierCode,
    name,
    businessName: String(req.body?.businessName ?? "").trim(),
    contactPerson: String(req.body?.contactPerson ?? "").trim(),
    mobile: String(req.body?.mobile ?? "").trim(),
    email: String(req.body?.email ?? "").trim(),
    address: String(req.body?.address ?? "").trim(),
    gstNumber: String(req.body?.gstNumber ?? "").trim(),
    suppliedCategories: Array.isArray(req.body?.suppliedCategories) ? req.body.suppliedCategories : [],
    bankDetails: String(req.body?.bankDetails ?? "").trim(),
    remarks: String(req.body?.remarks ?? "").trim(),
    isActive: true,
    createdBy: req.actor.appUserId,
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ supplier: created.toObject() });
}

export async function updateSupplier(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const updates = { updatedAt: new Date() };
  for (const key of ["name", "businessName", "contactPerson", "mobile", "email", "address", "gstNumber", "bankDetails", "remarks"]) {
    if (req.body?.[key] !== undefined) updates[key] = req.body[key];
  }
  if (req.body?.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);
  const updated = await Supplier.findOneAndUpdate({ schoolId, id }, { $set: updates }, { returnDocument: "after" }).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  return res.json({ supplier: updated });
}

// ---------------------------------------------------------------------------
// PURCHASES & RECEIVING (INTEGRATES WITH EXPENSES ONLY ON RECEIVE)
// ---------------------------------------------------------------------------

export async function listPurchases(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.query?.status) filter.status = String(req.query.status).trim();
  if (req.query?.supplierId) filter.supplierId = String(req.query.supplierId).trim();
  const purchases = await PurchaseOrder.find(filter).sort({ purchaseDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ purchases });
}

export async function createPurchase(req, res) {
  const schoolId = req.actor.schoolId;
  const supplierId = String(req.body?.supplierId ?? "").trim();
  const purchaseDate = assertDate(req.body?.purchaseDate || todayIsoIST(), "purchaseDate");
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!supplierId || !rawItems.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Supplier and at least one purchase item are required.");
  }
  const supplier = await Supplier.findOne({ schoolId, id: supplierId }).lean();
  if (!supplier) throw new AppError(404, "NOT_FOUND", "Supplier not found.");

  const itemDocs = await InventoryItem.find({ schoolId, id: { $in: rawItems.map((i) => i.itemId) } }).lean();
  const itemMap = new Map(itemDocs.map((i) => [i.id, i]));

  let subTotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  const lines = rawItems.map((line) => {
    const item = itemMap.get(line.itemId);
    if (!item) throw new AppError(404, "ITEM_NOT_FOUND", `Item ${line.itemId} not found.`);
    const orderedQty = Math.max(1, Number(line.orderedQty) || 0);
    const unitPrice = Math.max(0, round2(line.unitPrice ?? item.unitPrice ?? 0));
    const discount = Math.max(0, round2(line.discount ?? 0));
    const taxAmount = Math.max(0, round2(line.taxAmount ?? 0));
    const lineTotal = round2(orderedQty * unitPrice - discount + taxAmount);
    subTotal = round2(subTotal + orderedQty * unitPrice);
    discountTotal = round2(discountTotal + discount);
    taxTotal = round2(taxTotal + taxAmount);
    return {
      itemId: item.id,
      itemName: item.name,
      sku: item.sku,
      orderedQty,
      receivedQty: 0,
      unitPrice,
      discount,
      taxAmount,
      lineTotal,
    };
  });

  const finalAmount = round2(subTotal - discountTotal + taxTotal);
  const id = await nextId("inventory_purchases");
  const poNumber = String(req.body?.poNumber ?? "").trim() || `PO-${id}`;
  const now = new Date();
  const [created] = await PurchaseOrder.create([{
    id,
    schoolId,
    sessionId: req.body?.sessionId || null,
    financialYear: req.body?.financialYear || "",
    poNumber,
    purchaseDate,
    supplierId: supplier.id,
    supplierName: supplier.name,
    invoiceNumber: String(req.body?.invoiceNumber ?? "").trim(),
    invoiceDate: req.body?.invoiceDate || null,
    items: lines,
    subTotal,
    discountTotal,
    taxTotal,
    finalAmount,
    paymentMode: req.body?.paymentMode || "bank_transfer",
    paymentReference: String(req.body?.paymentReference ?? "").trim(),
    deliveryDate: req.body?.deliveryDate || null,
    remarks: String(req.body?.remarks ?? "").trim(),
    status: req.body?.status === "draft" ? "draft" : "pending_approval",
    createdBy: req.actor.appUserId,
    createdByName: req.actor.fullName || "Accounts",
    createdAt: now,
    updatedAt: now,
  }]);

  return res.status(201).json({ purchase: created.toObject() });
}

export async function approvePurchase(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const now = new Date();
  const updated = await PurchaseOrder.findOneAndUpdate(
    { schoolId, id, status: "pending_approval" },
    {
      $set: {
        status: "approved",
        approvedBy: req.actor.appUserId,
        approvedByName: req.actor.fullName || "Principal",
        approvalRemarks: String(req.body?.remarks ?? "").trim(),
        approvedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Pending purchase order not found.");
  return res.json({ purchase: updated });
}

export async function rejectPurchase(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const reason = String(req.body?.reason ?? "").trim();
  if (!reason) throw new AppError(400, "VALIDATION_ERROR", "Rejection reason is required.");
  const updated = await PurchaseOrder.findOneAndUpdate(
    { schoolId, id, status: "pending_approval" },
    { $set: { status: "rejected", rejectedReason: reason, updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Pending purchase order not found.");
  return res.json({ purchase: updated });
}

export async function receivePurchase(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const receipts = Array.isArray(req.body?.items) ? req.body.items : [];
  const recordAsExpense = Boolean(req.body?.recordAsExpense);

  const result = await withMongoTransaction(async (session) => {
    const po = await PurchaseOrder.findOne({ schoolId, id }, null, { session }).lean();
    if (!po) throw new AppError(404, "NOT_FOUND", "Purchase order not found.");
    if (!["approved", "ordered", "partially_received"].includes(po.status)) {
      throw new AppError(409, "INVALID_STATUS", "Purchase order must be approved before receiving stock.");
    }

    const receiveByItem = new Map(receipts.map((r) => [r.itemId, Math.max(0, Number(r.receiveQty) || 0)]));
    const now = new Date();
    const today = todayIsoIST();
    let anyReceived = false;

    const updatedLines = [];
    for (const line of po.items) {
      const remainingToReceive = Math.max(0, line.orderedQty - line.receivedQty);
      const qtyNow = receipts.length ? Math.min(remainingToReceive, receiveByItem.get(line.itemId) ?? 0) : remainingToReceive;

      if (qtyNow > 0) {
        anyReceived = true;
        const item = await InventoryItem.findOne({ schoolId, id: line.itemId }, null, { session }).lean();
        if (item) {
          const prevQty = Number(item.currentQuantity || 0);
          const newQty = prevQty + qtyNow;
          await InventoryItem.updateOne(
            { schoolId, id: item.id },
            { $set: { currentQuantity: newQty, unitPrice: line.unitPrice || item.unitPrice, purchaseDate: today, updatedAt: now } },
            { session },
          );
          const movId = await nextId("inventory_stock_movements", session);
          await StockMovement.create([{
            id: movId,
            schoolId,
            itemId: item.id,
            itemName: item.name,
            sku: item.sku,
            movementType: "stock_in",
            subType: "purchase_receive",
            quantity: qtyNow,
            previousQty: prevQty,
            newQty,
            source: po.supplierName,
            destination: item.storageLocation || "Main Store",
            movementDate: today,
            referenceId: po.id,
            issuedBy: req.actor.appUserId,
            issuedByName: req.actor.fullName || "Inventory",
            receivedBy: req.actor.fullName || "Inventory",
            reason: `PO ${po.poNumber} received`,
            createdAt: now,
          }], { session });
        }
      }
      updatedLines.push({ ...line, receivedQty: line.receivedQty + qtyNow });
    }

    if (!anyReceived) {
      throw new AppError(400, "VALIDATION_ERROR", "No receivable quantity specified.");
    }

    const allReceived = updatedLines.every((l) => l.receivedQty >= l.orderedQty);
    const nextStatus = allReceived ? "received" : "partially_received";
    const totalOrderedQty = updatedLines.reduce((s, l) => s + Number(l.orderedQty || 0), 0);
    const totalReceivedNowQty = updatedLines.reduce((s, l, idx) => s + (Number(l.receivedQty || 0) - Number(po.lines?.[idx]?.receivedQty || 0)), 0);
    const receivedExpenseAmount = allReceived
      ? Number(po.finalAmount || 0)
      : totalOrderedQty > 0
        ? Math.round((Number(po.finalAmount || 0) * totalReceivedNowQty) / totalOrderedQty * 100) / 100
        : 0;

    let linkedExpenseId = po.linkedExpenseId;
    if (recordAsExpense && !linkedExpenseId && receivedExpenseAmount > 0) {
      let expCat = await ExpenseCategory.findOne({ schoolId, name: "Stationery & Office Supplies" }, null, { session }).lean();
      if (!expCat) expCat = await ExpenseCategory.findOne({ schoolId, isActive: true }, null, { session }).lean();
      if (expCat) {
        const expId = await nextId("school_expenses", session);
        linkedExpenseId = expId;
        await SchoolExpense.create([{
          id: expId,
          schoolId,
          sessionId: po.sessionId || null,
          financialYear: po.financialYear || "",
          expenseKind: "general",
          categoryId: expCat.id,
          categoryName: expCat.name,
          title: `Inventory Purchase ${po.poNumber}${allReceived ? "" : " (Partial)"} (${po.supplierName})`,
          vendorName: po.supplierName,
          invoiceNumber: po.invoiceNumber || po.poNumber,
          amount: receivedExpenseAmount,
          finalAmount: receivedExpenseAmount,
          paidAmount: 0,
          remainingAmount: receivedExpenseAmount,
          expenseDate: today,
          paymentStatus: "unpaid",
          status: "pending_approval",
          recordedByUserId: req.actor.appUserId,
          recordedByName: req.actor.fullName || "Accounts",
          createdAt: now,
          updatedAt: now,
        }], { session });
      }
    }

    const updatedPo = await PurchaseOrder.findOneAndUpdate(
      { schoolId, id },
      { $set: { items: updatedLines, status: nextStatus, deliveryDate: today, linkedExpenseId, updatedAt: now } },
      { session, returnDocument: "after" },
    ).lean();

    return updatedPo;
  });

  return res.json({ purchase: result });
}

// ---------------------------------------------------------------------------
// STOCK MOVEMENTS, REQUESTS & DISTRIBUTIONS
// ---------------------------------------------------------------------------

export async function listStockMovements(req, res) {
  const schoolId = req.actor.schoolId;
  const filter = { schoolId };
  if (req.query?.itemId) filter.itemId = String(req.query.itemId).trim();
  if (req.query?.movementType) filter.movementType = String(req.query.movementType).trim();
  const movements = await StockMovement.find(filter).sort({ createdAt: -1 }).limit(250).lean();
  return res.set("Cache-Control", "no-store").json({ movements });
}

export async function createStockMovement(req, res) {
  const schoolId = req.actor.schoolId;
  const itemId = String(req.body?.itemId ?? "").trim();
  const movementType = ["stock_in", "stock_out", "adjustment"].includes(req.body?.movementType)
    ? req.body.movementType
    : "stock_out";
  const quantity = Number(req.body?.quantity);
  if (!itemId || !Number.isFinite(quantity) || quantity <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Valid item and positive quantity are required.");
  }

  const movement = await withMongoTransaction(async (session) => {
    const item = await InventoryItem.findOne({ schoolId, id: itemId }, null, { session }).lean();
    if (!item) throw new AppError(404, "NOT_FOUND", "Inventory item not found.");

    const prevQty = Number(item.currentQuantity || 0);
    const isAddAdjustment = movementType === "adjustment" && (
      req.body?.direction === "add" || req.body?.adjustmentMode === "add" || req.body?.adjustmentType === "increase"
    );
    const newQty = movementType === "stock_in" || isAddAdjustment ? prevQty + quantity : prevQty - quantity;
    if (newQty < 0) {
      throw new AppError(400, "INSUFFICIENT_STOCK", `Only ${prevQty} ${item.unit} available.`);
    }

    const now = new Date();
    await InventoryItem.updateOne({ schoolId, id: itemId }, { $set: { currentQuantity: newQty, updatedAt: now } }, { session });

    const movId = await nextId("inventory_stock_movements", session);
    const [created] = await StockMovement.create([{
      id: movId,
      schoolId,
      itemId: item.id,
      itemName: item.name,
      sku: item.sku,
      movementType,
      subType: String(req.body?.subType || movementType),
      quantity,
      previousQty: prevQty,
      newQty,
      source: String(req.body?.source || (movementType === "stock_in" ? "Adjustment" : item.storageLocation || "Store")),
      destination: String(req.body?.destination || ""),
      movementDate: req.body?.movementDate || todayIsoIST(),
      issuedBy: req.actor.appUserId,
      issuedByName: req.actor.fullName || "Staff",
      receivedBy: String(req.body?.receivedBy || ""),
      reason: String(req.body?.reason || ""),
      remarks: String(req.body?.remarks || ""),
      createdAt: now,
    }], { session });
    return created.toObject();
  });

  return res.status(201).json({ movement });
}

export async function listStockRequests(req, res) {
  const schoolId = req.actor.schoolId;
  const isManager = req.actor.roles.some((r) => ["admin", "principal", "accounts"].includes(r));
  const filter = { schoolId };
  if (!isManager) filter.requestedByUserId = req.actor.appUserId;
  const requests = await StockRequest.find(filter).sort({ createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ requests });
}

export async function createStockRequest(req, res) {
  const schoolId = req.actor.schoolId;
  const itemId = String(req.body?.itemId ?? "").trim();
  const requestedQty = Math.max(1, Number(req.body?.requestedQty) || 0);
  const purpose = String(req.body?.purpose ?? "").trim();
  if (!itemId || !purpose) throw new AppError(400, "VALIDATION_ERROR", "Item and purpose are required.");
  const item = await InventoryItem.findOne({ schoolId, id: itemId, isActive: true }).lean();
  if (!item) throw new AppError(404, "NOT_FOUND", "Inventory item not found.");

  const id = await nextId("inventory_stock_requests");
  const now = new Date();
  const [created] = await StockRequest.create([{
    id,
    schoolId,
    requestedByUserId: req.actor.appUserId,
    requestedByName: req.actor.fullName || "Teacher",
    department: String(req.body?.department ?? "").trim(),
    itemId: item.id,
    itemName: item.name,
    requestedQty,
    requiredDate: req.body?.requiredDate || todayIsoIST(),
    purpose,
    remarks: String(req.body?.remarks ?? "").trim(),
    status: "pending",
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ request: created.toObject() });
}

export async function approveStockRequest(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const existing = await StockRequest.findOne({ schoolId, id, status: "pending" }).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Pending stock request not found.");
  if (existing.requestedByUserId === req.actor.appUserId) {
    throw new AppError(403, "FORBIDDEN", "You cannot approve your own stock request.");
  }

  const approvedQty = Math.min(existing.requestedQty, Math.max(1, Number(req.body?.approvedQty ?? existing.requestedQty)));
  const status = approvedQty < existing.requestedQty ? "partially_approved" : "approved";
  const updated = await StockRequest.findOneAndUpdate(
    { schoolId, id },
    {
      $set: {
        approvedQty,
        status,
        reviewedBy: req.actor.appUserId,
        reviewedByName: req.actor.fullName || "Principal",
        approvalRemarks: String(req.body?.remarks ?? "").trim(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();
  return res.json({ request: updated });
}

export async function issueStockRequest(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();

  const updated = await withMongoTransaction(async (session) => {
    const reqDoc = await StockRequest.findOne({ schoolId, id }, null, { session }).lean();
    if (!reqDoc) throw new AppError(404, "NOT_FOUND", "Stock request not found.");
    if (!["approved", "partially_approved"].includes(reqDoc.status)) {
      throw new AppError(409, "INVALID_STATUS", "Request must be approved before issuing.");
    }
    const issueQty = reqDoc.approvedQty || reqDoc.requestedQty;
    const item = await InventoryItem.findOne({ schoolId, id: reqDoc.itemId }, null, { session }).lean();
    if (!item || item.currentQuantity < issueQty) {
      throw new AppError(400, "INSUFFICIENT_STOCK", "Insufficient stock to issue this request.");
    }

    const now = new Date();
    const today = todayIsoIST();
    const newQty = item.currentQuantity - issueQty;
    await InventoryItem.updateOne({ schoolId, id: item.id }, { $set: { currentQuantity: newQty, updatedAt: now } }, { session });

    const movId = await nextId("inventory_stock_movements", session);
    await StockMovement.create([{
      id: movId,
      schoolId,
      itemId: item.id,
      itemName: item.name,
      sku: item.sku,
      movementType: "stock_out",
      subType: "staff",
      quantity: issueQty,
      previousQty: item.currentQuantity,
      newQty,
      source: item.storageLocation || "Main Store",
      destination: reqDoc.department || reqDoc.requestedByName,
      movementDate: today,
      referenceId: reqDoc.id,
      issuedBy: req.actor.appUserId,
      issuedByName: req.actor.fullName || "Admin",
      receivedBy: reqDoc.requestedByName,
      reason: `Issued against Stock Request #${reqDoc.id}`,
      createdAt: now,
    }], { session });

    const distId = await nextId("inventory_distributions", session);
    await StockDistribution.create([{
      id: distId,
      schoolId,
      itemId: item.id,
      itemName: item.name,
      quantity: issueQty,
      isReturnable: false,
      recipientType: "teacher",
      recipientId: reqDoc.requestedByUserId,
      recipientName: reqDoc.requestedByName,
      department: reqDoc.department,
      issueDate: today,
      issuedBy: req.actor.appUserId,
      issuedByName: req.actor.fullName || "Admin",
      status: "consumed",
      remarks: reqDoc.purpose,
      createdAt: now,
      updatedAt: now,
    }], { session });

    return StockRequest.findOneAndUpdate(
      { schoolId, id },
      { $set: { issuedQty: issueQty, status: "issued", issuedBy: req.actor.appUserId, issuedAt: now, updatedAt: now } },
      { session, returnDocument: "after" },
    ).lean();
  });

  return res.json({ request: updated });
}

export async function listDistributions(req, res) {
  const schoolId = req.actor.schoolId;
  const distributions = await StockDistribution.find({ schoolId }).sort({ issueDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ distributions });
}

// ---------------------------------------------------------------------------
// FIXED ASSETS, ASSIGNMENTS, MAINTENANCE, DAMAGE & AUDITS
// ---------------------------------------------------------------------------

export async function listAssets(req, res) {
  const schoolId = req.actor.schoolId;
  const isManager = req.actor.roles.some((r) => ["admin", "principal", "accounts"].includes(r));
  const filter = { schoolId };
  if (!isManager) filter.assignedUserId = req.actor.appUserId;
  if (req.query?.status) filter.status = String(req.query.status).trim();

  const [assets, assignments] = await Promise.all([
    Asset.find(filter).sort({ createdAt: -1 }).lean(),
    AssetAssignment.find({ schoolId }).sort({ createdAt: -1 }).limit(200).lean(),
  ]);
  return res.set("Cache-Control", "no-store").json({ assets, assignments });
}

export async function createAsset(req, res) {
  const schoolId = req.actor.schoolId;
  const name = String(req.body?.name ?? "").trim();
  const categoryId = String(req.body?.categoryId ?? "").trim();
  if (!name || !categoryId) throw new AppError(400, "VALIDATION_ERROR", "Asset name and category are required.");
  const cat = await InventoryCategory.findOne({ schoolId, id: categoryId }).lean();
  if (!cat) throw new AppError(404, "NOT_FOUND", "Category not found.");

  const id = await nextId("inventory_assets");
  const assetCode = String(req.body?.assetCode ?? "").trim() || `AST-${id}`;
  const now = new Date();
  const [created] = await Asset.create([{
    id,
    schoolId,
    assetCode,
    name,
    categoryId: cat.id,
    categoryName: cat.name,
    serialNumber: String(req.body?.serialNumber ?? "").trim(),
    brand: String(req.body?.brand ?? "").trim(),
    model: String(req.body?.model ?? "").trim(),
    purchaseDate: req.body?.purchaseDate || null,
    purchaseCost: Math.max(0, round2(req.body?.purchaseCost ?? 0)),
    warrantyExpiry: req.body?.warrantyExpiry || null,
    currentLocation: String(req.body?.currentLocation ?? "").trim(),
    condition: req.body?.condition || "good",
    status: "available",
    remarks: String(req.body?.remarks ?? "").trim(),
    history: [{ action: "registered", actorName: req.actor.fullName || "Admin", note: `Registered ${assetCode}`, at: now }],
    createdBy: req.actor.appUserId,
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ asset: created.toObject() });
}

export async function assignAsset(req, res) {
  const schoolId = req.actor.schoolId;
  const assetId = String(req.params.id ?? "").trim();
  const staffIdentityId = String(req.body?.staffIdentityId ?? "").trim();
  if (!staffIdentityId) throw new AppError(400, "VALIDATION_ERROR", "Staff member is required.");

  const result = await withMongoTransaction(async (session) => {
    const asset = await Asset.findOne({ schoolId, id: assetId }, null, { session }).lean();
    if (!asset) throw new AppError(404, "NOT_FOUND", "Asset not found.");
    if (asset.status !== "available") {
      throw new AppError(409, "ASSET_UNAVAILABLE", `Asset is currently ${asset.status} and cannot be assigned.`);
    }

    const staff = await StaffIdentity.findOne({ schoolId, id: staffIdentityId, isActive: true }, null, { session }).lean();
    if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Staff member not found.");
    const user = await AppUser.findOne({ schoolId, id: staff.appUserId }, null, { session }).lean();
    const assigneeName = user?.fullName || staff.employeeCode;

    const assignId = await nextId("inventory_asset_assignments", session);
    const now = new Date();
    const [assignment] = await AssetAssignment.create([{
      id: assignId,
      schoolId,
      assetId: asset.id,
      assetCode: asset.assetCode,
      assetName: asset.name,
      staffIdentityId: staff.id,
      assignedUserId: staff.appUserId,
      employeeCode: staff.employeeCode,
      assignedToName: assigneeName,
      department: staff.department || req.body?.department || "",
      assignmentDate: req.body?.assignmentDate || todayIsoIST(),
      expectedReturnDate: req.body?.expectedReturnDate || null,
      conditionAtAssignment: asset.condition,
      assignedBy: req.actor.appUserId,
      assignedByName: req.actor.fullName || "Admin",
      status: "active",
      createdAt: now,
      updatedAt: now,
    }], { session });

    const updatedAsset = await Asset.findOneAndUpdate(
      { schoolId, id: assetId },
      {
        $set: {
          status: "assigned",
          assignedStaffId: staff.id,
          assignedStaffName: assigneeName,
          assignedUserId: staff.appUserId,
          updatedAt: now,
        },
        $push: {
          history: { action: "assigned", actorName: req.actor.fullName || "Admin", note: `Assigned to ${assigneeName}`, at: now },
        },
      },
      { session, returnDocument: "after" },
    ).lean();

    return { asset: updatedAsset, assignment: assignment.toObject() };
  });

  return res.status(201).json(result);
}

export async function returnAsset(req, res) {
  const schoolId = req.actor.schoolId;
  const assetId = String(req.params.id ?? "").trim();
  const conditionAtReturn = req.body?.conditionAtReturn || "good";

  const updated = await withMongoTransaction(async (session) => {
    const asset = await Asset.findOne({ schoolId, id: assetId }, null, { session }).lean();
    if (!asset || asset.status !== "assigned") {
      throw new AppError(409, "INVALID_STATUS", "Asset is not currently assigned.");
    }
    const now = new Date();
    const today = todayIsoIST();

    await AssetAssignment.findOneAndUpdate(
      { schoolId, assetId, status: "active" },
      {
        $set: {
          status: "returned",
          returnDate: today,
          conditionAtReturn,
          returnRemarks: String(req.body?.remarks ?? "").trim(),
          updatedAt: now,
        },
      },
      { session },
    );

    return Asset.findOneAndUpdate(
      { schoolId, id: assetId },
      {
        $set: {
          status: conditionAtReturn === "needs_repair" ? "under_maintenance" : conditionAtReturn === "damaged" ? "damaged" : "available",
          condition: conditionAtReturn,
          assignedStaffId: null,
          assignedStaffName: "",
          assignedUserId: null,
          updatedAt: now,
        },
        $push: {
          history: { action: "returned", actorName: req.actor.fullName || "Admin", note: `Returned (${conditionAtReturn})`, at: now },
        },
      },
      { session, returnDocument: "after" },
    ).lean();
  });

  return res.json({ asset: updated });
}

export async function listMaintenance(req, res) {
  const schoolId = req.actor.schoolId;
  const records = await AssetMaintenance.find({ schoolId }).sort({ reportedDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ maintenance: records });
}

export async function createMaintenance(req, res) {
  const schoolId = req.actor.schoolId;
  const assetId = req.body?.assetId || null;
  const itemId = req.body?.itemId || null;
  const problemDescription = String(req.body?.problemDescription ?? "").trim();
  if (!problemDescription) throw new AppError(400, "VALIDATION_ERROR", "Problem description is required.");

  let targetName = String(req.body?.targetName ?? "").trim();
  if (assetId) {
    const asset = await Asset.findOne({ schoolId, id: assetId }).lean();
    if (!asset) throw new AppError(404, "NOT_FOUND", "Asset not found.");
    targetName = `${asset.name} (${asset.assetCode})`;
    await Asset.updateOne({ schoolId, id: assetId }, { $set: { status: "under_maintenance", updatedAt: new Date() } });
  }

  const id = await nextId("inventory_maintenance");
  const now = new Date();
  const [created] = await AssetMaintenance.create([{
    id,
    schoolId,
    targetType: assetId ? "asset" : "item",
    assetId,
    itemId,
    targetName: targetName || "Equipment",
    maintenanceType: req.body?.maintenanceType || "Repair",
    problemDescription,
    reportedDate: req.body?.reportedDate || todayIsoIST(),
    reportedByUserId: req.actor.appUserId,
    reportedByName: req.actor.fullName || "Staff",
    technicianVendor: String(req.body?.technicianVendor ?? "").trim(),
    estimatedCost: Math.max(0, round2(req.body?.estimatedCost ?? 0)),
    status: "reported",
    remarks: String(req.body?.remarks ?? "").trim(),
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ maintenance: created.toObject() });
}

export async function updateMaintenance(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();
  const existing = await AssetMaintenance.findOne({ schoolId, id }).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Maintenance record not found.");

  const nextStatus = req.body?.status || existing.status;
  const actualCost = req.body?.actualCost !== undefined ? Math.max(0, round2(req.body.actualCost)) : existing.actualCost;
  const now = new Date();
  let linkedExpenseId = existing.linkedExpenseId;

  if (nextStatus === "completed" && actualCost > 0 && req.body?.recordAsExpense && !linkedExpenseId) {
    let expCat = await ExpenseCategory.findOne({ schoolId, name: "Computer & IT Maintenance" }).lean();
    if (!expCat) expCat = await ExpenseCategory.findOne({ schoolId, isActive: true }).lean();
    if (expCat) {
      const expId = await nextId("school_expenses");
      linkedExpenseId = expId;
      await SchoolExpense.create([{
        id: expId,
        schoolId,
        expenseKind: "general",
        categoryId: expCat.id,
        categoryName: expCat.name,
        title: `Maintenance: ${existing.targetName}`,
        vendorName: existing.technicianVendor || "Maintenance Vendor",
        amount: actualCost,
        finalAmount: actualCost,
        paidAmount: 0,
        remainingAmount: actualCost,
        expenseDate: todayIsoIST(),
        paymentStatus: "unpaid",
        status: "pending_approval",
        recordedByUserId: req.actor.appUserId,
        recordedByName: req.actor.fullName || "Admin",
        createdAt: now,
        updatedAt: now,
      }]);
    }
  }

  if (existing.assetId && nextStatus === "completed") {
    const assetDoc = await Asset.findOne({ schoolId, id: existing.assetId }).select("assignedToId assignedToName").lean();
    const hasActiveAssignment = Boolean(assetDoc?.assignedToId || assetDoc?.assignedToName);
    await Asset.updateOne(
      { schoolId, id: existing.assetId },
      { $set: { status: hasActiveAssignment ? "assigned" : "available", condition: "good", updatedAt: now } },
    );
  }

  const updated = await AssetMaintenance.findOneAndUpdate(
    { schoolId, id },
    {
      $set: {
        status: nextStatus,
        actualCost,
        completionDate: nextStatus === "completed" ? todayIsoIST() : existing.completionDate,
        linkedExpenseId,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  ).lean();

  return res.json({ maintenance: updated });
}

export async function listDamageReports(req, res) {
  const schoolId = req.actor.schoolId;
  const reports = await InventoryDamageReport.find({ schoolId }).sort({ reportedDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ reports });
}

export async function createDamageReport(req, res) {
  const schoolId = req.actor.schoolId;
  const targetType = req.body?.targetType === "asset" ? "asset" : "item";
  const itemId = targetType === "item" ? String(req.body?.itemId ?? "").trim() : null;
  const assetId = targetType === "asset" ? String(req.body?.assetId ?? "").trim() : null;
  const description = String(req.body?.description ?? "").trim();
  if (!description || (!itemId && !assetId)) {
    throw new AppError(400, "VALIDATION_ERROR", "Target item/asset and description are required.");
  }

  let targetName = "";
  if (itemId) {
    const item = await InventoryItem.findOne({ schoolId, id: itemId }).lean();
    if (!item) throw new AppError(404, "NOT_FOUND", "Item not found.");
    targetName = item.name;
  } else if (assetId) {
    const asset = await Asset.findOne({ schoolId, id: assetId }).lean();
    if (!asset) throw new AppError(404, "NOT_FOUND", "Asset not found.");
    targetName = `${asset.name} (${asset.assetCode})`;
  }

  const id = await nextId("inventory_damage_reports");
  const now = new Date();
  const [created] = await InventoryDamageReport.create([{
    id,
    schoolId,
    targetType,
    itemId,
    assetId,
    targetName,
    quantity: Math.max(1, Number(req.body?.quantity ?? 1)),
    damageType: req.body?.damageType || "damaged",
    reportedByUserId: req.actor.appUserId,
    reportedByName: req.actor.fullName || "Staff",
    reportedDate: req.body?.reportedDate || todayIsoIST(),
    description,
    estimatedLoss: Math.max(0, round2(req.body?.estimatedLoss ?? 0)),
    status: "pending",
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ report: created.toObject() });
}

export async function approveDamageReport(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();

  const updated = await withMongoTransaction(async (session) => {
    const rep = await InventoryDamageReport.findOne({ schoolId, id, status: "pending" }, null, { session }).lean();
    if (!rep) throw new AppError(404, "NOT_FOUND", "Pending damage report not found.");
    const now = new Date();

    if (rep.itemId) {
      const item = await InventoryItem.findOne({ schoolId, id: rep.itemId }, null, { session }).lean();
      if (item) {
        const deduct = Math.min(item.currentQuantity, rep.quantity);
        const newQty = item.currentQuantity - deduct;
        await InventoryItem.updateOne({ schoolId, id: item.id }, { $set: { currentQuantity: newQty, updatedAt: now } }, { session });
        const movId = await nextId("inventory_stock_movements", session);
        await StockMovement.create([{
          id: movId,
          schoolId,
          itemId: item.id,
          itemName: item.name,
          sku: item.sku,
          movementType: "stock_out",
          subType: "damage",
          quantity: deduct,
          previousQty: item.currentQuantity,
          newQty,
          source: item.storageLocation || "Store",
          destination: rep.damageType,
          movementDate: todayIsoIST(),
          referenceId: rep.id,
          issuedBy: req.actor.appUserId,
          issuedByName: req.actor.fullName || "Principal",
          reason: `Damage write-off #${rep.id}`,
          createdAt: now,
        }], { session });
      }
    } else if (rep.assetId) {
      const nextStatus = rep.damageType === "lost" || rep.damageType === "missing" ? "lost" : rep.damageType === "disposed" ? "disposed" : "damaged";
      await Asset.updateOne(
        { schoolId, id: rep.assetId },
        {
          $set: { status: nextStatus, condition: nextStatus === "lost" ? "lost" : "damaged", updatedAt: now },
          $push: { history: { action: nextStatus, actorName: req.actor.fullName || "Principal", note: rep.description, at: now } },
        },
        { session },
      );
    }

    const auditId = await nextId("audit_events", session);
    await AuditEvent.create([{
      id: auditId,
      schoolId,
      actorUserId: req.actor.appUserId,
      action: "inventory.damage_approved",
      targetType: "damage_report",
      targetId: id,
      metadata: { targetName: rep.targetName, damageType: rep.damageType },
      createdAt: now,
    }], { session });

    return InventoryDamageReport.findOneAndUpdate(
      { schoolId, id },
      {
        $set: {
          status: "approved",
          approvedBy: req.actor.appUserId,
          approvedByName: req.actor.fullName || "Principal",
          finalDecision: String(req.body?.finalDecision ?? "Approved write-off").trim(),
          approvedAt: now,
          updatedAt: now,
        },
      },
      { session, returnDocument: "after" },
    ).lean();
  });

  return res.json({ report: updated });
}

export async function listStockAudits(req, res) {
  const schoolId = req.actor.schoolId;
  const audits = await StockAudit.find({ schoolId }).sort({ auditDate: -1, createdAt: -1 }).lean();
  return res.set("Cache-Control", "no-store").json({ audits });
}

export async function createStockAudit(req, res) {
  const schoolId = req.actor.schoolId;
  const counts = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!counts.length) throw new AppError(400, "VALIDATION_ERROR", "At least one counted item is required.");

  const itemDocs = await InventoryItem.find({ schoolId, id: { $in: counts.map((c) => c.itemId) } }).lean();
  const itemById = new Map(itemDocs.map((i) => [i.id, i]));

  const lines = counts.map((c) => {
    const item = itemById.get(c.itemId);
    if (!item) throw new AppError(404, "NOT_FOUND", `Item ${c.itemId} not found.`);
    const physicalQty = Math.max(0, Number(c.physicalQty) || 0);
    return {
      itemId: item.id,
      itemName: item.name,
      sku: item.sku,
      systemQty: item.currentQuantity,
      physicalQty,
      difference: physicalQty - item.currentQuantity,
    };
  });

  const id = await nextId("inventory_stock_audits");
  const now = new Date();
  const [created] = await StockAudit.create([{
    id,
    schoolId,
    auditDate: req.body?.auditDate || todayIsoIST(),
    categoryId: req.body?.categoryId || null,
    storageLocation: String(req.body?.storageLocation ?? "").trim(),
    remarks: String(req.body?.remarks ?? "").trim(),
    items: lines,
    status: "pending_approval",
    createdBy: req.actor.appUserId,
    createdByName: req.actor.fullName || "Admin",
    createdAt: now,
    updatedAt: now,
  }]);
  return res.status(201).json({ audit: created.toObject() });
}

export async function approveStockAudit(req, res) {
  const schoolId = req.actor.schoolId;
  const id = String(req.params.id ?? "").trim();

  const updated = await withMongoTransaction(async (session) => {
    const audit = await StockAudit.findOne({ schoolId, id, status: "pending_approval" }, null, { session }).lean();
    if (!audit) throw new AppError(404, "NOT_FOUND", "Pending stock audit not found.");
    const now = new Date();
    const today = todayIsoIST();

    for (const line of audit.items) {
      if (line.difference === 0) continue;
      const item = await InventoryItem.findOne({ schoolId, id: line.itemId }, null, { session }).lean();
      if (!item) continue;
      await InventoryItem.updateOne({ schoolId, id: item.id }, { $set: { currentQuantity: line.physicalQty, updatedAt: now } }, { session });
      const movId = await nextId("inventory_stock_movements", session);
      await StockMovement.create([{
        id: movId,
        schoolId,
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        movementType: "adjustment",
        subType: "audit_reconcile",
        quantity: Math.abs(line.difference),
        previousQty: item.currentQuantity,
        newQty: line.physicalQty,
        source: "Physical Stock Audit",
        destination: item.storageLocation || "Store",
        movementDate: today,
        referenceId: audit.id,
        issuedBy: req.actor.appUserId,
        issuedByName: req.actor.fullName || "Principal",
        reason: `Stock audit #${audit.id} reconciliation`,
        createdAt: now,
      }], { session });
    }

    return StockAudit.findOneAndUpdate(
      { schoolId, id },
      {
        $set: {
          status: "approved",
          approvedBy: req.actor.appUserId,
          approvedByName: req.actor.fullName || "Principal",
          approvedAt: now,
          updatedAt: now,
        },
      },
      { session, returnDocument: "after" },
    ).lean();
  });

  return res.json({ audit: updated });
}

// ---------------------------------------------------------------------------
// REPORTS (18 REPORT TYPES + PDF)
// ---------------------------------------------------------------------------

export async function getInventoryReports(req, res) {
  const schoolId = req.actor.schoolId;
  const type = String(req.query?.type ?? "current_stock").trim();
  const today = todayIsoIST();

  let rows = [];
  if (["current_stock", "low_stock", "out_of_stock", "expiry", "valuation", "category"].includes(type)) {
    const items = await InventoryItem.find({ schoolId, isActive: true }).sort({ name: 1 }).lean();
    if (type === "category") {
      const map = new Map();
      for (const i of items) {
        const k = i.categoryName || "Other";
        if (!map.has(k)) map.set(k, { col1: k, col2: 0, col3: 0, col4: 0 });
        const b = map.get(k);
        b.col2 += 1;
        b.col3 += i.currentQuantity;
        b.col4 = round2(b.col4 + i.currentQuantity * i.unitPrice);
      }
      rows = [...map.values()];
    } else {
      const filtered =
        type === "low_stock"
          ? items.filter((i) => i.currentQuantity > 0 && i.currentQuantity <= (i.minStockLevel ?? 5))
          : type === "out_of_stock"
            ? items.filter((i) => i.currentQuantity <= 0)
            : type === "expiry"
              ? items.filter((i) => Boolean(i.expiryDate))
              : items;
      rows = filtered.map((i) => ({
        col1: `${i.name} (${i.sku})`,
        col2: i.categoryName,
        col3: `${i.currentQuantity} ${i.unit}`,
        col4: type === "expiry" ? (i.expiryDate <= today ? `EXPIRED (${i.expiryDate})` : i.expiryDate) : round2(i.currentQuantity * i.unitPrice),
      }));
    }
  } else if (["stock_in", "stock_out", "movements"].includes(type)) {
    const filter = { schoolId };
    if (type === "stock_in") filter.movementType = "stock_in";
    if (type === "stock_out") filter.movementType = "stock_out";
    const movs = await StockMovement.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    rows = movs.map((m) => ({ col1: m.movementDate, col2: `${m.itemName} (${m.movementType})`, col3: m.quantity, col4: m.destination || m.source || m.reason }));
  } else if (type === "purchases" || type === "supplier_purchases") {
    const pos = await PurchaseOrder.find({ schoolId }).sort({ purchaseDate: -1 }).lean();
    rows = pos.map((p) => ({ col1: `${p.poNumber} · ${p.purchaseDate}`, col2: p.supplierName, col3: p.status, col4: p.finalAmount }));
  } else if (type === "distributions") {
    const dists = await StockDistribution.find({ schoolId }).sort({ issueDate: -1 }).lean();
    rows = dists.map((d) => ({ col1: d.issueDate, col2: d.itemName, col3: d.quantity, col4: `${d.recipientName} (${d.department || d.recipientType})` }));
  } else if (type === "assets") {
    const assets = await Asset.find({ schoolId }).lean();
    rows = assets.map((a) => ({ col1: `${a.assetCode} · ${a.name}`, col2: a.categoryName, col3: a.status, col4: a.assignedStaffName || a.currentLocation || "Store" }));
  } else if (type === "asset_assignments" || type === "asset_returns") {
    const filter = { schoolId, ...(type === "asset_returns" ? { status: "returned" } : {}) };
    const assigns = await AssetAssignment.find(filter).sort({ createdAt: -1 }).lean();
    rows = assigns.map((a) => ({ col1: `${a.assetCode} · ${a.assetName}`, col2: a.assignedToName, col3: a.assignmentDate, col4: a.returnDate || a.status }));
  } else if (type === "maintenance") {
    const maints = await AssetMaintenance.find({ schoolId }).sort({ reportedDate: -1 }).lean();
    rows = maints.map((m) => ({ col1: m.reportedDate, col2: m.targetName, col3: m.status, col4: m.actualCost || m.estimatedCost }));
  } else if (type === "damage") {
    const reps = await InventoryDamageReport.find({ schoolId }).sort({ reportedDate: -1 }).lean();
    rows = reps.map((r) => ({ col1: r.reportedDate, col2: `${r.targetName} (${r.damageType})`, col3: r.status, col4: r.estimatedLoss }));
  } else if (type === "audits") {
    const audits = await StockAudit.find({ schoolId }).sort({ auditDate: -1 }).lean();
    rows = audits.map((a) => ({ col1: a.auditDate, col2: `Audit #${a.id}`, col3: a.status, col4: `${a.items.length} items` }));
  }

  return res.set("Cache-Control", "no-store").json({ type, rows });
}

export async function downloadInventoryReportPdf(req, res) {
  let payload;
  await getInventoryReports(req, {
    set: () => ({ json: (d) => { payload = d; } }),
  });

  const lines = [
    `INVENTORY REPORT - ${String(payload?.type || "current_stock").toUpperCase()}`,
    `Generated: ${todayIsoIST()}`,
    "----------------------------------------------------------------------",
    ...(payload?.rows ?? []).slice(0, 44).map((r) => `${r.col1} | ${r.col2} | ${r.col3} | ${r.col4}`),
  ];

  const pdf = buildTextPdf(lines);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="inventory-${payload?.type || "report"}.pdf"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(pdf);
}
