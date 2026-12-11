import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, "../..");
const rootDir = path.resolve(backendDir, "..");

// Load Backend env files first, then repo-root env files (where `neon deploy` writes .env.local).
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

const requiredEnvVars = [
  "PORT",
  "DATABASE_URL",
  "NEON_AUTH_BASE_URL",
  "NEON_AUTH_JWKS_URL",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_ENDPOINT_URL_S3",
  "AWS_REGION",
];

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
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: parsedPort,
  JWT_SECRET: process.env.JWT_SECRET || null,
  CORS_ORIGIN: process.env.CORS_ORIGIN || "http://localhost:5173",
  DATABASE_URL: process.env.DATABASE_URL,
  DATABASE_URL_UNPOOLED:
    process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
  NEON_BRANCH: process.env.NEON_BRANCH || null,
  NEON_BRANCH_ID: process.env.NEON_BRANCH_ID || null,
  NEON_AUTH_BASE_URL: process.env.NEON_AUTH_BASE_URL,
  NEON_AUTH_JWKS_URL: process.env.NEON_AUTH_JWKS_URL,
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY,
  AWS_ENDPOINT_URL_S3: process.env.AWS_ENDPOINT_URL_S3,
  AWS_REGION: process.env.AWS_REGION,
  STORAGE_BUCKET: process.env.NEON_STORAGE_BUCKET || "uploads",
};

export default config;
