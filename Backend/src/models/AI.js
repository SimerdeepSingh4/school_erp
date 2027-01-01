import mongoose from "mongoose";

const aiConversationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    userId: { type: String, required: true },
    userRole: { type: String, required: true },
    assistantType: { type: String, required: true, default: "school" },
    title: { type: String, required: true, trim: true, default: "New conversation" },
    status: { type: String, enum: ["active", "archived"], default: "active" },
    lastMessageAt: { type: Date, default: () => new Date() },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_conversations", versionKey: false },
);
aiConversationSchema.index({ schoolId: 1, userId: 1, lastMessageAt: -1 });
aiConversationSchema.index({ schoolId: 1, assistantType: 1 });

export const AIConversation =
  mongoose.models.AIConversation || mongoose.model("AIConversation", aiConversationSchema);

const aiMessageSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    conversationId: { type: String, required: true },
    userId: { type: String, required: true },
    role: { type: String, enum: ["user", "assistant", "system"], required: true },
    content: { type: String, required: true },
    assistantType: { type: String, required: true, default: "school" },
    attachments: { type: [mongoose.Schema.Types.Mixed], default: [] },
    tokenUsage: {
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
      cachedInputTokens: { type: Number, default: 0 },
    },
    provider: { type: String, default: "openai" },
    model: { type: String, default: "" },
    feedback: { type: String, enum: ["up", "down", null], default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_messages", versionKey: false },
);
aiMessageSchema.index({ schoolId: 1, conversationId: 1, createdAt: 1 });
aiMessageSchema.index({ schoolId: 1, userId: 1, createdAt: -1 });

export const AIMessage = mongoose.models.AIMessage || mongoose.model("AIMessage", aiMessageSchema);

const aiUsageLogSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    userId: { type: String, required: true },
    userRole: { type: String, required: true },
    assistantType: { type: String, required: true },
    provider: { type: String, default: "openai" },
    billingType: { type: String, enum: ["provider", "deterministic"], default: "provider" },
    model: { type: String, default: "" },
    inputTokens: { type: Number, default: 0 },
    cachedInputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    totalTokens: { type: Number, default: 0 },
    estimatedCost: { type: Number, default: null },
    pricingStatus: { type: String, enum: ["priced", "unpriced", "not_billable"], default: "priced" },
    status: { type: String, enum: ["success", "failed"], required: true },
    errorCode: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_usage_logs", versionKey: false },
);
aiUsageLogSchema.index({ schoolId: 1, createdAt: -1 });
aiUsageLogSchema.index({ schoolId: 1, userId: 1, createdAt: -1 });
aiUsageLogSchema.index({ schoolId: 1, assistantType: 1, status: 1 });
aiUsageLogSchema.index({ schoolId: 1, billingType: 1, status: 1, createdAt: -1 });
aiUsageLogSchema.index({ schoolId: 1, userId: 1, billingType: 1, status: 1, createdAt: -1 });

export const AIUsageLog = mongoose.models.AIUsageLog || mongoose.model("AIUsageLog", aiUsageLogSchema);

const aiSettingsSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true, unique: true },
    aiEnabled: { type: Boolean, default: true },
    enabledAssistants: {
      type: [String],
      default: ["school", "teacher", "student", "parent", "content", "ocr", "early_warning", "analytics"],
    },
    monthlyRequestLimit: { type: Number, default: 1000, min: 1 },
    monthlySpendCapUsd: { type: Number, default: null, min: 0 },
    perUserDailyLimit: { type: Number, default: 50, min: 1 },
    maxTokensPerRequest: { type: Number, default: 1500, min: 100, max: 8000 },
    allowedRoles: {
      type: [String],
      default: ["admin", "principal", "teacher", "class_teacher", "subject_teacher", "student", "parent", "accounts"],
    },
    retentionDays: { type: Number, default: 90, min: 7, max: 3650 },
    updatedBy: { type: String, default: null },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_settings", versionKey: false },
);

export const AISettings = mongoose.models.AISettings || mongoose.model("AISettings", aiSettingsSchema);

const aiUsageBudgetSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    monthKey: { type: String, required: true },
    spentUsd: { type: Number, default: 0, min: 0 },
    reservedUsd: { type: Number, default: 0, min: 0 },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_usage_budgets", versionKey: false },
);
aiUsageBudgetSchema.index({ schoolId: 1, monthKey: 1 }, { unique: true });

export const AIUsageBudget = mongoose.models.AIUsageBudget || mongoose.model("AIUsageBudget", aiUsageBudgetSchema);

const aiProviderBillingReportSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    provider: { type: String, enum: ["openai", "gemini"], required: true },
    monthKey: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    reportedCostUsd: { type: Number, required: true, min: 0 },
    reportReference: { type: String, default: "", maxlength: 160 },
    notes: { type: String, default: "", maxlength: 1000 },
    enteredBy: { type: String, required: true },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_provider_billing_reports", versionKey: false },
);
aiProviderBillingReportSchema.index({ schoolId: 1, provider: 1, monthKey: 1 }, { unique: true });

export const AIProviderBillingReport = mongoose.models.AIProviderBillingReport || mongoose.model("AIProviderBillingReport", aiProviderBillingReportSchema);

const aiPromptTemplateSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    assistantType: { type: String, required: true },
    templateName: { type: String, required: true, trim: true },
    systemPrompt: { type: String, required: true },
    userPromptTemplate: { type: String, default: "" },
    language: { type: String, default: "en" },
    isActive: { type: Boolean, default: true },
    version: { type: Number, default: 1 },
    createdBy: { type: String, default: null },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_prompt_templates", versionKey: false },
);
aiPromptTemplateSchema.index({ schoolId: 1, assistantType: 1, isActive: 1 });

export const AIPromptTemplate =
  mongoose.models.AIPromptTemplate || mongoose.model("AIPromptTemplate", aiPromptTemplateSchema);

const aiEarlyWarningSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    studentName: { type: String, default: "" },
    className: { type: String, default: "" },
    sectionName: { type: String, default: "" },
    sessionId: { type: String, default: null },
    warningType: {
      type: String,
      enum: ["low_attendance", "consecutive_absences", "marks_decline", "incomplete_homework", "late_submission", "discipline"],
      required: true,
    },
    severity: { type: String, enum: ["high", "medium", "low"], default: "medium" },
    evidence: { type: mongoose.Schema.Types.Mixed, default: {} },
    explanation: { type: String, required: true },
    suggestedAction: { type: String, default: "" },
    status: { type: String, enum: ["open", "reviewed", "resolved", "dismissed"], default: "open" },
    reviewedBy: { type: String, default: null },
    reviewedByName: { type: String, default: "" },
    reviewRemarks: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_early_warnings", versionKey: false },
);
aiEarlyWarningSchema.index({ schoolId: 1, status: 1, severity: 1, createdAt: -1 });
aiEarlyWarningSchema.index({ schoolId: 1, studentId: 1 });

export const AIEarlyWarning =
  mongoose.models.AIEarlyWarning || mongoose.model("AIEarlyWarning", aiEarlyWarningSchema);

const aiOcrTaskSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    uploadedBy: { type: String, required: true },
    uploadedByName: { type: String, default: "" },
    documentType: { type: String, required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileReference: { type: String, required: true },
    extractedData: { type: mongoose.Schema.Types.Mixed, default: {} },
    confidence: { type: Number, default: null },
    uncertainFields: { type: [String], default: [] },
    status: { type: String, enum: ["uploaded", "extracted", "reviewed", "confirmed", "failed", "cancelled"], default: "uploaded" },
    errorMessage: { type: String, default: null },
    reviewedBy: { type: String, default: null },
    confirmedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "ai_ocr_tasks", versionKey: false },
);
aiOcrTaskSchema.index({ schoolId: 1, uploadedBy: 1, createdAt: -1 });

export const AIOCRTask = mongoose.models.AIOCRTask || mongoose.model("AIOCRTask", aiOcrTaskSchema);
