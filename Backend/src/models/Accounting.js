import mongoose from "mongoose";

export const DEFAULT_CHART_OF_ACCOUNTS = [
  { code: "1000", name: "Cash in Hand", type: "asset", isSystem: true, isBankAccount: false },
  { code: "1100", name: "Primary Bank Account", type: "asset", isSystem: true, isBankAccount: true },
  { code: "1200", name: "Fees Receivable", type: "asset", isSystem: true, isBankAccount: false },
  { code: "1300", name: "Input GST Credit", type: "asset", isSystem: true, isBankAccount: false },
  { code: "2000", name: "Accounts Payable", type: "liability", isSystem: true, isBankAccount: false },
  { code: "2100", name: "Output GST Payable", type: "liability", isSystem: true, isBankAccount: false },
  { code: "2200", name: "Staff Salaries Payable", type: "liability", isSystem: true, isBankAccount: false },
  { code: "3000", name: "General School Fund", type: "equity", isSystem: true, isBankAccount: false },
  { code: "4000", name: "Tuition & Fee Income", type: "income", isSystem: true, isBankAccount: false },
  { code: "4100", name: "Grants & Donations Income", type: "income", isSystem: true, isBankAccount: false },
  { code: "4200", name: "Other School Income", type: "income", isSystem: true, isBankAccount: false },
  { code: "5000", name: "Staff Salaries Expense", type: "expense", isSystem: true, isBankAccount: false },
  { code: "5100", name: "Utilities & Maintenance", type: "expense", isSystem: true, isBankAccount: false },
  { code: "5200", name: "Scholarships & Financial Aid", type: "expense", isSystem: true, isBankAccount: false },
  { code: "5300", name: "Administrative Expenses", type: "expense", isSystem: true, isBankAccount: false },
];

const ledgerAccountSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["asset", "liability", "equity", "income", "expense"],
      required: true,
    },
    openingBalance: { type: Number, default: 0 },
    isBankAccount: { type: Boolean, default: false },
    bankName: { type: String, default: "", trim: true },
    accountNumberLast4: { type: String, default: "", trim: true },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: () => new Date() },
    updatedAt: { type: Date, default: () => new Date() },
  },
  { collection: "ledger_accounts", versionKey: false },
);

ledgerAccountSchema.index({ schoolId: 1, code: 1 }, { unique: true });

const voucherLineSchema = new mongoose.Schema(
  {
    accountId: { type: String, required: true },
    accountCode: { type: String, required: true },
    accountName: { type: String, required: true },
    accountType: { type: String, required: true },
    debit: { type: Number, default: 0, min: 0 },
    credit: { type: Number, default: 0, min: 0 },
    lineNote: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const journalVoucherSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    voucherNumber: { type: String, required: true, trim: true },
    voucherType: {
      type: String,
      enum: ["journal", "receipt", "payment", "contra"],
      default: "journal",
    },
    voucherDate: { type: String, required: true },
    reference: { type: String, default: "", trim: true },
    narration: { type: String, default: "", trim: true },
    partyName: { type: String, default: "", trim: true },
    partyGstin: { type: String, default: "", trim: true },
    gstType: {
      type: String,
      enum: ["none", "input_gst", "output_gst"],
      default: "none",
    },
    gstRate: { type: Number, default: 0, min: 0, max: 100 },
    taxableAmount: { type: Number, default: 0, min: 0 },
    gstAmount: { type: Number, default: 0, min: 0 },
    totalDebit: { type: Number, required: true, min: 0 },
    totalCredit: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["posted", "reversed"], default: "posted" },
    reversalOfId: { type: String, default: null },
    reversedById: { type: String, default: null },
    lines: { type: [voucherLineSchema], required: true },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: "journal_vouchers", versionKey: false },
);

journalVoucherSchema.index({ schoolId: 1, voucherNumber: 1 }, { unique: true });
journalVoucherSchema.index({ schoolId: 1, voucherDate: -1 });

const bankStatementLineSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    bankAccountId: { type: String, required: true },
    statementDate: { type: String, required: true },
    description: { type: String, required: true, trim: true },
    reference: { type: String, default: "", trim: true },
    debit: { type: Number, default: 0, min: 0 },
    credit: { type: Number, default: 0, min: 0 },
    balance: { type: Number, default: null },
    status: {
      type: String,
      enum: ["unmatched", "matched", "ignored"],
      default: "unmatched",
    },
    matchedVoucherId: { type: String, default: null },
    matchedVoucherNumber: { type: String, default: "" },
    matchedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: "bank_statement_lines", versionKey: false },
);

bankStatementLineSchema.index({ schoolId: 1, bankAccountId: 1, statementDate: -1 });

export const LedgerAccount =
  mongoose.models.LedgerAccount || mongoose.model("LedgerAccount", ledgerAccountSchema);

export const JournalVoucher =
  mongoose.models.JournalVoucher || mongoose.model("JournalVoucher", journalVoucherSchema);

export const BankStatementLine =
  mongoose.models.BankStatementLine ||
  mongoose.model("BankStatementLine", bankStatementLineSchema);
