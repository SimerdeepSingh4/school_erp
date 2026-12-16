import mongoose from "mongoose";

const authCredentialSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    subject: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    emailVerified: { type: Boolean, required: true, default: false },
    passwordUpdatedAt: { type: Date, required: true, default: () => new Date() },
    failedAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "auth_credentials", versionKey: false },
);

export const AuthCredential =
  mongoose.models.AuthCredential || mongoose.model("AuthCredential", authCredentialSchema);

const authSessionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    subject: { type: String, required: true, index: true },
    familyId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    previousTokenHash: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "auth_sessions", versionKey: false },
);

export const AuthSession =
  mongoose.models.AuthSession || mongoose.model("AuthSession", authSessionSchema);

const authActionTokenSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    subject: { type: String, required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    purpose: { type: String, required: true, enum: ["activate", "reset", "verify_email"] },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "auth_action_tokens", versionKey: false },
);

export const AuthActionToken =
  mongoose.models.AuthActionToken || mongoose.model("AuthActionToken", authActionTokenSchema);
