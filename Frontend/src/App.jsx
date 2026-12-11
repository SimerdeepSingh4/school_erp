import { useAuthSession } from "@/features/auth/hooks/useAuthSession.js";
import { LoginPage } from "@/features/auth/pages/LoginPage.jsx";
import { SessionLoadingPage } from "@/features/auth/pages/SessionLoadingPage.jsx";
import { WorkspacePage } from "@/features/workspace/pages/WorkspacePage.jsx";

const App = () => {
  const {
    user,
    token,
    isCheckingSession,
    handleAuthenticated,
    handleSignOut,
  } = useAuthSession();

  if (isCheckingSession) {
    return <SessionLoadingPage />;
  }

  if (user && token) {
    return (
      <WorkspacePage user={user} token={token} onSignOut={handleSignOut} />
    );
  }

  return <LoginPage onAuthenticated={handleAuthenticated} />;
};

export default App;
