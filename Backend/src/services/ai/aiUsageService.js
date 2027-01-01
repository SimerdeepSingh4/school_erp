import config from "../../config/config.js";
import { nextId } from "../../config/db.js";
import { AppError } from "../../middleware/requestContext.js";
import { AISettings, AIUsageBudget, AIUsageLog } from "../../models/index.js";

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
const aggregatorMinuteWindowMap = new Map();

export function estimateCostUsd(model, inputTokens = 0, outputTokens = 0) {
  const rates = MODEL_PRICING_PER_MILLION[model];
  if (!rates) return null;
  const cost = (Number(inputTokens) / 1_000_000) * rates.input + (Number(outputTokens) / 1_000_000) * rates.output;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

function currentMonthKey(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function reserveAIMonthlySpend({ schoolId, settings, model, estimatedInputTokens, maxOutputTokens }) {
  const capUsd = Number(settings.monthlySpendCapUsd);
  if (settings.monthlySpendCapUsd === null || settings.monthlySpendCapUsd === undefined) return null;
  if (!Number.isFinite(capUsd) || capUsd < 0) return null;
  if (model === "mock-preview") return null;

  const rates = MODEL_PRICING_PER_MILLION[model];
  if (!rates) {
    throw new AppError(503, "AI_MODEL_UNPRICED", "AI requests are paused because this model has no configured cost rate.");
  }

  const monthKey = currentMonthKey();
  const monthStart = new Date(`${monthKey}-01T00:00:00.000Z`);
  const spendRows = await AIUsageLog.aggregate([
    { $match: { schoolId, status: "success", createdAt: { $gte: monthStart } } },
    { $group: { _id: null, total: { $sum: "$estimatedCost" } } },
  ]);
  const loggedSpend = Number(spendRows[0]?.total || 0);
  try {
    await AIUsageBudget.updateOne(
      { schoolId, monthKey },
      { $setOnInsert: { schoolId, monthKey, spentUsd: loggedSpend, reservedUsd: 0, updatedAt: new Date() } },
      { upsert: true },
    );
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }

  const reserveUsd = Math.max(0.000001, (Math.max(0, estimatedInputTokens) * rates.input + Math.max(0, maxOutputTokens) * rates.output) / 1_000_000);
  const updated = await AIUsageBudget.findOneAndUpdate(
    {
      schoolId,
      monthKey,
      $expr: { $lte: [{ $add: ["$spentUsd", "$reservedUsd", reserveUsd] }, capUsd] },
    },
    { $inc: { reservedUsd: reserveUsd }, $set: { updatedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) {
    throw new AppError(429, "AI_SPEND_CAP_REACHED", "The school’s monthly AI spend cap has been reached or the remaining budget is reserved by other requests.");
  }
  return { schoolId, monthKey, reserveUsd };
}

export async function settleAIMonthlySpend(reservation, actualCostUsd = 0) {
  if (!reservation) return;
  const actual = Math.max(0, Number(actualCostUsd) || 0);
  await AIUsageBudget.updateOne(
    { schoolId: reservation.schoolId, monthKey: reservation.monthKey },
    {
      $inc: { reservedUsd: -reservation.reserveUsd, spentUsd: actual },
      $set: { updatedAt: new Date() },
    },
  );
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

export function enforceAggregatorRateLimit(schoolId, userId) {
  const key = `${schoolId}:${userId}`;
  const now = Date.now();
  const timestamps = (aggregatorMinuteWindowMap.get(key) || []).filter((t) => t > now - 60_000);
  if (timestamps.length >= config.AI_AGGREGATOR_MAX_REQUESTS_PER_MINUTE) {
    throw new AppError(429, "AI_DATABASE_RATE_LIMIT", `Too many school-data queries. Limit is ${config.AI_AGGREGATOR_MAX_REQUESTS_PER_MINUTE} per minute.`);
  }
  timestamps.push(now);
  aggregatorMinuteWindowMap.set(key, timestamps);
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
    AIUsageLog.countDocuments({ schoolId: actor.schoolId, status: "success", $or: [{ billingType: "provider" }, { billingType: { $exists: false } }], createdAt: { $gte: monthStart } }),
    AIUsageLog.countDocuments({ schoolId: actor.schoolId, userId: actor.appUserId, status: "success", $or: [{ billingType: "provider" }, { billingType: { $exists: false } }], createdAt: { $gte: dayStart } }),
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
  billingType = "provider",
  model = "",
  inputTokens = 0,
  cachedInputTokens = 0,
  outputTokens = 0,
  totalTokens = 0,
  status = "success",
  errorCode = null,
}) {
  const id = await nextId("ai_usage_logs");
  const notBillable = billingType === "deterministic" || provider === "mock" || model === "mock-preview";
  const estimatedCost = notBillable || status !== "success"
    ? 0
    : estimateCostUsd(model, inputTokens, outputTokens);
  const pricingStatus = notBillable ? "not_billable" : estimatedCost === null ? "unpriced" : "priced";
  await AIUsageLog.create([{
    id,
    schoolId,
    userId,
    userRole,
    assistantType,
    provider,
    billingType,
    model,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    totalTokens: totalTokens || inputTokens + outputTokens,
    estimatedCost,
    pricingStatus,
    status,
    errorCode,
    createdAt: new Date(),
  }]);
  return { id, estimatedCost };
}
