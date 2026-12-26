import mongoose from "mongoose";

const salarySlipSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    staffIdentityId: { type: String, required: true },
    appUserId: { type: String, default: null },
    employeeCode: { type: String, required: true, trim: true },
    employeeName: { type: String, default: "" },
    designation: { type: String, default: "" },
    department: { type: String, default: "" },
    joiningDate: { type: String, default: null },
    salaryMonth: { type: String, required: true, trim: true },
    salaryYear: { type: Number, default: null },
    financialYear: { type: String, required: true, trim: true },
    bankName: { type: String, default: "" },
    bankAccountNumber: { type: String, default: "" },
    earnings: {
      basicSalary: { type: Number, default: 0 },
      hra: { type: Number, default: 0 },
      da: { type: Number, default: 0 },
      otherAllowances: { type: Number, default: 0 },
      additionalEarnings: { type: Number, default: 0 },
    },
    deductions: {
      providentFund: { type: Number, default: 0 },
      esi: { type: Number, default: 0 },
      professionalTax: { type: Number, default: 0 },
      tds: { type: Number, default: 0 },
      lopDeduction: { type: Number, default: 0 },
      otherDeductions: { type: Number, default: 0 },
    },
    batchId: { type: String, default: null, index: true },
    source: { type: String, enum: ["expense", "batch"], default: "expense" },
    ifscCode: { type: String, default: "" },
    workingDays: { type: Number, default: null },
    paidDays: { type: Number, default: null },
    lopDays: { type: Number, default: 0 },
    arrears: { type: Number, default: 0 },
    emailedAt: { type: Date, default: null },
    emailStatus: { type: String, default: null },
    grossEarnings: { type: Number, required: true, default: 0 },
    totalDeductions: { type: Number, required: true, default: 0 },
    netSalary: { type: Number, required: true, default: 0 },
    amountInWords: { type: String, default: "" },
    paymentDate: { type: String, default: null },
    paymentReference: { type: String, default: "" },
    paymentStatus: {
      type: String,
      required: true,
      enum: ["paid", "pending", "processing", "hold"],
      default: "pending",
    },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "salary_slips", versionKey: false },
);

salarySlipSchema.index({ schoolId: 1, staffIdentityId: 1, financialYear: 1, salaryMonth: 1 });
salarySlipSchema.index({ schoolId: 1, financialYear: 1, salaryMonth: 1 });

export const SalarySlip =
  mongoose.models.SalarySlip || mongoose.model("SalarySlip", salarySlipSchema);
