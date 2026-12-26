import { AppError } from "../../middleware/requestContext.js";

export const BILLING_UNAVAILABLE_MESSAGE =
  "AI service is currently unavailable because API usage credits or billing are not available. Please check your AI provider billing and usage.";

/**
 * Classifies OpenAI / Gemini / network errors into safe, user-facing AppError instances
 * without ever leaking API keys, headers, or stack traces.
 */
export function normalizeAIProviderError(err, provider = "gemini") {
  if (err instanceof AppError) return err;

  const status = Number(err?.status ?? err?.statusCode ?? 0);
  const code = String(err?.code ?? err?.error?.code ?? err?.error?.status ?? "").toLowerCase();
  const type = String(err?.type ?? err?.error?.type ?? "").toLowerCase();
  const msg = String(err?.message ?? "").toLowerCase();
  const label = provider === "gemini" ? "Gemini" : "OpenAI";

  if (code === "ai_key_missing" || msg.includes("api key is not configured")) {
    const envName = provider === "gemini" ? "GEMINI_API_KEY" : "OPENAI_API_KEY";
    return new AppError(503, "AI_KEY_MISSING", `${label} API key is not configured on the server. Add ${envName} in Backend/.env.`);
  }

  if (
    code === "insufficient_quota" ||
    code === "billing_hard_limit_reached" ||
    code === "billing_not_active" ||
    type === "insufficient_quota" ||
    status === 402 ||
    msg.includes("insufficient_quota") ||
    msg.includes("exceeded your current quota") ||
    msg.includes("billing") ||
    msg.includes("credit")
  ) {
    return new AppError(503, "AI_BILLING_UNAVAILABLE", BILLING_UNAVAILABLE_MESSAGE);
  }

  if (
    status === 401 ||
    code === "invalid_api_key" ||
    code === "api_key_invalid" ||
    msg.includes("incorrect api key") ||
    msg.includes("api key not valid")
  ) {
    const envName = provider === "gemini" ? "GEMINI_API_KEY" : "OPENAI_API_KEY";
    return new AppError(503, "AI_INVALID_KEY", `Configured ${label} API key was rejected by the provider. Please verify ${envName}.`);
  }

  if (status === 429 || code === "rate_limit_exceeded" || code === "resource_exhausted") {
    return new AppError(429, "AI_RATE_LIMITED", `${label} rate limit or quota reached. Please wait a moment and try again.`);
  }

  if (err?.name === "AbortError" || err?.name === "TimeoutError" || err?.name === "APIConnectionTimeoutError" || code === "etimedout" || msg.includes("timed out")) {
    return new AppError(504, "AI_TIMEOUT", "AI request timed out while waiting for the provider. Please try again.");
  }

  if ((status === 400 || status === 404) && (code === "model_not_found" || msg.includes("model"))) {
    return new AppError(400, "AI_UNSUPPORTED_MODEL", `Configured ${label} model is not supported or accessible for this request.`);
  }

  if (status >= 500 || err?.name === "APIConnectionError") {
    return new AppError(503, "AI_PROVIDER_UNAVAILABLE", "AI provider is temporarily unavailable. Please try again shortly.");
  }

  return new AppError(502, "AI_REQUEST_FAILED", "AI request could not be completed. Please try again.");
}
