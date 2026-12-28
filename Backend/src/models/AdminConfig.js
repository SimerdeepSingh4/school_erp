import mongoose from "mongoose";

const adminConfigSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true, unique: true },
    communication: {
      smtp: {
        enabled: { type: Boolean, default: false },
        host: { type: String, default: "" },
        port: { type: Number, default: 587 },
        fromName: { type: String, default: "" },
        fromEmail: { type: String, default: "" },
        username: { type: String, default: "" },
        hasPassword: { type: Boolean, default: false },
        passwordEncrypted: { type: String, default: "" },
      },
      sms: {
        enabled: { type: Boolean, default: false },
        provider: { type: String, default: "custom" },
        apiUrl: { type: String, default: "" },
        senderId: { type: String, default: "" },
        hasApiKey: { type: Boolean, default: false },
        apiKeyEncrypted: { type: String, default: "" },
      },
      whatsapp: {
        enabled: { type: Boolean, default: false },
        provider: { type: String, default: "meta" },
        phoneNumberId: { type: String, default: "" },
        hasApiKey: { type: Boolean, default: false },
        apiKeyEncrypted: { type: String, default: "" },
      },
      templates: {
        absentAlert: {
          type: String,
          default: "Dear Parent, {studentName} was marked absent on {date}.",
        },
        feeReminder: {
          type: String,
          default: "Dear Parent, fee payment of {amount} for {studentName} is due on {dueDate}.",
        },
        leaveDecision: {
          type: String,
          default: "Your leave request ({startDate} to {endDate}) has been {status}.",
        },
        resultPublished: {
          type: String,
          default: "Exam results for {examName} are now published in the school portal.",
        },
      },
    },
    security: {
      minPasswordLength: { type: Number, default: 8 },
      requireUppercase: { type: Boolean, default: true },
      requireNumber: { type: Boolean, default: true },
      requireSpecialChar: { type: Boolean, default: false },
      sessionMaxHours: { type: Number, default: 336 },
      maxConcurrentSessions: { type: Number, default: 5 },
    },
    attendanceSettings: {
      shiftCheckInEnabled: { type: Boolean, default: false },
    },
    rolePermissions: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    updatedBy: { type: String, default: null },
    updatedAt: { type: Date, default: () => new Date() },
  },
  { collection: "admin_configs", versionKey: false },
);

export const AdminConfig =
  mongoose.models.AdminConfig || mongoose.model("AdminConfig", adminConfigSchema);
