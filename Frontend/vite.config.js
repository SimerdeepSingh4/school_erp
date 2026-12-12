import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import tailwindcss from "@tailwindcss/vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, rootDir, "");
  const frontendEnv = loadEnv(mode, __dirname, "");
  const backendEnv = loadEnv(mode, path.resolve(rootDir, "Backend"), "");
  const neonAuthUrl =
    frontendEnv.VITE_NEON_AUTH_URL ||
    rootEnv.VITE_NEON_AUTH_URL ||
    rootEnv.NEON_AUTH_BASE_URL ||
    backendEnv.NEON_AUTH_BASE_URL ||
    "";

  return {
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: "serve",
    },
    define: {
      "import.meta.env.VITE_NEON_AUTH_URL": JSON.stringify(neonAuthUrl),
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
      },
    },
    server: {
      proxy: {
        "/api": {
          target: "http://127.0.0.1:3000",
          changeOrigin: true,
        },
        "/health": {
          target: "http://127.0.0.1:3000",
          changeOrigin: true,
        },
        "/ready": {
          target: "http://127.0.0.1:3000",
          changeOrigin: true,
        },
      },
    },
    plugins: [react(), tailwindcss()],
  };
});
