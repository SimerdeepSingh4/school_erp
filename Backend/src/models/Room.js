import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    roomType: {
      type: String,
      enum: ["classroom", "lab", "hall", "other"],
      default: "classroom",
    },
    capacity: { type: Number, default: null },
    location: { type: String, default: null },
    bookingLockVersion: { type: Number, default: 0 },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "rooms", versionKey: false },
);

roomSchema.index({ schoolId: 1, code: 1 }, { unique: true });

export const Room = mongoose.models.Room || mongoose.model("Room", roomSchema);
