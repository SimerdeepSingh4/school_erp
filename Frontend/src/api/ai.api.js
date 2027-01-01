import { apiRequest } from "./client.js";

const root = "/api/v1/ai";
const AI_TIMEOUT_MS = 65_000;

export function fetchAIDashboard(token, signal) {
  return apiRequest(`${root}/dashboard`, { token, signal });
}

export function fetchAIContext(token, studentId = "", signal) {
  const q = studentId ? `?studentId=${encodeURIComponent(studentId)}` : "";
  return apiRequest(`${root}/context${q}`, { token, signal });
}

export function fetchAIConversations(token, { assistantType = "", q = "" } = {}, signal) {
  const params = new URLSearchParams();
  if (assistantType) params.set("assistantType", assistantType);
  if (q) params.set("q", q);
  const qs = params.toString();
  return apiRequest(`${root}/conversations${qs ? `?${qs}` : ""}`, { token, signal });
}

export function createAIConversation(token, payload) {
  return apiRequest(`${root}/conversations`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function renameAIConversation(token, id, title) {
  return apiRequest(`${root}/conversations/${encodeURIComponent(id)}`, { method: "PATCH", token, body: JSON.stringify({ title }) });
}

export function deleteAIConversation(token, id) {
  return apiRequest(`${root}/conversations/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function fetchAIMessages(token, conversationId, signal) {
  return apiRequest(`${root}/conversations/${encodeURIComponent(conversationId)}/messages`, { token, signal });
}

export function sendAIMessage(token, conversationId, payload) {
  return apiRequest(`${root}/conversations/${encodeURIComponent(conversationId)}/messages`, { method: "POST", token, timeout: AI_TIMEOUT_MS, body: JSON.stringify(payload) });
}

export function sendAIMessageFeedback(token, messageId, feedback) {
  return apiRequest(`${root}/messages/${encodeURIComponent(messageId)}/feedback`, { method: "POST", token, body: JSON.stringify({ feedback }) });
}

export function sendAIChat(token, payload) {
  return apiRequest(`${root}/chat`, { method: "POST", token, timeout: AI_TIMEOUT_MS, body: JSON.stringify(payload) });
}

export function sendSchoolAssistant(token, payload) {
  return apiRequest(`${root}/school-assistant`, { method: "POST", token, timeout: AI_TIMEOUT_MS, body: JSON.stringify(payload) });
}

export function generateTeacherTool(token, toolEndpoint, payload) {
  return apiRequest(`${root}/teacher/${encodeURIComponent(toolEndpoint)}`, { method: "POST", token, timeout: AI_TIMEOUT_MS, body: JSON.stringify(payload) });
}

export function sendStudentAssistant(token, modeEndpoint, payload) {
  return apiRequest(`${root}/student/${encodeURIComponent(modeEndpoint)}`, { method: "POST", token, timeout: AI_TIMEOUT_MS, body: JSON.stringify(payload) });
}

export function sendParentAssistant(token, payload) {
  return apiRequest(`${root}/parent/assistant`, { method: "POST", token, timeout: AI_TIMEOUT_MS, body: JSON.stringify(payload) });
}

export function generateAIContent(token, payload) {
  return apiRequest(`${root}/content/generate`, { method: "POST", token, timeout: AI_TIMEOUT_MS, body: JSON.stringify(payload) });
}

export function fetchOCRTasks(token, signal) {
  return apiRequest(`${root}/ocr`, { token, signal });
}

export function createOCRTask(token, payload) {
  return apiRequest(`${root}/ocr`, { method: "POST", token, timeout: AI_TIMEOUT_MS, body: JSON.stringify(payload) });
}

export function reviewOCRTask(token, id, extractedData) {
  return apiRequest(`${root}/ocr/${encodeURIComponent(id)}/review`, { method: "POST", token, body: JSON.stringify({ extractedData }) });
}

export function confirmOCRTask(token, id, extractedData) {
  return apiRequest(`${root}/ocr/${encodeURIComponent(id)}/confirm`, { method: "POST", token, body: JSON.stringify({ extractedData }) });
}

export function fetchEarlyWarnings(token, filters = {}, signal) {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.severity) params.set("severity", filters.severity);
  const qs = params.toString();
  return apiRequest(`${root}/early-warning${qs ? `?${qs}` : ""}`, { token, signal });
}

export function scanEarlyWarnings(token) {
  return apiRequest(`${root}/early-warning/scan`, { method: "POST", token });
}

export function reviewEarlyWarning(token, id, payload) {
  return apiRequest(`${root}/early-warning/${encodeURIComponent(id)}/review`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function fetchAIAnalytics(token, domain = "", signal) {
  const path = domain ? `${root}/analytics/${encodeURIComponent(domain)}` : `${root}/analytics`;
  return apiRequest(path, { token, signal });
}

export function fetchAIUsage(token, filters = {}, signal) {
  const params = new URLSearchParams();
  if (filters.assistantType) params.set("assistantType", filters.assistantType);
  if (filters.status) params.set("status", filters.status);
  if (filters.monthKey) params.set("monthKey", filters.monthKey);
  const qs = params.toString();
  return apiRequest(`${root}/usage${qs ? `?${qs}` : ""}`, { token, signal });
}

export function saveAIProviderBillingReport(token, payload) {
  return apiRequest(`${root}/usage/billing-report`, { method: "PUT", token, body: JSON.stringify(payload) });
}

export function fetchAISettings(token, signal) {
  return apiRequest(`${root}/settings`, { token, signal });
}

export function updateAISettings(token, payload) {
  return apiRequest(`${root}/settings`, { method: "PATCH", token, body: JSON.stringify(payload) });
}
