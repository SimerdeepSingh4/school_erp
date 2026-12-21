import { apiRequest } from "./client.js";

export const fetchFeeSummary = (token, sessionId, signal) =>
  apiRequest("/api/v1/fees/summary?sessionId=" + encodeURIComponent(sessionId), { token, signal });

export const fetchFeeWorkspace = (token, sessionId, signal) => apiRequest("/api/v1/fees/workspace" + (sessionId ? "?sessionId=" + encodeURIComponent(sessionId) : ""), { token, signal });
export const fetchFeeStudents = (token, params, signal) => {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
  return apiRequest("/api/v1/fees/students?" + query, { token, signal });
};
export const fetchFeeReports = (token, params, signal) => {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
  return apiRequest("/api/v1/fees/reports?" + query, { token, signal });
};
export const createFeeHead = (token, payload) => apiRequest("/api/v1/fees/heads", { method: "POST", token, body: JSON.stringify(payload) });
export const updateFeeHead = (token, id, payload) => apiRequest("/api/v1/fees/heads/" + encodeURIComponent(id), { method: "PATCH", token, body: JSON.stringify(payload) });
export const saveFeeStructure = (token, payload, id) => apiRequest("/api/v1/fees/structures" + (id ? "/" + encodeURIComponent(id) : ""), { method: id ? "PUT" : "POST", token, body: JSON.stringify(payload) });
export const assignClassFees = (token, payload) => apiRequest("/api/v1/fees/assignments/class", { method: "POST", token, body: JSON.stringify(payload) });
export const assignIndividualFee = (token, payload) => apiRequest("/api/v1/fees/assignments/student", { method: "POST", token, body: JSON.stringify(payload) });
export const assignStudentFeeStructure = (token, payload) => apiRequest("/api/v1/fees/assignments/student-structure", { method: "POST", token, body: JSON.stringify(payload) });
export const collectFee = (token, payload) => apiRequest("/api/v1/fees/payments", { method: "POST", token, body: JSON.stringify(payload) });
export const clearFeeCheque = (token, id) => apiRequest("/api/v1/fees/payments/" + encodeURIComponent(id) + "/clear-cheque", { method: "POST", token, body: "{}" });
export const markFeeChequeBounced = (token, id, reason) => apiRequest("/api/v1/fees/payments/" + encodeURIComponent(id) + "/bounce-cheque", { method: "POST", token, body: JSON.stringify({ reason }) });
export const fetchFeeReceipt = (token, id) => apiRequest("/api/v1/fees/receipts/" + encodeURIComponent(id), { token });

export const fetchFinanceAccess = (token, signal) => apiRequest("/api/v1/fees/access", { token, signal });
export const fetchFinanceControls = (token, sessionId, page, signal) =>
  apiRequest("/api/v1/fees/controls?" + new URLSearchParams({ sessionId, page }), { token, signal });
export const financeAction = (token, path, body) => apiRequest("/api/v1/fees/" + path, {
  token, method: ["lock", "permissions"].includes(path) ? "PUT" : "POST", body: JSON.stringify(body),
});
