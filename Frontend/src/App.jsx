import { useAuthSession } from "@/features/auth/hooks/useAuthSession.js";
import { LoginPage } from "@/features/auth/pages/LoginPage.jsx";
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
    return (
      <main className="grid h-screen place-items-center bg-[#f7fbfa] text-sm text-[#5b6b69]">
        Checking session...
      </main>
    );
  }

  if (user && token) {
    return (
      <WorkspacePage user={user} token={token} onSignOut={handleSignOut} />
    );
  }

  return <LoginPage onAuthenticated={handleAuthenticated} />;
};

export default App;
