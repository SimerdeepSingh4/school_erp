import axios from "axios";

const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || "").replace(/\/$/, "");

const nodeFetchAdapter = async (config) => {
  const timeout = AbortSignal.timeout(config.timeout || 30_000);
  const requestSignal = config.signal ? AbortSignal.any([config.signal, timeout]) : timeout;
  const targetUrl = config.baseURL ? `${config.baseURL}${config.url}` : config.url;
  const response = await globalThis.fetch(targetUrl, {
    method: (config.method || "get").toUpperCase(),
    headers: config.headers?.toJSON ? config.headers.toJSON() : config.headers,
    body: config.data,
    signal: requestSignal,
  });
  const contentType = response.headers?.get?.("content-type") || "";
  let data = null;
  if (response.status !== 204 && contentType.includes("application/json")) {
    data = await response.json();
  }
  return {
    data,
    status: response.status,
    statusText: response.statusText || "",
    headers: { "content-type": contentType },
    config,
  };
};

const httpClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  adapter: typeof window === "undefined" ? nodeFetchAdapter : "fetch",
});

/**
 * Send an HTTP request to the School ERP API and normalize error responses.
 * @param {string} path
 * @param {RequestInit & { token?: string }} [options]
 */
export async function apiRequest(path, { token, headers, signal, method = "GET", body, ...init } = {}) {
  try {
    const response = await httpClient.request({
      url: path,
      method,
      data: body,
      signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      validateStatus: () => true,
      ...init,
    });

    if (response.status === 204) {
      return null;
    }

    const contentType = String(response.headers?.["content-type"] || response.headers?.get?.("content-type") || "");
    const isJson = contentType.includes("application/json");
    const parsedBody = isJson ? response.data : null;

    if (response.status < 200 || response.status >= 300) {
      if (response.status === 401 && token && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("school-erp:session-expired", { detail: { token } }));
      }
      const error = new Error(
        parsedBody?.error?.message || "Unable to complete request. Please try again."
      );
      error.status = response.status;
      error.code = parsedBody?.error?.code || "REQUEST_FAILED";
      error.fields = parsedBody?.error?.fields || [];
      throw error;
    }

    if (!isJson) {
      const error = new Error(
        "School ERP API returned an unexpected non-JSON response. Make sure the backend server is running on port 3000."
      );
      error.status = response.status;
      error.code = "INVALID_API_RESPONSE";
      throw error;
    }

    return parsedBody;
  } catch (error) {
    if (error.code === "ECONNABORTED" || error.name === "TimeoutError" || error.name === "AbortError") {
      const isRead = !method || method.toUpperCase() === "GET";
      const message = isRead
        ? "The server took too long to respond. Please try again."
        : "The server took too long to confirm the change. Reload to check the result before trying again.";
      throw new Error(message, { cause: error });
    }
    throw error;
  }
}

export async function apiDownload(path, { token, signal } = {}) {
  const response = await httpClient.get(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
    responseType: "blob",
    validateStatus: () => true,
  });
  if (response.status < 200 || response.status >= 300) {
    let message = "Unable to download this document.";
    try {
      const text = await response.data?.text?.();
      const parsed = text ? JSON.parse(text) : null;
      if (parsed?.error?.message) message = parsed.error.message;
    } catch {
      // ignore non-JSON error blob
    }
    if (response.status === 401 && token && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("school-erp:session-expired", { detail: { token } }));
    }
    throw new Error(message);
  }
  return response.data;
}
