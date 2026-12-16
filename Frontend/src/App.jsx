import { ActivationPage } from "@/features/auth/pages/ActivationPage.jsx";
import { lazy, Suspense } from "react";
import { useAuthSession } from "@/features/auth/hooks/useAuthSession.js";
import { isStudentPortal } from "@/api/auth.api.js";
import { LoginPage } from "@/features/auth/pages/LoginPage.jsx";
import { SessionLoadingPage } from "@/features/auth/pages/SessionLoadingPage.jsx";
import { PasswordRecoveryPage } from "@/features/auth/pages/PasswordRecoveryPage.jsx";

const WorkspacePage = lazy(async () => ({ default: (await import("@/features/workspace/pages/WorkspacePage.jsx")).WorkspacePage }));
const StudentDashboard = lazy(() => import("@/features/students/StudentDashboard.jsx"));
const PublicAdmissionPage = lazy(async () => ({ default: (await import("@/features/admissions/PublicAdmissionPage.jsx")).PublicAdmissionPage }));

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

  if(window.location.pathname.endsWith("/activate"))return <ActivationPage/>;
  if (window.location.pathname.replace(/\/+$/, "").endsWith("/admission")) {
    return (
      <Suspense fallback={<SessionLoadingPage message="Opening admission…" />}>
        <PublicAdmissionPage />
      </Suspense>
    );
  }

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
      <Suspense fallback={<SessionLoadingPage message="Opening workspace…" />}>
        {isStudentPortal() ? <StudentDashboard key={user.id} token={token} onSignOut={handleSignOut} /> :
          <WorkspacePage key={user.id} user={user} token={token} initialSchool={school} onSignOut={handleSignOut} />}
      </Suspense>
    );
  }

  return <LoginPage onAuthenticated={handleAuthenticated} message={sessionMessage} />;
};

export default App;
