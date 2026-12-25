import { useEffect, useState } from "react";
import { restoreSession, signOut as signOutApi } from "@/api/auth.api.js";

/**
 * Manage the authenticated School ERP session across reloads.
 */
export function useAuthSession() {
  const [session, setSession] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [sessionMessage, setSessionMessage] = useState("");

  useEffect(() => {
    const updateToken = (event) => {
      const nextToken = event.detail?.token;
      if (!nextToken) return;
      setSession((current) => (current ? { ...current, token: nextToken } : current));
    };
    const expireSession = (event) => {
      if (!session || event.detail.token !== session.token) return;
      sessionStorage.setItem("school-erp:signed-out", "1");
      setSession(null);
      setSessionMessage("Your session has expired. Please sign in again.");
      signOutApi(session.token).catch(() => {});
    };
    window.addEventListener("school-erp:token-refreshed", updateToken);
    window.addEventListener("school-erp:session-expired", expireSession);
    return () => {
      window.removeEventListener("school-erp:token-refreshed", updateToken);
      window.removeEventListener("school-erp:session-expired", expireSession);
    };
  }, [session]);

  useEffect(() => {
    let active = true;
    const restore = sessionStorage.getItem("school-erp:signed-out")
      ? Promise.resolve(null)
      : restoreSession();
    restore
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
    if (!nextSession?.user?.id || !nextSession?.token) {
      setSessionMessage("Sign-in did not return a valid school session. Please try again.");
      return;
    }
    sessionStorage.removeItem("school-erp:signed-out");
    setSessionMessage("");
    setSession(nextSession);
  };

  const handleSignOut = async () => {
    sessionStorage.setItem("school-erp:signed-out", "1");
    setSession(null);
    await signOutApi(session?.token).catch(() => {});
  };

  return {
    user: session?.user || null,
    token: session?.token || null,
    school: session?.school || null,
    isCheckingSession,
    sessionMessage,
    handleAuthenticated,
    handleSignOut,
  };
}
