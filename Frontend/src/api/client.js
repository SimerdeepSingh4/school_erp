import axios from "axios";

const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || "").replace(/\/$/, "");

let activeStudentId = null;
const STUDENT_SCOPED_PREFIXES = [
  "/api/v1/student/",
  "/api/v1/leaves",
  "/api/v1/timetable",
  "/api/v1/assessment",
  "/api/v1/attendance",
  "/api/v1/academics",
];

export function setActiveStudentId(studentId) {
  activeStudentId = studentId ? String(studentId).trim() : null;
}

export function getActiveStudentId() {
  return activeStudentId;
}

function shouldAttachStudentHeader(path, headers) {
  if (!activeStudentId || typeof path !== "string") return false;
  if (headers && ("X-Student-Id" in headers || "x-student-id" in headers)) return false;
  return STUDENT_SCOPED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function isBackendConnectionFailure(error) {
  const values = [
    error?.code,
    error?.cause?.code,
    error?.cause?.cause?.code,
    error?.message,
    error?.cause?.message,
  ].filter(Boolean).map(String).join(" ");
  return /ECONNREFUSED|ECONNRESET|ENOTFOUND|fetch failed|network error/i.test(values);
}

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
  withCredentials: true,
  adapter: typeof window === "undefined" ? nodeFetchAdapter : "fetch",
});

let refreshInFlight = null;
let lastRefreshed = null;
const AUTH_TRANSIENT_RETRIES = 3;
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function refreshSessionToken(expiredToken) {
  if (typeof window === "undefined") return null;
  if (lastRefreshed && lastRefreshed.from === expiredToken) {
    return lastRefreshed.to;
  }
  if (!refreshInFlight) {
    refreshInFlight = httpClient
      .request({
        url: "/api/v1/auth/refresh",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        validateStatus: () => true,
      })
      .then((res) => {
        if (res.status >= 200 && res.status < 300) {
          const nextToken = res.data?.token || res.data?.accessToken || null;
          if (nextToken) {
            lastRefreshed = { from: expiredToken, to: nextToken };
            window.dispatchEvent(
              new CustomEvent("school-erp:token-refreshed", { detail: { token: nextToken } }),
            );
          }
          return nextToken;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

/**
 * Send an HTTP request to the School ERP API and normalize error responses.
 * @param {string} path
 * @param {RequestInit & { token?: string }} [options]
 */
export async function apiRequest(path, { token, headers, signal, method = "GET", body, _retried = false, _transientRetry = 0, ...init } = {}) {
  try {
    const response = await httpClient.request({
      url: path,
      method,
      data: body,
      signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(shouldAttachStudentHeader(path, headers) ? { "X-Student-Id": activeStudentId } : {}),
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
      const isAuthRequest = path === "/api/v1/auth/login" || path === "/api/v1/auth/refresh";
      if (isAuthRequest && !isJson && [502, 503, 504].includes(response.status) && _transientRetry < AUTH_TRANSIENT_RETRIES) {
        await wait(250 * 2 ** _transientRetry);
        return apiRequest(path, { token, headers, signal, method, body, _retried, _transientRetry: _transientRetry + 1, ...init });
      }
      if (response.status === 401 && token && !_retried && !path.startsWith("/api/v1/auth/")) {
        const nextToken = await refreshSessionToken(token);
        if (nextToken) {
          return apiRequest(path, {
            token: nextToken,
            headers,
            signal,
            method,
            body,
            _retried: true,
            ...init,
          });
        }
      }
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
    if (isBackendConnectionFailure(error)) {
      const unavailable = new Error(
        "The School ERP server is unavailable. Start the backend and try again.",
        { cause: error },
      );
      unavailable.status = 503;
      unavailable.code = "BACKEND_UNAVAILABLE";
      throw unavailable;
    }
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

export async function apiDownload(path, { token, signal, _retried = false } = {}) {
  const response = await httpClient.get(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
    responseType: "blob",
    validateStatus: () => true,
  });
  if (response.status < 200 || response.status >= 300) {
    if (response.status === 401 && token && !_retried) {
      const nextToken = await refreshSessionToken(token);
      if (nextToken) {
        return apiDownload(path, { token: nextToken, signal, _retried: true });
      }
    }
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
