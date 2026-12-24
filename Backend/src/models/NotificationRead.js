import mongoose from "mongoose";

const notificationReadSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    authSubject: { type: String, required: true },
    studentId: { type: String, required: true },
    notificationId: { type: String, required: true },
    readAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "notification_reads", versionKey: false },
);

notificationReadSchema.index(
  { schoolId: 1, authSubject: 1, studentId: 1, notificationId: 1 },
  { unique: true },
);
notificationReadSchema.index({ schoolId: 1, authSubject: 1, studentId: 1 });

export const NotificationRead =
  mongoose.models.NotificationRead ||
  mongoose.model("NotificationRead", notificationReadSchema);
