import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, "../..");
const rootDir = path.resolve(backendDir, "..");

// Load Backend env files first, then repo-root env files.
// dotenv leaves already-set process.env values untouched.
const envCandidates = [
  path.join(backendDir, ".env.local"),
  path.join(backendDir, ".env"),
  path.join(rootDir, ".env.local"),
  path.join(rootDir, ".env"),
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, quiet: true });
  }
}

const requiredEnvVars = ["PORT", ...(process.env.NODE_ENV === "production" ? ["JWT_SECRET"] : [])];

const missingEnvVars = requiredEnvVars.filter((name) => !process.env[name]);
if (missingEnvVars.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missingEnvVars.join(", ")}`
  );
}

const parsedPort = Number.parseInt(process.env.PORT, 10);
if (!Number.isInteger(parsedPort) || parsedPort <= 0 || parsedPort > 65535) {
  throw new Error("PORT must be a valid TCP port number");
}

const config = {
  MONGO_URI: process.env.MONGO_URI || process.env.MONGODB_URI || null,
  MONGODB_URI: process.env.MONGODB_URI || process.env.MONGO_URI || null,
  MONGODB_DB_NAME: process.env.MONGODB_DB_NAME || null,
  JWT_SECRET: process.env.JWT_SECRET,
  ERP_AUTH_ISSUER: process.env.ERP_AUTH_ISSUER || "school-erp-auth",
  ERP_AUTH_AUDIENCE: process.env.ERP_AUTH_AUDIENCE || "school-erp-api",
  ACCESS_TOKEN_TTL_SECONDS: Number(process.env.ACCESS_TOKEN_TTL_SECONDS || 900),
  REFRESH_TOKEN_TTL_DAYS: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 14),
  BCRYPT_COST: Math.max(10, Number(process.env.BCRYPT_COST || 10)),
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: parsedPort,
  CORS_ORIGIN: process.env.CORS_ORIGIN || "http://localhost:5173",
  STORAGE_BUCKET: "uploads",
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || null,
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || null,
  RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET || null,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || "",
  OPENAI_MODEL: process.env.OPENAI_MODEL || "gpt-4o-mini",
  AI_PROVIDER: String(process.env.AI_PROVIDER || "").trim().toLowerCase(),
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || "",
  GEMINI_MODEL: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  AI_ENABLED: String(process.env.AI_ENABLED ?? "true").toLowerCase() !== "false",
  AI_MONTHLY_LIMIT: Math.max(1, Number(process.env.AI_MONTHLY_LIMIT || 1000)),
  AI_MAX_REQUESTS_PER_MINUTE: Math.max(1, Number(process.env.AI_MAX_REQUESTS_PER_MINUTE || 10)),
  AI_AGGREGATOR_MAX_REQUESTS_PER_MINUTE: Math.max(1, Number(process.env.AI_AGGREGATOR_MAX_REQUESTS_PER_MINUTE || 60)),
  AI_REQUEST_TIMEOUT_MS: Math.max(5000, Number(process.env.AI_REQUEST_TIMEOUT_MS || 60000)),
};

export default config;
