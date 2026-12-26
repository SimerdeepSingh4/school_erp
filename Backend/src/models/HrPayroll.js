import mongoose from "mongoose";

const employeeDocumentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    staffIdentityId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true },
    docType: {
      type: String,
      required: true,
      enum: ["contract", "id_proof", "qualification", "certificate", "relieving_letter", "bank_proof", "other"],
      default: "other",
    },
    objectKey: { type: String, required: true },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, default: 0 },
    expiryDate: { type: String, default: null },
    notes: { type: String, default: "" },
    verifiedBy: { type: String, default: null },
    verifiedAt: { type: Date, default: null },
    uploadedBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "employee_documents", versionKey: false },
);
employeeDocumentSchema.index({ schoolId: 1, staffIdentityId: 1, createdAt: -1 });

export const EmployeeDocument =
  mongoose.models.EmployeeDocument || mongoose.model("EmployeeDocument", employeeDocumentSchema);

const employeeLifecycleTaskSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    staffIdentityId: { type: String, required: true, index: true },
    phase: { type: String, required: true, enum: ["onboarding", "exit"] },
    title: { type: String, required: true, trim: true },
    ownerRole: { type: String, default: "hr" },
    department: { type: String, default: "" },
    dueDate: { type: String, default: null },
    status: { type: String, required: true, enum: ["pending", "completed", "waived"], default: "pending" },
    notes: { type: String, default: "" },
    completedBy: { type: String, default: null },
    completedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "employee_lifecycle_tasks", versionKey: false },
);
employeeLifecycleTaskSchema.index({ schoolId: 1, staffIdentityId: 1, phase: 1 });

export const EmployeeLifecycleTask =
  mongoose.models.EmployeeLifecycleTask || mongoose.model("EmployeeLifecycleTask", employeeLifecycleTaskSchema);

const employeeAppraisalSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    staffIdentityId: { type: String, required: true, index: true },
    reviewPeriod: { type: String, required: true, trim: true },
    reviewerUserId: { type: String, required: true },
    reviewerName: { type: String, default: "" },
    rating: { type: Number, required: true, min: 1, max: 5 },
    strengths: { type: String, default: "" },
    improvements: { type: String, default: "" },
    goals: { type: String, default: "" },
    recommendedAction: {
      type: String,
      enum: ["none", "increment", "promotion", "training", "pip"],
      default: "none",
    },
    recommendedIncrementPct: { type: Number, default: 0, min: 0, max: 100 },
    status: { type: String, required: true, enum: ["draft", "submitted", "acknowledged"], default: "submitted" },
    acknowledgedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "employee_appraisals", versionKey: false },
);
employeeAppraisalSchema.index({ schoolId: 1, staffIdentityId: 1, createdAt: -1 });

export const EmployeeAppraisal =
  mongoose.models.EmployeeAppraisal || mongoose.model("EmployeeAppraisal", employeeAppraisalSchema);

const leavePolicySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    code: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    annualQuota: { type: Number, required: true, min: 0, default: 12 },
    monthlyAccrual: { type: Number, required: true, min: 0, default: 1 },
    carryForwardMax: { type: Number, required: true, min: 0, default: 0 },
    isPaid: { type: Boolean, required: true, default: true },
    excludeHolidays: { type: Boolean, required: true, default: true },
    excludeWeekends: { type: Boolean, required: true, default: true },
    isActive: { type: Boolean, required: true, default: true },
    updatedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "leave_policies", versionKey: false },
);
leavePolicySchema.index({ schoolId: 1, code: 1 }, { unique: true });

export const LeavePolicy =
  mongoose.models.LeavePolicy || mongoose.model("LeavePolicy", leavePolicySchema);

const leaveBalanceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    staffIdentityId: { type: String, required: true, index: true },
    year: { type: Number, required: true },
    leaveTypeCode: { type: String, required: true, trim: true, lowercase: true },
    allocated: { type: Number, required: true, default: 0 },
    accrued: { type: Number, required: true, default: 0 },
    used: { type: Number, required: true, default: 0 },
    pending: { type: Number, required: true, default: 0 },
    carryForward: { type: Number, required: true, default: 0 },
    lastAccruedMonth: { type: String, default: null },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "leave_balances", versionKey: false },
);
leaveBalanceSchema.index({ schoolId: 1, staffIdentityId: 1, year: 1, leaveTypeCode: 1 }, { unique: true });

export const LeaveBalance =
  mongoose.models.LeaveBalance || mongoose.model("LeaveBalance", leaveBalanceSchema);

const staffShiftSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    startTime: { type: String, required: true, default: "08:00" },
    endTime: { type: String, required: true, default: "15:00" },
    graceMinutes: { type: Number, required: true, min: 0, default: 15 },
    halfDayMinutes: { type: Number, required: true, min: 0, default: 240 },
    workingDays: { type: [Number], default: [1, 2, 3, 4, 5, 6] },
    geoLat: { type: Number, default: null },
    geoLng: { type: Number, default: null },
    geoRadiusMeters: { type: Number, default: 200, min: 10 },
    requireGeo: { type: Boolean, default: false },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "staff_shifts", versionKey: false },
);
staffShiftSchema.index({ schoolId: 1, name: 1 }, { unique: true });

export const StaffShift =
  mongoose.models.StaffShift || mongoose.model("StaffShift", staffShiftSchema);

const staffPunchLogSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    staffIdentityId: { type: String, required: true, index: true },
    appUserId: { type: String, required: true },
    date: { type: String, required: true },
    shiftId: { type: String, default: null },
    checkInAt: { type: Date, default: null },
    checkOutAt: { type: Date, default: null },
    checkInSource: { type: String, enum: ["web", "mobile", "biometric", "admin"], default: "web" },
    checkOutSource: { type: String, enum: ["web", "mobile", "biometric", "admin"], default: "web" },
    deviceId: { type: String, default: null },
    checkInGeo: { type: { lat: Number, lng: Number, distanceMeters: Number, withinFence: Boolean }, default: null },
    checkOutGeo: { type: { lat: Number, lng: Number, distanceMeters: Number, withinFence: Boolean }, default: null },
    lateMinutes: { type: Number, default: 0 },
    workedMinutes: { type: Number, default: 0 },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "staff_punch_logs", versionKey: false },
);
staffPunchLogSchema.index({ schoolId: 1, staffIdentityId: 1, date: 1 }, { unique: true });

export const StaffPunchLog =
  mongoose.models.StaffPunchLog || mongoose.model("StaffPunchLog", staffPunchLogSchema);

const salaryStructureSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    staffIdentityId: { type: String, required: true },
    effectiveFrom: { type: String, required: true },
    basicSalary: { type: Number, required: true, min: 0, default: 0 },
    hra: { type: Number, required: true, min: 0, default: 0 },
    da: { type: Number, required: true, min: 0, default: 0 },
    otherAllowances: { type: Number, required: true, min: 0, default: 0 },
    pfEnabled: { type: Boolean, default: true },
    pfEmployeeRate: { type: Number, default: 12, min: 0, max: 25 },
    pfWageCap: { type: Number, default: 15000, min: 0 },
    esiEnabled: { type: Boolean, default: true },
    esiEmployeeRate: { type: Number, default: 0.75, min: 0, max: 10 },
    esiGrossCeiling: { type: Number, default: 21000, min: 0 },
    professionalTax: { type: Number, default: 200, min: 0 },
    tdsMonthly: { type: Number, default: 0, min: 0 },
    bankName: { type: String, default: "" },
    bankAccountNumber: { type: String, default: "" },
    ifscCode: { type: String, default: "" },
    panNumber: { type: String, default: "" },
    uanNumber: { type: String, default: "" },
    esiNumber: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
    updatedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "salary_structures", versionKey: false },
);
salaryStructureSchema.index({ schoolId: 1, staffIdentityId: 1 }, { unique: true });

export const SalaryStructure =
  mongoose.models.SalaryStructure || mongoose.model("SalaryStructure", salaryStructureSchema);

const payrollBatchSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    salaryMonth: { type: String, required: true },
    financialYear: { type: String, required: true },
    workingDays: { type: Number, required: true, default: 26 },
    status: {
      type: String,
      required: true,
      enum: ["draft", "pending_approval", "approved", "disbursed", "locked"],
      default: "draft",
    },
    totalEmployees: { type: Number, default: 0 },
    totalGross: { type: Number, default: 0 },
    totalDeductions: { type: Number, default: 0 },
    totalNet: { type: Number, default: 0 },
    totalLop: { type: Number, default: 0 },
    totalArrears: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
    submittedBy: { type: String, default: null },
    submittedAt: { type: Date, default: null },
    approvedBy: { type: String, default: null },
    approvedAt: { type: Date, default: null },
    disbursedBy: { type: String, default: null },
    disbursedAt: { type: Date, default: null },
    paymentDate: { type: String, default: null },
    paymentReferencePrefix: { type: String, default: "" },
    emailDispatchSummary: {
      type: { sent: Number, skipped: Number, failed: Number, reason: String, lastRunAt: Date },
      default: null,
    },
    notes: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "payroll_batches", versionKey: false },
);
payrollBatchSchema.index({ schoolId: 1, year: 1, month: 1 }, { unique: true });

export const PayrollBatch =
  mongoose.models.PayrollBatch || mongoose.model("PayrollBatch", payrollBatchSchema);
