import { apiDownload, apiRequest } from "./client.js";

// HR Employees
export const fetchHrEmployees = (token, signal) => apiRequest("/api/v1/hr/employees", { token, signal });

// Documents Vault
export const fetchEmployeeDocuments = (token, staffId, signal) =>
  apiRequest(`/api/v1/hr/employees/${encodeURIComponent(staffId)}/documents`, { token, signal });
export const uploadEmployeeDocument = (token, staffId, payload) =>
  apiRequest(`/api/v1/hr/employees/${encodeURIComponent(staffId)}/documents`, { method: "POST", token, body: JSON.stringify(payload) });
export const downloadEmployeeDocument = (token, docId) =>
  apiDownload(`/api/v1/hr/documents/${encodeURIComponent(docId)}/download`, { token });
export const verifyEmployeeDocument = (token, docId) =>
  apiRequest(`/api/v1/hr/documents/${encodeURIComponent(docId)}/verify`, { method: "PATCH", token });
export const deleteEmployeeDocument = (token, docId) =>
  apiRequest(`/api/v1/hr/documents/${encodeURIComponent(docId)}`, { method: "DELETE", token });

// Onboarding & Exit Clearance
export const fetchLifecycleTasks = (token, staffId, signal) =>
  apiRequest(`/api/v1/hr/employees/${encodeURIComponent(staffId)}/lifecycle`, { token, signal });
export const initLifecycleChecklist = (token, staffId, phase) =>
  apiRequest(`/api/v1/hr/employees/${encodeURIComponent(staffId)}/lifecycle/init`, { method: "POST", token, body: JSON.stringify({ phase }) });
export const createLifecycleTask = (token, staffId, payload) =>
  apiRequest(`/api/v1/hr/employees/${encodeURIComponent(staffId)}/lifecycle`, { method: "POST", token, body: JSON.stringify(payload) });
export const updateLifecycleTask = (token, taskId, payload) =>
  apiRequest(`/api/v1/hr/lifecycle/${encodeURIComponent(taskId)}`, { method: "PATCH", token, body: JSON.stringify(payload) });

// Appraisals
export const fetchAppraisals = (token, staffId = "", signal) =>
  apiRequest(`/api/v1/hr/appraisals${staffId ? `?staffId=${encodeURIComponent(staffId)}` : ""}`, { token, signal });
export const createAppraisal = (token, payload) =>
  apiRequest("/api/v1/hr/appraisals", { method: "POST", token, body: JSON.stringify(payload) });
export const acknowledgeAppraisal = (token, id) =>
  apiRequest(`/api/v1/hr/appraisals/${encodeURIComponent(id)}/acknowledge`, { method: "POST", token });

// Leave Policies & Balances
export const fetchLeavePolicies = (token, signal) => apiRequest("/api/v1/hr/leave-policies", { token, signal });
export const saveLeavePolicy = (token, payload) =>
  apiRequest("/api/v1/hr/leave-policies", { method: "POST", token, body: JSON.stringify(payload) });
export const fetchLeaveBalances = (token, year, signal) =>
  apiRequest(`/api/v1/hr/leave-balances${year ? `?year=${year}` : ""}`, { token, signal });
export const runMonthlyAccrual = (token, month) =>
  apiRequest("/api/v1/hr/leave-balances/accrue", { method: "POST", token, body: JSON.stringify({ month }) });

// Shifts & Punches
export const fetchShifts = (token, signal) => apiRequest("/api/v1/hr/shifts", { token, signal });
export const saveShift = (token, payload, id = "") =>
  apiRequest(id ? `/api/v1/hr/shifts/${encodeURIComponent(id)}` : "/api/v1/hr/shifts", {
    method: id ? "PATCH" : "POST",
    token,
    body: JSON.stringify(payload),
  });
export const fetchTodayPunch = (token, signal) => apiRequest("/api/v1/hr/attendance/today", { token, signal });
export const submitStaffPunch = (token, mode, payload = {}) =>
  apiRequest(`/api/v1/hr/attendance/${mode}`, { method: "POST", token, body: JSON.stringify(payload) });

// Payroll Structures & Batch Runs
export const fetchSalaryStructures = (token, signal) => apiRequest("/api/v1/payroll/structures", { token, signal });
export const saveSalaryStructure = (token, staffId, payload) =>
  apiRequest(`/api/v1/payroll/structures/${encodeURIComponent(staffId)}`, { method: "PUT", token, body: JSON.stringify(payload) });
export const fetchPayrollBatches = (token, signal) => apiRequest("/api/v1/payroll/batches", { token, signal });
export const generatePayrollBatch = (token, payload) =>
  apiRequest("/api/v1/payroll/batches/generate", { method: "POST", token, body: JSON.stringify(payload) });
export const fetchPayrollBatch = (token, batchId, signal) =>
  apiRequest(`/api/v1/payroll/batches/${encodeURIComponent(batchId)}`, { token, signal });
export const updatePayrollBatchItem = (token, batchId, slipId, payload) =>
  apiRequest(`/api/v1/payroll/batches/${encodeURIComponent(batchId)}/items/${encodeURIComponent(slipId)}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
export const transitionPayrollBatch = (token, batchId, action, payload = {}) =>
  apiRequest(`/api/v1/payroll/batches/${encodeURIComponent(batchId)}/${action}`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
export const downloadPayrollNeftCsv = (token, batchId) =>
  apiDownload(`/api/v1/payroll/batches/${encodeURIComponent(batchId)}/neft-csv`, { token });
export const dispatchPayrollEmails = (token, batchId) =>
  apiRequest(`/api/v1/payroll/batches/${encodeURIComponent(batchId)}/dispatch-emails`, { method: "POST", token });
