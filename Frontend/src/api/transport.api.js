import { apiDownload, apiRequest } from "./client.js";

const root = "/api/v1/transport";

export function fetchTransportDashboard(token, signal) {
  return apiRequest(`${root}/dashboard`, { token, signal });
}

export function fetchVehicles(token, q = "", signal) {
  const query = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiRequest(`${root}/vehicles${query}`, { token, signal });
}

export function createVehicle(token, payload) {
  return apiRequest(`${root}/vehicles`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function updateVehicle(token, id, payload) {
  return apiRequest(`${root}/vehicles/${encodeURIComponent(id)}`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function deleteVehicle(token, id) {
  return apiRequest(`${root}/vehicles/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function fetchTransportStaff(token, roleType = "", signal) {
  const query = roleType ? `?roleType=${encodeURIComponent(roleType)}` : "";
  return apiRequest(`${root}/staff${query}`, { token, signal });
}

export function linkTransportStaff(token, payload) {
  return apiRequest(`${root}/staff`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function updateTransportStaff(token, id, payload) {
  return apiRequest(`${root}/staff/${encodeURIComponent(id)}`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function deleteTransportStaff(token, id) {
  return apiRequest(`${root}/staff/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function assignTransportStaff(token, profileId, vehicleId) {
  return apiRequest(`${root}/staff/${encodeURIComponent(profileId)}/assign`, { method: "POST", token, body: JSON.stringify({ vehicleId }) });
}

export function toggleTransportStaffPortalAccess(token, profileId, active) {
  return apiRequest(`${root}/staff/${encodeURIComponent(profileId)}/portal-access`, { method: "POST", token, body: JSON.stringify({ active }) });
}

// Driver Portal APIs
export function fetchDriverDashboard(token, signal) {
  return apiRequest(`${root}/driver/dashboard`, { token, signal });
}
export function fetchDriverHistory(token, signal) {
  return apiRequest(`${root}/driver/history`, { token, signal });
}
export function submitDriverPickup(token, payload) {
  return apiRequest(`${root}/driver/pickup`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitDriverDrop(token, payload) {
  return apiRequest(`${root}/driver/drop`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitDriverChecklist(token, payload) {
  return apiRequest(`${root}/driver/checklist`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitDriverFuelEntry(token, payload) {
  return apiRequest(`${root}/driver/fuel-entry`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitDriverMaintenanceRequest(token, payload) {
  return apiRequest(`${root}/driver/maintenance-request`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitDriverIncident(token, payload) {
  return apiRequest(`${root}/driver/incident`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitDriverEmergency(token, payload) {
  return apiRequest(`${root}/driver/emergency`, { method: "POST", token, body: JSON.stringify(payload) });
}

// Conductor Portal APIs
export function fetchConductorDashboard(token, signal) {
  return apiRequest(`${root}/conductor/dashboard`, { token, signal });
}
export function fetchConductorHistory(token, signal) {
  return apiRequest(`${root}/conductor/history`, { token, signal });
}
export function submitConductorPickup(token, payload) {
  return apiRequest(`${root}/conductor/pickup`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitConductorDrop(token, payload) {
  return apiRequest(`${root}/conductor/drop`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitConductorException(token, payload) {
  return apiRequest(`${root}/conductor/exception`, { method: "POST", token, body: JSON.stringify(payload) });
}
export function submitConductorEmergency(token, payload) {
  return apiRequest(`${root}/conductor/emergency`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function fetchRoutes(token, signal) {
  return apiRequest(`${root}/routes`, { token, signal });
}

export function createRoute(token, payload) {
  return apiRequest(`${root}/routes`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function updateRoute(token, id, payload) {
  return apiRequest(`${root}/routes/${encodeURIComponent(id)}`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function deleteRoute(token, id) {
  return apiRequest(`${root}/routes/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function addRouteStop(token, routeId, payload) {
  return apiRequest(`${root}/routes/${encodeURIComponent(routeId)}/stops`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function updateRouteStop(token, routeId, stopId, payload) {
  return apiRequest(`${root}/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function deleteRouteStop(token, routeId, stopId) {
  return apiRequest(`${root}/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}`, { method: "DELETE", token });
}

export function fetchAllocations(token, signal) {
  return apiRequest(`${root}/allocations`, { token, signal });
}

export function createAllocation(token, payload) {
  return apiRequest(`${root}/allocations`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function createBulkAllocations(token, payload) {
  return apiRequest(`${root}/allocations/bulk`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function updateAllocationStatus(token, id, action, remarks = "") {
  return apiRequest(`${root}/allocations/${encodeURIComponent(id)}/${encodeURIComponent(action)}`, { method: "POST", token, body: JSON.stringify({ remarks }) });
}

export function updateAllocation(token, id, payload) {
  return apiRequest(`${root}/allocations/${encodeURIComponent(id)}`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function deleteAllocation(token, id) {
  return apiRequest(`${root}/allocations/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function fetchTransportAttendance(token, { date = "", routeId = "" } = {}, signal) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (routeId) params.set("routeId", routeId);
  const q = params.toString();
  return apiRequest(`${root}/attendance${q ? `?${q}` : ""}`, { token, signal });
}

export function markTransportAttendance(token, eventType, payload) {
  return apiRequest(`${root}/attendance/${encodeURIComponent(eventType)}`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function fetchTrackingEvents(token, routeId, signal) {
  return apiRequest(`${root}/tracking/routes/${encodeURIComponent(routeId)}`, { token, signal });
}

export function recordTrackingEvent(token, payload) {
  return apiRequest(`${root}/tracking/events`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function fetchFuelLogs(token, signal) {
  return apiRequest(`${root}/fuel`, { token, signal });
}

export function createFuelLog(token, payload) {
  return apiRequest(`${root}/fuel`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function updateFuelLog(token, id, payload) {
  return apiRequest(`${root}/fuel/${encodeURIComponent(id)}`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function deleteFuelLog(token, id) {
  return apiRequest(`${root}/fuel/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function fetchTransportMaintenance(token, signal) {
  return apiRequest(`${root}/maintenance`, { token, signal });
}

export function createTransportMaintenance(token, payload) {
  return apiRequest(`${root}/maintenance`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function updateTransportMaintenance(token, id, payload) {
  return apiRequest(`${root}/maintenance/${encodeURIComponent(id)}`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function deleteTransportMaintenance(token, id) {
  return apiRequest(`${root}/maintenance/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function completeTransportMaintenance(token, id, payload) {
  return apiRequest(`${root}/maintenance/${encodeURIComponent(id)}/complete`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function fetchTransportExpenses(token, signal) {
  return apiRequest(`${root}/expenses`, { token, signal });
}

export function fetchTransportRequests(token, signal) {
  return apiRequest(`${root}/requests`, { token, signal });
}

export function createTransportRequest(token, payload) {
  return apiRequest(`${root}/requests`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function reviewTransportRequest(token, id, action, remarks = "") {
  return apiRequest(`${root}/requests/${encodeURIComponent(id)}/${encodeURIComponent(action)}`, { method: "POST", token, body: JSON.stringify({ remarks }) });
}

export function deleteTransportRequest(token, id) {
  return apiRequest(`${root}/requests/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function fetchTransportIncidents(token, signal) {
  return apiRequest(`${root}/incidents`, { token, signal });
}

export function createTransportIncident(token, payload) {
  return apiRequest(`${root}/incidents`, { method: "POST", token, body: JSON.stringify(payload) });
}

export function resolveTransportIncident(token, id, payload) {
  return apiRequest(`${root}/incidents/${encodeURIComponent(id)}`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function deleteTransportIncident(token, id) {
  return apiRequest(`${root}/incidents/${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export function fetchTransportSettings(token, signal) {
  return apiRequest(`${root}/settings`, { token, signal });
}

export function updateTransportSettings(token, payload) {
  return apiRequest(`${root}/settings`, { method: "PATCH", token, body: JSON.stringify(payload) });
}

export function fetchTransportReport(token, type, signal) {
  return apiRequest(`${root}/reports/${encodeURIComponent(type)}`, { token, signal });
}

export function downloadTransportReportPdf(token, type, signal) {
  return apiDownload(`${root}/reports/${encodeURIComponent(type)}/pdf`, { token, signal });
}
