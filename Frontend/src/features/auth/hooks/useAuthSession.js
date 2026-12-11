import { useEffect, useState } from "react";
import { restoreSession, signOut as signOutApi } from "@/api/auth.api.js";

/**
 * Manage the authenticated School ERP session across reloads.
 */
export function useAuthSession() {
  const [session, setSession] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    restoreSession()
      .then((restored) => {
        if (active && restored) {
          setSession(restored);
        }
      })
      .finally(() => {
        if (active) {
          setIsCheckingSession(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = (nextSession) => {
    setSession(nextSession);
  };

  const handleSignOut = async () => {
    await signOutApi().catch(() => {});
    setSession(null);
  };

  return {
    user: session?.user || null,
    token: session?.token || null,
    isCheckingSession,
    handleAuthenticated,
    handleSignOut,
  };
}
