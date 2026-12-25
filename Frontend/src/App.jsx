import { ActivationPage } from "@/features/auth/pages/ActivationPage.jsx";
import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";
import { useAuthSession } from "@/features/auth/hooks/useAuthSession.js";
import { LoginPage } from "@/features/auth/pages/LoginPage.jsx";
import { SessionLoadingPage } from "@/features/auth/pages/SessionLoadingPage.jsx";
import { PasswordRecoveryPage } from "@/features/auth/pages/PasswordRecoveryPage.jsx";

const WorkspacePage = lazy(async () => ({ default: (await import("@/features/workspace/pages/WorkspacePage.jsx")).WorkspacePage }));
const StudentDashboard = lazy(() => import("@/features/students/StudentDashboard.jsx"));
const ParentPortalPage = lazy(() => import("@/features/parent/ParentPortalPage.jsx"));
const DriverPortal = lazy(() => import("@/features/transport/DriverPortal.jsx"));
const ConductorPortal = lazy(() => import("@/features/transport/ConductorPortal.jsx"));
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

  const mainView = isCheckingSession ? (
    <SessionLoadingPage />
  ) : user && token ? (
    <Suspense fallback={<SessionLoadingPage message="Opening workspace…" />}>
      {user.roles?.length === 1 && user.roles[0] === "student" ? (
        <StudentDashboard key={user.id} user={user} token={token} initialSchool={school} onSignOut={handleSignOut} />
      ) : user.roles?.length === 1 && user.roles[0] === "parent" ? (
        <ParentPortalPage key={user.id} user={user} token={token} initialSchool={school} onSignOut={handleSignOut} />
      ) : user.roles?.includes("driver") && !user.roles.some((r) => ["admin", "principal", "transport_manager", "teacher"].includes(r)) ? (
        <DriverPortal key={user.id} user={user} token={token} initialSchool={school} onSignOut={handleSignOut} />
      ) : user.roles?.includes("conductor") && !user.roles.some((r) => ["admin", "principal", "transport_manager", "teacher"].includes(r)) ? (
        <ConductorPortal key={user.id} user={user} token={token} initialSchool={school} onSignOut={handleSignOut} />
      ) : (
        <WorkspacePage key={user.id} user={user} token={token} initialSchool={school} onSignOut={handleSignOut} />
      )}
    </Suspense>
  ) : (
    <LoginPage onAuthenticated={handleAuthenticated} message={sessionMessage} />
  );

  return (
    <Routes>
      <Route path="/activate" element={<ActivationPage />} />
      <Route
        path="/admission"
        element={
          <Suspense fallback={<SessionLoadingPage message="Opening admission…" />}>
            <PublicAdmissionPage />
          </Suspense>
        }
      />
      <Route path="/reset-password" element={<PasswordRecoveryPage reset />} />
      <Route path="/forgot-password" element={<LoginPage initialRecovery onAuthenticated={handleAuthenticated} />} />
      <Route path="/*" element={mainView} />
    </Routes>
  );
};

export default App;
