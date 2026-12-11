import { apiRequest } from "./client.js";
import { authClient } from "./neonAuthClient.js";

/**
 * Fetch the signed-in user's profile and granted school roles from Express.
 * @param {string} token
 */
export function fetchCurrentUser(token) {
  return apiRequest("/api/v1/auth/me", { token });
}

async function fetchJwtToken() {
  if (!authClient) {
    throw new Error("Neon Auth URL is not configured.");
  }

  const { data, error } = await authClient.token();
  if (error || !data?.token) {
    throw new Error(error?.message || "Unable to obtain session token.");
  }
  return data.token;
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

  const token = await fetchJwtToken();
  try {
    const { user } = await fetchCurrentUser(token);
    return { token, user };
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

  const { data } = await authClient.getSession();
  if (!data?.user) {
    return null;
  }

  try {
    const token = await fetchJwtToken();
    const { user } = await fetchCurrentUser(token);
    return { token, user };
  } catch {
    return null;
  }
}

/**
 * Sign out of Neon Auth.
 */
export async function signOut() {
  if (!authClient) return;
  await authClient.signOut();
}
