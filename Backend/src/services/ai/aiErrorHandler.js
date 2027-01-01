import { AppError } from "../../middleware/requestContext.js";

export const BILLING_UNAVAILABLE_MESSAGE =
  "Response generation is temporarily unavailable. Please try again later or contact your administrator.";

/**
 * Classifies OpenAI / Gemini / network errors into safe, user-facing AppError instances
 * without ever leaking API keys, headers, or stack traces.
 */
export function normalizeAIProviderError(err) {
  if (err instanceof AppError) return err;

  const status = Number(err?.status ?? err?.statusCode ?? 0);
  const code = String(err?.code ?? err?.error?.code ?? err?.error?.status ?? "").toLowerCase();
  const type = String(err?.type ?? err?.error?.type ?? "").toLowerCase();
  const msg = String(err?.message ?? "").toLowerCase();
  if (code === "ai_key_missing" || msg.includes("api key is not configured")) {
    return new AppError(503, "AI_KEY_MISSING", "Response generation is not configured. Please contact your administrator.");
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
    return new AppError(503, "AI_INVALID_KEY", "Response generation is unavailable. Please contact your administrator.");
  }

  if (status === 429 || code === "rate_limit_exceeded" || code === "resource_exhausted") {
    return new AppError(429, "AI_RATE_LIMITED", "Too many requests. Please wait a moment and try again.");
  }

  if (err?.name === "AbortError" || err?.name === "TimeoutError" || err?.name === "APIConnectionTimeoutError" || code === "etimedout" || msg.includes("timed out")) {
    return new AppError(504, "AI_TIMEOUT", "The response took too long. Please try again.");
  }

  if ((status === 400 || status === 404) && (code === "model_not_found" || msg.includes("model"))) {
    return new AppError(400, "AI_UNSUPPORTED_MODEL", "A response could not be generated for this request. Please try again.");
  }

  if (status >= 500 || err?.name === "APIConnectionError") {
    return new AppError(503, "AI_PROVIDER_UNAVAILABLE", "Response generation is temporarily unavailable. Please try again shortly.");
  }

  return new AppError(502, "AI_REQUEST_FAILED", "AI request could not be completed. Please try again.");
}
