import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import "./login.css";

export function SessionLoadingPage({ message = "Checking session…" }) {
  return (
    <main className="login-page login-session-screen grid min-h-svh place-items-center bg-background px-6 py-8 text-center text-foreground">
      <div className="grid justify-items-center">
        <SchoolBrandMark
          className="login-brand login-session-brand flex-col"
          markClassName="login-brand-mark login-session-mark"
        />
        <p role="status" className="mt-7 text-base text-muted-foreground">
          {message}
        </p>
        <div className="login-session-progress mt-3" aria-hidden="true" />
      </div>
    </main>
  );
}
