import mongoose from "mongoose";

const expenseCategorySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    categoryType: {
      type: String,
      enum: ["salary", "utility", "maintenance", "transport", "academic", "events", "admin", "operational"],
      default: "operational",
    },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, required: true, default: true },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "expense_categories", versionKey: false },
);

expenseCategorySchema.index({ schoolId: 1, name: 1 }, { unique: true });

export const ExpenseCategory =
  mongoose.models.ExpenseCategory || mongoose.model("ExpenseCategory", expenseCategorySchema);

const attachmentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    kind: { type: String, enum: ["invoice", "receipt", "supporting"], default: "invoice" },
    objectKey: { type: String, required: true },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    uploadedBy: { type: String, required: true },
    uploadedAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false },
);

const activitySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    actorUserId: { type: String, required: true },
    actorName: { type: String, default: "" },
    note: { type: String, default: "" },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false },
);

const schoolExpenseSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, default: null },
    financialYear: { type: String, default: "" },
    department: { type: String, default: "", trim: true },
    expenseKind: { type: String, enum: ["general", "salary"], default: "general" },

    categoryId: { type: String, required: true },
    categoryName: { type: String, default: "" },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    remarks: { type: String, default: "", trim: true },

    // Vendor / Payee
    vendorName: { type: String, default: "", trim: true },
    vendorPhone: { type: String, default: "", trim: true },
    vendorAddress: { type: String, default: "", trim: true },
    invoiceNumber: { type: String, default: "", trim: true },
    gstNumber: { type: String, default: "", trim: true },

    // Salary-specific link
    staffIdentityId: { type: String, default: null },
    employeeCode: { type: String, default: "" },
    staffName: { type: String, default: "" },
    designation: { type: String, default: "" },
    salaryMonth: { type: String, default: "" },
    basicSalary: { type: Number, default: 0 },
    allowances: { type: Number, default: 0 },
    deductions: { type: Number, default: 0 },

    // Amounts & Payment Summary
    amount: { type: Number, required: true, min: 0.01 },
    taxAmount: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    finalAmount: { type: Number, default: 0, min: 0.01 },
    paidAmount: { type: Number, default: 0, min: 0 },
    remainingAmount: { type: Number, default: 0, min: 0 },

    expenseDate: { type: String, required: true },
    paymentDate: { type: String, default: null },
    paymentMode: {
      type: String,
      required: true,
      enum: ["cash", "bank_transfer", "upi", "cheque", "card", "other"],
      default: "cash",
    },
    paymentReference: { type: String, default: "", trim: true },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partially_paid", "paid"],
      default: "unpaid",
    },

    // Approval Workflow
    status: {
      type: String,
      required: true,
      enum: ["draft", "pending_approval", "recorded", "approved", "rejected", "cancelled"],
      default: "pending_approval",
    },
    submittedAt: { type: Date, default: null },
    recordedByUserId: { type: String, required: true },
    recordedByName: { type: String, default: "" },
    updatedByUserId: { type: String, default: null },
    updatedByName: { type: String, default: "" },
    approvedByUserId: { type: String, default: null },
    approvedByName: { type: String, default: "" },
    approvalRemarks: { type: String, default: "" },
    approvedAt: { type: Date, default: null },
    rejectedByUserId: { type: String, default: null },
    rejectedByName: { type: String, default: "" },
    rejectedReason: { type: String, default: "" },
    rejectedAt: { type: Date, default: null },
    cancelledByUserId: { type: String, default: null },
    cancelledReason: { type: String, default: "" },
    cancelledAt: { type: Date, default: null },

    attachments: { type: [attachmentSchema], default: [] },
    activityLog: { type: [activitySchema], default: [] },

    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "school_expenses", versionKey: false },
);

schoolExpenseSchema.index({ schoolId: 1, expenseDate: -1 });
schoolExpenseSchema.index({ schoolId: 1, categoryId: 1, expenseDate: -1 });
schoolExpenseSchema.index({ schoolId: 1, status: 1, paymentStatus: 1 });
schoolExpenseSchema.index(
  { schoolId: 1, staffIdentityId: 1, financialYear: 1, salaryMonth: 1 },
  {
    unique: true,
    partialFilterExpression: {
      expenseKind: "salary",
      staffIdentityId: { $type: "string" },
      status: { $ne: "cancelled" },
    },
  },
);

export const SchoolExpense =
  mongoose.models.SchoolExpense || mongoose.model("SchoolExpense", schoolExpenseSchema);

const expensePaymentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    expenseId: { type: String, required: true },
    amount: { type: Number, required: true, min: 0.01 },
    paymentDate: { type: String, required: true },
    paymentMode: {
      type: String,
      required: true,
      enum: ["cash", "bank_transfer", "upi", "cheque", "card", "other"],
      default: "cash",
    },
    paymentReference: { type: String, default: "", trim: true },
    remarks: { type: String, default: "", trim: true },
    receiptObjectKey: { type: String, default: null },
    receiptFileName: { type: String, default: null },
    receiptContentType: { type: String, default: null },
    recordedByUserId: { type: String, required: true },
    recordedByName: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "expense_payments", versionKey: false },
);

expensePaymentSchema.index({ schoolId: 1, expenseId: 1, createdAt: -1 });
expensePaymentSchema.index({ schoolId: 1, paymentDate: -1 });

export const ExpensePayment =
  mongoose.models.ExpensePayment || mongoose.model("ExpensePayment", expensePaymentSchema);
