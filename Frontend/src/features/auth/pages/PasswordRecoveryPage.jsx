import { useState } from "react";
import { authClient } from "@/api/neonAuthClient.js";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";

export function PasswordRecoveryPage({ reset = false }) {
  const [token] = useState(() => new URLSearchParams(window.location.search).get("token"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!authClient) {
      setError("Password recovery is unavailable. Contact your school administrator.");
      return;
    }
    if (reset && password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      if (reset) {
        const result = await authClient.resetPassword({ token, newPassword: password });
        if (result.error) throw new Error("This reset link may have expired. Request a new one.");
        window.history.replaceState(null, "", window.location.pathname);
        setPassword("");
        setConfirmation("");
        setMessage("Your password has been reset. You can sign in now.");
      } else {
        const redirectTo = new URL(`${import.meta.env.BASE_URL}reset-password`, window.location.origin).href;
        const result = await authClient.requestPasswordReset({ email: email.trim(), redirectTo });
        if (result.error) throw new Error("Could not request a reset link. Please try again.");
        setMessage("If an account exists for this email, a reset link will be sent.");
      }
    } catch (submitError) {
      setError(submitError.message || "Could not complete the request. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-svh place-items-center bg-background px-6 py-10 text-foreground">
      <section className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-sm">
        <SchoolBrandMark />
        <h1 className="mt-8 text-2xl font-bold">{reset ? "Set a new password" : "Reset your password"}</h1>
        {reset && !token && !message ? (
          <p role="alert" className="mt-4 text-destructive">This reset link is invalid or expired. <a className="underline" href={`${import.meta.env.BASE_URL}forgot-password`}>Request a new link.</a></p>
        ) : !message ? (
          <form className="mt-6 grid gap-4" onSubmit={handleSubmit}>
            {reset ? (
              <>
                <label className="grid gap-2 font-semibold">New password
                  <input className="h-11 rounded-md border border-input px-3 font-normal" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />
                </label>
                <label className="grid gap-2 font-semibold">Confirm password
                  <input className="h-11 rounded-md border border-input px-3 font-normal" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                </label>
              </>
            ) : (
              <label className="grid gap-2 font-semibold">Email address
                <input className="h-11 rounded-md border border-input px-3 font-normal" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy}>{busy ? "Please wait…" : reset ? "Save password" : "Send reset link"}</Button>
          </form>
        ) : <p role="status" className="mt-6">{message}</p>}
        <a className="mt-6 inline-block underline" href={import.meta.env.BASE_URL}>Back to sign in</a>
      </section>
    </main>
  );
}
