import { apiRequest } from "./client.js";

export const fetchWorkspaceNotifications = (token, signal) =>
  apiRequest("/api/v1/workspace-notifications", { token, signal });

export const markWorkspaceNotificationsRead = (token, notificationIds) =>
  apiRequest("/api/v1/workspace-notifications/read", {
    method: "POST",
    token,
    body: JSON.stringify({ notificationIds }),
  });
