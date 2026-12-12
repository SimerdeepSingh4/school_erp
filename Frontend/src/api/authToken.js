export async function fetchJwtToken(authClient) {
  if (!authClient) {
    throw new Error("Neon Auth URL is not configured.");
  }

  // The installed Neon adapter can return cached session data for /token.
  const { data, error } = await authClient.token({
    fetchOptions: { headers: { "X-Force-Fetch": "true" } },
  });
  if (error || !data?.token) {
    throw new Error(error?.message || "Unable to obtain session token.");
  }
  return data.token;
}
