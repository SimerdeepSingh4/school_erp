import { apiRequest } from "./client.js";

export function fetchFrontOfficeSummary(token, signal) {
  return apiRequest("/api/v1/front-office/summary", { token, signal });
}

export function fetchFrontOfficeLookups(token, signal) {
  return apiRequest("/api/v1/front-office/lookups", { token, signal });
}

export function fetchVisitors(token, params = {}, signal) {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.q) query.set("q", params.q);
  const qs = query.toString();
  return apiRequest(`/api/v1/front-office/visitors${qs ? `?${qs}` : ""}`, { token, signal });
}

export function createVisitor(token, payload) {
  return apiRequest("/api/v1/front-office/visitors", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function decideVisitor(token, id, decision, remarks = "") {
  return apiRequest(`/api/v1/front-office/visitors/${encodeURIComponent(id)}/decision`, {
    method: "POST",
    token,
    body: JSON.stringify({ decision, remarks }),
  });
}

export function checkOutVisitor(token, id) {
  return apiRequest(`/api/v1/front-office/visitors/${encodeURIComponent(id)}/checkout`, {
    method: "POST",
    token,
  });
}

export function fetchGatePasses(token, params = {}, signal) {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  const qs = query.toString();
  return apiRequest(`/api/v1/front-office/gate-passes${qs ? `?${qs}` : ""}`, { token, signal });
}

export function createGatePass(token, payload) {
  return apiRequest("/api/v1/front-office/gate-passes", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateGatePassStatus(token, id, status, remarks = "") {
  return apiRequest(`/api/v1/front-office/gate-passes/${encodeURIComponent(id)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify({ status, remarks }),
  });
}

export function fetchTickets(token, params = {}, signal) {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.category) query.set("category", params.category);
  if (params.priority) query.set("priority", params.priority);
  const qs = query.toString();
  return apiRequest(`/api/v1/front-office/tickets${qs ? `?${qs}` : ""}`, { token, signal });
}

export function fetchMyTickets(token, signal) {
  return apiRequest("/api/v1/front-office/tickets/mine", { token, signal });
}

export function createTicket(token, payload) {
  return apiRequest("/api/v1/front-office/tickets", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateTicket(token, id, payload) {
  return apiRequest(`/api/v1/front-office/tickets/${encodeURIComponent(id)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}
