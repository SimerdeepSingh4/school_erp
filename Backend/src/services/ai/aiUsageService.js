import config from "../../config/config.js";
import { nextId } from "../../config/db.js";
import { AppError } from "../../middleware/requestContext.js";
import { AISettings, AIUsageLog } from "../../models/index.js";

// Server-side configurable pricing per 1,000,000 tokens (USD)
export const MODEL_PRICING_PER_MILLION = {
  "gemini-3.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-4-hydrogen": { input: 1.5, output: 7.5 },
  "gemini-2.5-flash": { input: 0.15, output: 0.6 },
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
  "gemini-1.5-flash": { input: 0.075, output: 0.3 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4o": { input: 2.5, output: 10.0 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-4.1": { input: 2.0, output: 8.0 },
};

const minuteWindowMap = new Map();

export function estimateCostUsd(model, inputTokens = 0, outputTokens = 0) {
  const rates = MODEL_PRICING_PER_MILLION[model] || MODEL_PRICING_PER_MILLION["gpt-4o-mini"];
  const cost = (Number(inputTokens) / 1_000_000) * rates.input + (Number(outputTokens) / 1_000_000) * rates.output;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export function enforceUserRateLimit(schoolId, userId) {
  const key = `${schoolId}:${userId}`;
  const now = Date.now();
  const windowStart = now - 60_000;
  const timestamps = (minuteWindowMap.get(key) || []).filter((t) => t > windowStart);
  if (timestamps.length >= config.AI_MAX_REQUESTS_PER_MINUTE) {
    throw new AppError(429, "AI_USER_RATE_LIMIT", `Too many AI requests. Limit is ${config.AI_MAX_REQUESTS_PER_MINUTE} requests per minute.`);
  }
  timestamps.push(now);
  minuteWindowMap.set(key, timestamps);
}

export async function getOrCreateAISettings(schoolId) {
  try {
    return await AISettings.findOneAndUpdate(
      { schoolId },
      {
        $setOnInsert: {
          schoolId,
          aiEnabled: config.AI_ENABLED,
          monthlyRequestLimit: config.AI_MONTHLY_LIMIT,
          perUserDailyLimit: 50,
          maxTokensPerRequest: 1500,
          updatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    ).lean();
  } catch (err) {
    if (err?.code === 11000) {
      return AISettings.findOne({ schoolId }).lean();
    }
    throw err;
  }
}

export async function checkAIQuotas(actor, assistantType) {
  const settings = await getOrCreateAISettings(actor.schoolId);
  if (!config.AI_ENABLED || !settings.aiEnabled) {
    throw new AppError(403, "AI_DISABLED", "AI Intelligence is currently disabled by your school administrator.");
  }
  if (Array.isArray(settings.enabledAssistants) && !settings.enabledAssistants.includes(assistantType)) {
    throw new AppError(403, "AI_ASSISTANT_DISABLED", `The ${assistantType} AI assistant is currently disabled.`);
  }
  if (Array.isArray(settings.allowedRoles) && !actor.roles.some((r) => settings.allowedRoles.includes(r))) {
    throw new AppError(403, "AI_ROLE_DISABLED", "AI access is disabled for your role in AI Settings.");
  }

  enforceUserRateLimit(actor.schoolId, actor.appUserId);

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const [monthlyCount, userDailyCount] = await Promise.all([
    AIUsageLog.countDocuments({ schoolId: actor.schoolId, status: "success", createdAt: { $gte: monthStart } }),
    AIUsageLog.countDocuments({ schoolId: actor.schoolId, userId: actor.appUserId, status: "success", createdAt: { $gte: dayStart } }),
  ]);

  if (monthlyCount >= (settings.monthlyRequestLimit || config.AI_MONTHLY_LIMIT)) {
    throw new AppError(429, "AI_SCHOOL_LIMIT_REACHED", "School monthly AI request limit has been reached.");
  }
  if (userDailyCount >= (settings.perUserDailyLimit || 50)) {
    throw new AppError(429, "AI_USER_LIMIT_REACHED", "Your daily AI request limit has been reached.");
  }

  return settings;
}

export async function recordAIUsage({
  schoolId,
  userId,
  userRole,
  assistantType,
  provider = "openai",
  model = "",
  inputTokens = 0,
  outputTokens = 0,
  totalTokens = 0,
  status = "success",
  errorCode = null,
}) {
  const id = await nextId("ai_usage_logs");
  const estimatedCost = status === "success" ? estimateCostUsd(model, inputTokens, outputTokens) : 0;
  await AIUsageLog.create([{
    id,
    schoolId,
    userId,
    userRole,
    assistantType,
    provider,
    model,
    inputTokens,
    outputTokens,
    totalTokens: totalTokens || inputTokens + outputTokens,
    estimatedCost,
    status,
    errorCode,
    createdAt: new Date(),
  }]);
  return { id, estimatedCost };
}
