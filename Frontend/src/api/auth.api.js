import { apiRequest } from "./client.js";
import { authClient } from "./neonAuthClient.js";
import { fetchJwtToken } from "./authToken.js";

let restoreInFlight;

export function isStudentPortal() {
  return window.location.pathname.replace(/\/+$/, "") === `${import.meta.env.BASE_URL}student`;
}

/**
 * Fetch the signed-in user's profile and granted school roles from Express.
 * @param {string} token
 */
export function fetchCurrentUser(token) {
  return apiRequest("/api/v1/auth/me", { token });
}

async function loadSchoolSession() {
  const token = await fetchJwtToken(authClient);
  const profile = isStudentPortal()
    ? await apiRequest("/api/v1/student/me", { token })
    : await fetchCurrentUser(token);
  if (!profile?.user?.id) {
    throw new Error(
      "Could not load your school profile. Make sure the backend API is running."
    );
  }
  return { token, ...profile };
}

/**
 * Sign in via Neon Auth and resolve the user's school profile from the Express API.
 * @param {{ email: string, password: string }} credentials
 */
export async function signIn({ email, password }) {
  if (!authClient) {
    throw new Error("Neon Auth URL is not configured.");
  }

  const { error } = await authClient.signIn.email({ email, password });
  if (error) {
    throw new Error(error.message || "Invalid email or password.");
  }

  try {
    return await loadSchoolSession();
  } catch (apiError) {
    await authClient.signOut().catch(() => {});
    throw apiError;
  }
}

/**
 * Restore an existing Neon Auth session and load the user's school profile.
 */
export async function restoreSession() {
  if (!authClient) {
    return null;
  }

  if (!restoreInFlight) {
    // The token endpoint already validates the provider's session cookie.
    restoreInFlight = loadSchoolSession()
      .catch(() => null)
      .finally(() => { restoreInFlight = undefined; });
  }
  return restoreInFlight;
}

/**
 * Sign out of Neon Auth.
 */
export async function signOut() {
  if (!authClient) return;
  await authClient.signOut();
}
