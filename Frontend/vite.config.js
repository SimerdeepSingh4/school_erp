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
  const backendPort =
    frontendEnv.VITE_BACKEND_PORT ||
    rootEnv.PORT ||
    backendEnv.PORT ||
    "3000";
  const apiProxyTarget =
    frontendEnv.VITE_API_PROXY_TARGET || `http://127.0.0.1:${backendPort}`;

  return {
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
      },
    },
    server: {
      proxy: {
        "/api": {
          target: apiProxyTarget,
          changeOrigin: true,
          configure: (proxy) => configureApiProxy(proxy, apiProxyTarget),
        },
        "/health": {
          target: apiProxyTarget,
          changeOrigin: true,
          configure: (proxy) => configureApiProxy(proxy, apiProxyTarget),
        },
        "/ready": {
          target: apiProxyTarget,
          changeOrigin: true,
          configure: (proxy) => configureApiProxy(proxy, apiProxyTarget),
        },
      },
    },
    plugins: [react(), tailwindcss()],
  };
});

/**
 * Keep the Vite console useful when the API is intentionally stopped or still
 * starting. http-proxy otherwise prints a noisy ECONNREFUSED stack for every
 * request, including best-effort logout and session cleanup requests.
 */
function configureApiProxy(proxy, target) {
  const handleProxyError = (error, request, response) => {
    const code = error?.code || error?.cause?.code || "PROXY_ERROR";
    if (code !== "ECONNREFUSED") {
      console.warn(`[api-proxy] ${code} ${request?.method || ""} ${request?.url || ""} -> ${target}`);
    }
    if (!response || response.headersSent || response.writableEnded) return;
    response.writeHead(503, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(JSON.stringify({
      error: {
        code: "BACKEND_UNAVAILABLE",
        message: "The School ERP server is unavailable. Start the backend and try again.",
      },
    }));
  };

  // Vite adds its own logging listener immediately after configure() returns.
  // Replace it on the next microtask so connection failures are handled as a
  // normal API 503 instead of being printed as a dev-server proxy exception.
  queueMicrotask(() => {
    proxy.removeAllListeners("error");
    proxy.on("error", handleProxyError);
  });
}
