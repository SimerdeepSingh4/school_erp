import { apiRequest } from "./client.js";

let restoreInFlight;
let refreshInFlight;

export function isStudentPortal() {
  const path = window.location.pathname.replace(/\/+$/, "");
  const studentPath = `${import.meta.env.BASE_URL}student`;
  return path === studentPath || path.startsWith(`${studentPath}/`);
}

/**
 * Fetch the signed-in user's profile and granted school roles from Express.
 * @param {string} token
 */
export function fetchCurrentUser(token) {
  return apiRequest("/api/v1/auth/me", { token });
}

async function refreshAccessToken() {
  if (!refreshInFlight) {
    refreshInFlight = apiRequest("/api/v1/auth/refresh", {
      method: "POST",
      credentials: "include",
    })
      .then((res) => res?.token || res?.accessToken || null)
      .finally(() => {
        refreshInFlight = undefined;
      });
  }
  return refreshInFlight;
}

async function loadSchoolSession() {
  const token = await refreshAccessToken();
  if (!token) return null;
  const profile = isStudentPortal()
    ? await apiRequest("/api/v1/student/me", { token })
    : await fetchCurrentUser(token);
  if (!profile?.user?.id) {
    throw new Error(
      "Could not load your school profile. Make sure the backend API is running.",
    );
  }
  return { token, ...profile };
}

/**
 * Sign in via Express first-party auth and resolve school profile.
 * @param {{ email: string, password: string }} credentials
 */
export async function signIn({ email, password }) {

  const token = await loginWithPassword({ email, password });
  const profile = isStudentPortal()
    ? await apiRequest("/api/v1/student/me", { token })
    : await fetchCurrentUser(token);
  if (!profile?.user?.id) {
    throw new Error("Could not load your school profile.");
  }
  return { token, ...profile };
}

/**
 * Restore an existing session via refresh cookie and load the user's school profile.
 */
export async function restoreSession() {
  if (!restoreInFlight) {
    restoreInFlight = loadSchoolSession()
      .catch(() => null)
      .finally(() => {
        restoreInFlight = undefined;
      });
  }
  return restoreInFlight;
}

/**
 * Activate a new or migrated account with an activation token and password.
 * @param {{ token: string, password: string }} payload
 */
export function activateAccount({ token, password }) {
  return apiRequest("/api/v1/auth/activate", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
}

/**
 * Request a password reset link (returns identical response for known/unknown emails).
 * @param {{ email: string }} payload
 */
export function requestPasswordReset({ email }) {
  return apiRequest("/api/v1/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/**
 * Complete password reset with a single-use reset token.
 * @param {{ token: string, password: string }} payload
 */
export function resetPassword({ token, password }) {
  return apiRequest("/api/v1/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
}

/**
 * Sign out of the current session.
 * @param {string} [token]
 */
export async function signOut(token) {
  await apiRequest("/api/v1/auth/logout", {
    method: "POST",
    credentials: "include",
    ...(token ? { token } : {}),
  }).catch(() => {});
}

export async function loginWithPassword({ email, password }) {
  const res = await apiRequest("/api/v1/auth/login", {
    method: "POST",
    credentials: "include",
    body: JSON.stringify({ email, password }),
  });
  const token = res?.token || res?.accessToken;
  if (!token) {
    throw new Error("Could not sign in.");
  }
  return token;
}
