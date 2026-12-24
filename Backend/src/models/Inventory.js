import mongoose from "mongoose";

const inventoryCategorySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    categoryType: { type: String, enum: ["consumable", "fixed_asset"], default: "consumable" },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, required: true, default: true },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_categories", versionKey: false },
);
inventoryCategorySchema.index({ schoolId: 1, name: 1 }, { unique: true });

export const InventoryCategory =
  mongoose.models.InventoryCategory || mongoose.model("InventoryCategory", inventoryCategorySchema);

const supplierSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    supplierCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    businessName: { type: String, default: "", trim: true },
    contactPerson: { type: String, default: "", trim: true },
    mobile: { type: String, default: "", trim: true },
    email: { type: String, default: "", lowercase: true, trim: true },
    address: { type: String, default: "", trim: true },
    gstNumber: { type: String, default: "", trim: true },
    suppliedCategories: { type: [String], default: [] },
    bankDetails: { type: String, default: "", trim: true },
    remarks: { type: String, default: "", trim: true },
    isActive: { type: Boolean, required: true, default: true },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_suppliers", versionKey: false },
);
supplierSchema.index({ schoolId: 1, supplierCode: 1 }, { unique: true });

export const Supplier = mongoose.models.Supplier || mongoose.model("Supplier", supplierSchema);

const inventoryItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sku: { type: String, required: true, trim: true },
    barcode: { type: String, default: "", trim: true },
    name: { type: String, required: true, trim: true },
    categoryId: { type: String, required: true },
    categoryName: { type: String, default: "" },
    itemType: { type: String, enum: ["consumable", "fixed_asset"], default: "consumable" },
    brand: { type: String, default: "", trim: true },
    modelNumber: { type: String, default: "", trim: true },
    unit: {
      type: String,
      enum: ["Pieces", "Boxes", "Packets", "Sets", "Kilograms", "Litres", "Metres", "Reams", "Units"],
      default: "Pieces",
    },
    openingStock: { type: Number, default: 0, min: 0 },
    currentQuantity: { type: Number, default: 0, min: 0 },
    minStockLevel: { type: Number, default: 5, min: 0 },
    reorderLevel: { type: Number, default: 10, min: 0 },
    maxStockLevel: { type: Number, default: 1000, min: 0 },
    unitPrice: { type: Number, default: 0, min: 0 },
    storageLocation: { type: String, default: "", trim: true },
    rackNumber: { type: String, default: "", trim: true },
    supplierId: { type: String, default: null },
    warrantyMonths: { type: Number, default: 0, min: 0 },
    purchaseDate: { type: String, default: null },
    expiryDate: { type: String, default: null },
    description: { type: String, default: "", trim: true },
    remarks: { type: String, default: "", trim: true },
    isActive: { type: Boolean, required: true, default: true },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_items", versionKey: false },
);
inventoryItemSchema.index({ schoolId: 1, sku: 1 }, { unique: true });
inventoryItemSchema.index({ schoolId: 1, categoryId: 1, isActive: 1 });

export const InventoryItem =
  mongoose.models.InventoryItem || mongoose.model("InventoryItem", inventoryItemSchema);

const purchaseLineSchema = new mongoose.Schema(
  {
    itemId: { type: String, required: true },
    itemName: { type: String, default: "" },
    sku: { type: String, default: "" },
    orderedQty: { type: Number, required: true, min: 1 },
    receivedQty: { type: Number, default: 0, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, default: null },
    financialYear: { type: String, default: "" },
    poNumber: { type: String, required: true, trim: true },
    purchaseDate: { type: String, required: true },
    supplierId: { type: String, required: true },
    supplierName: { type: String, default: "" },
    invoiceNumber: { type: String, default: "", trim: true },
    invoiceDate: { type: String, default: null },
    items: { type: [purchaseLineSchema], default: [] },
    subTotal: { type: Number, default: 0 },
    discountTotal: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    finalAmount: { type: Number, required: true, min: 0 },
    paymentStatus: { type: String, enum: ["unpaid", "partially_paid", "paid"], default: "unpaid" },
    paymentMode: { type: String, default: "bank_transfer" },
    paymentReference: { type: String, default: "" },
    deliveryDate: { type: String, default: null },
    remarks: { type: String, default: "" },
    linkedExpenseId: { type: String, default: null },
    status: {
      type: String,
      enum: ["draft", "pending_approval", "approved", "ordered", "partially_received", "received", "rejected", "cancelled"],
      default: "pending_approval",
    },
    approvedBy: { type: String, default: null },
    approvedByName: { type: String, default: "" },
    approvedAt: { type: Date, default: null },
    approvalRemarks: { type: String, default: "" },
    rejectedReason: { type: String, default: "" },
    createdBy: { type: String, required: true },
    createdByName: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_purchases", versionKey: false },
);
purchaseOrderSchema.index({ schoolId: 1, poNumber: 1 }, { unique: true });
purchaseOrderSchema.index({ schoolId: 1, status: 1, purchaseDate: -1 });

export const PurchaseOrder =
  mongoose.models.PurchaseOrder || mongoose.model("PurchaseOrder", purchaseOrderSchema);

const stockMovementSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    itemId: { type: String, required: true },
    itemName: { type: String, default: "" },
    sku: { type: String, default: "" },
    movementType: { type: String, enum: ["stock_in", "stock_out", "adjustment"], required: true },
    subType: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0.01 },
    previousQty: { type: Number, required: true },
    newQty: { type: Number, required: true },
    source: { type: String, default: "" },
    destination: { type: String, default: "" },
    movementDate: { type: String, required: true },
    referenceId: { type: String, default: null },
    issuedBy: { type: String, required: true },
    issuedByName: { type: String, default: "" },
    receivedBy: { type: String, default: "" },
    reason: { type: String, default: "" },
    remarks: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_stock_movements", versionKey: false },
);
stockMovementSchema.index({ schoolId: 1, itemId: 1, createdAt: -1 });
stockMovementSchema.index({ schoolId: 1, movementDate: -1 });

export const StockMovement =
  mongoose.models.StockMovement || mongoose.model("StockMovement", stockMovementSchema);

const stockRequestSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, default: null },
    requestedByUserId: { type: String, required: true },
    requestedByName: { type: String, default: "" },
    department: { type: String, default: "" },
    itemId: { type: String, required: true },
    itemName: { type: String, default: "" },
    requestedQty: { type: Number, required: true, min: 1 },
    approvedQty: { type: Number, default: 0 },
    issuedQty: { type: Number, default: 0 },
    requiredDate: { type: String, required: true },
    purpose: { type: String, required: true, trim: true },
    remarks: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "partially_approved", "rejected", "issued", "cancelled"],
      default: "pending",
    },
    reviewedBy: { type: String, default: null },
    reviewedByName: { type: String, default: "" },
    approvalRemarks: { type: String, default: "" },
    issuedBy: { type: String, default: null },
    issuedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_stock_requests", versionKey: false },
);
stockRequestSchema.index({ schoolId: 1, status: 1, createdAt: -1 });
stockRequestSchema.index({ schoolId: 1, requestedByUserId: 1, createdAt: -1 });

export const StockRequest =
  mongoose.models.StockRequest || mongoose.model("StockRequest", stockRequestSchema);

const stockDistributionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    itemId: { type: String, required: true },
    itemName: { type: String, default: "" },
    quantity: { type: Number, required: true, min: 1 },
    isReturnable: { type: Boolean, default: false },
    recipientType: {
      type: String,
      enum: ["teacher", "staff", "department", "classroom", "lab", "library", "student", "other"],
      default: "department",
    },
    recipientId: { type: String, default: null },
    recipientName: { type: String, required: true },
    department: { type: String, default: "" },
    issueDate: { type: String, required: true },
    expectedReturnDate: { type: String, default: null },
    actualReturnDate: { type: String, default: null },
    issuedBy: { type: String, required: true },
    issuedByName: { type: String, default: "" },
    conditionAtIssue: { type: String, default: "Good" },
    conditionAtReturn: { type: String, default: "" },
    status: { type: String, enum: ["issued", "returned", "consumed"], default: "consumed" },
    remarks: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_distributions", versionKey: false },
);
stockDistributionSchema.index({ schoolId: 1, status: 1, issueDate: -1 });

export const StockDistribution =
  mongoose.models.StockDistribution || mongoose.model("StockDistribution", stockDistributionSchema);

const assetSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    assetCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    categoryId: { type: String, required: true },
    categoryName: { type: String, default: "" },
    serialNumber: { type: String, default: "", trim: true },
    brand: { type: String, default: "", trim: true },
    model: { type: String, default: "", trim: true },
    purchaseDate: { type: String, default: null },
    purchaseCost: { type: Number, default: 0, min: 0 },
    supplierId: { type: String, default: null },
    supplierName: { type: String, default: "" },
    warrantyExpiry: { type: String, default: null },
    currentLocation: { type: String, default: "" },
    assignedStaffId: { type: String, default: null },
    assignedStaffName: { type: String, default: "" },
    assignedUserId: { type: String, default: null },
    condition: { type: String, enum: ["good", "fair", "needs_repair", "damaged", "lost"], default: "good" },
    status: {
      type: String,
      enum: ["available", "assigned", "under_maintenance", "damaged", "lost", "retired", "disposed"],
      default: "available",
    },
    remarks: { type: String, default: "" },
    history: {
      type: [{ action: String, actorName: String, note: String, at: Date }],
      default: [],
    },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_assets", versionKey: false },
);
assetSchema.index({ schoolId: 1, assetCode: 1 }, { unique: true });
assetSchema.index({ schoolId: 1, status: 1 });

export const Asset = mongoose.models.Asset || mongoose.model("Asset", assetSchema);

const assetAssignmentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    assetId: { type: String, required: true },
    assetCode: { type: String, default: "" },
    assetName: { type: String, default: "" },
    staffIdentityId: { type: String, default: null },
    assignedUserId: { type: String, default: null },
    employeeCode: { type: String, default: "" },
    assignedToName: { type: String, required: true },
    department: { type: String, default: "" },
    assignmentDate: { type: String, required: true },
    expectedReturnDate: { type: String, default: null },
    returnDate: { type: String, default: null },
    conditionAtAssignment: { type: String, default: "good" },
    conditionAtReturn: { type: String, default: "" },
    assignedBy: { type: String, required: true },
    assignedByName: { type: String, default: "" },
    returnRemarks: { type: String, default: "" },
    status: { type: String, enum: ["active", "returned"], default: "active" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_asset_assignments", versionKey: false },
);
assetAssignmentSchema.index({ schoolId: 1, assetId: 1, status: 1 });

export const AssetAssignment =
  mongoose.models.AssetAssignment || mongoose.model("AssetAssignment", assetAssignmentSchema);

const assetMaintenanceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    targetType: { type: String, enum: ["asset", "item"], default: "asset" },
    assetId: { type: String, default: null },
    itemId: { type: String, default: null },
    targetName: { type: String, required: true },
    maintenanceType: { type: String, default: "Repair" },
    problemDescription: { type: String, required: true },
    reportedDate: { type: String, required: true },
    reportedByUserId: { type: String, required: true },
    reportedByName: { type: String, default: "" },
    technicianVendor: { type: String, default: "" },
    estimatedCost: { type: Number, default: 0, min: 0 },
    actualCost: { type: Number, default: 0, min: 0 },
    repairStartDate: { type: String, default: null },
    completionDate: { type: String, default: null },
    linkedExpenseId: { type: String, default: null },
    status: {
      type: String,
      enum: ["reported", "pending", "in_progress", "completed", "not_repairable", "cancelled"],
      default: "reported",
    },
    remarks: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_maintenance", versionKey: false },
);
assetMaintenanceSchema.index({ schoolId: 1, status: 1, reportedDate: -1 });

export const AssetMaintenance =
  mongoose.models.AssetMaintenance || mongoose.model("AssetMaintenance", assetMaintenanceSchema);

const inventoryDamageReportSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    targetType: { type: String, enum: ["item", "asset"], default: "item" },
    itemId: { type: String, default: null },
    assetId: { type: String, default: null },
    targetName: { type: String, required: true },
    quantity: { type: Number, default: 1, min: 1 },
    damageType: { type: String, enum: ["damaged", "lost", "missing", "beyond_repair", "disposed"], required: true },
    reportedByUserId: { type: String, required: true },
    reportedByName: { type: String, default: "" },
    reportedDate: { type: String, required: true },
    description: { type: String, required: true },
    estimatedLoss: { type: Number, default: 0, min: 0 },
    investigationRemarks: { type: String, default: "" },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    approvedBy: { type: String, default: null },
    approvedByName: { type: String, default: "" },
    finalDecision: { type: String, default: "" },
    approvedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_damage_reports", versionKey: false },
);
inventoryDamageReportSchema.index({ schoolId: 1, status: 1, reportedDate: -1 });

export const InventoryDamageReport =
  mongoose.models.InventoryDamageReport || mongoose.model("InventoryDamageReport", inventoryDamageReportSchema);

const stockAuditSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    auditDate: { type: String, required: true },
    categoryId: { type: String, default: null },
    storageLocation: { type: String, default: "" },
    remarks: { type: String, default: "" },
    items: {
      type: [
        {
          itemId: String,
          itemName: String,
          sku: String,
          systemQty: Number,
          physicalQty: Number,
          difference: Number,
        },
      ],
      default: [],
    },
    status: { type: String, enum: ["draft", "pending_approval", "approved", "rejected"], default: "pending_approval" },
    createdBy: { type: String, required: true },
    createdByName: { type: String, default: "" },
    approvedBy: { type: String, default: null },
    approvedByName: { type: String, default: "" },
    approvedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inventory_stock_audits", versionKey: false },
);
stockAuditSchema.index({ schoolId: 1, status: 1, auditDate: -1 });

export const StockAudit =
  mongoose.models.StockAudit || mongoose.model("StockAudit", stockAuditSchema);
