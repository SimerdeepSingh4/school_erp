import { LoginForm } from "../components/LoginForm.jsx";
import { LoginShowcase } from "../components/LoginShowcase.jsx";
import "./login.css";

/**
 * Entry page for unauthenticated School ERP users.
 * @param {{ onAuthenticated?: (session: { token: string, user: object }) => void }} props
 */
export function LoginPage({ onAuthenticated }) {
  return (
    <main className="login-page login-layout isolate grid min-h-svh content-center bg-background text-foreground">
      <LoginForm onAuthenticated={onAuthenticated} />
      <LoginShowcase />
    </main>
  );
}
