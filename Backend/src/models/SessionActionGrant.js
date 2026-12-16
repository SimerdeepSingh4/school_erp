import mongoose from "mongoose";

const sessionActionGrantSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    sessionId: { type: String, required: true },
    userId: { type: String, required: true },
    action: { type: String, required: true, enum: ["progression.execute", "progression.approve"] },
  },
  { collection: "session_action_grants", versionKey: false },
);

sessionActionGrantSchema.index(
  { schoolId: 1, sessionId: 1, userId: 1, action: 1 },
  { unique: true },
);

export const SessionActionGrant =
  mongoose.models.SessionActionGrant ||
  mongoose.model("SessionActionGrant", sessionActionGrantSchema);
