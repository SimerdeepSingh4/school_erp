import mongoose from "mongoose";

const feeStructureGroupSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true }, sessionId: { type: String, required: true },
  classId: { type: String, required: true }, classIds: { type: [String], default: [] }, sectionId: { type: String, default: null }, name: { type: String, required: true, trim: true },
  effectiveDate: { type: String, default: null }, description: { type: String, default: "" }, status: { type: String, required: true, enum: ["draft", "active", "inactive"], default: "draft" }, isActive: { type: Boolean, required: true, default: false },
  version: { type: Number, required: true, default: 1 }, structureIds: { type: [String], required: true, default: [] },
  createdBy: { type: String, required: true }, createdAt: { type: Date, required: true }, updatedAt: { type: Date, required: true },
}, { collection: "fee_structure_groups", versionKey: false });
feeStructureGroupSchema.index({ schoolId: 1, sessionId: 1, classIds: 1, sectionId: 1, isActive: 1 }, { name: "schoolId_1_sessionId_1_classIds_1_sectionId_1_isActive_1" });
export const FeeStructureGroup = mongoose.models.FeeStructureGroup || mongoose.model("FeeStructureGroup", feeStructureGroupSchema);

const feeHeadSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true },
  name: { type: String, required: true, trim: true }, category: { type: String, default: "general", trim: true }, description: { type: String, default: "", trim: true }, isActive: { type: Boolean, required: true, default: true },
  createdAt: { type: Date, required: true }, updatedAt: { type: Date, required: true },
}, { collection: "fee_heads", versionKey: false });
feeHeadSchema.index({ schoolId: 1, name: 1 }, { unique: true, name: "schoolId_1_name_1" });
export const FeeHead = mongoose.models.FeeHead || mongoose.model("FeeHead", feeHeadSchema);

const feeStructureSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true }, sessionId: { type: String, required: true },
  classId: { type: String, required: true }, sectionId: { type: String, default: null }, feeHeadId: { type: String, required: true },
  amount: { type: Number, required: true, min: 1 }, frequency: { type: String, required: true, enum: ["one-time", "monthly", "quarterly", "half-yearly", "yearly"] },
  groupId: { type: String, default: null }, groupVersion: { type: Number, default: null },
  installments: { type: [{ name: String, amount: Number, dueDate: String }], required: true }, isActive: { type: Boolean, required: true, default: true },
  createdBy: { type: String, required: true }, createdAt: { type: Date, required: true }, updatedAt: { type: Date, required: true },
}, { collection: "fee_structures", versionKey: false });
feeStructureSchema.index({ schoolId: 1, groupId: 1, groupVersion: 1, isActive: 1 }, { name: "schoolId_1_groupId_1_groupVersion_1_isActive_1" });
feeStructureSchema.index({ schoolId: 1, sessionId: 1, classId: 1, sectionId: 1, feeHeadId: 1, isActive: 1 }, { name: "schoolId_1_sessionId_1_classId_1_sectionId_1_feeHeadId_1_isActive_1" });
feeStructureSchema.index({ schoolId: 1, sessionId: 1, classId: 1, sectionId: 1, feeHeadId: 1 }, { unique: true, partialFilterExpression: { isActive: true }, name: "schoolId_1_sessionId_1_classId_1_sectionId_1_feeHeadId_1" });
export const FeeStructure = mongoose.models.FeeStructure || mongoose.model("FeeStructure", feeStructureSchema);

const feeObligationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true }, sessionId: { type: String, required: true },
  studentId: { type: String, required: true }, enrolmentId: { type: String, required: true }, placementId: { type: String, required: true },
  classId: { type: String, required: true }, sectionId: { type: String, required: true }, feeHeadId: { type: String, required: true },
  feeHeadName: { type: String, required: true }, components: { type: [mongoose.Schema.Types.Mixed], default: [] }, structureId: { type: String, default: null }, structureGroupId: { type: String, default: null }, structureVersion: { type: Number, default: null }, structureName: { type: String, default: null }, assignmentKey: { type: String, default: null }, frequency: { type: String, required: true, enum: ["one-time", "monthly", "quarterly", "half-yearly", "yearly", "combined"] }, installmentName: { type: String, required: true },
  concession: { type: Number, default: 0 }, originalAmount: { type: Number, default: null, min: 0 }, concessionAmount: { type: Number, default: 0, min: 0 }, lateFeeAmount: { type: Number, default: 0, min: 0 }, amount: { type: Number, required: true, min: 0 }, dueDate: { type: String, required: true }, status: { type: String, required: true, enum: ["pending", "paid", "superseded", "waived"], default: "pending" },
  createdBy: { type: String, required: true }, createdAt: { type: Date, required: true }, paidAt: { type: Date, default: null },
}, { collection: "fee_obligations", versionKey: false });
feeObligationSchema.index({ schoolId: 1, sessionId: 1, studentId: 1, dueDate: 1, status: 1 }, { name: "schoolId_1_sessionId_1_studentId_1_dueDate_1_status_1" });
feeObligationSchema.index({ schoolId: 1, structureId: 1, studentId: 1, installmentName: 1 }, { unique: true, partialFilterExpression: { structureId: { $type: "string" } }, name: "schoolId_1_structureId_1_studentId_1_installmentName_1" });
feeObligationSchema.index({ schoolId: 1, assignmentKey: 1 }, { unique: true, partialFilterExpression: { assignmentKey: { $type: "string" } }, name: "schoolId_1_assignmentKey_1" });
export const FeeObligation = mongoose.models.FeeObligation || mongoose.model("FeeObligation", feeObligationSchema);

const feePaymentSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true }, sessionId: { type: String, required: true },
  obligationId: { type: String, required: true }, studentId: { type: String, required: true }, enrolmentId: { type: String, required: true },
  amount: { type: Number, required: true, min: 1 }, method: { type: String, required: true, enum: ["cash", "upi", "bank-transfer", "cheque", "online"] },
  status: { type: String, required: true, enum: ["confirmed", "pending-clearance", "cancelled", "refunded", "bounced"], default: "confirmed" },
  reference: { type: String, default: null }, bankName: { type: String, default: null }, chequeDate: { type: String, default: null }, paymentDate: { type: String, required: true },
  receiptNumber: { type: String, required: true }, batchReceiptNumber: { type: String, default: null }, idempotencyKey: { type: String, required: true }, remarks: { type: String, default: "" },
  collectedBy: { type: String, required: true }, verifiedBy: { type: String, default: null }, verifiedAt: { type: Date, default: null }, activePaymentKey: { type: String, default: null }, clearanceReason: { type: String, default: null }, createdAt: { type: Date, required: true }, clearedAt: { type: Date, default: null }, bouncedAt: { type: Date, default: null },
}, { collection: "fee_payments", versionKey: false });
feePaymentSchema.index({ schoolId: 1, receiptNumber: 1 }, { unique: true, name: "schoolId_1_receiptNumber_1" });
feePaymentSchema.index({ schoolId: 1, idempotencyKey: 1 }, { unique: true, name: "schoolId_1_idempotencyKey_1" });
feePaymentSchema.index({ schoolId: 1, sessionId: 1, studentId: 1, createdAt: -1 }, { name: "schoolId_1_sessionId_1_studentId_1_createdAt_-1" });
feePaymentSchema.index({ schoolId: 1, obligationId: 1 }, { unique: true, name: "one_live_payment", partialFilterExpression: { status: { $in: ["confirmed", "pending-clearance"] } } });
export const FeePayment = mongoose.models.FeePayment || mongoose.model("FeePayment", feePaymentSchema);

const feeGatewayOrderSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true }, sessionId: { type: String, required: true }, studentId: { type: String, required: true }, enrolmentId: { type: String, required: true }, obligationId: { type: String, required: true },
  providerOrderId: { type: String, required: true }, amount: { type: Number, required: true, min: 1 }, currency: { type: String, required: true, enum: ["INR"] }, status: { type: String, required: true, enum: ["created", "pending", "paid", "failed", "cancelled", "expired"], default: "created" }, providerPaymentId: { type: String, default: null }, paymentId: { type: String, default: null }, failureReason: { type: String, default: null }, verifiedAt: { type: Date, default: null }, createdAt: { type: Date, required: true }, expiresAt: { type: Date, required: true },
}, { collection: "fee_gateway_orders", versionKey: false });
feeGatewayOrderSchema.index({ schoolId: 1, providerOrderId: 1 }, { unique: true, name: "schoolId_1_providerOrderId_1" });
feeGatewayOrderSchema.index({ schoolId: 1, obligationId: 1, status: 1 }, { name: "schoolId_1_obligationId_1_status_1" });
export const FeeGatewayOrder = mongoose.models.FeeGatewayOrder || mongoose.model("FeeGatewayOrder", feeGatewayOrderSchema);

const feeConcessionSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true }, sessionId: { type: String, required: true },
  studentId: { type: String, required: true }, obligationId: { type: String, required: true }, type: { type: String, required: true, trim: true },
  mode: { type: String, required: true, enum: ["fixed", "percentage"] }, value: { type: Number, required: true, min: 1 }, amount: { type: Number, required: true, min: 1 },
  reason: { type: String, required: true, trim: true }, approvedBy: { type: String, required: true }, createdAt: { type: Date, required: true },
}, { collection: "fee_concessions", versionKey: false });
feeConcessionSchema.index({ schoolId: 1, sessionId: 1, studentId: 1, createdAt: -1 }, { name: "schoolId_1_sessionId_1_studentId_1_createdAt_-1" });
feeConcessionSchema.index({ schoolId: 1, obligationId: 1 }, { name: "schoolId_1_obligationId_1" });
export const FeeConcession = mongoose.models.FeeConcession || mongoose.model("FeeConcession", feeConcessionSchema);

const feePolicySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true, unique: true },
  lateFeeMode: { type: String, required: true, enum: ["none", "fixed", "daily"], default: "none" },
  lateFeeAmount: { type: Number, required: true, min: 0, default: 0 },
  graceDays: { type: Number, required: true, min: 0, default: 0 },
  lateFeeCap: { type: Number, default: null, min: 0 },
  updatedBy: { type: String, required: true }, updatedAt: { type: Date, required: true },
}, { collection: "fee_policies", versionKey: false });
export const FeePolicy = mongoose.models.FeePolicy || mongoose.model("FeePolicy", feePolicySchema);

const feeGatewayEventSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, schoolId: { type: String, required: true },
  providerEventId: { type: String, required: true }, eventType: { type: String, required: true },
  providerOrderId: { type: String, default: null }, providerPaymentId: { type: String, default: null },
  status: { type: String, required: true, enum: ["processed", "ignored", "failed"] },
  errorMessage: { type: String, default: null }, receivedAt: { type: Date, required: true },
}, { collection: "fee_gateway_events", versionKey: false });
feeGatewayEventSchema.index({ providerEventId: 1 }, { unique: true, name: "providerEventId_1" });
feeGatewayEventSchema.index({ schoolId: 1, receivedAt: -1 }, { name: "schoolId_1_receivedAt_-1" });
export const FeeGatewayEvent = mongoose.models.FeeGatewayEvent || mongoose.model("FeeGatewayEvent", feeGatewayEventSchema);
