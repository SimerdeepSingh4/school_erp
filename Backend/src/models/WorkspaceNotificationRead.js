import mongoose from "mongoose";

const workspaceNotificationReadSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    appUserId: { type: String, required: true },
    notificationId: { type: String, required: true },
    readAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "workspace_notification_reads", versionKey: false },
);

workspaceNotificationReadSchema.index(
  { schoolId: 1, appUserId: 1, notificationId: 1 },
  { unique: true },
);

export const WorkspaceNotificationRead =
  mongoose.models.WorkspaceNotificationRead ||
  mongoose.model("WorkspaceNotificationRead", workspaceNotificationReadSchema);
