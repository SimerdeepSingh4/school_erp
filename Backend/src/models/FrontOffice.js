import mongoose from "mongoose";

const visitorLogSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    visitorName: { type: String, required: true, trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true, lowercase: true },
    idType: {
      type: String,
      enum: ["aadhaar", "pan", "driving_license", "passport", "voter_id", "other"],
      default: "other",
    },
    idNumber: { type: String, default: "", trim: true },
    purpose: { type: String, required: true, trim: true },
    badgeNumber: { type: String, default: "", trim: true },
    photoDataUrl: { type: String, default: "" },
    hostStaffId: { type: String, default: null },
    hostName: { type: String, default: "", trim: true },
    hostApprovalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    hostApprovedBy: { type: String, default: null },
    hostApprovedAt: { type: Date, default: null },
    hostRemarks: { type: String, default: "", trim: true },
    checkInAt: { type: Date, required: true, default: () => new Date() },
    checkOutAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["pending_approval", "checked_in", "checked_out", "rejected"],
      default: "pending_approval",
    },
    notes: { type: String, default: "", trim: true },
    loggedBy: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "front_office_visitors", versionKey: false },
);

visitorLogSchema.index({ schoolId: 1, checkInAt: -1 });
visitorLogSchema.index({ schoolId: 1, status: 1 });

const studentGatePassSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    passNumber: { type: String, required: true, trim: true },
    studentId: { type: String, required: true },
    studentName: { type: String, default: "", trim: true },
    admissionNumber: { type: String, default: "", trim: true },
    className: { type: String, default: "", trim: true },
    sectionName: { type: String, default: "", trim: true },
    passType: {
      type: String,
      enum: ["early_pickup", "temporary_out", "official"],
      default: "early_pickup",
    },
    reason: { type: String, required: true, trim: true },
    pickupPersonName: { type: String, required: true, trim: true },
    pickupPersonPhone: { type: String, default: "", trim: true },
    pickupRelation: { type: String, default: "Parent", trim: true },
    pickupIdType: {
      type: String,
      enum: ["aadhaar", "pan", "driving_license", "passport", "voter_id", "other"],
      default: "other",
    },
    pickupIdNumber: { type: String, default: "", trim: true },
    exitTime: { type: Date, required: true, default: () => new Date() },
    expectedReturnTime: { type: Date, default: null },
    returnedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["pending", "approved", "issued", "returned", "rejected"],
      default: "pending",
    },
    approvedBy: { type: String, default: null },
    approvedAt: { type: Date, default: null },
    issuedBy: { type: String, required: true },
    remarks: { type: String, default: "", trim: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "front_office_gate_passes", versionKey: false },
);

studentGatePassSchema.index({ schoolId: 1, exitTime: -1 });
studentGatePassSchema.index({ schoolId: 1, passNumber: 1 }, { unique: true });

const helpdeskTicketSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    ticketNumber: { type: String, required: true, trim: true },
    submittedByUserId: { type: String, required: true },
    submittedByName: { type: String, default: "", trim: true },
    submittedByRole: { type: String, default: "", trim: true },
    category: {
      type: String,
      enum: ["academics", "fees", "transport", "discipline", "facility", "it", "staff", "general"],
      default: "general",
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent"],
      default: "medium",
    },
    subject: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    studentId: { type: String, default: null },
    assignedToUserId: { type: String, default: null },
    assignedToName: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: ["open", "in_progress", "waiting", "resolved", "closed"],
      default: "open",
    },
    slaDueAt: { type: Date, required: true },
    resolutionNotes: { type: String, default: "", trim: true },
    resolvedBy: { type: String, default: null },
    resolvedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "front_office_tickets", versionKey: false },
);

helpdeskTicketSchema.index({ schoolId: 1, createdAt: -1 });
helpdeskTicketSchema.index({ schoolId: 1, ticketNumber: 1 }, { unique: true });
helpdeskTicketSchema.index({ schoolId: 1, status: 1, slaDueAt: 1 });

export const VisitorLog =
  mongoose.models.VisitorLog || mongoose.model("VisitorLog", visitorLogSchema);
export const StudentGatePass =
  mongoose.models.StudentGatePass || mongoose.model("StudentGatePass", studentGatePassSchema);
export const HelpdeskTicket =
  mongoose.models.HelpdeskTicket || mongoose.model("HelpdeskTicket", helpdeskTicketSchema);
