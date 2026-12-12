import { useAuthSession } from "@/features/auth/hooks/useAuthSession.js";
import { LoginPage } from "@/features/auth/pages/LoginPage.jsx";
import { SessionLoadingPage } from "@/features/auth/pages/SessionLoadingPage.jsx";
import { WorkspacePage } from "@/features/workspace/pages/WorkspacePage.jsx";
import { PasswordRecoveryPage } from "@/features/auth/pages/PasswordRecoveryPage.jsx";

const App = () => {
  const {
    user,
    token,
    school,
    isCheckingSession,
    sessionMessage,
    handleAuthenticated,
    handleSignOut,
  } = useAuthSession();

  if (window.location.pathname.endsWith("/reset-password")) {
    return <PasswordRecoveryPage reset />;
  }

  if (window.location.pathname.endsWith("/forgot-password")) {
    return <LoginPage initialRecovery onAuthenticated={handleAuthenticated} />;
  }

  if (isCheckingSession) {
    return <SessionLoadingPage />;
  }

  if (user && token) {
    return (
      <WorkspacePage user={user} token={token} initialSchool={school} onSignOut={handleSignOut} />
    );
  }

  return <LoginPage onAuthenticated={handleAuthenticated} message={sessionMessage} />;
};

export default App;
