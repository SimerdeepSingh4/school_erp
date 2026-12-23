import { apiRequest } from "./client.js";

export const fetchParentChildren = (token, signal) =>
  apiRequest("/api/v1/parent/children", { token, signal });

export const fetchParentFees = (token, signal) =>
  apiRequest("/api/v1/parent/fees", { token, signal });

export const markParentNotificationsRead = (token, studentId, notificationIds) =>
  apiRequest("/api/v1/parent/notifications/read", {
    method: "POST",
    token,
    body: JSON.stringify({ studentId, notificationIds }),
  });

export const createParentChildPaymentOrder = (token, studentId, obligationId) =>
  apiRequest("/api/v1/student/fees/payments/order", {
    method: "POST",
    token,
    headers: { "X-Student-Id": studentId },
    body: JSON.stringify({ obligationId }),
  });

export const verifyParentChildPayment = (token, studentId, payload) =>
  apiRequest("/api/v1/student/fees/payments/verify", {
    method: "POST",
    token,
    headers: { "X-Student-Id": studentId },
    body: JSON.stringify(payload),
  });

export const updateParentChildPaymentStatus = (token, studentId, payload) =>
  apiRequest("/api/v1/student/fees/payments/status", {
    method: "POST",
    token,
    headers: { "X-Student-Id": studentId },
    body: JSON.stringify(payload),
  });
