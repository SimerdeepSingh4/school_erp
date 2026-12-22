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
export const collectFeeBatch = (token, payload) => apiRequest("/api/v1/fees/payments/batch", { method: "POST", token, body: JSON.stringify(payload) });
export const clearFeeCheque = (token, id) => apiRequest("/api/v1/fees/payments/" + encodeURIComponent(id) + "/clear-cheque", { method: "POST", token, body: "{}" });
export const markFeeChequeBounced = (token, id, reason) => apiRequest("/api/v1/fees/payments/" + encodeURIComponent(id) + "/bounce-cheque", { method: "POST", token, body: JSON.stringify({ reason }) });
export const fetchFeeReceipt = (token, id) => apiRequest("/api/v1/fees/receipts/" + encodeURIComponent(id), { token });
export const fetchFeeConcessions = (token, sessionId, signal) => apiRequest("/api/v1/fees/concessions?sessionId=" + encodeURIComponent(sessionId), { token, signal });
export const applyFeeConcession = (token, payload) => apiRequest("/api/v1/fees/concessions", { method: "POST", token, body: JSON.stringify(payload) });
export const updateFeePolicy = (token, payload) => apiRequest("/api/v1/fees/policy", { method: "PUT", token, body: JSON.stringify(payload) });
export const applyOverdueLateFees = (token, payload) => apiRequest("/api/v1/fees/policy/apply-overdue", { method: "POST", token, body: JSON.stringify(payload) });
export const fetchGatewayOrders = (token, params = {}, signal) => apiRequest("/api/v1/fees/gateway-orders?" + new URLSearchParams(Object.entries(params).filter(([, value]) => value)), { token, signal });
export const refreshGatewayOrderStatus = (token, id) => apiRequest("/api/v1/fees/gateway-orders/" + encodeURIComponent(id) + "/refresh", { method: "POST", token, body: "{}" });
export const createStudentPaymentOrder = (token, obligationId) => apiRequest("/api/v1/student/fees/payments/order", { method: "POST", token, body: JSON.stringify({ obligationId }) });
export const verifyStudentPayment = (token, payload) => apiRequest("/api/v1/student/fees/payments/verify", { method: "POST", token, body: JSON.stringify(payload) });
export const updateStudentPaymentOrderStatus = (token, payload) => apiRequest("/api/v1/student/fees/payments/status", { method: "POST", token, body: JSON.stringify(payload) });

export const fetchFinanceAccess = (token, signal) => apiRequest("/api/v1/fees/access", { token, signal });
export const fetchFinanceControls = (token, sessionId, page, signal) =>
  apiRequest("/api/v1/fees/controls?" + new URLSearchParams({ sessionId, page }), { token, signal });
export const financeAction = (token, path, body) => apiRequest("/api/v1/fees/" + path, {
  token, method: ["lock", "permissions"].includes(path) ? "PUT" : "POST", body: JSON.stringify(body),
});
