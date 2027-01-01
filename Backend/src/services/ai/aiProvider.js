import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import config from "../../config/config.js";
import { AppError } from "../../middleware/requestContext.js";
import { normalizeAIProviderError } from "./aiErrorHandler.js";

let customProviderOverride = null;

/**
 * Allows automated tests to inject a mock AI provider without affecting production.
 */
export function setAIProviderForTests(provider) {
  customProviderOverride = provider;
}

export function resetAIProviderForTests() {
  customProviderOverride = null;
}

export function getActiveProvider() {
  const configured = String(config.AI_PROVIDER || "").trim().toLowerCase();
  if (configured === "mock") return "mock";
  if (configured === "gemini" || configured === "openai") return configured;
  if (config.GEMINI_API_KEY && config.GEMINI_API_KEY.trim()) return "gemini";
  if (config.OPENAI_API_KEY && config.OPENAI_API_KEY.trim()) return "openai";
  return "mock";
}

export function isAIConfigured() {
  if (customProviderOverride) return true;
  const provider = getActiveProvider();
  if (provider === "mock") return true;
  if (provider === "gemini") return Boolean(config.GEMINI_API_KEY && config.GEMINI_API_KEY.trim());
  return Boolean(config.OPENAI_API_KEY && config.OPENAI_API_KEY.trim());
}

export function getActiveModel(overrideModel) {
  if (overrideModel) return String(overrideModel).trim();
  const provider = getActiveProvider();
  if (provider === "mock") return "mock-preview";
  if (provider === "gemini") return String(config.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  return String(config.OPENAI_MODEL || "gpt-4o-mini").trim();
}

/**
 * Converts plain ERP message objects ({ role, content }) into standard LangChain
 * message instances (SystemMessage, HumanMessage, AIMessage), preserving
 * multimodal content blocks for image OCR inputs.
 */
export function toLangChainMessages(messages = []) {
  return messages
    .map((msg) => {
      if (msg instanceof SystemMessage || msg instanceof HumanMessage || msg instanceof AIMessage) {
        return msg;
      }
      if (msg.role === "system") {
        return new SystemMessage(String(msg.content ?? ""));
      }
      if (msg.role === "assistant") {
        return new AIMessage(String(msg.content ?? ""));
      }
      if (Array.isArray(msg.content)) {
        const blocks = msg.content
          .map((item) => {
            if (item?.type === "text" && item.text) {
              return { type: "text", text: String(item.text) };
            }
            if (item?.type === "image_url" && item.image_url?.url) {
              return { type: "image_url", image_url: { url: String(item.image_url.url) } };
            }
            return null;
          })
          .filter(Boolean);
        return new HumanMessage({ content: blocks });
      }
      return new HumanMessage(String(msg.content ?? ""));
    });
}

function extractMessageText(aiMessage) {
  if (!aiMessage) return "";
  if (typeof aiMessage.content === "string") return aiMessage.content.trim();
  if (Array.isArray(aiMessage.content)) {
    return aiMessage.content
      .map((block) => (typeof block === "string" ? block : block?.text || ""))
      .join("")
      .trim();
  }
  return String(aiMessage.text ?? "").trim();
}

function createChatModel({ provider, model, maxTokens, temperature, responseFormat }) {
  if (provider === "gemini") {
    const apiKey = String(config.GEMINI_API_KEY ?? "").trim();
    if (!apiKey) {
      throw new AppError(503, "AI_KEY_MISSING", "Response generation is not configured. Please contact your administrator.");
    }
    return new ChatGoogleGenerativeAI({
      apiKey,
      model,
      temperature,
      maxOutputTokens: maxTokens,
      maxRetries: 1,
      ...(responseFormat?.type === "json_object" ? { json: true } : {}),
    });
  }

  const apiKey = String(config.OPENAI_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new AppError(503, "AI_KEY_MISSING", "Response generation is not configured. Please contact your administrator.");
  }
  return new ChatOpenAI({
    apiKey,
    model,
    temperature,
    maxTokens,
    timeout: config.AI_REQUEST_TIMEOUT_MS,
    maxRetries: 1,
    ...(responseFormat ? { modelKwargs: { response_format: responseFormat } } : {}),
  });
}

function buildMockCompletion(lcMessages, responseFormat) {
  const lastUser = [...lcMessages].reverse().find((m) => m instanceof HumanMessage);
  const promptText =
    typeof lastUser?.content === "string"
      ? lastUser.content.trim()
      : Array.isArray(lastUser?.content)
        ? lastUser.content.filter((b) => b?.type === "text").map((b) => b.text).join(" ").trim()
        : "";
  const shortPrompt = promptText.slice(0, 140) || "School request";

  if (responseFormat?.type === "json_object") {
    return JSON.stringify({
      fields: {},
      confidence: 0,
      uncertainFields: ["manual_review_required"],
    });
  }

  return `I’ve noted your request: ${shortPrompt}. Please include any relevant dates, class, subject, or record details for a more specific response.`;
}

/**
 * Executes a chat completion (text or multimodal OCR) using LangChain messages
 * and provider chat models (ChatGoogleGenerativeAI / ChatOpenAI).
 * When AI_PROVIDER=mock, returns a realistic Markdown preview without calling any external API.
 */
export async function generateCompletion({
  messages,
  model,
  cacheKey = null,
  maxTokens = 1500,
  temperature = 0.4,
  responseFormat = null,
}) {
  const provider = getActiveProvider();
  const targetModel = getActiveModel(model);
  const lcMessages = toLangChainMessages(messages);

  if (customProviderOverride) {
    return customProviderOverride.generateCompletion({
      messages: lcMessages,
      model: targetModel,
      cacheKey,
      maxTokens,
      temperature,
      responseFormat,
    });
  }

  if (provider === "mock") {
    const content = buildMockCompletion(lcMessages, responseFormat);
    return {
      provider: "mock",
      model: "mock-preview",
      content,
      finishReason: "stop",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  const startedAt = Date.now();
  try {
    const chatModel = createChatModel({
      provider,
      model: targetModel,
      maxTokens,
      temperature,
      responseFormat,
    });

    const response = await chatModel.invoke(lcMessages, {
      signal: AbortSignal.timeout(config.AI_REQUEST_TIMEOUT_MS),
      ...(provider === "openai" && cacheKey ? { promptCacheKey: cacheKey } : {}),
    });

    const finishReason =
      response?.response_metadata?.normalized_finish_reason ||
      response?.response_metadata?.finish_reason ||
      null;

    console.info("LangChain AI response:", {
      provider,
      model: targetModel,
      finishReason,
      ms: Date.now() - startedAt,
    });

    const content = extractMessageText(response);
    if (!content) {
      throw new AppError(502, "AI_EMPTY_RESPONSE", "AI provider returned an empty response.");
    }

    const inputTokens = Number(response?.usage_metadata?.input_tokens ?? 0);
    const outputTokens = Number(response?.usage_metadata?.output_tokens ?? 0);
    const totalTokens = Number(response?.usage_metadata?.total_tokens ?? inputTokens + outputTokens);
    const cachedInputTokens = Number(
      response?.usage_metadata?.input_token_details?.cache_read ??
      response?.usage_metadata?.input_token_details?.cached_content_token_count ??
      response?.response_metadata?.usage?.prompt_tokens_details?.cached_tokens ??
      response?.response_metadata?.tokenUsage?.promptTokensDetails?.cachedTokens ??
      0,
    );

    return {
      provider,
      model: response?.response_metadata?.model || targetModel,
      content,
      finishReason,
      usage: { inputTokens, outputTokens, totalTokens, cachedInputTokens },
    };
  } catch (err) {
    console.warn("LangChain AI error:", {
      provider,
      model: targetModel,
      status: err?.status ?? err?.statusCode ?? null,
      name: err?.name || null,
      ms: Date.now() - startedAt,
      message: err?.message || "Unknown error",
    });
    throw normalizeAIProviderError(err);
  }
}
