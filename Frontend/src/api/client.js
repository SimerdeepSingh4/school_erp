const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || "").replace(/\/$/, "");

/**
 * Send an HTTP request to the School ERP API and normalize error responses.
 * @param {string} path
 * @param {RequestInit & { token?: string }} [options]
 */
export async function apiRequest(path, { token, headers, signal, ...init } = {}) {
  const url = `${API_BASE_URL}${path}`;
  const timeout = AbortSignal.timeout(15_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const response = await fetch(url, {
      ...init,
      signal: requestSignal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });

    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get("content-type") || "";
    const body = contentType.includes("application/json")
      ? await response.json()
      : null;

    if (!response.ok) {
      if (response.status === 401 && token) {
        window.dispatchEvent(new CustomEvent("school-erp:session-expired", { detail: { token } }));
      }
      const error = new Error(
        body?.error?.message || "Unable to complete request. Please try again."
      );
      error.status = response.status;
      error.code = body?.error?.code || "REQUEST_FAILED";
      error.fields = body?.error?.fields || [];
      throw error;
    }

    if (!contentType.includes("application/json")) {
      const error = new Error(
        "School ERP API returned an unexpected non-JSON response. Make sure the backend server is running on port 3000."
      );
      error.status = response.status;
      error.code = "INVALID_API_RESPONSE";
      throw error;
    }

    return body;
  } catch (error) {
    if (requestSignal.reason === timeout.reason && timeout.aborted &&
        (error.name === "TimeoutError" || error.name === "AbortError")) {
      const isRead = !init.method || init.method === "GET";
      const message = isRead
        ? "The server took too long to respond. Please try again."
        : "The server took too long to confirm the change. Reload to check the result before trying again.";
      throw new Error(message, { cause: error });
    }
    throw error;
  }
}

export async function apiDownload(path, { token, signal } = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (response.status === 401 && token) {
      window.dispatchEvent(new CustomEvent("school-erp:session-expired", { detail: { token } }));
    }
    throw new Error(body?.error?.message || "Unable to download this document.");
  }
  return response.blob();
}
