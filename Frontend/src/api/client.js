const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

/**
 * Send an HTTP request to the School ERP API and normalize error responses.
 * @param {string} path
 * @param {RequestInit & { token?: string }} [options]
 */
export async function apiRequest(path, { token, headers, ...init } = {}) {
  const url = `${API_BASE_URL}${path}`;
  const response = await fetch(url, {
    ...init,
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

  return body;
}
